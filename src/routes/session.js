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
    schema: sessionStatusSchema
  }, sessionStatusController)

  app.get('/qr', {
    schema: sessionQrSchema
  }, sessionQrController)

  app.get('/qr/image', {
    schema: sessionQrImageSchema
  }, sessionQrImageController)

  app.post('/reconnect', {
    schema: sessionReconnectSchema
  }, sessionReconnectController)
}
