import { createHash, timingSafeEqual } from 'node:crypto'

import { AppError } from '../utils/app-error.js'

function tokensMatch(received, expected) {
  if (!received || !expected) return false

  const receivedBuffer = createHash('sha256').update(received).digest()
  const expectedBuffer = createHash('sha256').update(expected).digest()

  return timingSafeEqual(receivedBuffer, expectedBuffer)
}

function bearerToken(header) {
  if (typeof header !== 'string') return null
  const match = /^Bearer\s+(.+)$/i.exec(header)
  return match?.[1] ?? null
}

export function registerAuth(app) {
  app.decorate('requireServiceAuth', async function requireServiceAuth(request) {
    const { serviceToken, adminToken } = app.config.auth

    if (!serviceToken) {
      throw new AppError(503, 'AUTH_NOT_CONFIGURED', 'Service authentication is not configured')
    }

    const token = bearerToken(request.headers.authorization)
    if (!tokensMatch(token, serviceToken) && !tokensMatch(token, adminToken)) {
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid or missing bearer token')
    }
  })

  app.decorate('requireAdminAuth', async function requireAdminAuth(request) {
    const { adminToken } = app.config.auth

    if (!adminToken) {
      throw new AppError(503, 'AUTH_NOT_CONFIGURED', 'Administrative authentication is not configured')
    }

    const token = bearerToken(request.headers.authorization)
    if (!token || (!tokensMatch(token, adminToken) && !tokensMatch(token, app.config.auth.serviceToken))) {
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid or missing bearer token')
    }

    if (!tokensMatch(token, adminToken)) {
      throw new AppError(403, 'FORBIDDEN', 'Administrative permission is required')
    }
  })
}
