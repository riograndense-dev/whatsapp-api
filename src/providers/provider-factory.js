import { MockProvider } from './mock-provider.js'

export async function createMessagingProvider(config, logger) {
  if (config.messaging.provider === 'mock') {
    return new MockProvider()
  }

  const { BaileysProvider } = await import('./baileys-provider.js')
  return new BaileysProvider({
    sessionDirectory: config.messaging.sessionDirectory,
    qrTtlMs: config.messaging.qrTtlMs,
    logger
  })
}
