export async function sendReportsController(request, reply) {
  const result = await request.server.reportService.sendReports(request.body.relatorios)
  return reply.code(result.failed > 0 ? 207 : 200).send(result)
}
