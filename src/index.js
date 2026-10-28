import { buildApp } from './app.js'

const app = await buildApp()
let shuttingDown = false

async function shutdown(signal, fatalError = null) {
  if (shuttingDown) return
  shuttingDown = true

  if (fatalError) {
    app.log.fatal({ err: fatalError, signal }, 'fatal process error; shutting down')
  } else {
    app.log.info({ signal }, 'graceful shutdown started')
  }

  try {
    await app.close()
    process.exitCode = fatalError ? 1 : 0
  } catch (error) {
    app.log.error({ err: error }, 'graceful shutdown failed')
    process.exitCode = 1
  }
}

process.once('SIGINT', () => void shutdown('SIGINT'))
process.once('SIGTERM', () => void shutdown('SIGTERM'))
process.once('uncaughtException', (error) => void shutdown('UNCAUGHT_EXCEPTION', error))
process.once('unhandledRejection', (reason) => {
  const error = reason instanceof Error ? reason : new Error(String(reason))
  void shutdown('UNHANDLED_REJECTION', error)
})

try {
  await app.listen({ host: app.config.host, port: app.config.port })
} catch (error) {
  await shutdown('STARTUP_ERROR', error)
}
