import { AppError } from '../utils/app-error.js'
import { normalizeBrazilianPhone } from '../utils/phone.js'

const PDF_MIMETYPE = 'application/pdf'
const PDF_SIGNATURE = Buffer.from('%PDF-')
const DATA_URL_PREFIX = /^data:application\/pdf;base64,/i
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/

/**
 * Decodifica um PDF em base64 (aceita também data URL) e confere a assinatura.
 * Retorna { content } ou { error: 'INVALID_PDF' | 'PDF_TOO_LARGE' }.
 */
export function decodePdf(value, maxBytes) {
  const base64 = String(value ?? '').replace(DATA_URL_PREFIX, '').replace(/\s+/g, '')
  if (!base64 || base64.length % 4 !== 0 || !BASE64.test(base64)) {
    return { error: 'INVALID_PDF' }
  }

  const content = Buffer.from(base64, 'base64')
  if (content.length > maxBytes) return { error: 'PDF_TOO_LARGE' }
  if (!content.subarray(0, PDF_SIGNATURE.length).equals(PDF_SIGNATURE)) {
    return { error: 'INVALID_PDF' }
  }
  return { content }
}

const PDF_ERRORS = {
  INVALID_PDF: [422, 'Conteúdo não é um PDF válido em base64'],
  PDF_TOO_LARGE: [413, 'PDF excede o tamanho máximo permitido']
}

/** Envia relatórios em PDF pelo número de WhatsApp do serviço COMARCA. */
export class ReportService {
  constructor({ provider, conflictingProviders = [], maxPdfBytes, logger }) {
    this.provider = provider
    this.conflictingProviders = conflictingProviders
    this.maxPdfBytes = maxPdfBytes
    this.logger = logger
  }

  async sendReports(reports) {
    const { status, qrAvailable, lastErrorCode } = this.provider.getStatus()
    if (status !== 'connected') {
      throw new AppError(503, 'PROVIDER_UNAVAILABLE',
        'WhatsApp COMARCA não está conectado; verifique GET /api/v1/comarca/session/status ou escaneie o QR em /api/v1/comarca/session/qr',
        { details: [{ sessionStatus: status, qrAvailable, lastErrorCode }] })
    }
    this.#assertDistinctSender()

    const prepared = reports.map((report, index) => {
      const phone = normalizeBrazilianPhone(report.celular)
      if (!phone) {
        throw new AppError(422, 'INVALID_PHONE', 'Celular brasileiro inválido; informe DDI e DDD', {
          details: [{ field: `relatorios[${index}].celular` }]
        })
      }

      const { content, error } = decodePdf(report.pdfBase64, this.maxPdfBytes)
      if (error) {
        const [statusCode, message] = PDF_ERRORS[error]
        throw new AppError(statusCode, error, message, {
          details: [{
            field: `relatorios[${index}].pdfBase64`,
            ...(error === 'PDF_TOO_LARGE' && { maxBytes: this.maxPdfBytes })
          }]
        })
      }

      return {
        phone,
        fileName: report.nomeArquivo ?? `relatorio-${index + 1}.pdf`,
        caption: report.legenda?.trim() || undefined,
        content
      }
    })

    const results = []
    for (const [index, item] of prepared.entries()) {
      const base = {
        index,
        celular: item.phone,
        nomeArquivo: item.fileName,
        tamanhoBytes: item.content.length
      }

      try {
        const confirmation = await this.provider.sendDocument(item.phone, {
          content: item.content,
          fileName: item.fileName,
          mimetype: PDF_MIMETYPE,
          caption: item.caption
        })
        this.logger.info({
          reportIndex: index,
          providerMessageId: confirmation.providerMessageId
        }, 'report PDF submitted to WhatsApp')
        results.push({
          ...base,
          status: 'sent',
          providerMessageId: confirmation.providerMessageId,
          sentAt: confirmation.sentAt,
          errorCode: null
        })
      } catch (error) {
        const errorCode = String(error.code ?? error.output?.statusCode ?? 'SEND_FAILED')
        this.logger.error({ code: errorCode, reportIndex: index }, 'report PDF send failed')
        results.push({
          ...base,
          status: 'failed',
          providerMessageId: null,
          sentAt: null,
          errorCode
        })
      }
    }

    const sent = results.filter(({ status }) => status === 'sent').length
    return {
      requested: results.length,
      sent,
      failed: results.length - sent,
      results
    }
  }

  // O remetente da COMARCA deve ser um número diferente do usado nas demais rotas.
  #assertDistinctSender() {
    const own = this.provider.getAccountPhone()
    if (!own) return
    if (this.conflictingProviders.some((provider) => provider.getAccountPhone() === own)) {
      throw new AppError(
        409,
        'SENDER_CONFLICT',
        'O WhatsApp da COMARCA está vinculado ao mesmo número do serviço financeiro; vincule outro número'
      )
    }
  }
}
