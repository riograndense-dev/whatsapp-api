export function sessionStatusController(request) {
  return request.server.sessionService.getStatus()
}

export async function sessionQrController(request, reply) {
  reply.header('Cache-Control', 'no-store, no-cache, must-revalidate, private')
  reply.header('Pragma', 'no-cache')
  reply.header('Expires', '0')
  const imageUrl = `${request.server.config.publicBaseUrl}/api/v1/session/qr/image`
  return request.server.sessionService.getQrCode(imageUrl)
}

export async function sessionQrImageController(request, reply) {
  const { image, expiresAt } = await request.server.sessionService.getQrImage()
  reply.header('Cache-Control', 'no-store, no-cache, must-revalidate, private')
  reply.header('Pragma', 'no-cache')
  reply.header('Expires', '0')
  reply.header('X-QR-Expires-At', expiresAt)
  return reply.type('image/png').send(image)
}

export async function sessionLogoutController(request) {
  return request.server.sessionService.logout()
}

export async function sessionReconnectController(request, reply) {
  const status = await request.server.sessionService.reconnect()
  return reply.code(202).send(status)
}
