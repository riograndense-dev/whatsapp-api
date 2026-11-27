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

function timeZone(value) {
  try {
    new Intl.DateTimeFormat('pt-BR', { timeZone: value }).format()
    return value
  } catch {
    throw new Error('COMPANY_TIMEZONE must be a valid IANA time zone')
  }
}

function publicUrl(value, nodeEnv) {
  try {
    const url = new URL(value)
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error()
    if (nodeEnv === 'production' && url.protocol !== 'https:') {
      throw new Error('PUBLIC_BASE_URL must use HTTPS in production')
    }
    return url.toString().replace(/\/$/, '')
  } catch (error) {
    if (error.message === 'PUBLIC_BASE_URL must use HTTPS in production') throw error
    throw new Error('PUBLIC_BASE_URL must be a valid HTTP(S) URL')
  }
}

export function loadConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV ?? 'development'
  const logLevel = env.LOG_LEVEL ?? 'info'
  const provider = env.MESSAGING_PROVIDER ?? 'mock'
  const port = integer(env.PORT ?? '3000', 'PORT', { min: 1, max: 65535 })

  if (!ENVIRONMENTS.has(nodeEnv)) {
    throw new Error(`NODE_ENV must be one of: ${[...ENVIRONMENTS].join(', ')}`)
  }
  if (!LOG_LEVELS.has(logLevel)) {
    throw new Error(`LOG_LEVEL must be one of: ${[...LOG_LEVELS].join(', ')}`)
  }
  if (!PROVIDERS.has(provider)) {
    throw new Error(`MESSAGING_PROVIDER must be one of: ${[...PROVIDERS].join(', ')}`)
  }
  if (nodeEnv === 'production' && provider !== 'baileys') {
    throw new Error('Production requires MESSAGING_PROVIDER=baileys')
  }

  const sessionDirectory = resolve(env.BAILEYS_AUTH_DIRECTORY ?? '.data/baileys-auth')
  const comarcaSessionDirectory = resolve(
    env.COMARCA_BAILEYS_AUTH_DIRECTORY ?? '.data/baileys-auth-comarca'
  )
  // Cada diretório guarda as credenciais de um único número de WhatsApp.
  // O serviço COMARCA precisa de um remetente diferente do financeiro.
  if (comarcaSessionDirectory === sessionDirectory) {
    throw new Error('COMARCA_BAILEYS_AUTH_DIRECTORY must differ from BAILEYS_AUTH_DIRECTORY')
  }

  return Object.freeze({
    serviceName: env.SERVICE_NAME ?? 'whatsapp-financial-api',
    nodeEnv,
    host: env.HOST ?? '0.0.0.0',
    port,
    publicBaseUrl: publicUrl(env.PUBLIC_BASE_URL ?? `http://localhost:${port}`, nodeEnv),
    logLevel,
    swaggerEnabled: boolean(env.SWAGGER_ENABLED ?? 'true', 'SWAGGER_ENABLED'),
    companyTimeZone: timeZone(env.COMPANY_TIMEZONE ?? 'America/Sao_Paulo'),
    maxClientsPerRequest: integer(
      env.MAX_CLIENTS_PER_REQUEST ?? '100',
      'MAX_CLIENTS_PER_REQUEST',
      { min: 1, max: 1000 }
    ),
    messaging: Object.freeze({
      provider,
      autoConnect: boolean(env.MESSAGING_AUTO_CONNECT ?? 'true', 'MESSAGING_AUTO_CONNECT'),
      sessionDirectory,
      qrTtlMs: integer(env.QR_TTL_MS ?? '20000', 'QR_TTL_MS', { min: 10000, max: 60000 }),
      reconnect: Object.freeze({
        baseDelayMs: integer(env.RECONNECT_BASE_DELAY_MS ?? '1000', 'RECONNECT_BASE_DELAY_MS', { min: 100 }),
        maxDelayMs: integer(env.RECONNECT_MAX_DELAY_MS ?? '30000', 'RECONNECT_MAX_DELAY_MS', { min: 100 }),
        maxAttempts: integer(env.RECONNECT_MAX_ATTEMPTS ?? '10', 'RECONNECT_MAX_ATTEMPTS', { min: 0 })
      })
    }),
    comarca: Object.freeze({
      sessionDirectory: comarcaSessionDirectory,
      maxReportsPerRequest: integer(
        env.COMARCA_MAX_REPORTS_PER_REQUEST ?? '10',
        'COMARCA_MAX_REPORTS_PER_REQUEST',
        { min: 1, max: 50 }
      ),
      maxPdfBytes: integer(
        env.COMARCA_MAX_PDF_BYTES ?? String(5 * 1024 * 1024),
        'COMARCA_MAX_PDF_BYTES',
        { min: 1024, max: 50 * 1024 * 1024 }
      )
    }),
    rateLimit: Object.freeze({
      max: integer(env.RATE_LIMIT_MAX ?? '100', 'RATE_LIMIT_MAX', { min: 1 }),
      timeWindow: integer(env.RATE_LIMIT_WINDOW_MS ?? '60000', 'RATE_LIMIT_WINDOW_MS', { min: 1000 })
    })
  })
}
