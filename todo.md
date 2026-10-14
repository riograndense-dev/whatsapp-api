# CONTEXTO DO PROJETO — WhatsApp Financial Messaging API

## 1. Objetivo

Desenvolver uma API REST independente, utilizando JavaScript moderno, Node.js, Fastify e Baileys, destinada à comunicação financeira entre uma distribuidora de alimentos e seus clientes.

A principal necessidade é processar listas de clientes com parcelas vencidas, enviando comunicações individualizadas e, quando aplicável, anexos PDF correspondentes aos boletos bancários.

O projeto deve ser modular, seguro, assíncrono, escalável e documentado com Swagger.

**A implementação de envios financeiros reais deve depender de autorização operacional e validação prévia de conformidade com as políticas do WhatsApp e a legislação aplicável.** O Baileys deve ser tratado como adaptador experimental, não como canal oficial garantido para cobranças em produção.

## 2. Contexto empresarial

A empresa é uma distribuidora de alimentos que utiliza o ERP TOTVS WinThor, com banco Oracle e integração bancária com o Sicredi.

Já existe uma API principal desenvolvida em Python com FastAPI, responsável por consultar informações comerciais e financeiras.

A nova API será um microsserviço independente.

Responsabilidades:

**API principal (FastAPI):**
- Consultar clientes e parcelas no WinThor.
- Verificar se os títulos realmente estão vencidos e pendentes.
- Calcular valores e reunir dados financeiros.
- Obter boletos PDF por meio de integração bancária autorizada.
- Enviar solicitações de comunicação para o microsserviço.
- Informar cancelamentos e atualizações de pagamento.

**Microsserviço (Fastify):**
- Receber lotes de clientes.
- Validar os dados das solicitações.
- Verificar autorizações e preferências de contato.
- Gerenciar a sessão do WhatsApp.
- Gerenciar a fila de tarefas.
- Executar envios permitidos por política e autorização.
- Registrar resultados e erros.
- Oferecer endpoints para monitoramento.

Não implementar consultas diretas ao Oracle ou geração bancária dentro do microsserviço WhatsApp.

## 3. Stack obrigatória

- Linguagem: JavaScript com ES Modules (import/export).
- Runtime: Node.js LTS compatível.
- Framework: Fastify.
- WhatsApp experimental: @whiskeysockets/baileys.
- Documentação: @fastify/swagger e @fastify/swagger-ui.
- Validação: JSON Schema nativo do Fastify.
- Configuração: dotenv.
- Logs: Pino, integrado ao Fastify.
- Banco de dados: PostgreSQL.
- Fila persistente: BullMQ + Redis.
- Deploy: Docker e Docker Compose.
- Testes: node:test ou Vitest.

Evitar TypeScript inicialmente.

Usar async/await nas operações assíncronas, sem bloqueio do event loop.

## 4. Arquitetura

Organizar o código nas seguintes camadas:

- routes: exposição dos endpoints HTTP;
- schemas: validação de entrada e saída;
- controllers: tratamento das requisições;
- services: regras de negócio e orquestração;
- providers: adaptadores de comunicação;
- queues: criação de tarefas;
- workers: execução de tarefas;
- repositories: acesso ao PostgreSQL;
- utils: funções auxiliares;
- config: configurações centralizadas.

Implementar uma interface de provedor que permita trocar o Baileys por uma integração oficial sem modificar as rotas ou a lógica de campanhas.

Métodos sugeridos:

- connect()
- getStatus()
- sendText()
- sendDocument()
- disconnect()

Incluir um provedor mock para desenvolvimento e testes.

## 5. Gestão de sessão

O serviço deve:

1. Inicializar o cliente WhatsApp no startup.
2. Recuperar sessões armazenadas de forma persistente.
3. Disponibilizar QR Code somente para usuários administrativos autenticados.
4. Identificar conexão, desconexão e logout.
5. Implementar reconexão com exponential backoff.
6. Impedir que dois workers controlem a mesma sessão.
7. Suspender tarefas quando a sessão estiver indisponível.
8. Nunca expor credenciais ou chaves de sessão em logs.

