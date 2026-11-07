// Textos das mensagens financeiras. Edite aqui para ajustar copy/formatação.
// Formatação WhatsApp: *negrito*, _itálico_.

export const COMPANY = 'Distribuidora Riograndense LTDA.'

/** Dias de atraso em que o aviso de cartório é enviado. */
export const NOTARY_WARNING_DAY = 3

export const GREETING = (nome) => [
  `Olá, *${nome}*! `,
  `Aqui é do setor financeiro da *${COMPANY}*`
].join('\n')

// Ordem = prioridade de exibição na mensagem (mais urgente primeiro).
export const SECTIONS = {
  notary: {
    title: '🚨 *Atenção: parcelas vencidas há 3 dias*',
    intro: 'Identificamos que as parcelas abaixo estão vencidas há 3 dias:',
    totalLabel: 'Total pendente',
    footer: [
      '⚠️ Caso o pagamento não seja regularizado, o título poderá ser encaminhado para *protesto em cartório*, o que gera custos adicionais.',
      'Para evitar esse transtorno, entre em contato conosco para regularizar a situação o quanto antes.'
    ].join('\n')
  },
  overdue: {
    title: '⚠️ *Parcelas pendentes*',
    intro: 'Identificamos as seguintes parcelas pendentes:',
    totalLabel: 'Total pendente'
  },
  today: {
    title: '📅 *Vencimento hoje*',
    intro: 'Lembramos que você possui parcelas com vencimento *hoje*:'
  },
  upcoming: {
    title: '🔔 *Vencimentos próximos*',
    intro: 'Lembramos que você possui as seguintes parcelas com vencimento próximo:'
  }
}

export const CLOSING_PENDING =
  '_Caso já tenha realizado o pagamento, desconsidere esta mensagem. Para esclarecimentos, entre em contato com nosso setor financeiro._'

export const CLOSING_REMINDER =
  '_Esta é apenas uma mensagem de lembrete para ajudá-lo a manter seus pagamentos em dia. Caso já tenha realizado o pagamento, por favor, desconsidere este aviso._'

export const THANKS = 'Agradecemos pela confiança e parceria! 🤝'
