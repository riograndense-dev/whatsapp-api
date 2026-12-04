import assert from 'node:assert/strict'
import { test } from 'node:test'

import { buildApp } from '../src/app.js'
import { loadConfig } from '../src/config.js'
import { buildFinancialMessage, classifyInvoice } from '../src/services/message-service.js'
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

  const [overdue, upcoming, mixed] = provider.sentMessages.map(({ text }) => text)
  assert.match(overdue, /Olá, \*Ana\*!/)
  assert.match(overdue, /• 15\/09\/2026 — R\$ 350,50\n• 30\/09\/2026 — R\$ 210,00/)
  assert.match(overdue, /\*Total pendente: R\$ 560,50\*/)
  assert.match(upcoming, /• 20\/10\/2026 — R\$ 125,00/)
  assert.match(upcoming, /Agradecemos pela confiança e parceria!/)
  assert.match(mixed, /Parcelas pendentes/)
  assert.match(mixed, /Vencimentos próximos/)
  assert.match(mixed, /Total pendente: R\$ 90,00/)
})

test('covers the 15 combinations of invoice categories', () => {
  const ref = '2026-10-14'
  const dates = {
    notary: '2026-10-11',
    overdue: '2026-10-01',
    today: '2026-10-14',
    upcoming: '2026-10-20'
  }
  const keys = Object.keys(dates)
  const seen = new Set()
  for (let mask = 1; mask < 16; mask++) {
    const chosen = keys.filter((_, i) => mask & (1 << i))
    const { kind, categories, text } = buildFinancialMessage({
      nome: 'Ana',
      faturas: chosen.map((key) => ({ dataVencimento: dates[key], valor: 10 }))
    }, ref)
    assert.deepEqual(categories, chosen)
    assert.equal(kind, chosen.length === 1 ? chosen[0] : 'mixed')
    assert.equal(text.includes('protesto em cartório'), chosen.includes('notary'))
    assert.equal(text.includes('Vencimento hoje'), chosen.includes('today'))
    assert.equal(text.includes('desconsidere esta mensagem'),
      chosen.includes('notary') || chosen.includes('overdue'))
    seen.add(text)
  }
  assert.equal(seen.size, 15)
})

test('classifies the 3rd overdue day and due-today invoices', () => {
  assert.equal(classifyInvoice('2026-10-11', '2026-10-14'), 'notary')
  assert.equal(classifyInvoice('2026-10-12', '2026-10-14'), 'overdue')
  assert.equal(classifyInvoice('2026-10-14', '2026-10-14'), 'today')
  assert.equal(classifyInvoice('2026-10-15', '2026-10-14'), 'upcoming')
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
  assert.notEqual(response.json().message, 'Internal server error')
  assert.equal(response.json().details[0].sessionStatus, 'disconnected')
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
