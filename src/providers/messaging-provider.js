import { EventEmitter } from 'node:events'

export class MessagingProvider extends EventEmitter {
  async connect() {
    throw new Error('connect() must be implemented by the provider')
  }

  getStatus() {
    throw new Error('getStatus() must be implemented by the provider')
  }

  getQrCode() {
    return null
  }

  async sendText() {
    throw new Error('sendText() must be implemented by the provider')
  }

  async sendDocument() {
    throw new Error('sendDocument() must be implemented by the provider')
  }

  async disconnect() {
    throw new Error('disconnect() must be implemented by the provider')
  }
}
