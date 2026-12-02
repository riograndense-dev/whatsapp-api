import assert from 'node:assert/strict'
import { test } from 'node:test'

import { loadConfig } from '../src/config.js'
import { MessagingProvider } from '../src/providers/messaging-provider.js'
import { SessionService } from '../src/services/session-service.js'

class FlakyProvider extends MessagingProvider {
  constructor() {
    super()
    this.attempts = 0
    this.status = 'disconnected'
  }

  async connect() {
    this.attempts += 1
    if (this.attempts === 1) {
      const error = new Error('temporary connection failure')
      error.code = 'TEMPORARY_FAILURE'
      throw error
    }

    this.status = 'connected'
    this.emit('status', this.getStatus())
  }

  getStatus() {
    return {
      provider: 'baileys',
      status: this.status,
      connectedAt: null,
      qrAvailable: false,
      lastErrorCode: null
    }
  }

  async disconnect() {
    this.status = 'disconnected'
  }
}

const quietLogger = {
  error() {},
  warn() {}
}

test('session service reconnects after a transient initial failure', async (t) => {
  const provider = new FlakyProvider()
  const config = loadConfig({
    NODE_ENV: 'test',
    MESSAGING_PROVIDER: 'mock',
    MESSAGING_AUTO_CONNECT: 'true',
    RECONNECT_BASE_DELAY_MS: '100',
    RECONNECT_MAX_DELAY_MS: '100',
    RECONNECT_MAX_ATTEMPTS: '2'
  })
  const service = new SessionService({ provider, config, logger: quietLogger })
  t.after(() => service.stop())

  await service.start()
  assert.equal(provider.attempts, 1)
  assert.equal(service.getStatus().reconnectAttempt, 1)

  await new Promise((resolve) => setTimeout(resolve, 160))

  assert.equal(provider.attempts, 2)
  assert.equal(service.getStatus().status, 'connected')
  assert.equal(service.getStatus().reconnectAttempt, 0)
})

test('session service starts a new pairing after logout', async (t) => {
  const provider = new FlakyProvider()
  provider.attempts = 1
  provider.logout = async function () {
    this.status = 'logged_out'
    this.emit('status', this.getStatus())
  }
  const config = loadConfig({
    NODE_ENV: 'test',
    MESSAGING_PROVIDER: 'mock',
    MESSAGING_AUTO_CONNECT: 'true',
    RECONNECT_BASE_DELAY_MS: '100',
    RECONNECT_MAX_DELAY_MS: '100'
  })
  const service = new SessionService({ provider, config, logger: quietLogger })
  t.after(() => service.stop())

  await service.start()
  const status = await service.logout()
  assert.equal(status.status, 'logged_out')
  assert.ok(status.nextReconnectAt)

  await new Promise((resolve) => setTimeout(resolve, 160))
  assert.equal(service.getStatus().status, 'connected')
})
