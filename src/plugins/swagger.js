import swagger from '@fastify/swagger'
import swaggerUi from '@fastify/swagger-ui'

export async function registerSwagger(app, config) {
  if (!config.swaggerEnabled) return

  await app.register(swagger, {
    openapi: {
      openapi: '3.0.3',
      info: {
        title: 'WhatsApp Financial Messaging API',
        description: 'Microsserviço de comunicação financeira. Envios reais permanecem desabilitados até aprovação operacional e de conformidade.',
        version: '0.1.0'
      },
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'opaque service token'
          }
        }
      },
      tags: [
        { name: 'system', description: 'Estado operacional do serviço' },
        { name: 'session', description: 'Sessão do provedor de mensagens' },
        { name: 'campaigns', description: 'Campanhas e destinatários' },
        { name: 'messages', description: 'Mensagens individuais' }
      ]
    }
  })

  await app.register(swaggerUi, {
    routePrefix: '/docs',
    uiConfig: { docExpansion: 'list', deepLinking: true },
    staticCSP: true
  })
}
