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

  async sendText(_phone, _text) {
    throw new Error('sendText() must be implemented by the provider')
  }

  /** Encerra a sessão no WhatsApp e apaga as credenciais locais. */
  async logout() {
    throw new Error('logout() must be implemented by the provider')
  }

  async disconnect() {
    throw new Error('disconnect() must be implemented by the provider')
  }
}
