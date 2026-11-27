# Contexto para implementação do frontend

## Objetivo

Criar uma interface para montar um lote de clientes e solicitar o envio de uma mensagem financeira de texto por cliente. Cada cliente informa nome, celular e uma ou mais faturas com data de vencimento e valor.

A interface não escolhe o texto. A API compara as datas com o dia corrente em `America/Sao_Paulo` e monta automaticamente uma mensagem de cobrança, lembrete ou mensagem mista.

## Acesso à API

Todas as rotas `/api/v1` são públicas. O frontend não deve enviar token nem cabeçalho de autenticação.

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
      "categorias": ["overdue", "upcoming"],
      "status": "sent",
      "providerMessageId": "ABCD1234",
      "sentAt": "2026-10-14T18:30:00.000Z",
      "errorCode": null
    }
  ]
}
```

`tipoMensagem` pode ser `notary` (vencida há 3 dias, com alerta de cartório), `overdue` (vencida), `today` (vence hoje), `upcoming` (a vencer) ou `mixed` (mais de uma categoria). `categorias` lista todas as categorias presentes na mensagem. `status` pode ser `sent` ou `failed`.

Quando `status` for `failed`, `errorCode: "RECIPIENT_NOT_ON_WHATSAPP"` indica que o celular é sintaticamente válido, mas não está registrado no WhatsApp. `SEND_NOT_CONFIRMED` indica que o provedor não devolveu uma confirmação de submissão.

Trate `200` como sucesso total e `207` como resultado parcial. No resultado parcial, mantenha visíveis as confirmações bem-sucedidas e destaque somente os itens com `status: "failed"`. Não repita automaticamente itens com falha, pois o frontend não consegue determinar sozinho se uma falha do provedor ocorreu antes ou depois da entrega.

## Sessão do WhatsApp

- `GET /api/v1/session/status`: retorna `status`, `qrAvailable`, `qrExpiresAt` e `sendingEnabled`.
- `GET /api/v1/session/qr`: retorna `{ "qr", "qrDataUrl", "imageUrl", "expiresAt" }` quando existe um QR ativo; `404` caso contrário.
- `GET /api/v1/session/qr/image`: endereço público da imagem PNG do QR.
- `POST /api/v1/session/logout`: desvincula o WhatsApp atual, apaga as credenciais e retorna `200` com `status: "logged_out"` (envios ficam desabilitados). Para conectar outro número, chame `reconnect` e leia o novo QR.
- `POST /api/v1/session/reconnect`: solicita reconexão e retorna `202`.

Estados relevantes: `disconnected`, `connecting`, `awaiting_qr`, `connected` e `logged_out`. Desabilite a confirmação de envio quando `sendingEnabled` for `false`.

`awaiting_qr` não é erro de conexão: significa que o socket está pronto e aguarda a leitura do QR. Nesse estado, mostre a tela de pareamento em vez da mensagem "não foi possível conectar ao WhatsApp". Exiba falha somente em `disconnected` ou `logged_out`.

Quando o estado for `awaiting_qr` e `qrAvailable` for `true`, busque o QR. Use `qrDataUrl` diretamente ou `imageUrl` em uma tag `<img>`. Atualize o status a cada 2 ou 3 segundos e busque uma nova imagem sempre que `qrExpiresAt` mudar, usando `cache: 'no-store'`. Descarte imediatamente o QR anterior: o Baileys o rotaciona mesmo que a imagem antiga continue visível. Pare o polling quando chegar a `connected`. Se `expiresAt` passar, descarte a imagem; um `404` durante a renovação é normal.

Não persista `qr` ou `qrDataUrl` no estado permanente, logs, analytics ou cache do navegador. O fluxo operacional completo está em [`qrcode_authentication.md`](qrcode_authentication.md).

## Serviço COMARCA: envio de relatórios em PDF

Tela separada para enviar relatórios em PDF, cada um para um celular. O remetente é **outro número de WhatsApp**, com sessão própria; trate-o como uma segunda conexão, com o seu próprio indicador de status e a sua própria tela de QR.

Sessão (mesmo contrato e mesmos estados das rotas de `/api/v1/session`):

- `GET /api/v1/comarca/session/status`
- `GET /api/v1/comarca/session/qr` e `GET /api/v1/comarca/session/qr/image`
- `POST /api/v1/comarca/session/logout`
- `POST /api/v1/comarca/session/reconnect`

A tela deve permitir adicionar e remover itens, cada um com um PDF (input de arquivo aceitando `application/pdf`), o celular do destinatário e uma legenda opcional. Leia o arquivo com `FileReader.readAsDataURL`; a API aceita a data URL diretamente em `pdfBase64`.

```http
POST /api/v1/comarca/reports/send
Content-Type: application/json
```

```json
{
  "relatorios": [
    {
      "celular": "5555999999999",
      "nomeArquivo": "relatorio-outubro.pdf",
      "legenda": "Relatório de outubro",
      "pdfBase64": "data:application/pdf;base64,JVBERi0xLjQK..."
    }
  ]
}
```

Restrições:

- `relatorios`: de 1 até 10 itens por padrão.
- `celular`: mesmas regras do envio financeiro.
- `nomeArquivo` (opcional): 5 a 120 caracteres, termina em `.pdf`, sem `/ \ : * ? " < > |`. Use o nome do arquivo escolhido.
- `legenda` (opcional): até 1024 caracteres.
- `pdfBase64`: PDF de até 5 MiB por padrão. Valide o tamanho no navegador antes de enviar.

Resposta (`200` total, `207` parcial):

```json
{
  "requested": 1,
  "sent": 1,
  "failed": 0,
  "results": [
    {
      "index": 0,
      "celular": "5555999999999",
      "nomeArquivo": "relatorio-outubro.pdf",
      "tamanhoBytes": 48213,
      "status": "sent",
      "providerMessageId": "ABCD1234",
      "sentAt": "2026-10-14T18:30:00.000Z",
      "errorCode": null
    }
  ]
}
```

Erros específicos: `413 PDF_TOO_LARGE` e `422 INVALID_PDF` (destacar o item em `details[0].field`), `409 SENDER_CONFLICT` (o número da COMARCA é o mesmo do financeiro: peça para desconectar e vincular outro número) e `503` quando a sessão da COMARCA não está conectada. Desabilite o envio quando `sendingEnabled` da sessão COMARCA for `false`.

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
- `404`: QR não disponível.
- `422`: destacar os campos informados em `details`.
- `429`: aguardar antes de nova tentativa.
- `503`: conexão do WhatsApp ou configuração indisponível.

Nunca exiba credenciais do Baileys ou detalhes internos de erro na interface.
