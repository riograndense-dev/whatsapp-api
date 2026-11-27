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
    'qrExpiresAt',
    'lastErrorCode',
    'reconnectAttempt',
    'nextReconnectAt',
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
    qrExpiresAt: nullableString,
    lastErrorCode: nullableErrorCode,
    reconnectAttempt: { type: 'integer', minimum: 0 },
    nextReconnectAt: nullableString,
    sendingEnabled: { type: 'boolean' }
  }
}

const commonErrors = {
  429: errorResponseSchema,
  503: errorResponseSchema
}

export function createSessionSchemas(tag = 'session') {
  const status = {
    tags: [tag],
    summary: 'Consulta o estado sanitizado da sessão de mensagens',
    response: {
      200: sessionStatusResponse,
      ...commonErrors
    }
  }

  const qr = {
    tags: [tag],
    summary: 'Obtém o QR ativo para vinculação da sessão',
    description: 'A resposta nunca é armazenada em cache.',
    response: {
      200: {
        type: 'object',
        required: ['qr', 'qrDataUrl', 'imageUrl', 'expiresAt'],
        properties: {
          qr: { type: 'string' },
          qrDataUrl: {
            type: 'string',
            pattern: '^data:image/png;base64,'
          },
          imageUrl: { type: 'string', format: 'uri' },
          expiresAt: { type: 'string', format: 'date-time' }
        }
      },
      404: errorResponseSchema,
      ...commonErrors
    }
  }

  const qrImage = {
    tags: [tag],
    summary: 'Obtém a imagem PNG do QR ativo',
    description: 'Retorna image/png sem cache.',
    produces: ['image/png'],
    response: {
      404: errorResponseSchema,
      429: errorResponseSchema,
      503: errorResponseSchema
    }
  }

  const logout = {
    tags: [tag],
    summary: 'Desconecta o WhatsApp atual e apaga as credenciais da sessão',
    description: 'Desvincula o aparelho no WhatsApp e remove as credenciais locais. Para conectar outro número, chame POST /reconnect e leia o novo QR Code.',
    response: {
      200: sessionStatusResponse,
      ...commonErrors
    }
  }

  const reconnect = {
    tags: [tag],
    summary: 'Solicita a reconexão da sessão de mensagens',
    response: {
      202: sessionStatusResponse,
      409: errorResponseSchema,
      ...commonErrors
    }
  }

  return { status, qr, qrImage, logout, reconnect }
}
