import { MockProvider } from './mock-provider.js'

/**
 * Cria um provedor para uma sessão (um número de WhatsApp).
 * `sessionDirectory` identifica a sessão; o padrão é a sessão financeira.
 */
export async function createMessagingProvider(config, logger, {
  sessionDirectory = config.messaging.sessionDirectory
} = {}) {
  if (config.messaging.provider === 'mock') {
    return new MockProvider()
  }

  const { BaileysProvider } = await import('./baileys-provider.js')
  return new BaileysProvider({
    sessionDirectory,
    qrTtlMs: config.messaging.qrTtlMs,
    logger
  })
}
