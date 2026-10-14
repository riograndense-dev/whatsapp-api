import assert from 'node:assert/strict'
import { test } from 'node:test'

import { loadConfig } from '../src/config.js'

test('configuration applies safe defaults', () => {
  const config = loadConfig({})

  assert.equal(config.nodeEnv, 'development')
  assert.equal(config.port, 3000)
  assert.equal(config.swaggerEnabled, true)
  assert.deepEqual(config.rateLimit, { max: 100, timeWindow: 60000 })
  assert.equal(config.messaging.provider, 'mock')
  assert.equal(config.messaging.realSendEnabled, false)
  assert.equal(config.messaging.complianceApproved, false)
})

test('configuration rejects invalid values at startup', () => {
  assert.throws(() => loadConfig({ PORT: 'invalid' }), /PORT must be an integer/)
  assert.throws(() => loadConfig({ SWAGGER_ENABLED: 'yes' }), /SWAGGER_ENABLED/)
  assert.throws(() => loadConfig({ NODE_ENV: 'staging' }), /NODE_ENV/)
  assert.throws(() => loadConfig({ MESSAGING_PROVIDER: 'unknown' }), /MESSAGING_PROVIDER/)
  assert.throws(() => loadConfig({
    SERVICE_API_TOKEN: 'same-token',
    ADMIN_API_TOKEN: 'same-token'
  }), /must be different/)
  assert.throws(() => loadConfig({ NODE_ENV: 'production' }), /Production requires/)
})

test('production accepts strong distinct authentication tokens', () => {
  const config = loadConfig({
    NODE_ENV: 'production',
    SERVICE_API_TOKEN: 'service-token-that-is-at-least-32-characters',
    ADMIN_API_TOKEN: 'admin-token-that-is-also-at-least-32-characters'
  })

  assert.equal(config.nodeEnv, 'production')
})
