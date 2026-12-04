import { AppError } from '../utils/app-error.js'
import QRCode from 'qrcode'

export function computeBackoff(attempt, baseDelayMs, maxDelayMs) {
  return Math.min(baseDelayMs * (2 ** attempt), maxDelayMs)
}

export class SessionService {
  constructor({ provider, config, logger }) {
    this.provider = provider
    this.config = config
    this.logger = logger
    this.started = false
    this.stopping = false
    this.reconnectAttempt = 0
    this.reconnectTimer = null
    this.nextReconnectAt = null
    this.onDisconnected = (event) => this.#handleDisconnected(event)
    this.onStatus = (status) => this.#handleStatus(status)
  }

  async start() {
    if (this.started) return
    this.started = true
    this.stopping = false
    this.provider.on('disconnected', this.onDisconnected)
    this.provider.on('status', this.onStatus)

    if (!this.config.messaging.autoConnect) return

    try {
      await this.provider.connect()
    } catch (error) {
      this.logger.error({ code: error.code }, 'initial messaging provider connection failed')
      this.#scheduleReconnect()
    }
  }

  getStatus() {
    const providerStatus = this.provider.getStatus()

    return {
      ...providerStatus,
      qrExpiresAt: providerStatus.qrExpiresAt ?? null,
      reconnectAttempt: this.reconnectAttempt,
      nextReconnectAt: this.nextReconnectAt,
      sendingEnabled: providerStatus.status === 'connected'
    }
  }

  async getQrCode(imageUrl) {
    const qr = this.#getActiveQr()

    const qrDataUrl = await QRCode.toDataURL(qr.value, {
      errorCorrectionLevel: 'L',
      margin: 4,
      width: 512
    })

    return { qr: qr.value, qrDataUrl, imageUrl, expiresAt: qr.expiresAt }
  }

  async getQrImage() {
    const qr = this.#getActiveQr()
    const image = await QRCode.toBuffer(qr.value, {
      type: 'png',
      errorCorrectionLevel: 'L',
      margin: 4,
      width: 512
    })
    return { image, expiresAt: qr.expiresAt }
  }

  async reconnect() {
    this.#clearReconnectTimer()
    this.reconnectAttempt = 0

    try {
      await this.provider.disconnect()
      await this.provider.connect()
      return this.getStatus()
    } catch (error) {
      this.#scheduleReconnect()
      throw new AppError(503, 'PROVIDER_UNAVAILABLE', 'Messaging provider reconnect failed', {
        cause: error
      })
    }
  }

  async logout() {
    this.#clearReconnectTimer()
    this.reconnectAttempt = 0

    try {
      await this.provider.logout()
    } catch (error) {
      throw new AppError(503, 'PROVIDER_UNAVAILABLE', 'Messaging provider logout failed', {
        cause: error
      })
    }

    // Start a fresh pairing so a new QR code becomes available without a
    // manual reconnect. The response still reports the logged out state.
    if (this.config.messaging.autoConnect) this.#scheduleReconnect()
    return this.getStatus()
  }

  canProcessMessages() {
    return this.getStatus().sendingEnabled
  }

  async stop() {
    if (!this.started) return
    this.stopping = true
    this.#clearReconnectTimer()
    this.provider.off('disconnected', this.onDisconnected)
    this.provider.off('status', this.onStatus)
    await this.provider.disconnect()
    this.started = false
  }

  #handleStatus(status) {
    if (status.status === 'connected') {
      this.reconnectAttempt = 0
      this.#clearReconnectTimer()
    } else if (status.status === 'awaiting_qr') {
      // The socket is healthy and waiting for the operator. Reset the attempt
      // counter so an unscanned QR that times out keeps being regenerated
      // instead of exhausting the reconnect budget.
      this.reconnectAttempt = 0
      this.#clearReconnectTimer()
    }
  }

  #handleDisconnected({ reconnectable }) {
    if (!this.stopping && reconnectable && this.config.messaging.autoConnect) {
      this.#scheduleReconnect()
    }
  }

  #scheduleReconnect() {
    const { maxAttempts, baseDelayMs, maxDelayMs } = this.config.messaging.reconnect
    if (this.stopping || this.reconnectTimer || maxAttempts === 0) return

    // After the backoff attempts are used up keep retrying at the maximum
    // delay: giving up would leave sends failing with 503 until a manual
    // reconnect, e.g. after a network outage longer than a few minutes.
    const delay = this.reconnectAttempt < maxAttempts
      ? computeBackoff(this.reconnectAttempt, baseDelayMs, maxDelayMs)
      : maxDelayMs
    this.reconnectAttempt += 1
    this.nextReconnectAt = new Date(Date.now() + delay).toISOString()
    this.logger.warn({ attempt: this.reconnectAttempt, delay }, 'messaging provider reconnect scheduled')

    this.reconnectTimer = setTimeout(async () => {
      this.reconnectTimer = null
      this.nextReconnectAt = null

      try {
        await this.provider.connect()
      } catch (error) {
        this.logger.error({ code: error.code }, 'messaging provider reconnect failed')
        this.#scheduleReconnect()
      }
    }, delay)
    this.reconnectTimer.unref()
  }

  #clearReconnectTimer() {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    this.reconnectTimer = null
    this.nextReconnectAt = null
  }

  #getActiveQr() {
    const qr = this.provider.getQrCode()
    if (!qr) {
      throw new AppError(404, 'QR_NOT_AVAILABLE', 'No active QR code is available')
    }
    return qr
  }
}
