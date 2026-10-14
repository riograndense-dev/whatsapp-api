import { getHealth, getReadiness } from '../services/health-service.js'

export function healthController(request) {
  return getHealth(request.server.config)
}

export async function readyController(request, reply) {
  const result = await getReadiness(request.server.config, request.server.readinessChecks)
  return reply.code(result.ready ? 200 : 503).send(result.payload)
}
