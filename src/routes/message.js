import { sendMessagesController } from '../controllers/message-controller.js'
import { sendMessagesSchema } from '../schemas/message.js'

export default async function messageRoutes(app) {
  app.post('/send', {
    schema: sendMessagesSchema(app.config.maxClientsPerRequest),
    preHandler: app.requireForeignJwt
  }, sendMessagesController)
}
