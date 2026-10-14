import assert from 'node:assert/strict'
import { test } from 'node:test'

import { buildApp } from '../src/app.js'
import { loadConfig } from '../src/config.js'
import { MockProvider } from '../src/providers/mock-provider.js'

const JWT_SECRET = 'message-test-secret-with-at-least-32-characters'

function config(overrides = {}) {
  return loadConfig({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    SWAGGER_ENABLED: 'true',
    FOREGIN_SECRET_KEY: JWT_SECRET,
    MESSAGING_PROVIDER: 'mock',
    ...overrides
  })
}

async function testApp(options = {}) {
  return buildApp({
    config: config(options.config),
    logger: false,
    messagingProvider: options.provider,
    clock: () => new Date('2026-10-14T15:00:00.000Z')
  })
}

function authorization(app, signOptions = {}) {
  const token = app.jwt.sign({ sub: 'foreign-api' }, { expiresIn: '1h', ...signOptions })
  return { authorization: `Bearer ${token}` }
}

function payload() {
  return {
    clientes: [
      {
        nome: 'Ana',
        celular: '+55 (55) 99999-9999',
        faturas: [
          { dataVencimento: '2026-09-15', valor: 350.50 },
          { dataVencimento: '2026-09-30', valor: 210 }
        ]
      },
      {
        nome: 'Bruno',
        celular: '5555988888888',
        faturas: [{ dataVencimento: '2026-10-20', valor: 125 }]
      },
      {
        nome: 'Carla',
        celular: '5555977777777',
        faturas: [
          { dataVencimento: '2026-10-01', valor: 90 },
          { dataVencimento: '2026-11-10', valor: 110.75 }
        ]
      }
    ]
  }
}

test('sends one correctly formatted text per client for all three conditions', async (t) => {
  const provider = new MockProvider()
  const app = await testApp({ provider })
  t.after(() => app.close())

  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/messages/send',
    headers: authorization(app),
    payload: payload()
  })

  assert.equal(response.statusCode, 200)
  assert.equal(response.json().requested, 3)
  assert.equal(response.json().sent, 3)
  assert.equal(response.json().failed, 0)
  assert.deepEqual(
    response.json().results.map(({ tipoMensagem }) => tipoMensagem),
    ['overdue', 'upcoming', 'mixed']
  )
  assert.equal(provider.sentMessages.length, 3)

  assert.equal(provider.sentMessages[0].text, [
    'Olá, Ana! Aqui é do setor financeiro da Distribuidora Riograndense LTDA.',
    'Identificamos as seguintes parcelas pendentes:',
    '- Vencimento: 15/09/2026 — R$ 350,50',
    '- Vencimento: 30/09/2026 — R$ 210,00',
    'Total pendente: R$ 560,50',
    'Caso já tenha realizado o pagamento, desconsidere esta mensagem. Para esclarecimentos, entre em contato com nosso setor financeiro.'
  ].join('\n'))

  assert.match(provider.sentMessages[1].text, /Vencimento: 20\/10\/2026 Valor: R\$ 125,00/)
  assert.match(provider.sentMessages[1].text, /Agradecemos pela confiança e parceria!$/)
  assert.match(provider.sentMessages[2].text, /parcelas pendentes/)
  assert.match(provider.sentMessages[2].text, /Também gostaríamos de lembrar/)
  assert.match(provider.sentMessages[2].text, /Total pendente: R\$ 90,00/)
})

test('returns 207 and individual confirmations when only some sends fail', async (t) => {
  const provider = new MockProvider({ failPhones: ['5555988888888'] })
  const app = await testApp({ provider })
  t.after(() => app.close())

  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/messages/send',
    headers: authorization(app),
    payload: payload()
  })

  assert.equal(response.statusCode, 207)
  assert.equal(response.json().sent, 2)
  assert.equal(response.json().failed, 1)
  assert.equal(response.json().results[1].status, 'failed')
  assert.equal(response.json().results[1].errorCode, 'MOCK_SEND_FAILED')
})

test('validates the entire batch before sending any message', async (t) => {
  const provider = new MockProvider()
  const app = await testApp({ provider })
  t.after(() => app.close())
  const body = payload()
  body.clientes[2].celular = '99999-9999'

  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/messages/send',
    headers: authorization(app),
    payload: body
  })

  assert.equal(response.statusCode, 422)
  assert.equal(response.json().code, 'INVALID_PHONE')
  assert.equal(provider.sentMessages.length, 0)
})

test('rejects absent, expired, wrong-key and non-HS256 JWTs', async (t) => {
  const app = await testApp()
  const wrongSecretApp = await testApp({
    config: { FOREGIN_SECRET_KEY: 'another-secret-with-at-least-32-characters' }
  })
  t.after(() => app.close())
  t.after(() => wrongSecretApp.close())
  const wrongKey = authorization(wrongSecretApp)
  const expired = {
    authorization: `Bearer ${app.jwt.sign({ sub: 'foreign-api', exp: 1 })}`
  }
  const hs384 = authorization(app, { algorithm: 'HS384' })

  const missing = await app.inject({
    method: 'POST', url: '/api/v1/messages/send', payload: payload()
  })
  const wrongSignature = await app.inject({
    method: 'POST',
    url: '/api/v1/messages/send',
    headers: wrongKey,
    payload: payload()
  })
  const expiredResponse = await app.inject({
    method: 'POST',
    url: '/api/v1/messages/send',
    headers: expired,
    payload: payload()
  })
  const wrongAlgorithm = await app.inject({
    method: 'POST', url: '/api/v1/messages/send', headers: hs384, payload: payload()
  })

  assert.equal(missing.statusCode, 401)
  assert.equal(wrongSignature.statusCode, 401)
  assert.equal(expiredResponse.statusCode, 401)
  assert.equal(wrongAlgorithm.statusCode, 401)
})

test('returns 503 without sending when provider is disconnected', async (t) => {
  const provider = new MockProvider()
  const app = await testApp({
    provider,
    config: { MESSAGING_AUTO_CONNECT: 'false' }
  })
  t.after(() => app.close())

  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/messages/send',
    headers: authorization(app),
    payload: payload()
  })

  assert.equal(response.statusCode, 503)
  assert.equal(response.json().code, 'PROVIDER_UNAVAILABLE')
  assert.equal(provider.sentMessages.length, 0)
})

test('OpenAPI documents the send endpoint', async (t) => {
  const app = await testApp()
  t.after(() => app.close())
  await app.ready()

  assert.ok(app.swagger().paths['/api/v1/messages/send'].post)
})
