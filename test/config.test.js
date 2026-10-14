import assert from 'node:assert/strict'
import { test } from 'node:test'

import { loadConfig } from '../src/config.js'

test('configuration applies safe development defaults', () => {
  const config = loadConfig({})

  assert.equal(config.nodeEnv, 'development')
  assert.equal(config.port, 3000)
  assert.equal(config.publicBaseUrl, 'http://localhost:3000')
  assert.equal(config.messaging.provider, 'mock')
  assert.equal(config.messaging.qrTtlMs, 20000)
  assert.equal(config.auth.foreignSecretKey, null)
  assert.equal(config.companyTimeZone, 'America/Sao_Paulo')
  assert.equal(config.maxClientsPerRequest, 100)
})

test('configuration rejects invalid values', () => {
  assert.throws(() => loadConfig({ PORT: 'invalid' }), /PORT must be an integer/)
  assert.throws(() => loadConfig({ SWAGGER_ENABLED: 'yes' }), /SWAGGER_ENABLED/)
  assert.throws(() => loadConfig({ NODE_ENV: 'staging' }), /NODE_ENV/)
  assert.throws(() => loadConfig({ MESSAGING_PROVIDER: 'unknown' }), /MESSAGING_PROVIDER/)
  assert.throws(() => loadConfig({ COMPANY_TIMEZONE: 'invalid/time-zone' }), /COMPANY_TIMEZONE/)
  assert.throws(() => loadConfig({ MAX_CLIENTS_PER_REQUEST: '0' }), /MAX_CLIENTS_PER_REQUEST/)
  assert.throws(() => loadConfig({ PUBLIC_BASE_URL: 'not-a-url' }), /PUBLIC_BASE_URL/)
  assert.throws(() => loadConfig({ QR_TTL_MS: '60001' }), /QR_TTL_MS/)
  assert.throws(() => loadConfig({ NODE_ENV: 'production' }), /FOREGIN_SECRET_KEY/)
})

test('production accepts a sufficiently strong foreign JWT secret', () => {
  const config = loadConfig({
    NODE_ENV: 'production',
    FOREGIN_SECRET_KEY: 'a-random-secret-with-at-least-32-characters',
    PUBLIC_BASE_URL: 'https://messages.example.com/'
  })

  assert.equal(config.auth.foreignSecretKey, 'a-random-secret-with-at-least-32-characters')
  assert.equal(config.publicBaseUrl, 'https://messages.example.com')
})
