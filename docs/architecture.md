# Arquitetura proposta

## Limite do serviço

O microsserviço recebe comandos já validados comercialmente pela API principal, mas sempre reconfirma autorização e situação financeira antes de qualquer envio real. Ele não acessa Oracle, não gera boletos e não decide sozinho se uma cobrança é legítima.

O fluxo alvo é:

1. A API FastAPI envia uma campanha autenticada.
2. O serviço persiste campanha, destinatários e auditoria no PostgreSQL.
3. Uma aprovação explícita move a campanha para a fila BullMQ.
4. Um worker confirma preferência de contato e situação das parcelas na API principal.
5. O worker renderiza a mensagem e, quando permitido, busca e valida o PDF.
6. O provedor configurado (`mock`, Baileys experimental ou API oficial futura) realiza o envio.
7. Resultado, tentativas e identificador do provedor são persistidos de forma independente por destinatário.

O modo `dryRun` é o padrão planejado. Envio real exigirá simultaneamente campanha aprovada, configuração de conformidade habilitada e provedor apto.

## Camadas

```text
routes -> controllers -> services -> repositories / queues / providers
   |           |             |
schemas     HTTP only      business rules
```

- `routes`: endpoints e associação dos JSON Schemas.
- `schemas`: contratos de entrada e saída usados também pelo OpenAPI.
- `controllers`: tradução entre HTTP e casos de uso.
- `services`: regras, autorização, idempotência e orquestração.
- `providers`: contrato de mensageria (`connect`, `getStatus`, `sendText`, `sendDocument`, `disconnect`).
- `queues` e `workers`: execução persistente e tolerante a falhas.
- `repositories`: única camada que acessa PostgreSQL.
- `plugins`: infraestrutura Fastify, documentação e tratamento de erros.

## Contratos HTTP planejados

Todos os endpoints sob `/api/v1` exigirão autenticação de serviço; QR, aprovação e cancelamento exigirão permissões específicas.

| Método | Rota | Resultado principal |
| --- | --- | --- |
| GET | `/health` | Liveness do processo |
| GET | `/ready` | Readiness das dependências |
| GET | `/api/v1/session/status` | Estado sanitizado da sessão |
| GET | `/api/v1/session/qr` | QR apenas para administrador |
| POST | `/api/v1/session/reconnect` | Solicita reconexão idempotente |
| POST | `/api/v1/campaigns` | Cria campanha; `202` quando enfileirável |
| GET | `/api/v1/campaigns` | Lista paginada e filtrável |
| GET | `/api/v1/campaigns/:id` | Campanha e métricas agregadas |
| GET | `/api/v1/campaigns/:id/recipients` | Resultados paginados por destinatário |
| POST | `/api/v1/campaigns/:id/approve` | Registra aprovação e enfileira |
| POST | `/api/v1/campaigns/:id/cancel` | Cancela tarefas ainda seguras para cancelar |
| POST | `/api/v1/messages` | Cria mensagem individual sob as mesmas políticas |
| GET | `/api/v1/messages/:id` | Consulta o estado da mensagem |

Erros usam `{ statusCode, code, message, requestId, details? }`. Recursos novos usarão UUIDs internos e chaves únicas para `external_id` e para a combinação campanha/destinatário/parcela.

## Decisões de segurança

- Logs estruturados não incluem corpos por padrão e removem cabeçalhos de autenticação.
- PDFs serão obtidos por identificador opaco, validados por MIME, tamanho e assinatura `%PDF-`, e nunca persistidos integralmente.
- Falha ao reconfirmar uma parcela impede o envio; parcela já paga produz `skipped_paid`.
- Retries ocorrerão apenas antes de haver confirmação ambígua do provedor.
- A sessão de mensageria terá proprietário único por lock distribuído.
- Baileys permanece experimental e não será habilitado automaticamente para produção.

## Persistência e propriedade da sessão na Etapa 2

O adaptador Baileys usa `useMultiFileAuthState` no diretório privado configurado. Isso preserva credenciais entre reinicializações e é adequado ao estágio experimental; antes de produção, as chaves deverão migrar para armazenamento criptografado com backup e política de retenção.

Um lock exclusivo no diretório impede duas instâncias no mesmo volume de controlarem a sessão simultaneamente. Quando API e worker forem separados, esse mecanismo será complementado por um lock distribuído no Redis.

O QR é mantido apenas em memória, expira e só pode ser consultado com o token administrativo. O serviço não registra o QR nem as credenciais. Desconexões transitórias usam backoff exponencial limitado; logout e sessão inválida exigem ação administrativa.

## Estado da implementação

As Etapas 1 e 2 estão implementadas: base Fastify, configuração, logs com redação, rate limiting, Swagger, health checks, erros uniformes, encerramento gracioso, contrato de provedor, mock seguro, Baileys experimental, sessão persistente, lock de proprietário, QR administrativo e reconexão. PostgreSQL, Redis, campanhas e envios pertencem às etapas seguintes.
