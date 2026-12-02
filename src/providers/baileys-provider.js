import { readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'

import { MessagingProvider } from './messaging-provider.js'
import { SessionFileLock } from './session-file-lock.js'

const LOCK_FILE_NAME = '.session.lock'
// The stored credentials are no longer accepted by WhatsApp (logged out on the
// phone, banned/forbidden, multi-device mismatch, bad session). They must be
// wiped so the next connection starts a fresh pairing and emits a new QR.
const SESSION_INVALIDATED_REASONS = new Set([401, 403, 411, 500])
// Another client took over this session: reconnecting would just fight it.
const TERMINAL_DISCONNECT_REASONS = new Set([440])
// WhatsApp rejects outdated web client versions with 405 before emitting a QR.
// The version bundled with Baileys goes stale, so the current one is fetched
// and cached for a while; on failure Baileys' bundled default is used.
const WA_VERSION_TTL_MS = 6 * 60 * 60 * 1000
let cachedWaVersion = null

async function resolveWaVersion(baileys, logger) {
  if (cachedWaVersion && Date.now() - cachedWaVersion.fetchedAt < WA_VERSION_TTL_MS) {
    return cachedWaVersion.version
  }

  const { version, isLatest, error } = await baileys.fetchLatestWaWebVersion({
    signal: AbortSignal.timeout(10000)
  })
  if (!isLatest) {
    logger.warn({ err: error?.message }, 'could not fetch the current WhatsApp Web version; using the bundled one')
    return cachedWaVersion?.version
  }

  cachedWaVersion = { version, fetchedAt: Date.now() }
  logger.info({ version: version.join('.') }, 'using current WhatsApp Web version')
  return version
}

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
    this.credentialsCleanup = null
  }

  async connect() {
    if (this.status === 'connected' || this.status === 'connecting' || this.status === 'awaiting_qr') {
      return this.getStatus()
    }

    // A previous invalidated session may still be wiping its credentials.
    if (this.credentialsCleanup) await this.credentialsCleanup

    await this.lock.acquire()
    this.#setStatus('connecting')

    try {
      const baileys = await import('@whiskeysockets/baileys')
      const { state, saveCreds } = await baileys.useMultiFileAuthState(this.sessionDirectory)
      const providerLogger = this.logger.child({ component: 'baileys' }, { level: 'silent' })
      const version = await resolveWaVersion(baileys, this.logger)
      const socket = baileys.default({
        ...(version && { version }),
        auth: state,
        logger: providerLogger,
        // Keep Baileys' rotation interval aligned with the expiry exposed by
        // the API so the frontend never receives an already invalid QR.
        qrTimeout: this.qrTtlMs,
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
      qrExpiresAt: this.qr?.expiresAt ?? null,
      lastErrorCode: this.lastErrorCode
    }
  }

  getQrCode() {
    this.#expireQrCode()
    return this.qr ? { ...this.qr } : null
  }

  async sendText(phone, text) {
    return this.#send(phone, { text })
  }

  async sendDocument(phone, { content, fileName, mimetype, caption }) {
    return this.#send(phone, {
      document: content,
      fileName,
      mimetype,
      ...(caption && { caption })
    })
  }

  getAccountPhone() {
    // Ex.: "5555999999999:12@s.whatsapp.net" -> "5555999999999"
    const id = this.socket?.user?.id
    return id ? id.split(/[:@]/)[0] : null
  }

  async #send(phone, content) {
    if (this.status !== 'connected' || !this.socket) {
      const error = new Error('Baileys provider is disconnected')
      error.code = 'PROVIDER_DISCONNECTED'
      throw error
    }

    const recipients = await this.socket.onWhatsApp(phone)
    const recipient = recipients?.find(({ exists }) => exists)
    if (!recipient?.jid) {
      const error = new Error('Recipient is not registered on WhatsApp')
      error.code = 'RECIPIENT_NOT_ON_WHATSAPP'
      throw error
    }

    const result = await this.socket.sendMessage(recipient.jid, content)
    if (!result?.key?.id) {
      const error = new Error('WhatsApp did not confirm the message submission')
      error.code = 'SEND_NOT_CONFIRMED'
      throw error
    }

    return {
      providerMessageId: result.key.id,
      sentAt: new Date().toISOString()
    }
  }

  async logout() {
    const socket = this.socket
    this.socket = null
    this.#detachSocketListeners()

    if (socket) {
      // Unlinks this device on WhatsApp. If the socket is not open, the remote
      // unlink is impossible, but local credentials are still wiped below.
      try {
        await socket.logout()
      } catch (error) {
        this.logger.warn({ code: error.code }, 'WhatsApp logout was not confirmed remotely')
      }
      try {
        socket.end(new Error('Session logout'))
      } catch (error) {
        this.logger.warn({ code: error.code }, 'messaging socket did not close cleanly')
      }
    }

    await this.#clearStoredCredentials()
    this.qr = null
    this.connectedAt = null
    this.lastErrorCode = null
    this.#setStatus('logged_out')
    await this.lock.release()
  }

  async #clearStoredCredentials() {
    const entries = await readdir(this.sessionDirectory).catch(() => [])
    await Promise.all(entries
      .filter((name) => name !== LOCK_FILE_NAME)
      .map((name) => rm(join(this.sessionDirectory, name), { recursive: true, force: true })))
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
      const now = Date.now()
      this.qr = {
        value: update.qr,
        issuedAt: new Date(now).toISOString(),
        expiresAt: new Date(now + this.qrTtlMs).toISOString()
      }
      // A fresh QR means the socket is healthy and waiting for the operator.
      // Do not expose a timeout from the previous connection attempt.
      this.lastErrorCode = null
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
      const sessionInvalidated = SESSION_INVALIDATED_REASONS.has(reason)
      const reconnectable = !TERMINAL_DISCONNECT_REASONS.has(reason)

      this.logger.warn({ reason, reconnectable, sessionInvalidated }, 'WhatsApp connection closed')

      this.lastErrorCode = reason
      this.connectedAt = null
      this.qr = null
      this.socket = null
      this.#detachSocketListeners()
      this.#setStatus(sessionInvalidated ? 'logged_out' : 'disconnected')

      if (!sessionInvalidated) {
        this.emit('disconnected', { reconnectable, reason })
        return
      }

      // Only signal the reconnect once the old credentials are gone, otherwise
      // the new socket would reuse them and be rejected again instead of
      // generating a QR code.
      const cleanup = this.#clearStoredCredentials()
        .catch((error) => {
          this.logger.error({ code: error.code }, 'failed to clear invalidated WhatsApp credentials')
        })
        .finally(() => {
          if (this.credentialsCleanup === cleanup) this.credentialsCleanup = null
          this.emit('disconnected', { reconnectable, reason, sessionInvalidated })
        })
      this.credentialsCleanup = cleanup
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
