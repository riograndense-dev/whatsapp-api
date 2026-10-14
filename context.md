Preciso de uma API que utilize o Baileis js para fazer uma conexão com o whatsapp, receber um json com nome, celular e faturas (data de vencimento e valor) e deve enviar uma mensagem a cada um dos clientes recebidos.

Se alguma das faturas estiver vencidas, enviar a seguinte mensagem:

```markdown
Olá, [nome]! Aqui é do setor financeiro da Distribuidora Riograndense LTDA.
Identificamos as seguintes parcelas pendentes:
- Vencimento: [vencimento] — R$ [valor]// Fazer uma linha destas para cada uma das faturas vencidas
Total pendente: R$ [soma(valor)]
Caso já tenha realizado o pagamento, desconsidere esta mensagem. Para esclarecimentos, entre em contato com nosso setor financeiro.
```
Se nenhuma das faturas estiver vencidas, enviar a seguinte mensagem:

```markdown
Olá, [nome]! Aqui é do setor financeiro da Distribuidora Riograndense LTDA.
Estamos entrando em contato para lembrar que você possui as seguintes parcelas com vencimento próximo:

- Vencimento: [data_vencimento] Valor: R$ [valor]

Esta é apenas uma mensagem de lembrete para ajudá-lo a manter seus pagamentos em dia. Caso já tenha realizado o pagamento, por favor, desconsidere este aviso.

Agradecemos pela confiança e parceria!
```

Caso satisfaça as duas condições, enviar uma mensagem mesclada seguindo o padrão das anteriores.
Retornar respostas de confirmação de envio.

Preciso também que ela receba um jwt que esteja obrigatóriamente assinado com a chave gravada no .env em FOREGIN_SECRET_KEY. Caso contrário, não seria possível fazer a requisição acima. Documentar um contexto em /docs/frontend_context.md para um agente criador de interfaces