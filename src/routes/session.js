import {
  sessionLogoutController,
  sessionQrController,
  sessionQrImageController,
  sessionReconnectController,
  sessionStatusController
} from '../controllers/session-controller.js'
import {
  sessionLogoutSchema,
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

  app.post('/logout', {
    schema: sessionLogoutSchema
  }, sessionLogoutController)

  app.post('/reconnect', {
    schema: sessionReconnectSchema
  }, sessionReconnectController)
}
