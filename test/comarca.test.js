import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { test } from 'node:test'

import { buildApp } from '../src/app.js'
import { loadConfig } from '../src/config.js'
import { MockProvider } from '../src/providers/mock-provider.js'
import { decodePdf } from '../src/services/report-service.js'

const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n')
const PDF_BASE64 = PDF.toString('base64')

function config(overrides = {}) {
  return loadConfig({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    SWAGGER_ENABLED: 'true',
    MESSAGING_PROVIDER: 'mock',
    ...overrides
  })
}

async function testApp({ provider, comarcaProvider, config: overrides } = {}) {
  return buildApp({
    config: config(overrides),
    logger: false,
    messagingProvider: provider,
    comarcaProvider
  })
}

function sendReports(app, relatorios) {
  return app.inject({
    method: 'POST',
    url: '/api/v1/comarca/reports/send',
    payload: { relatorios }
  })
}

test('sends each PDF to its own recipient through the COMARCA session only', async (t) => {
  const financial = new MockProvider({ accountPhone: '5555900000001' })
  const comarca = new MockProvider({ accountPhone: '5555900000002' })
  const app = await testApp({ provider: financial, comarcaProvider: comarca })
  t.after(() => app.close())

  const response = await sendReports(app, [
    {
      celular: '+55 (55) 99999-9999',
      nomeArquivo: 'relatorio-outubro.pdf',
      legenda: 'Relatório de outubro',
      pdfBase64: PDF_BASE64
    },
    {
      celular: '5555988888888',
      pdfBase64: `data:application/pdf;base64,${PDF_BASE64}`
    }
  ])

  assert.equal(response.statusCode, 200)
  assert.equal(response.json().sent, 2)
  assert.deepEqual(response.json().results.map(({ celular, nomeArquivo, tamanhoBytes }) => (
    { celular, nomeArquivo, tamanhoBytes }
  )), [
    { celular: '5555999999999', nomeArquivo: 'relatorio-outubro.pdf', tamanhoBytes: PDF.length },
    { celular: '5555988888888', nomeArquivo: 'relatorio-2.pdf', tamanhoBytes: PDF.length }
  ])

  assert.equal(financial.sentMessages.length, 0)
  assert.equal(financial.sentDocuments.length, 0)
  assert.equal(comarca.sentDocuments.length, 2)
  const [first, second] = comarca.sentDocuments
  assert.equal(first.phone, '5555999999999')
  assert.equal(first.mimetype, 'application/pdf')
  assert.equal(first.caption, 'Relatório de outubro')
  assert.ok(first.content.equals(PDF))
  assert.equal(second.caption, undefined)
})

test('reports partial failures with 207', async (t) => {
  const comarca = new MockProvider({ failPhones: ['5555988888888'] })
  const app = await testApp({ comarcaProvider: comarca })
  t.after(() => app.close())

  const response = await sendReports(app, [
    { celular: '5555999999999', pdfBase64: PDF_BASE64 },
    { celular: '5555988888888', pdfBase64: PDF_BASE64 }
  ])

  assert.equal(response.statusCode, 207)
  assert.equal(response.json().failed, 1)
  assert.equal(response.json().results[1].errorCode, 'MOCK_SEND_FAILED')
})

test('validates the whole batch before sending anything', async (t) => {
  const comarca = new MockProvider()
  const app = await testApp({ comarcaProvider: comarca })
  t.after(() => app.close())

  const notPdf = await sendReports(app, [
    { celular: '5555999999999', pdfBase64: PDF_BASE64 },
    { celular: '5555988888888', pdfBase64: Buffer.from('not a pdf').toString('base64') }
  ])
  assert.equal(notPdf.statusCode, 422)
  assert.equal(notPdf.json().code, 'INVALID_PDF')
  assert.deepEqual(notPdf.json().details, [{ field: 'relatorios[1].pdfBase64' }])

  const badPhone = await sendReports(app, [{ celular: '1234567890', pdfBase64: PDF_BASE64 }])
  assert.equal(badPhone.statusCode, 422)
  assert.equal(badPhone.json().code, 'INVALID_PHONE')

  const badName = await sendReports(app, [{
    celular: '5555999999999', nomeArquivo: '../segredo.pdf', pdfBase64: PDF_BASE64
  }])
  assert.equal(badName.statusCode, 400)

  assert.equal(comarca.sentDocuments.length, 0)
})

