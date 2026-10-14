import 'dotenv/config'
import { resolve } from 'node:path'

const ENVIRONMENTS = new Set(['development', 'test', 'production'])
const LOG_LEVELS = new Set(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
const PROVIDERS = new Set(['mock', 'baileys'])

function integer(value, name, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const parsed = Number(value)

  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}`)
  }

  return parsed
}

function boolean(value, name) {
  if (typeof value === 'boolean') return value
  if (value === 'true') return true
  if (value === 'false') return false
  throw new Error(`${name} must be "true" or "false"`)
}

export function loadConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV ?? 'development'
  const logLevel = env.LOG_LEVEL ?? 'info'
  const messagingProvider = env.MESSAGING_PROVIDER ?? 'mock'
  const serviceToken = env.SERVICE_API_TOKEN || null
  const adminToken = env.ADMIN_API_TOKEN || null

  if (!ENVIRONMENTS.has(nodeEnv)) {
    throw new Error(`NODE_ENV must be one of: ${[...ENVIRONMENTS].join(', ')}`)
  }

  if (!LOG_LEVELS.has(logLevel)) {
    throw new Error(`LOG_LEVEL must be one of: ${[...LOG_LEVELS].join(', ')}`)
  }

  if (!PROVIDERS.has(messagingProvider)) {
    throw new Error(`MESSAGING_PROVIDER must be one of: ${[...PROVIDERS].join(', ')}`)
  }

  if (serviceToken && adminToken && serviceToken === adminToken) {
    throw new Error('SERVICE_API_TOKEN and ADMIN_API_TOKEN must be different')
  }

  if (nodeEnv === 'production') {
    const tokens = [serviceToken, adminToken]
    const invalidToken = tokens.some((token) => !token || token.length < 32 || token.startsWith('change-this-'))
    if (invalidToken) {
      throw new Error('Production requires distinct service and admin tokens with at least 32 characters')
    }
  }

  return Object.freeze({
    serviceName: env.SERVICE_NAME ?? 'whatsapp-financial-api',
    nodeEnv,
    host: env.HOST ?? '0.0.0.0',
    port: integer(env.PORT ?? '3000', 'PORT', { min: 1, max: 65535 }),
    logLevel,
    swaggerEnabled: boolean(env.SWAGGER_ENABLED ?? 'true', 'SWAGGER_ENABLED'),
    auth: Object.freeze({
      serviceToken,
      adminToken
    }),
    messaging: Object.freeze({
      provider: messagingProvider,
      autoConnect: boolean(env.MESSAGING_AUTO_CONNECT ?? 'true', 'MESSAGING_AUTO_CONNECT'),
      realSendEnabled: boolean(env.REAL_SEND_ENABLED ?? 'false', 'REAL_SEND_ENABLED'),
      complianceApproved: boolean(env.COMPLIANCE_APPROVED ?? 'false', 'COMPLIANCE_APPROVED'),
      sessionDirectory: resolve(env.BAILEYS_AUTH_DIRECTORY ?? '.data/baileys-auth'),
      qrTtlMs: integer(env.QR_TTL_MS ?? '60000', 'QR_TTL_MS', { min: 10000 }),
      reconnect: Object.freeze({
        baseDelayMs: integer(env.RECONNECT_BASE_DELAY_MS ?? '1000', 'RECONNECT_BASE_DELAY_MS', { min: 100 }),
        maxDelayMs: integer(env.RECONNECT_MAX_DELAY_MS ?? '30000', 'RECONNECT_MAX_DELAY_MS', { min: 100 }),
        maxAttempts: integer(env.RECONNECT_MAX_ATTEMPTS ?? '10', 'RECONNECT_MAX_ATTEMPTS', { min: 0 })
      })
    }),
    rateLimit: Object.freeze({
      max: integer(env.RATE_LIMIT_MAX ?? '100', 'RATE_LIMIT_MAX', { min: 1 }),
      timeWindow: integer(env.RATE_LIMIT_WINDOW_MS ?? '60000', 'RATE_LIMIT_WINDOW_MS', { min: 1000 })
    })
  })
}
