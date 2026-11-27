import { MessagingProvider } from './messaging-provider.js'

export class MockProvider extends MessagingProvider {
  constructor({ failPhones = [], accountPhone = null } = {}) {
    super()
    this.accountPhone = accountPhone
    this.sentDocuments = []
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
    const confirmation = this.#confirm(phone, this.sentMessages.length)
    this.sentMessages.push({ phone, text, ...confirmation })
    return confirmation
  }

  async sendDocument(phone, document) {
    const confirmation = this.#confirm(phone, this.sentDocuments.length, 'mock-doc')
    this.sentDocuments.push({ phone, ...document, ...confirmation })
    return confirmation
  }

  getAccountPhone() {
    return this.status === 'connected' ? this.accountPhone : null
  }

  #confirm(phone, count, prefix = 'mock') {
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
    return {
      providerMessageId: `${prefix}-${count + 1}`,
      sentAt: new Date().toISOString()
    }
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
