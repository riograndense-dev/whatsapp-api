import swagger from '@fastify/swagger'
import swaggerUi from '@fastify/swagger-ui'

export async function registerSwagger(app, config) {
  if (!config.swaggerEnabled) return

  await app.register(swagger, {
    openapi: {
      openapi: '3.0.3',
      info: {
        title: 'WhatsApp Financial Messaging API',
        description: 'API para envio de lembretes e avisos financeiros exclusivamente por texto.',
        version: '1.0.0'
      },
      tags: [
        { name: 'system', description: 'Estado operacional do serviço' },
        { name: 'session', description: 'Sessão do provedor de mensagens' },
        { name: 'messages', description: 'Envio de mensagens financeiras de texto' },
        { name: 'comarca', description: 'Serviço COMARCA: sessão própria e envio de relatórios em PDF' }
      ]
    }
  })

  await app.register(swaggerUi, {
    routePrefix: '/docs',
    uiConfig: { docExpansion: 'list', deepLinking: true },
    staticCSP: true
  })
}
