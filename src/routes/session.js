import {
  sessionQrController,
  sessionQrImageController,
  sessionReconnectController,
  sessionStatusController
} from '../controllers/session-controller.js'
import {
  sessionQrSchema,
  sessionQrImageSchema,
  sessionReconnectSchema,
  sessionStatusSchema
} from '../schemas/session.js'

export default async function sessionRoutes(app) {
  app.get('/status', {
    schema: sessionStatusSchema,
    preHandler: app.requireForeignJwt
  }, sessionStatusController)

  app.get('/qr', {
    schema: sessionQrSchema,
    preHandler: app.requireForeignJwt
  }, sessionQrController)

  app.get('/qr/image', {
    schema: sessionQrImageSchema,
    preHandler: app.requireForeignJwt
  }, sessionQrImageController)

  app.post('/reconnect', {
    schema: sessionReconnectSchema,
    preHandler: app.requireForeignJwt
  }, sessionReconnectController)
}
