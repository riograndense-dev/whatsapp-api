import { createSessionControllers } from '../controllers/session-controller.js'
import { createSessionSchemas } from '../schemas/session.js'

/**
 * Rotas de sessão reutilizáveis.
 * opts.sessionServiceName: decorador do app com o SessionService (padrão: sessionService)
 * opts.tag: tag do Swagger (padrão: session)
 * opts.publicPrefix: caminho completo das rotas, usado no endereço público do QR
 *   (padrão: opts.prefix; necessário quando registrado dentro de outro plugin)
 */
export default async function sessionRoutes(app, opts) {
  const serviceName = opts.sessionServiceName ?? 'sessionService'
  const schemas = createSessionSchemas(opts.tag ?? 'session')
  const controllers = createSessionControllers({
    getSessionService: (request) => request.server[serviceName],
    qrImagePath: `${opts.publicPrefix ?? opts.prefix}/qr/image`
  })

  app.get('/status', { schema: schemas.status }, controllers.status)
  app.get('/qr', { schema: schemas.qr }, controllers.qr)
  app.get('/qr/image', { schema: schemas.qrImage }, controllers.qrImage)
  app.post('/logout', { schema: schemas.logout }, controllers.logout)
  app.post('/reconnect', { schema: schemas.reconnect }, controllers.reconnect)
}
