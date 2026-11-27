import assert from 'node:assert/strict'
import { test } from 'node:test'

import { MessagingProvider } from '../src/providers/messaging-provider.js'
import { BaileysProvider } from '../src/providers/baileys-provider.js'

test('messaging provider contract supports text and documents', () => {
  assert.equal(typeof MessagingProvider.prototype.sendText, 'function')
  assert.equal(typeof MessagingProvider.prototype.sendDocument, 'function')
  assert.equal(new MessagingProvider().getAccountPhone(), null)
})

test('Baileys provider sends a PDF document to the WhatsApp JID', async () => {
  const calls = []
  const provider = new BaileysProvider({
    sessionDirectory: '.data/test-unused',
    qrTtlMs: 60000,
    logger: { warn() {}, child() { return this } }
  })
  provider.status = 'connected'
  provider.socket = {
    user: { id: '5555911111111:7@s.whatsapp.net' },
    async onWhatsApp(phone) {
      return [{ jid: `${phone}@s.whatsapp.net`, exists: true }]
    },
    async sendMessage(jid, content) {
      calls.push({ jid, content })
      return { key: { id: 'provider-doc-1' } }
    }
  }
  const content = Buffer.from('%PDF-1.4 test')

  const confirmation = await provider.sendDocument('5555999999999', {
    content,
    fileName: 'relatorio.pdf',
    mimetype: 'application/pdf',
    caption: 'Relatório mensal'
  })

  assert.deepEqual(calls, [{
    jid: '5555999999999@s.whatsapp.net',
    content: {
      document: content,
      fileName: 'relatorio.pdf',
      mimetype: 'application/pdf',
      caption: 'Relatório mensal'
    }
  }])
  assert.equal(confirmation.providerMessageId, 'provider-doc-1')
  assert.equal(provider.getAccountPhone(), '5555911111111')
})

test('Baileys provider sends text to the normalized WhatsApp JID', async () => {
  const calls = []
  const provider = new BaileysProvider({
    sessionDirectory: '.data/test-unused',
    qrTtlMs: 60000,
    logger: { warn() {}, child() { return this } }
  })
  provider.status = 'connected'
  provider.socket = {
    async onWhatsApp(phone) {
      return [{ jid: `${phone}@s.whatsapp.net`, exists: true }]
    },
    async sendMessage(jid, content) {
      calls.push({ jid, content })
      return { key: { id: 'provider-message-1' } }
    }
  }

  const confirmation = await provider.sendText('5555999999999', 'Mensagem de teste')

  assert.deepEqual(calls, [{
    jid: '5555999999999@s.whatsapp.net',
    content: { text: 'Mensagem de teste' }
  }])
  assert.equal(confirmation.providerMessageId, 'provider-message-1')
  assert.match(confirmation.sentAt, /^\d{4}-\d{2}-\d{2}T/)
})

test('Baileys provider rejects a phone that is not registered on WhatsApp', async () => {
  const provider = new BaileysProvider({
    sessionDirectory: '.data/test-unused',
    qrTtlMs: 20000,
    logger: { warn() {}, child() { return this } }
  })
  provider.status = 'connected'
  provider.socket = {
    async onWhatsApp() {
      return [{ jid: '5555999999999@s.whatsapp.net', exists: false }]
    }
  }

  await assert.rejects(
    provider.sendText('5555999999999', 'Mensagem de teste'),
    { code: 'RECIPIENT_NOT_ON_WHATSAPP' }
  )
})

test('Baileys provider requires a provider message id as send confirmation', async () => {
  const provider = new BaileysProvider({
    sessionDirectory: '.data/test-unused',
    qrTtlMs: 20000,
    logger: { warn() {}, child() { return this } }
  })
  provider.status = 'connected'
  provider.socket = {
    async onWhatsApp(phone) {
      return [{ jid: `${phone}@s.whatsapp.net`, exists: true }]
    },
    async sendMessage() {
      return { key: {} }
    }
  }

  await assert.rejects(
    provider.sendText('5555999999999', 'Mensagem de teste'),
    { code: 'SEND_NOT_CONFIRMED' }
  )
})

test('Baileys provider does not expose an expired QR code', () => {
  const provider = new BaileysProvider({
    sessionDirectory: '.data/test-unused',
    qrTtlMs: 60000,
    logger: { warn() {}, child() { return this } }
  })
  provider.qr = {
    value: 'expired-value',
    expiresAt: new Date(Date.now() - 1000).toISOString()
  }

  assert.equal(provider.getQrCode(), null)
  assert.equal(provider.getStatus().qrAvailable, false)
})
