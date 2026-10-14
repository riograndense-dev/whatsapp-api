import { randomBytes } from 'node:crypto'

import fastifyJwt from '@fastify/jwt'

import { AppError } from '../utils/app-error.js'

export async function registerAuth(app) {
  await app.register(fastifyJwt, {
    secret: app.config.auth.foreignSecretKey ?? randomBytes(32),
    sign: { algorithm: 'HS256' },
    verify: { algorithms: ['HS256'] }
  })

  app.decorate('requireForeignJwt', async function requireForeignJwt(request) {
    if (!app.config.auth.foreignSecretKey) {
      throw new AppError(503, 'AUTH_NOT_CONFIGURED', 'FOREGIN_SECRET_KEY is not configured')
    }

    try {
      await request.jwtVerify()
    } catch {
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid, expired or missing JWT')
    }
  })
}
