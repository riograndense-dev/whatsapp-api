import { AppError } from '../utils/app-error.js'
import { assertIsoDate, currentDateInTimeZone, formatDateBr } from '../utils/business-date.js'
import { normalizeBrazilianPhone } from '../utils/phone.js'

const COMPANY = 'Distribuidora Riograndense LTDA.'

function formatMoney(value) {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(value)
}

function overdueLines(invoices) {
  return invoices.map(({ dataVencimento, valor }) => (
    `- Vencimento: ${formatDateBr(dataVencimento)} — R$ ${formatMoney(valor)}`
  )).join('\n')
}

function upcomingLines(invoices) {
  return invoices.map(({ dataVencimento, valor }) => (
    `- Vencimento: ${formatDateBr(dataVencimento)} Valor: R$ ${formatMoney(valor)}`
  )).join('\n')
}

function overdueSection(invoices) {
  const total = invoices.reduce((sum, invoice) => sum + invoice.valor, 0)
  return [
    'Identificamos as seguintes parcelas pendentes:',
    overdueLines(invoices),
    `Total pendente: R$ ${formatMoney(total)}`
  ].join('\n')
}

function upcomingSection(invoices, mixed = false) {
  return [
    mixed
      ? 'Também gostaríamos de lembrar que você possui as seguintes parcelas com vencimento próximo:'
      : 'Estamos entrando em contato para lembrar que você possui as seguintes parcelas com vencimento próximo:',
    '',
    upcomingLines(invoices)
  ].join('\n')
}

export function buildFinancialMessage(client, referenceDate) {
  const overdue = []
  const upcoming = []

  for (const invoice of client.faturas) {
    assertIsoDate(invoice.dataVencimento, 'dataVencimento')
    ;(invoice.dataVencimento < referenceDate ? overdue : upcoming).push(invoice)
  }

  const greeting = `Olá, ${client.nome.trim()}! Aqui é do setor financeiro da ${COMPANY}`
  if (overdue.length && !upcoming.length) {
    return {
      kind: 'overdue',
      text: [
        greeting,
        overdueSection(overdue),
        'Caso já tenha realizado o pagamento, desconsidere esta mensagem. Para esclarecimentos, entre em contato com nosso setor financeiro.'
      ].join('\n')
    }
  }

  if (!overdue.length) {
    return {
      kind: 'upcoming',
      text: [
        greeting,
        upcomingSection(upcoming),
        '',
        'Esta é apenas uma mensagem de lembrete para ajudá-lo a manter seus pagamentos em dia. Caso já tenha realizado o pagamento, por favor, desconsidere este aviso.',
        '',
        'Agradecemos pela confiança e parceria!'
      ].join('\n')
    }
  }

  return {
    kind: 'mixed',
    text: [
      greeting,
      overdueSection(overdue),
      '',
      upcomingSection(upcoming, true),
      '',
      'Caso já tenha realizado o pagamento, desconsidere esta mensagem. Para esclarecimentos, entre em contato com nosso setor financeiro.',
      '',
      'Esta é apenas uma mensagem de lembrete para ajudá-lo a manter seus pagamentos em dia.',
      '',
      'Agradecemos pela confiança e parceria!'
    ].join('\n')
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
    if (this.provider.getStatus().status !== 'connected') {
      throw new AppError(503, 'PROVIDER_UNAVAILABLE', 'WhatsApp provider is not connected')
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