test('rejects PDFs above the configured size', async (t) => {
  const app = await testApp({ config: { COMARCA_MAX_PDF_BYTES: '1024' } })
  t.after(() => app.close())

  const big = Buffer.concat([PDF, Buffer.alloc(1024)]).toString('base64')
  const response = await sendReports(app, [{ celular: '5555999999999', pdfBase64: big }])

  assert.equal(response.statusCode, 413)
  assert.equal(response.json().code, 'PDF_TOO_LARGE')
})

test('accepts request bodies larger than the default 1 MiB limit', async (t) => {
  const comarca = new MockProvider()
  const app = await testApp({ comarcaProvider: comarca })
  t.after(() => app.close())

  const twoMiB = Buffer.concat([PDF, Buffer.alloc(2 * 1024 * 1024)]).toString('base64')
  const response = await sendReports(app, [{ celular: '5555999999999', pdfBase64: twoMiB }])

  assert.equal(response.statusCode, 200)
})

test('refuses to send when COMARCA is linked to the financial number', async (t) => {
  const comarca = new MockProvider({ accountPhone: '5555900000001' })
  const app = await testApp({
    provider: new MockProvider({ accountPhone: '5555900000001' }),
    comarcaProvider: comarca
  })
  t.after(() => app.close())

  const response = await sendReports(app, [{ celular: '5555999999999', pdfBase64: PDF_BASE64 }])

  assert.equal(response.statusCode, 409)
  assert.equal(response.json().code, 'SENDER_CONFLICT')
  assert.equal(comarca.sentDocuments.length, 0)
})

test('COMARCA session is independent from the financial session', async (t) => {
  const app = await testApp()
  t.after(() => app.close())

  const logout = await app.inject({ method: 'POST', url: '/api/v1/comarca/session/logout' })
  assert.equal(logout.statusCode, 200)
  assert.equal(logout.json().status, 'logged_out')

  const financial = await app.inject({ method: 'GET', url: '/api/v1/session/status' })
  assert.equal(financial.json().sendingEnabled, true)

  const blocked = await sendReports(app, [{ celular: '5555999999999', pdfBase64: PDF_BASE64 }])
  assert.equal(blocked.statusCode, 503)

  const reconnect = await app.inject({ method: 'POST', url: '/api/v1/comarca/session/reconnect' })
  assert.equal(reconnect.statusCode, 202)
  assert.equal(reconnect.json().sendingEnabled, true)
})

test('COMARCA QR uses its own public image address', async (t) => {
  const comarca = new MockProvider()
  comarca.getQrCode = () => ({ value: 'comarca-qr', expiresAt: '2026-10-14T15:00:00.000Z' })
  const app = await testApp({ comarcaProvider: comarca })
  t.after(() => app.close())

  const response = await app.inject({ method: 'GET', url: '/api/v1/comarca/session/qr' })

  assert.equal(response.statusCode, 200)
  assert.equal(response.json().qr, 'comarca-qr')
  assert.equal(response.json().imageUrl, 'http://localhost:3000/api/v1/comarca/session/qr/image')
})

test('configuration requires a separate credentials directory for COMARCA', () => {
  assert.equal(config().comarca.sessionDirectory, resolve('.data/baileys-auth-comarca'))
  assert.throws(() => config({
    BAILEYS_AUTH_DIRECTORY: '.data/same',
    COMARCA_BAILEYS_AUTH_DIRECTORY: './.data/same'
  }), /COMARCA_BAILEYS_AUTH_DIRECTORY/)
})

test('decodePdf rejects malformed base64 and non-PDF content', () => {
  assert.equal(decodePdf('@@@@', 1024).error, 'INVALID_PDF')
  assert.equal(decodePdf(Buffer.from('hello').toString('base64'), 1024).error, 'INVALID_PDF')
  assert.ok(decodePdf(PDF_BASE64.replace(/(.{20})/g, '$1\n'), 1024).content.equals(PDF))
})
