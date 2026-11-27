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

  /**
   * Envia um documento (ex.: PDF) com legenda opcional.
   * document: { content: Buffer, fileName: string, mimetype: string, caption?: string }
   */
  async sendDocument(_phone, _document) {
    throw new Error('sendDocument() must be implemented by the provider')
  }

  /** Número (somente dígitos) da conta vinculada, ou null se desconhecido. */
  getAccountPhone() {
    return null
  }

  /** Encerra a sessão no WhatsApp e apaga as credenciais locais. */
  async logout() {
    throw new Error('logout() must be implemented by the provider')
  }

  async disconnect() {
    throw new Error('disconnect() must be implemented by the provider')
  }
}
