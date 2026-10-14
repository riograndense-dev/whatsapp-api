export function sessionStatusController(request) {
  return request.server.sessionService.getStatus()
}

export function sessionQrController(request, reply) {
  reply.header('Cache-Control', 'no-store, no-cache, must-revalidate, private')
  reply.header('Pragma', 'no-cache')
  return request.server.sessionService.getQrCode()
}

export async function sessionReconnectController(request, reply) {
  const status = await request.server.sessionService.reconnect()
  return reply.code(202).send(status)
}
