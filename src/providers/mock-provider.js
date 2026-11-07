import { MessagingProvider } from './messaging-provider.js'

export class MockProvider extends MessagingProvider {
  constructor({ failPhones = [] } = {}) {
    super()
    this.status = 'disconnected'
    this.connectedAt = null
    this.failPhones = new Set(failPhones)
    this.sentMessages = []
  }

  async connect() {
    this.status = 'connected'
    this.connectedAt = new Date().toISOString()
    this.emit('status', this.getStatus())
    return this.getStatus()
  }

  getStatus() {
    return {
      provider: 'mock',
      status: this.status,
      connectedAt: this.connectedAt,
      qrAvailable: false,
      lastErrorCode: null
    }
  }

  async sendText(phone, text) {
    if (this.status !== 'connected') {
      const error = new Error('Mock provider is disconnected')
      error.code = 'PROVIDER_DISCONNECTED'
      throw error
    }
    if (this.failPhones.has(phone)) {
      const error = new Error('Configured mock failure')
      error.code = 'MOCK_SEND_FAILED'
      throw error
    }
    const confirmation = {
      providerMessageId: `mock-${this.sentMessages.length + 1}`,
      sentAt: new Date().toISOString()
    }
    this.sentMessages.push({ phone, text, ...confirmation })
    return confirmation
  }

  async logout() {
    this.status = 'logged_out'
    this.connectedAt = null
    this.emit('status', this.getStatus())
  }

  async disconnect() {
    this.status = 'disconnected'
    this.connectedAt = null
    this.emit('status', this.getStatus())
  }
}
