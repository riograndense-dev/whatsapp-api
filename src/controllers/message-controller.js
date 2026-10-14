export async function sendMessagesController(request, reply) {
  const result = await request.server.messageService.sendToClients(request.body.clientes)
  return reply.code(result.failed > 0 ? 207 : 200).send(result)
}
