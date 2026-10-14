import Fastify, { LogController } from 'fastify'
import rateLimit from '@fastify/rate-limit'

import { loadConfig } from './config.js'
import { registerAuth } from './plugins/auth.js'
import { registerErrorHandlers } from './plugins/errors.js'
import { registerSwagger } from './plugins/swagger.js'
import { createMessagingProvider } from './providers/provider-factory.js'
import sessionRoutes from './routes/session.js'
import systemRoutes from './routes/system.js'
import { SessionService } from './services/session-service.js'

export async function buildApp(options = {}) {
  const config = options.config ?? loadConfig(options.env)
  const logger = options.logger ?? {
    level: config.logLevel,
    redact: {
      paths: [
        'req.headers.authorization',
        'req.headers["x-api-key"]',
        'request.headers.authorization',
        'request.headers["x-api-key"]'
      ],
      censor: '[REDACTED]'
    }
  }

  const app = Fastify({
    logger,
    logController: new LogController({
      disableRequestLogging: config.nodeEnv === 'test'
    }),
    requestIdHeader: 'x-request-id',
    trustProxy: config.nodeEnv === 'production'
  })

  app.decorate('config', config)
  app.decorate('readinessChecks', new Map())

  registerErrorHandlers(app)
  registerAuth(app)

  const messagingProvider = options.messagingProvider ?? await createMessagingProvider(config, app.log)
  const sessionService = new SessionService({
    provider: messagingProvider,
    config,
    logger: app.log
  })
  app.decorate('messagingProvider', messagingProvider)
  app.decorate('sessionService', sessionService)
  app.addHook('onReady', () => sessionService.start())
  app.addHook('onClose', () => sessionService.stop())

  await app.register(rateLimit, {
    global: true,
    max: config.rateLimit.max,
    timeWindow: config.rateLimit.timeWindow
  })
  await registerSwagger(app, config)
  await app.register(systemRoutes)
  await app.register(sessionRoutes, { prefix: '/api/v1/session' })

  return app
}
