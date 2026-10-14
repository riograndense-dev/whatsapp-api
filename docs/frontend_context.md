# Contexto para implementação do frontend

## Objetivo

Criar uma interface para montar um lote de clientes e solicitar o envio de uma mensagem financeira de texto por cliente. Cada cliente informa nome, celular e uma ou mais faturas com data de vencimento e valor.

A interface não escolhe o texto. A API compara as datas com o dia corrente em `America/Sao_Paulo` e monta automaticamente uma mensagem de cobrança, lembrete ou mensagem mista.

## Autenticação

Todas as rotas `/api/v1` exigem o cabeçalho:

```http
Authorization: Bearer <jwt>
```

O JWT usa HS256 e é verificado pela API com `FOREGIN_SECRET_KEY`. O segredo nunca deve ser incluído no bundle, variáveis públicas ou código do frontend. O token deve ser emitido por um backend ou gateway confiável e entregue ao frontend por um fluxo autenticado.

## Tela principal

A tela deve permitir:

1. Adicionar e remover clientes.
2. Informar `nome` e `celular` de cada cliente.
3. Adicionar e remover faturas por cliente.
4. Informar `dataVencimento` no formato `YYYY-MM-DD` e `valor` numérico positivo com até duas casas decimais.
5. Revisar o lote antes de confirmar o envio.
6. Exibir o resultado individual de cada cliente após a resposta.

O celular deve conter DDI 55, DDD e número. A API aceita somente números brasileiros válidos, embora caracteres de formatação como espaços, parênteses, `+` e `-` possam ser usados na entrada.

## Requisição de envio

```http
POST /api/v1/messages/send
Content-Type: application/json
Authorization: Bearer <jwt>
```

```json
{
  "clientes": [
    {
      "nome": "João da Silva",
      "celular": "5555999999999",
      "faturas": [
        { "dataVencimento": "2026-09-15", "valor": 350.50 },
        { "dataVencimento": "2026-10-20", "valor": 125.00 }
      ]
    }
  ]
}
```

Restrições:

- `clientes`: de 1 até o limite configurado pela API, 100 por padrão.
- `nome`: 1 a 160 caracteres, não pode conter apenas espaços.
- `celular`: 10 a 30 caracteres na entrada; após normalização deve ser E.164 brasileiro.
- `faturas`: de 1 a 100 por cliente.
- `dataVencimento`: data ISO válida.
- `valor`: maior que zero, no máximo duas casas decimais.
- Campos desconhecidos são rejeitados.

## Resposta

```json
{
  "referenceDate": "2026-10-14",
  "requested": 1,
  "sent": 1,
  "failed": 0,
  "results": [
    {
      "index": 0,
      "nome": "João da Silva",
      "celular": "5555999999999",
      "tipoMensagem": "mixed",
      "status": "sent",
      "providerMessageId": "ABCD1234",
      "sentAt": "2026-10-14T18:30:00.000Z",
      "errorCode": null
    }
  ]
}
```

`tipoMensagem` pode ser `overdue`, `upcoming` ou `mixed`. `status` pode ser `sent` ou `failed`.

Quando `status` for `failed`, `errorCode: "RECIPIENT_NOT_ON_WHATSAPP"` indica que o celular é sintaticamente válido, mas não está registrado no WhatsApp. `SEND_NOT_CONFIRMED` indica que o provedor não devolveu uma confirmação de submissão.

Trate `200` como sucesso total e `207` como resultado parcial. No resultado parcial, mantenha visíveis as confirmações bem-sucedidas e destaque somente os itens com `status: "failed"`. Não repita automaticamente itens com falha, pois o frontend não consegue determinar sozinho se uma falha do provedor ocorreu antes ou depois da entrega.

## Sessão do WhatsApp

- `GET /api/v1/session/status`: retorna `status`, `qrAvailable`, `qrExpiresAt` e `sendingEnabled`.
- `GET /api/v1/session/qr`: retorna `{ "qr", "qrDataUrl", "imageUrl", "expiresAt" }` quando existe um QR ativo; `404` caso contrário.
- `GET /api/v1/session/qr/image`: endereço protegido da imagem PNG do QR.
- `POST /api/v1/session/reconnect`: solicita reconexão e retorna `202`.

Estados relevantes: `disconnected`, `connecting`, `awaiting_qr`, `connected` e `logged_out`. Desabilite a confirmação de envio quando `sendingEnabled` for `false`.

`awaiting_qr` não é erro de conexão: significa que o socket está pronto e aguarda a leitura do QR. Nesse estado, mostre a tela de pareamento em vez da mensagem "não foi possível conectar ao WhatsApp". Exiba falha somente em `disconnected` ou `logged_out`.

Quando o estado for `awaiting_qr` e `qrAvailable` for `true`, busque o QR. Use `qrDataUrl` diretamente ou faça `fetch(imageUrl)` com o Bearer JWT, converta a resposta em `Blob` e use `URL.createObjectURL`. Uma tag `<img src="imageUrl">` isolada não envia o JWT. Atualize o status a cada 2 ou 3 segundos e busque uma nova imagem sempre que `qrExpiresAt` mudar, usando `cache: 'no-store'`. Descarte imediatamente o QR anterior: o Baileys o rotaciona mesmo que a imagem antiga continue visível. Pare o polling quando chegar a `connected`. Se `expiresAt` passar, descarte a imagem; um `404` durante a renovação é normal.

Não persista `qr`, `qrDataUrl` ou o JWT no estado permanente, logs, analytics ou cache do navegador. O fluxo operacional completo está em [`qrcode_authentication.md`](qrcode_authentication.md).

## Tratamento de erros

Erros usam o formato:

```json
{
  "statusCode": 422,
  "code": "INVALID_PHONE",
  "message": "Celular brasileiro inválido; informe DDI e DDD",
  "requestId": "req-1",
  "details": [{ "field": "clientes[0].celular" }]
}
```

- `400`: JSON Schema inválido.
- `401`: solicitar novo token ou novo login.
- `404`: QR não disponível.
- `422`: destacar os campos informados em `details`.
- `429`: aguardar antes de nova tentativa.
- `503`: conexão do WhatsApp ou configuração indisponível.

Nunca exiba o JWT, o segredo compartilhado, credenciais do Baileys ou detalhes internos de erro na interface.
