import assert from 'node:assert/strict'
import { test } from 'node:test'

import { buildApp } from '../src/app.js'
import { loadConfig } from '../src/config.js'
import { MockProvider } from '../src/providers/mock-provider.js'
import { computeBackoff } from '../src/services/session-service.js'

const JWT_SECRET = 'test-jwt-secret-with-at-least-32-characters'

function sessionConfig(overrides = {}) {
  return loadConfig({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    SWAGGER_ENABLED: 'true',
    FOREGIN_SECRET_KEY: JWT_SECRET,
    MESSAGING_PROVIDER: 'mock',
    ...overrides
  })
}

function authorization(app) {
  const token = app.jwt.sign({ sub: 'test-client' }, { expiresIn: '1h' })
  return { authorization: `Bearer ${token}` }
}

function corruptSignature(token) {
  const parts = token.split('.')
  parts[2] = `${parts[2][0] === 'A' ? 'B' : 'A'}${parts[2].slice(1)}`
  return parts.join('.')
}

test('session status requires a valid HS256 JWT', async (t) => {
  const app = await buildApp({ config: sessionConfig(), logger: false })
  t.after(() => app.close())
  const validHeaders = authorization(app)
  const validToken = validHeaders.authorization.slice('Bearer '.length)
  const invalidHeaders = { authorization: `Bearer ${corruptSignature(validToken)}` }

  const missing = await app.inject({ method: 'GET', url: '/api/v1/session/status' })
  const invalid = await app.inject({
    method: 'GET', url: '/api/v1/session/status', headers: invalidHeaders
  })
  const valid = await app.inject({
    method: 'GET', url: '/api/v1/session/status', headers: validHeaders
  })

  assert.equal(missing.statusCode, 401)
  assert.equal(invalid.statusCode, 401)
  assert.equal(valid.statusCode, 200)
  assert.equal(valid.json().status, 'connected')
  assert.equal(valid.json().qrExpiresAt, null)
  assert.equal(valid.json().sendingEnabled, true)
})

test('protected endpoints fail closed when FOREGIN_SECRET_KEY is absent', async (t) => {
  const app = await buildApp({
    config: sessionConfig({ FOREGIN_SECRET_KEY: '' }),
    logger: false
  })
  t.after(() => app.close())

  const response = await app.inject({
    method: 'GET',
    url: '/api/v1/session/status',
    headers: { authorization: 'Bearer arbitrary' }
  })

  assert.equal(response.statusCode, 503)
  assert.equal(response.json().code, 'AUTH_NOT_CONFIGURED')
})

test('QR endpoint requires JWT and disables caching', async (t) => {
  const provider = new MockProvider()
  provider.getQrCode = () => ({
    value: 'temporary-qr-value',
    expiresAt: '2026-10-14T15:00:00.000Z'
  })
  const app = await buildApp({
    config: sessionConfig(),
    logger: false,
    messagingProvider: provider
  })
  t.after(() => app.close())

  const unauthorized = await app.inject({ method: 'GET', url: '/api/v1/session/qr' })
  const response = await app.inject({
    method: 'GET',
    url: '/api/v1/session/qr',
    headers: authorization(app)
  })

  assert.equal(unauthorized.statusCode, 401)
  assert.equal(response.statusCode, 200)
  assert.equal(response.json().qr, 'temporary-qr-value')
  assert.match(response.json().qrDataUrl, /^data:image\/png;base64,/)
  assert.equal(response.json().imageUrl, 'http://localhost:3000/api/v1/session/qr/image')
  assert.match(response.headers['cache-control'], /no-store/)
  assert.equal(response.headers.expires, '0')
})

test('QR image address serves a protected non-cacheable PNG', async (t) => {
  const provider = new MockProvider()
  provider.getQrCode = () => ({
    value: 'temporary-qr-value',
    expiresAt: '2026-10-14T15:00:00.000Z'
  })
  const app = await buildApp({
    config: sessionConfig(),
    logger: false,
    messagingProvider: provider
  })
  t.after(() => app.close())

  const unauthorized = await app.inject({
    method: 'GET', url: '/api/v1/session/qr/image'
  })
  const response = await app.inject({
    method: 'GET',
    url: '/api/v1/session/qr/image',
    headers: authorization(app)
  })

  assert.equal(unauthorized.statusCode, 401)
  assert.equal(response.statusCode, 200)
  assert.match(response.headers['content-type'], /^image\/png/)
  assert.match(response.headers['cache-control'], /no-store/)
  assert.equal(response.headers['x-qr-expires-at'], '2026-10-14T15:00:00.000Z')
  assert.deepEqual([...response.rawPayload.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10])
})

test('QR endpoint returns 404 when no QR is active', async (t) => {
  const app = await buildApp({ config: sessionConfig(), logger: false })
  t.after(() => app.close())

  const response = await app.inject({
    method: 'GET',
    url: '/api/v1/session/qr',
    headers: authorization(app)
  })

  assert.equal(response.statusCode, 404)
  assert.equal(response.json().code, 'QR_NOT_AVAILABLE')
})

test('valid JWT can request a session reconnect', async (t) => {
  const app = await buildApp({ config: sessionConfig(), logger: false })
  t.after(() => app.close())

  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/session/reconnect',
    headers: authorization(app)
  })

  assert.equal(response.statusCode, 202)
  assert.equal(response.json().status, 'connected')
})

test('reconnect delay grows exponentially and respects the cap', () => {
  assert.equal(computeBackoff(0, 1000, 30000), 1000)
  assert.equal(computeBackoff(3, 1000, 30000), 8000)
  assert.equal(computeBackoff(10, 1000, 30000), 30000)
})
