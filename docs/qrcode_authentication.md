# Autenticação do WhatsApp por QR Code

Este fluxo vincula uma conta do WhatsApp ao adaptador Baileys. Ele é diferente da autenticação JWT da API: o JWT protege os endpoints HTTP, enquanto o QR autoriza a sessão do WhatsApp.

## Configuração

```env
FOREGIN_SECRET_KEY=um-segredo-aleatorio-com-pelo-menos-32-caracteres
PUBLIC_BASE_URL=https://mensagens.exemplo.com
MESSAGING_PROVIDER=baileys
MESSAGING_AUTO_CONNECT=true
BAILEYS_AUTH_DIRECTORY=.data/baileys-auth
QR_TTL_MS=20000
```

`BAILEYS_AUTH_DIRECTORY` armazena as credenciais geradas depois da leitura do QR. O diretório está ignorado pelo Git e deve ficar em volume persistente e privado. Não compartilhe, copie para o frontend ou registre seu conteúdo em logs.

Somente um processo pode controlar o mesmo diretório. A API cria um lock exclusivo para impedir duas instâncias de abrirem a mesma sessão simultaneamente.

## Fluxo de vinculação

1. Inicie a API. Com `MESSAGING_AUTO_CONNECT=true`, o Baileys inicia a conexão automaticamente.
2. Consulte `GET /api/v1/session/status` usando um JWT HS256 válido.
3. Quando `status` for `awaiting_qr` e `qrAvailable` for `true`, consulte `GET /api/v1/session/qr`. Busque uma nova imagem sempre que `qrExpiresAt` mudar.
4. Mostre `qrDataUrl` diretamente em uma imagem ou obtenha o PNG pelo endereço retornado em `imageUrl`.
5. No celular, abra WhatsApp, acesse **Aparelhos conectados**, escolha **Conectar um aparelho** e leia o QR.
6. Continue consultando o status. A vinculação terminou quando `status` for `connected` e `sendingEnabled` for `true`.

Exemplo para exibição no navegador:

```html
<img src="data:image/png;base64,..." alt="QR Code para conectar o WhatsApp" />
```

## Endpoints

Todos exigem `Authorization: Bearer <jwt>`.

### Estado

```http
GET /api/v1/session/status
```

```json
{
  "provider": "baileys",
  "status": "awaiting_qr",
  "connectedAt": null,
  "qrAvailable": true,
  "qrExpiresAt": "2026-10-14T18:31:00.000Z",
  "lastErrorCode": null,
  "reconnectAttempt": 0,
  "nextReconnectAt": null,
  "sendingEnabled": false
}
```

### QR ativo

```http
GET /api/v1/session/qr
```

```json
{
  "qr": "conteudo-bruto-gerado-pelo-baileys",
  "qrDataUrl": "data:image/png;base64,...",
  "imageUrl": "https://mensagens.exemplo.com/api/v1/session/qr/image",
  "expiresAt": "2026-10-14T18:31:00.000Z"
}
```

`imageUrl` é montada a partir de `PUBLIC_BASE_URL`. Em produção essa configuração deve usar HTTPS e apontar para o endereço público da API.

O endereço da imagem também exige Bearer JWT. Como a tag `<img>` não permite definir esse cabeçalho, busque o PNG e crie uma URL local:

```js
const response = await fetch(imageUrl, {
  headers: { Authorization: `Bearer ${jwt}` },
  cache: 'no-store'
})

if (!response.ok) throw new Error('QR indisponível')
const objectUrl = URL.createObjectURL(await response.blob())
qrImage.src = objectUrl

// Ao substituir o QR ou desmontar a tela:
URL.revokeObjectURL(objectUrl)
```

O endpoint retorna `Content-Type: image/png`, `X-QR-Expires-At`, `Cache-Control: no-store` e `Expires: 0`. Alternativamente, use `qrDataUrl` diretamente. O campo `qr` existe para clientes que prefiram gerar a imagem localmente.

O QR é efêmero e o WhatsApp o substitui em poucos segundos. Consulte o status a cada 2 ou 3 segundos e, sempre que `qrExpiresAt` mudar, descarte a imagem anterior e busque o QR novamente com cache desabilitado. Não mantenha um QR antigo na tela apenas porque ele ainda parece legível. Depois de `expiresAt`, o endpoint retorna `404 QR_NOT_AVAILABLE`; um `404` durante a renovação é esperado.

### Reconexão

```http
POST /api/v1/session/reconnect
```

Retorna `202` com o novo estado. Use apenas quando a sessão estiver desconectada ou quando o operador solicitar nova tentativa; não chame continuamente. Reconexões transitórias já usam backoff exponencial automático.

## Estados para a interface

| Estado | Comportamento sugerido |
| --- | --- |
| `disconnected` | Mostrar indisponibilidade e oferecer reconexão manual. |
| `connecting` | Mostrar carregamento e continuar consultando o status. |
| `awaiting_qr` | Buscar e mostrar o QR quando `qrAvailable` for `true`. |
| `connected` | Ocultar o QR e liberar o envio quando `sendingEnabled` for `true`. |
| `logged_out` | Informar que a sessão foi encerrada e requer intervenção operacional. |

Uma frequência de consulta entre 2 e 3 segundos é suficiente. Interrompa o polling quando a tela for fechada ou quando o estado chegar a `connected`.

## Sessão persistente e logout

Após o primeiro pareamento, o Baileys salva as credenciais em `BAILEYS_AUTH_DIRECTORY`. Reiniciar a API não deve exigir novo QR, desde que o diretório seja preservado.

Se o WhatsApp invalidar ou remover a sessão, o estado pode virar `logged_out`. Para vincular uma conta novamente, pare o serviço, remova de forma controlada somente o diretório configurado em `BAILEYS_AUTH_DIRECTORY` e inicie a API. Confirme o caminho absoluto antes da remoção; ele contém credenciais e não deve apontar para a raiz do projeto ou do sistema.

## Segurança

- Nunca torne o endpoint de QR público.
- Nunca coloque `FOREGIN_SECRET_KEY` no frontend.
- Trate `qr`, `qrDataUrl` e o diretório de autenticação como segredos temporários.
- Use HTTPS fora do ambiente local.
- Não grave respostas do endpoint de QR em logs, analytics, cache, service worker ou armazenamento do navegador.
- Restrinja a tela de vinculação a operadores autorizados.
