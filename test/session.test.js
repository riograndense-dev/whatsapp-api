import assert from 'node:assert/strict'
import { test } from 'node:test'

import { buildApp } from '../src/app.js'
import { loadConfig } from '../src/config.js'
import { MockProvider } from '../src/providers/mock-provider.js'
import { computeBackoff } from '../src/services/session-service.js'

function sessionConfig(overrides = {}) {
  return loadConfig({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    SWAGGER_ENABLED: 'true',
    MESSAGING_PROVIDER: 'mock',
    ...overrides
  })
}

test('session status is public', async (t) => {
  const app = await buildApp({ config: sessionConfig(), logger: false })
  t.after(() => app.close())

  const response = await app.inject({
    method: 'GET',
    url: '/api/v1/session/status',
    headers: { authorization: 'Bearer invalid-token' }
  })

  assert.equal(response.statusCode, 200)
  assert.equal(response.json().status, 'connected')
  assert.equal(response.json().qrExpiresAt, null)
  assert.equal(response.json().sendingEnabled, true)
})

test('public QR endpoint disables caching', async (t) => {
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

  const response = await app.inject({
    method: 'GET',
    url: '/api/v1/session/qr'
  })

  assert.equal(response.statusCode, 200)
  assert.equal(response.json().qr, 'temporary-qr-value')
  assert.match(response.json().qrDataUrl, /^data:image\/png;base64,/)
  assert.equal(response.json().imageUrl, 'http://localhost:3000/api/v1/session/qr/image')
  assert.match(response.headers['cache-control'], /no-store/)
  assert.equal(response.headers.expires, '0')
})

test('QR image address serves a public non-cacheable PNG', async (t) => {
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

  const response = await app.inject({
    method: 'GET',
    url: '/api/v1/session/qr/image'
  })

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
    url: '/api/v1/session/qr'
  })

  assert.equal(response.statusCode, 404)
  assert.equal(response.json().code, 'QR_NOT_AVAILABLE')
})

test('session reconnect endpoint is public', async (t) => {
  const app = await buildApp({ config: sessionConfig(), logger: false })
  t.after(() => app.close())

  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/session/reconnect'
  })

  assert.equal(response.statusCode, 202)
  assert.equal(response.json().status, 'connected')
})

test('session logout endpoint disables sending until reconnect', async (t) => {
  const app = await buildApp({
    config: loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'silent', MESSAGING_PROVIDER: 'mock' }),
    logger: false
  })
  t.after(() => app.close())

  const response = await app.inject({ method: 'POST', url: '/api/v1/session/logout' })
  assert.equal(response.statusCode, 200)
  assert.equal(response.json().status, 'logged_out')
  assert.equal(response.json().sendingEnabled, false)

  const reconnect = await app.inject({ method: 'POST', url: '/api/v1/session/reconnect' })
  assert.equal(reconnect.json().sendingEnabled, true)
})

test('reconnect delay grows exponentially and respects the cap', () => {
  assert.equal(computeBackoff(0, 1000, 30000), 1000)
  assert.equal(computeBackoff(3, 1000, 30000), 8000)
  assert.equal(computeBackoff(10, 1000, 30000), 30000)
})
