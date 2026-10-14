import assert from 'node:assert/strict'
import { test } from 'node:test'

import { buildApp } from '../src/app.js'
import { loadConfig } from '../src/config.js'
import { MockProvider } from '../src/providers/mock-provider.js'
import { computeBackoff } from '../src/services/session-service.js'

const SERVICE_TOKEN = 'test-service-token'
const ADMIN_TOKEN = 'test-admin-token'

function sessionConfig(overrides = {}) {
  return loadConfig({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    SWAGGER_ENABLED: 'true',
    SERVICE_API_TOKEN: SERVICE_TOKEN,
    ADMIN_API_TOKEN: ADMIN_TOKEN,
    MESSAGING_PROVIDER: 'mock',
    ...overrides
  })
}

function authorization(token) {
  return { authorization: `Bearer ${token}` }
}

test('session status requires a valid service or admin token', async (t) => {
  const app = await buildApp({ config: sessionConfig(), logger: false })
  t.after(() => app.close())

  const missing = await app.inject({ method: 'GET', url: '/api/v1/session/status' })
  const service = await app.inject({
    method: 'GET',
    url: '/api/v1/session/status',
    headers: authorization(SERVICE_TOKEN)
  })
  const admin = await app.inject({
    method: 'GET',
    url: '/api/v1/session/status',
    headers: authorization(ADMIN_TOKEN)
  })

  assert.equal(missing.statusCode, 401)
  assert.equal(missing.json().code, 'UNAUTHORIZED')
  assert.equal(service.statusCode, 200)
  assert.equal(admin.statusCode, 200)
  assert.equal(service.json().status, 'connected')
  assert.equal(service.json().sendingEnabled, false)
})

test('session endpoints fail closed when authentication is not configured', async (t) => {
  const app = await buildApp({
    config: sessionConfig({ SERVICE_API_TOKEN: '', ADMIN_API_TOKEN: '' }),
    logger: false
  })
  t.after(() => app.close())

  const response = await app.inject({
    method: 'GET',
    url: '/api/v1/session/status',
    headers: authorization(SERVICE_TOKEN)
  })

  assert.equal(response.statusCode, 503)
  assert.equal(response.json().code, 'AUTH_NOT_CONFIGURED')
})

test('QR code requires admin permission and disables caching', async (t) => {
  const provider = new MockProvider()
  provider.getQrCode = () => ({
    value: 'temporary-qr-value',
    expiresAt: '2026-10-10T15:00:00.000Z'
  })
  const app = await buildApp({
    config: sessionConfig(),
    logger: false,
    messagingProvider: provider
  })
  t.after(() => app.close())

  const forbidden = await app.inject({
    method: 'GET',
    url: '/api/v1/session/qr',
    headers: authorization(SERVICE_TOKEN)
  })
  const unauthorized = await app.inject({
    method: 'GET',
    url: '/api/v1/session/qr'
  })
  const response = await app.inject({
    method: 'GET',
    url: '/api/v1/session/qr',
    headers: authorization(ADMIN_TOKEN)
  })

  assert.equal(forbidden.statusCode, 403)
  assert.equal(unauthorized.statusCode, 401)
  assert.equal(response.statusCode, 200)
  assert.equal(response.json().qr, 'temporary-qr-value')
  assert.match(response.headers['cache-control'], /no-store/)
})

test('QR endpoint returns a typed 404 when no QR is active', async (t) => {
  const app = await buildApp({ config: sessionConfig(), logger: false })
  t.after(() => app.close())

  const response = await app.inject({
    method: 'GET',
    url: '/api/v1/session/qr',
    headers: authorization(ADMIN_TOKEN)
  })

  assert.equal(response.statusCode, 404)
  assert.equal(response.json().code, 'QR_NOT_AVAILABLE')
})

test('admin can request an idempotent session reconnect', async (t) => {
  const app = await buildApp({ config: sessionConfig(), logger: false })
  t.after(() => app.close())

  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/session/reconnect',
    headers: authorization(ADMIN_TOKEN)
  })

  assert.equal(response.statusCode, 202)
  assert.equal(response.json().status, 'connected')
})

test('reconnect delay grows exponentially and respects the cap', () => {
  assert.equal(computeBackoff(0, 1000, 30000), 1000)
  assert.equal(computeBackoff(3, 1000, 30000), 8000)
  assert.equal(computeBackoff(10, 1000, 30000), 30000)
})
