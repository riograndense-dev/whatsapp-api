import assert from 'node:assert/strict'
import { test } from 'node:test'

import { buildApp } from '../src/app.js'
import { loadConfig } from '../src/config.js'
import { MockProvider } from '../src/providers/mock-provider.js'

function config(overrides = {}) {
  return loadConfig({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    SWAGGER_ENABLED: 'true',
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
    payload: body
  })

  assert.equal(response.statusCode, 422)
  assert.equal(response.json().code, 'INVALID_PHONE')
  assert.equal(provider.sentMessages.length, 0)
})

test('send endpoint is public and ignores an invalid authorization header', async (t) => {
  const app = await testApp()
  t.after(() => app.close())

  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/messages/send',
    headers: { authorization: 'Bearer invalid-token' },
    payload: payload()
  })

  assert.equal(response.statusCode, 200)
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
    payload: payload()
  })

  assert.equal(response.statusCode, 503)
  assert.equal(response.json().code, 'PROVIDER_UNAVAILABLE')
  assert.equal(provider.sentMessages.length, 0)
})

test('OpenAPI documents public API endpoints without security schemes', async (t) => {
  const app = await testApp()
  t.after(() => app.close())
  await app.ready()

  const document = app.swagger()
  assert.equal(document.components?.securitySchemes, undefined)

  for (const path of Object.values(document.paths)) {
    for (const operation of Object.values(path)) {
      assert.equal(operation.security, undefined)
    }
  }
})