A sessão deve permanecer ativa independentemente das requisições HTTP.

## 6. Funcionalidade principal: processamento de lotes

Criar um endpoint que receba um lote contendo vários clientes.

Cada cliente pode possuir uma ou mais parcelas vencidas.

Os dados devem permitir:

- Identificador único do cliente.
- Nome do cliente.
- Telefone com DDI e DDD.
- Indicador de autorização de contato.
- Lista de parcelas.
- Identificador único de cada parcela.
- Data de vencimento.
- Valor pendente.
- Referência ao boleto PDF, quando disponível.

O endpoint deve validar os dados e criar uma campanha com identificador único.

A campanha deverá possuir estados como:

- draft
- pending_approval
- queued
- processing
- completed
- partially_completed
- failed
- cancelled

Cada cliente deve possuir um resultado independente.

Uma falha de envio para determinado destinatário não deve interromper todo o lote.

## 7. Formato de requisição

Exemplo:

POST /api/v1/campaigns

{
  "externalId": "COBRANCA-2026-001",
  "type": "payment_reminder",
  "dryRun": true,
  "clients": [
    {
      "clientId": 123,
      "name": "João da Silva",
      "phone": "5555999999999",
      "contactAuthorized": true,
      "installments": [
        {
          "installmentId": "PARC-1001",
          "dueDate": "2026-09-15",
          "amount": 350.50,
          "currency": "BRL",
          "pdfDocumentId": "DOC-1001"
        },
        {
          "installmentId": "PARC-1002",
          "dueDate": "2026-09-30",
          "amount": 210.00,
          "currency": "BRL",
          "pdfDocumentId": null
        }
      ]
    }
  ]
}

O campo contactAuthorized é apenas uma declaração recebida da API principal. O backend também deve ter mecanismos verificáveis de autorização e supressão de contatos.

O modo dryRun deve ser o padrão inicial e não pode enviar mensagens reais.

## 8. Mensagens personalizadas

Criar um serviço de templates de mensagens.

Suportar variáveis como:

- {{nome}}
- {{quantidade_parcelas}}
- {{valor_total}}
- {{data_vencimento}}
- {{empresa}}

Modelo inicial sugerido:

"Olá, {{nome}}! Aqui é do setor financeiro da {{empresa}}. Identificamos uma pendência de pagamento em nosso sistema. Caso já tenha realizado o pagamento, desconsidere este aviso. Para consultar os detalhes ou solicitar atendimento, entre em contato com nosso setor financeiro."

As mensagens devem ser educadas, claras, discretas e não ameaçadoras.

Não expor dados excessivos sobre dívidas quando não houver confirmação adequada do destinatário.

Não oferecer suporte a ameaças, exposição pública de inadimplência, contato com terceiros para pressionar o devedor ou disparos repetitivos.

O template deve passar por aprovação antes do envio, conforme as regras do canal escolhido.

## 9. Gerenciamento de boletos PDF

O sistema deve aceitar referências a boletos já gerados pela API principal.

Preferir armazenamento privado com identificadores de documento em vez de URLs públicas.

Implementar um DocumentService responsável por:

1. Receber o identificador do documento.
2. Buscar o PDF na API principal por conexão autenticada.
3. Verificar tamanho máximo permitido.
4. Validar MIME type application/pdf.
5. Validar assinatura real do arquivo.
6. Associar o documento à parcela correspondente.
7. Verificar novamente a autorização de envio.
8. Transmitir o PDF somente ao destinatário correto.
9. Eliminar arquivos temporários após o processamento.

Nunca utilizar o nome fornecido pelo cliente como caminho direto de arquivo.

Não registrar conteúdo binário de boletos nos logs.

Não reutilizar documentos entre clientes.

O envio de PDF deve ser opcional e condicionado à confirmação de que o título ainda está pendente e o documento é válido.

Caso o PDF não esteja disponível, registrar document_unavailable e seguir a política definida para a mensagem de texto, sem anexar documentos incorretos.

Não tentar gerar segunda via de título liquidado ou baixado sem que a integração bancária suporte essa operação.

## 10. Fila e processamento

