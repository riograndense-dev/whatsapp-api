import Fastify, { LogController } from 'fastify'
import rateLimit from '@fastify/rate-limit'

import { loadConfig } from './config.js'
import { registerErrorHandlers } from './plugins/errors.js'
import { registerSwagger } from './plugins/swagger.js'
import { createMessagingProvider } from './providers/provider-factory.js'
import messageRoutes from './routes/message.js'
import sessionRoutes from './routes/session.js'
import systemRoutes from './routes/system.js'
import { MessageService } from './services/message-service.js'
import { SessionService } from './services/session-service.js'

export async function buildApp(options = {}) {
  const config = options.config ?? loadConfig(options.env)
  const logger = options.logger ?? {
    level: config.logLevel,
    redact: {
      paths: [
        'req.headers.authorization',
        'request.headers.authorization'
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
    trustProxy: config.nodeEnv === 'production',
    ajv: {
      // Evita falsos negativos de ponto flutuante em multipleOf: 0.01 (ex.: 19.99)
      customOptions: { multipleOfPrecision: 2 }
    }
  })

  app.decorate('config', config)
  app.decorate('readinessChecks', new Map())

  registerErrorHandlers(app)

  const messagingProvider = options.messagingProvider ?? await createMessagingProvider(config, app.log)
  const sessionService = new SessionService({ provider: messagingProvider, config, logger: app.log })
  const messageService = new MessageService({
    provider: messagingProvider,
    timeZone: config.companyTimeZone,
    logger: app.log,
    clock: options.clock
  })

  app.decorate('messagingProvider', messagingProvider)
  app.decorate('sessionService', sessionService)
  app.decorate('messageService', messageService)
  app.readinessChecks.set(
    'messaging',
    () => messagingProvider.getStatus().status === 'connected'
  )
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
  await app.register(messageRoutes, { prefix: '/api/v1/messages' })

  return app
}
