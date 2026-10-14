import { healthController, readyController } from '../controllers/system-controller.js'
import { healthSchema, readySchema } from '../schemas/system.js'

export default async function systemRoutes(app) {
  app.get('/health', { schema: healthSchema }, healthController)
  app.get('/ready', { schema: readySchema }, readyController)
}