Utilizar BullMQ e Redis.

A requisição HTTP deve responder sem aguardar o término de todos os envios.

Cada destinatário será representado por uma tarefa identificável.

Funcionalidades necessárias:

- Enfileiramento.
- Monitoramento de tarefas.
- Estados pendente, processando, concluído e falho.
- Tentativas controladas após erros transitórios.
- Dead-letter queue.
- Cancelamento de tarefas ainda não executadas.
- Idempotência baseada em campanha, cliente e parcela.
- Limite configurável de concorrência.
- Suspensão automática quando o WhatsApp estiver desconectado.

O sistema deve permitir retries apenas quando forem seguros, evitando duplicar mensagens em situações nas quais o envio foi realizado, mas a confirmação não chegou.

Implementar controle de taxa para respeitar limites documentados do provedor e regras de contato, não para contornar mecanismos antispam ou bloqueios.

## 11. Verificação financeira antes do envio

Este requisito é crítico.

Uma parcela pode ser paga depois que o lote é criado e antes que a mensagem seja enviada.

Antes de processar uma tarefa real, consultar a API principal para confirmar:

- O cliente continua associado ao título.
- A parcela permanece pendente.
- O valor continua correto.
- O boleto corresponde ao título.
- O destinatário ainda está autorizado a receber mensagens.
- Não existe restrição de contato.

Se a parcela estiver paga, cancelar o envio correspondente e registrar skipped_paid.

Se a consulta à API principal falhar, não enviar informações financeiras possivelmente desatualizadas.

## 12. Endpoints REST

Criar e documentar:

Sessão:
- GET /api/v1/session/status
- GET /api/v1/session/qr
- POST /api/v1/session/reconnect

Campanhas:
- POST /api/v1/campaigns
- GET /api/v1/campaigns
- GET /api/v1/campaigns/:id
- GET /api/v1/campaigns/:id/recipients
- POST /api/v1/campaigns/:id/approve
- POST /api/v1/campaigns/:id/cancel

Mensagens:
- POST /api/v1/messages
- GET /api/v1/messages/:id

Sistema:
- GET /health
- GET /ready

Documentar os endpoints com Swagger, incluindo JSON Schemas, respostas, validações e códigos HTTP.

O envio real deve exigir aprovação explícita e configuração de conformidade habilitada no servidor. Nunca habilitar envios reais automaticamente pelo simples recebimento de uma campanha.

## 13. Segurança

Implementar:

- Autenticação de serviço entre FastAPI e Fastify.
- Tokens secretos por variáveis de ambiente.
- Permissões distintas para criar, aprovar e cancelar campanhas.
- HTTPS em produção.
- Rate limiting de requisições HTTP.
- Validação de todos os inputs.
- Restrições de acesso aos PDFs.
- Proteção de credenciais do WhatsApp.
- Redação de telefones e informações financeiras nos logs.
- Histórico auditável de aprovações e operações.
- Política de retenção e exclusão de dados.
- Bloqueio de destinatários que solicitaram interrupção de contato.

O sistema não deve permitir que uma requisição sem autenticação envie mensagens ou visualize dados financeiros.

Aplicar os princípios da LGPD e respeitar a política do canal utilizado.

## 14. Banco de dados

Criar modelos para:

**sessions**
- id
- provider
- status
- created_at
- updated_at

**campaigns**
- id
- external_id
- status
- dry_run
- created_by
- approved_by
- created_at
- started_at
- completed_at

**campaign_recipients**
- id
- campaign_id
- client_id
- phone
- status
- error_code
- created_at

**messages**
- id
- campaign_recipient_id
- installment_id
- provider_message_id
- status
- attempt_count
- sent_at
- delivered_at
- error_code

**documents**
- id
- external_document_id
- installment_id
- mime_type
- status

**contact_preferences**
- client_id
- phone
- allowed
- source
- updated_at

**audit_logs**
- id
- actor
- action
- entity_id
- created_at

O modelo deve suportar auditoria, restrições de unicidade e prevenção de envio duplicado.

Não persistir CPF/CNPJ, conteúdo integral dos PDFs ou dados bancários desnecessários.

