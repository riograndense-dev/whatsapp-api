import { errorResponseSchema } from '../plugins/errors.js'

const nullableString = { anyOf: [{ type: 'string' }, { type: 'null' }] }

const resultSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'index', 'celular', 'nomeArquivo', 'tamanhoBytes', 'status',
    'providerMessageId', 'sentAt', 'errorCode'
  ],
  properties: {
    index: { type: 'integer', minimum: 0 },
    celular: { type: 'string' },
    nomeArquivo: { type: 'string' },
    tamanhoBytes: { type: 'integer', minimum: 0 },
    status: { type: 'string', enum: ['sent', 'failed'] },
    providerMessageId: nullableString,
    sentAt: nullableString,
    errorCode: nullableString
  }
}

const sendResponseSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['requested', 'sent', 'failed', 'results'],
  properties: {
    requested: { type: 'integer', minimum: 0 },
    sent: { type: 'integer', minimum: 0 },
    failed: { type: 'integer', minimum: 0 },
    results: { type: 'array', items: resultSchema }
  }
}

/** Tamanho máximo do texto base64 (com folga para data URL e quebras de linha). */
export function maxBase64Length(maxPdfBytes) {
  return Math.ceil(Math.ceil(maxPdfBytes / 3) * 4 * 1.05) + 64
}

export function sendReportsSchema({ maxReports, maxPdfBytes }) {
  return {
    tags: ['comarca'],
    summary: 'Envia relatórios em PDF, cada um ao seu destinatário, pelo WhatsApp da COMARCA',
    description: 'Cada item traz o celular do destinatário e o PDF em base64 (ou data URL). ' +
      'O lote inteiro é validado antes do primeiro envio. O remetente é o número vinculado em ' +
      '/api/v1/comarca/session, que deve ser diferente do número do serviço financeiro.',
    body: {
      type: 'object',
      additionalProperties: false,
      required: ['relatorios'],
      properties: {
        relatorios: {
          type: 'array',
          minItems: 1,
          maxItems: maxReports,
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['celular', 'pdfBase64'],
            properties: {
              celular: { type: 'string', minLength: 10, maxLength: 30 },
              nomeArquivo: {
                type: 'string',
                minLength: 5,
                maxLength: 120,
                // Sem separadores de caminho ou caracteres de controle; termina em .pdf
                pattern: '^[^\\\\/:*?"<>|\\u0000-\\u001f]+\\.[pP][dD][fF]$'
              },
              legenda: { type: 'string', maxLength: 1024 },
              pdfBase64: {
                type: 'string',
                minLength: 8,
                maxLength: maxBase64Length(maxPdfBytes)
              }
            }
          }
        }
      }
    },
    response: {
      200: sendResponseSchema,
      207: sendResponseSchema,
      400: errorResponseSchema,
      409: errorResponseSchema,
      413: errorResponseSchema,
      422: errorResponseSchema,
      429: errorResponseSchema,
      500: errorResponseSchema,
      503: errorResponseSchema
    }
  }
}
