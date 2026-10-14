import { errorResponseSchema } from '../plugins/errors.js'

const nullableString = { anyOf: [{ type: 'string' }, { type: 'null' }] }
const nullableErrorCode = {
  anyOf: [{ type: 'string' }, { type: 'integer' }, { type: 'null' }]
}

const sessionStatusResponse = {
  type: 'object',
  required: [
    'provider',
    'status',
    'connectedAt',
    'qrAvailable',
    'lastErrorCode',
    'reconnectAttempt',
    'nextReconnectAt',
    'realSendEnabled',
    'complianceApproved',
    'sendingEnabled'
  ],
  properties: {
    provider: { type: 'string', enum: ['mock', 'baileys'] },
    status: {
      type: 'string',
      enum: ['disconnected', 'connecting', 'awaiting_qr', 'connected', 'logged_out']
    },
    connectedAt: nullableString,
    qrAvailable: { type: 'boolean' },
    lastErrorCode: nullableErrorCode,
    reconnectAttempt: { type: 'integer', minimum: 0 },
    nextReconnectAt: nullableString,
    realSendEnabled: { type: 'boolean' },
    complianceApproved: { type: 'boolean' },
    sendingEnabled: { type: 'boolean' }
  }
}

const commonErrors = {
  401: errorResponseSchema,
  403: errorResponseSchema,
  429: errorResponseSchema,
  503: errorResponseSchema
}

export const sessionStatusSchema = {
  tags: ['session'],
  summary: 'Consulta o estado sanitizado da sessão de mensagens',
  security: [{ bearerAuth: [] }],
  response: {
    200: sessionStatusResponse,
    ...commonErrors
  }
}

export const sessionQrSchema = {
  tags: ['session'],
  summary: 'Obtém o QR ativo para vinculação da sessão',
  description: 'Exige credencial administrativa. A resposta nunca é armazenada em cache.',
  security: [{ bearerAuth: [] }],
  response: {
    200: {
      type: 'object',
      required: ['qr', 'expiresAt'],
      properties: {
        qr: { type: 'string' },
        expiresAt: { type: 'string', format: 'date-time' }
      }
    },
    404: errorResponseSchema,
    ...commonErrors
  }
}

export const sessionReconnectSchema = {
  tags: ['session'],
  summary: 'Solicita a reconexão da sessão de mensagens',
  security: [{ bearerAuth: [] }],
  response: {
    202: sessionStatusResponse,
    409: errorResponseSchema,
    ...commonErrors
  }
}
