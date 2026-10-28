import assert from 'node:assert/strict'
import { test } from 'node:test'

import { buildApp } from '../src/app.js'
import { loadConfig } from '../src/config.js'

function testConfig(overrides = {}) {
  return loadConfig({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    SWAGGER_ENABLED: 'true',
    RATE_LIMIT_MAX: '100',
    RATE_LIMIT_WINDOW_MS: '60000',
    ...overrides
  })
}

test('GET /health reports a live process', async (t) => {
  const app = await buildApp({ config: testConfig(), logger: false })
  t.after(() => app.close())

  const response = await app.inject({ method: 'GET', url: '/health' })
  const body = response.json()

  assert.equal(response.statusCode, 200)
  assert.equal(body.status, 'ok')
  assert.equal(body.service, 'whatsapp-financial-api')
  assert.match(body.timestamp, /^\d{4}-\d{2}-\d{2}T/)
  assert.equal(typeof body.uptimeSeconds, 'number')
})

test('GET /ready reports ready when all checks pass', async (t) => {
  const app = await buildApp({ config: testConfig(), logger: false })
  t.after(() => app.close())
  app.readinessChecks.set('postgres', async () => true)
  app.readinessChecks.set('redis', async () => true)

  const response = await app.inject({ method: 'GET', url: '/ready' })

  assert.equal(response.statusCode, 200)
  assert.deepEqual(response.json().checks, {
    messaging: 'up',
    postgres: 'up',
    redis: 'up'
  })
})

test('GET /ready reports not ready when a dependency fails', async (t) => {
  const app = await buildApp({ config: testConfig(), logger: false })
  t.after(() => app.close())
  app.readinessChecks.set('redis', async () => {
    throw new Error('connection refused')
  })

  const response = await app.inject({ method: 'GET', url: '/ready' })

  assert.equal(response.statusCode, 503)
  assert.equal(response.json().status, 'not_ready')
  assert.equal(response.json().checks.redis, 'down')
})

test('unknown routes use the common error envelope', async (t) => {
  const app = await buildApp({ config: testConfig(), logger: false })
  t.after(() => app.close())

  const response = await app.inject({ method: 'GET', url: '/does-not-exist' })
  const body = response.json()

  assert.equal(response.statusCode, 404)
  assert.equal(body.code, 'ROUTE_NOT_FOUND')
  assert.equal(typeof body.requestId, 'string')
})

test('Swagger exposes the system contracts', async (t) => {
  const app = await buildApp({ config: testConfig(), logger: false })
  t.after(() => app.close())
  await app.ready()

  const document = app.swagger()

  assert.ok(document.paths['/health'])
  assert.ok(document.paths['/ready'])
})

test('global rate limit rejects excess requests', async (t) => {
  const app = await buildApp({
    config: testConfig({ RATE_LIMIT_MAX: '1' }),
    logger: false
  })
  t.after(() => app.close())

  const first = await app.inject({ method: 'GET', url: '/health' })
  const second = await app.inject({ method: 'GET', url: '/health' })

  assert.equal(first.statusCode, 200)
  assert.equal(second.statusCode, 429)
  assert.equal(second.json().code, 'RATE_LIMITED')
})
