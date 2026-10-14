import { MessagingProvider } from './messaging-provider.js'

export class MockProvider extends MessagingProvider {
  constructor() {
    super()
    this.status = 'disconnected'
    this.connectedAt = null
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

  async sendText() {
    throw new Error('Message sending belongs to implementation stage 3')
  }

  async sendDocument() {
    throw new Error('Document sending belongs to implementation stage 3')
  }

  async disconnect() {
    this.status = 'disconnected'
    this.connectedAt = null
    this.emit('status', this.getStatus())
  }
}
