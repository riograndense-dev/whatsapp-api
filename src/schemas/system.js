import { errorResponseSchema } from '../plugins/errors.js'

const baseStatusProperties = {
  service: { type: 'string' },
  timestamp: { type: 'string', format: 'date-time' },
  uptimeSeconds: { type: 'number', minimum: 0 }
}

export const healthSchema = {
  tags: ['system'],
  summary: 'Verifica se o processo HTTP está respondendo',
  response: {
    200: {
      type: 'object',
      required: ['status', 'service', 'timestamp', 'uptimeSeconds'],
      properties: {
        status: { type: 'string', const: 'ok' },
        ...baseStatusProperties
      }
    },
    429: errorResponseSchema
  }
}

export const readySchema = {
  tags: ['system'],
  summary: 'Verifica se as dependências necessárias estão disponíveis',
  response: {
    200: {
      type: 'object',
      required: ['status', 'service', 'timestamp', 'uptimeSeconds', 'checks'],
      properties: {
        status: { type: 'string', const: 'ready' },
        ...baseStatusProperties,
        checks: {
          type: 'object',
          additionalProperties: { type: 'string', enum: ['up', 'down'] }
        }
      }
    },
    503: {
      type: 'object',
      required: ['status', 'service', 'timestamp', 'uptimeSeconds', 'checks'],
      properties: {
        status: { type: 'string', const: 'not_ready' },
        ...baseStatusProperties,
        checks: {
          type: 'object',
          additionalProperties: { type: 'string', enum: ['up', 'down'] }
        }
      }
    },
    429: errorResponseSchema
  }
}