## 15. Métricas e relatórios

Permitir consultar:

- Quantidade de campanhas.
- Clientes recebidos.
- Clientes válidos.
- Clientes sem autorização.
- Mensagens enfileiradas.
- Mensagens efetivamente enviadas.
- Mensagens entregues, quando houver confirmação.
- Mensagens com falha.
- Parcelas identificadas como pagas antes do envio.
- PDFs transmitidos.
- Tarefas canceladas.
- Tempo médio de processamento.

Não confundir mensagem enviada, entregue e lida.

Os relatórios devem possibilitar filtragem por campanha, cliente e período.

## 16. Docker e hospedagem

Preparar Dockerfile e compose.yml para os serviços:

- whatsapp-api
- whatsapp-worker
- redis
- postgres

Permitir executar inicialmente API e worker juntos em desenvolvimento, mantendo a possibilidade de separação em produção.

O sistema deve suportar Railway ou VPS Linux com Docker Compose.

As sessões e os dados persistentes não podem ser perdidos durante reinicializações.

Implementar health checks e encerramento gracioso.

## 17. Testes obrigatórios

Implementar testes para:

1. Criação de campanhas.
2. Validação de números telefônicos.
3. Rejeição de clientes não autorizados.
4. Clientes com múltiplas parcelas.
5. Envio sem PDF.
6. Associação correta de PDF e parcela.
7. PDF ausente ou inválido.
8. Parcelas quitadas antes do envio.
9. Idempotência.
10. Falhas transitórias.
11. Sessão desconectada.
12. Cancelamento de campanha.
13. Erros de autenticação.
14. Modo dryRun sem emissão de mensagens reais.

Utilizar o provedor mock para testar o fluxo completo sem acessar o WhatsApp.

## 18. Regras de implementação

- Priorizar código limpo e modular.
- Utilizar funções assíncronas.
- Nunca bloquear o event loop com processamento pesado.
- Não misturar lógica de WhatsApp com controllers HTTP.
- Não criar novos sockets em cada requisição.
- Manter consistência no tratamento de erros.
- Utilizar variáveis de ambiente.
- Não colocar credenciais no repositório.
- Gerar documentação Swagger automaticamente.
- Seguir a versão instalada do Baileys, evitando APIs descontinuadas.
- Não utilizar serviços de terceiros para contornar bloqueios ou restrições de envio.
- Evitar dependências desnecessárias.
- Documentar decisões arquiteturais importantes.

## 19. Estratégia de desenvolvimento

Implementar incrementalmente:

**Etapa 1 — Base**
Criar Fastify, Swagger, configuração, estrutura de pastas e health checks.

**Etapa 2 — Sessão**
Implementar o adaptador Baileys experimental, QR Code, persistência e reconexão.

**Etapa 3 — Mensagens**
Criar integração de texto e PDF utilizando o provedor mock e testes.

**Etapa 4 — Campanhas**
Criar recebimento de lotes e validação de clientes e parcelas.

**Etapa 5 — Filas**
Adicionar BullMQ, Redis, workers e controle de estados.

**Etapa 6 — Segurança financeira**
Implementar verificação de títulos, prevenção de duplicidade, autorizações e auditoria.

**Etapa 7 — Integração**
Conectar a API principal FastAPI e os documentos provenientes da integração bancária.

**Etapa 8 — Produção**
Validar o canal de comunicação permitido, configurar hospedagem, credenciais, backups e observabilidade.

## 20. Orientação final ao agente

Antes de escrever todo o projeto, apresente a arquitetura proposta, os contratos HTTP, a estrutura de diretórios e as decisões relevantes.

Implemente a primeira etapa de forma funcional e testável.

O objetivo é desenvolver um microsserviço confiável e seguro, preparado para processar comunicações financeiras individualizadas, com anexos PDF opcionais, controle de tarefas e integração com sistemas externos.

Não presumir que o uso do Baileys ou da API oficial autoriza automaticamente cobranças em lote. Separar a implementação técnica da autorização de uso do canal e manter os envios reais desabilitados até a verificação de conformidade.
