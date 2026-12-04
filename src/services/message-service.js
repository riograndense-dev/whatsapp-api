import { AppError } from '../utils/app-error.js'
import { assertIsoDate, currentDateInTimeZone, daysBetween, formatDateBr } from '../utils/business-date.js'
import { normalizeBrazilianPhone } from '../utils/phone.js'
import {
  CLOSING_PENDING, CLOSING_REMINDER, GREETING, NOTARY_WARNING_DAY, SECTIONS, THANKS
} from '../messages/templates.js'

function formatMoney(value) {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(value)
}

function section(key, invoices) {
  const { title, intro, totalLabel, footer } = SECTIONS[key]
  const lines = invoices.map(({ dataVencimento, valor }) => (
    `• ${formatDateBr(dataVencimento)} — R$ ${formatMoney(valor)}`
  ))
  const parts = [title, intro, '', ...lines]
  if (totalLabel) {
    const total = invoices.reduce((sum, invoice) => sum + invoice.valor, 0)
    parts.push('', `*${totalLabel}: R$ ${formatMoney(total)}*`)
  }
  if (footer) parts.push('', footer)
  return parts.join('\n')
}

/** Classifica a fatura em notary | overdue | today | upcoming. */
export function classifyInvoice(dataVencimento, referenceDate) {
  const daysOverdue = daysBetween(dataVencimento, referenceDate)
  if (daysOverdue === 0) return 'today'
  if (daysOverdue < 0) return 'upcoming'
  return daysOverdue === NOTARY_WARNING_DAY ? 'notary' : 'overdue'
}

/**
 * Monta a mensagem combinando as seções presentes (até 15 combinações).
 * kind: categoria única ('notary' | 'overdue' | 'today' | 'upcoming') ou 'mixed'.
 */
export function buildFinancialMessage(client, referenceDate) {
  const groups = { notary: [], overdue: [], today: [], upcoming: [] }
  for (const invoice of client.faturas) {
    assertIsoDate(invoice.dataVencimento, 'dataVencimento')
    groups[classifyInvoice(invoice.dataVencimento, referenceDate)].push(invoice)
  }

  const categories = Object.keys(SECTIONS).filter((key) => groups[key].length)
  const hasPending = groups.notary.length || groups.overdue.length
  const hasReminder = groups.today.length || groups.upcoming.length

  const blocks = [
    GREETING(client.nome.trim()),
    ...categories.map((key) => section(key, groups[key]))
  ]
  if (hasPending) blocks.push(CLOSING_PENDING)
  if (hasReminder) blocks.push(CLOSING_REMINDER)
  blocks.push(THANKS)

  return {
    kind: categories.length === 1 ? categories[0] : 'mixed',
    categories,
    text: blocks.join('\n\n')
  }
}

export class MessageService {
  constructor({ provider, timeZone, logger, clock = () => new Date() }) {
    this.provider = provider
    this.timeZone = timeZone
    this.logger = logger
    this.clock = clock
  }

  async sendToClients(clients) {
    const { status, qrAvailable, lastErrorCode } = this.provider.getStatus()
    if (status !== 'connected') {
      throw new AppError(503, 'PROVIDER_UNAVAILABLE',
        'WhatsApp não está conectado; verifique GET /api/v1/session/status ou escaneie o QR em /api/v1/session/qr',
        { details: [{ sessionStatus: status, qrAvailable, lastErrorCode }] })
    }

    const referenceDate = currentDateInTimeZone(this.timeZone, this.clock())
    const prepared = clients.map((client, index) => {
      const phone = normalizeBrazilianPhone(client.celular)
      if (!phone) {
        throw new AppError(422, 'INVALID_PHONE', 'Celular brasileiro inválido; informe DDI e DDD', {
          details: [{ field: `clientes[${index}].celular` }]
        })
      }
      return { client, phone, message: buildFinancialMessage(client, referenceDate) }
    })

    const results = []
    for (const [index, item] of prepared.entries()) {
      try {
        const confirmation = await this.provider.sendText(item.phone, item.message.text)
        this.logger.info({
          clientIndex: index,
          providerMessageId: confirmation.providerMessageId
        }, 'text message submitted to WhatsApp')
        results.push({
          index,
          nome: item.client.nome,
          celular: item.phone,
          tipoMensagem: item.message.kind,
          categorias: item.message.categories,
          status: 'sent',
          providerMessageId: confirmation.providerMessageId,
          sentAt: confirmation.sentAt,
          errorCode: null
        })
      } catch (error) {
        const errorCode = String(error.code ?? error.output?.statusCode ?? 'SEND_FAILED')
        this.logger.error({ code: errorCode, clientIndex: index }, 'text message send failed')
        results.push({
          index,
          nome: item.client.nome,
          celular: item.phone,
          tipoMensagem: item.message.kind,
          categorias: item.message.categories,
          status: 'failed',
          providerMessageId: null,
          sentAt: null,
          errorCode
        })
      }
    }

    const sent = results.filter(({ status }) => status === 'sent').length
    return {
      referenceDate,
      requested: results.length,
      sent,
      failed: results.length - sent,
      results
    }
  }
}
