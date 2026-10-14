import { buildApp } from './app.js'

const app = await buildApp()

async function shutdown(signal) {
  app.log.info({ signal }, 'graceful shutdown started')

  try {
    await app.close()
    process.exitCode = 0
  } catch (error) {
    app.log.error({ err: error }, 'graceful shutdown failed')
    process.exitCode = 1
  }
}

process.once('SIGINT', () => void shutdown('SIGINT'))
process.once('SIGTERM', () => void shutdown('SIGTERM'))

try {
  await app.listen({ host: app.config.host, port: app.config.port })
} catch (error) {
  app.log.fatal({ err: error }, 'server failed to start')
  process.exitCode = 1
}
