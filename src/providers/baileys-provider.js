import { MessagingProvider } from './messaging-provider.js'
import { SessionFileLock } from './session-file-lock.js'

const TERMINAL_DISCONNECT_REASONS = new Set([401, 403, 411, 440, 500])

function disconnectReason(error) {
  return error?.output?.statusCode ?? error?.statusCode ?? 'CONNECTION_CLOSED'
}

export class BaileysProvider extends MessagingProvider {
  constructor({ sessionDirectory, qrTtlMs, logger }) {
    super()
    this.sessionDirectory = sessionDirectory
    this.qrTtlMs = qrTtlMs
    this.logger = logger
    this.lock = new SessionFileLock(sessionDirectory)
    this.socket = null
    this.socketListeners = null
    this.status = 'disconnected'
    this.connectedAt = null
    this.qr = null
    this.lastErrorCode = null
  }

  async connect() {
    if (this.status === 'connected' || this.status === 'connecting' || this.status === 'awaiting_qr') {
      return this.getStatus()
    }

    await this.lock.acquire()
    this.#setStatus('connecting')

    try {
      const baileys = await import('@whiskeysockets/baileys')
      const { state, saveCreds } = await baileys.useMultiFileAuthState(this.sessionDirectory)
      const providerLogger = this.logger.child({ component: 'baileys' }, { level: 'silent' })
      const socket = baileys.default({
        auth: state,
        logger: providerLogger,
        markOnlineOnConnect: false,
        syncFullHistory: false,
        generateHighQualityLinkPreview: false
      })

      const connectionHandler = (update) => this.#handleConnectionUpdate(socket, update)
      socket.ev.on('creds.update', saveCreds)
      socket.ev.on('connection.update', connectionHandler)

      this.socket = socket
      this.socketListeners = { socket, saveCreds, connectionHandler }
      return this.getStatus()
    } catch (error) {
      this.lastErrorCode = error.code ?? 'CONNECT_FAILED'
      this.#setStatus('disconnected')
      await this.lock.release()
      this.emit('disconnected', { reconnectable: true, reason: this.lastErrorCode })
      throw error
    }
  }

  getStatus() {
    this.#expireQrCode()

    return {
      provider: 'baileys',
      status: this.status,
      connectedAt: this.connectedAt,
      qrAvailable: Boolean(this.qr),
      lastErrorCode: this.lastErrorCode
    }
  }

  getQrCode() {
    this.#expireQrCode()
    return this.qr ? { ...this.qr } : null
  }

  async sendText() {
    throw new Error('Message sending belongs to implementation stage 3')
  }

  async sendDocument() {
    throw new Error('Document sending belongs to implementation stage 3')
  }

  async disconnect() {
    const socket = this.socket
    this.socket = null
    this.#detachSocketListeners()

    if (socket) {
      try {
        socket.end(new Error('Provider shutdown'))
      } catch (error) {
        this.logger.warn({ code: error.code }, 'messaging socket did not close cleanly')
      }
    }

    this.qr = null
    this.connectedAt = null
    this.#setStatus('disconnected')
    await this.lock.release()
  }

  #handleConnectionUpdate(socket, update) {
    if (socket !== this.socket) return

    if (update.qr) {
      this.qr = {
        value: update.qr,
        expiresAt: new Date(Date.now() + this.qrTtlMs).toISOString()
      }
      this.#setStatus('awaiting_qr')
    }

    if (update.connection === 'open') {
      this.qr = null
      this.connectedAt = new Date().toISOString()
      this.lastErrorCode = null
      this.#setStatus('connected')
      return
    }

    if (update.connection === 'close') {
      const reason = disconnectReason(update.lastDisconnect?.error)
      const reconnectable = !TERMINAL_DISCONNECT_REASONS.has(reason)

      this.lastErrorCode = reason
      this.connectedAt = null
      this.qr = null
      this.socket = null
      this.#detachSocketListeners()
      this.#setStatus(reason === 401 ? 'logged_out' : 'disconnected')
      this.emit('disconnected', { reconnectable, reason })
    }
  }

  #detachSocketListeners() {
    if (!this.socketListeners) return
    const { socket, saveCreds, connectionHandler } = this.socketListeners
    socket.ev.off('creds.update', saveCreds)
    socket.ev.off('connection.update', connectionHandler)
    this.socketListeners = null
  }

  #setStatus(status) {
    this.status = status
    this.emit('status', this.getStatus())
  }

  #expireQrCode() {
    if (this.qr && Date.parse(this.qr.expiresAt) <= Date.now()) {
      this.qr = null
    }
  }
}
