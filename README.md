# WhatsApp Financial Messaging API

API Fastify que conecta ao WhatsApp pelo adaptador experimental Baileys e envia uma mensagem financeira de texto por cliente. O texto é montado conforme as faturas estejam vencidas, a vencer ou nas duas situações.

## Executar

Requer uma versão LTS suportada do Node.js.

```bash
npm install
cp .env.example .env
npm test
npm run dev
```

No PowerShell, use `Copy-Item .env.example .env`.

As rotas em `/api/v1` são públicas e não exigem cabeçalho de autenticação.

Para desenvolvimento sem WhatsApp, defina `MESSAGING_PROVIDER=mock`. Para conectar pelo Baileys, use `MESSAGING_PROVIDER=baileys`, consulte o QR em `GET /api/v1/session/qr` e acompanhe a conexão em `GET /api/v1/session/status`.

## Vincular o WhatsApp por QR Code

1. Inicie a API com `MESSAGING_PROVIDER=baileys` e `MESSAGING_AUTO_CONNECT=true`.
2. Consulte `GET /api/v1/session/status`.
3. Quando o estado for `awaiting_qr`, consulte `GET /api/v1/session/qr` e atualize a imagem sempre que `qrExpiresAt` mudar.
4. Renderize `qrDataUrl` ou use diretamente o PNG no endereço retornado em `imageUrl`.
5. Leia o QR em **WhatsApp > Aparelhos conectados > Conectar um aparelho**.
6. Aguarde o estado `connected` antes de enviar mensagens.

As credenciais ficam no diretório privado configurado por `BAILEYS_AUTH_DIRECTORY`, permitindo reutilizar a sessão depois de reiniciar. Consulte [qrcode_authentication.md](docs/qrcode_authentication.md) para expiração, polling, reconexão e segurança.

## Enviar mensagens

`POST /api/v1/messages/send`

```json
{
  "clientes": [
    {
      "nome": "João da Silva",
      "celular": "5555999999999",
      "faturas": [
        {
          "dataVencimento": "2026-09-15",
          "valor": 350.50
        },
        {
          "dataVencimento": "2026-10-20",
          "valor": 125.00
        }
      ]
    }
  ]
}
```

A API valida todo o lote antes do primeiro envio. Cada cliente recebe exatamente uma mensagem consolidada. A resposta usa:

- `200` quando todos os envios foram confirmados pelo provedor;
- `207` quando alguns clientes falharam e outros foram enviados;
- `422` para celular ou dados inválidos;
- `503` quando a conexão do provedor não está disponível.

Swagger UI: `http://localhost:3000/docs`.

O contrato destinado ao frontend está em [`docs/frontend_context.md`](docs/frontend_context.md).

## Executar continuamente em um servidor

O projeto inclui `Dockerfile` e `compose.yaml` com reinício automático, healthcheck, logs rotativos e volume persistente para a sessão do WhatsApp. O serviço publica a porta somente em `127.0.0.1:3000`, para ser exposto por um proxy HTTPS.

Consulte o passo a passo completo em [`docs/deployment.md`](docs/deployment.md).
