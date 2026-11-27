function disableCaching(reply) {
  reply.header('Cache-Control', 'no-store, no-cache, must-revalidate, private')
  reply.header('Pragma', 'no-cache')
  reply.header('Expires', '0')
}

/**
 * Controladores de uma sessão de WhatsApp. Cada número (financeiro, COMARCA)
 * tem o próprio SessionService e o próprio endereço público do QR.
 */
export function createSessionControllers({ getSessionService, qrImagePath }) {
  return {
    status(request) {
      return getSessionService(request).getStatus()
    },

    async qr(request, reply) {
      disableCaching(reply)
      const imageUrl = `${request.server.config.publicBaseUrl}${qrImagePath}`
      return getSessionService(request).getQrCode(imageUrl)
    },

    async qrImage(request, reply) {
      const { image, expiresAt } = await getSessionService(request).getQrImage()
      disableCaching(reply)
      reply.header('X-QR-Expires-At', expiresAt)
      return reply.type('image/png').send(image)
    },

    async logout(request) {
      return getSessionService(request).logout()
    },

    async reconnect(request, reply) {
      const status = await getSessionService(request).reconnect()
      return reply.code(202).send(status)
    }
  }
}
