import {
  sessionQrController,
  sessionReconnectController,
  sessionStatusController
} from '../controllers/session-controller.js'
import {
  sessionQrSchema,
  sessionReconnectSchema,
  sessionStatusSchema
} from '../schemas/session.js'

export default async function sessionRoutes(app) {
  app.get('/status', {
    schema: sessionStatusSchema,
    preHandler: app.requireServiceAuth
  }, sessionStatusController)

  app.get('/qr', {
    schema: sessionQrSchema,
    preHandler: app.requireAdminAuth
  }, sessionQrController)

  app.post('/reconnect', {
    schema: sessionReconnectSchema,
    preHandler: app.requireAdminAuth
  }, sessionReconnectController)
}
