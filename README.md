# WhatsApp Financial Messaging API

Base do microsserviço descrito em [`todo.md`](todo.md). Esta versão implementa as Etapas 1 e 2 e não envia mensagens.

## Executar

Requer Node.js LTS.

```bash
npm install
cp .env.example .env
npm test
npm run dev
```

No Windows PowerShell, use `Copy-Item .env.example .env` no lugar de `cp`.

- API: `http://localhost:3000`
- Swagger UI: `http://localhost:3000/docs`
- Liveness: `GET /health`
- Readiness: `GET /ready`
- Estado da sessão: `GET /api/v1/session/status`
- QR administrativo: `GET /api/v1/session/qr`
- Reconexão administrativa: `POST /api/v1/session/reconnect`

As rotas de sessão usam `Authorization: Bearer <token>`. Configure tokens diferentes em `SERVICE_API_TOKEN` e `ADMIN_API_TOKEN`. O token administrativo herda acesso de serviço.

O provedor padrão é `mock`. Para testar a vinculação experimental com Baileys, defina `MESSAGING_PROVIDER=baileys`; os dados autenticados ficam no diretório privado configurado por `BAILEYS_AUTH_DIRECTORY`. Mesmo conectado, o serviço não envia mensagens nesta etapa e `REAL_SEND_ENABLED` permanece `false`.

As decisões, os limites de responsabilidade e os contratos planejados estão em [`docs/architecture.md`](docs/architecture.md).
