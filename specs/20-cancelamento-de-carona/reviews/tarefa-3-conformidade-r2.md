# Parecer de Conformidade — Tarefa 3

**Veredito:** APROVADO

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA1 — Ação em `/caronas/:id` para o dono autenticado, antes da saída, com desistência sem gravação | atendido | `ride-details.page.spec.ts:536`, `:554`, `:561` |
| Confirmação — Informa a janela de 60 minutos, os 2 pontos e a devolução das fichas | atendido | `ride-details.page.ts:193` |
| CA2 e CA3 — Detalhes exibem os pontos e as devoluções conforme a resposta do serviço | atendido | `ride-details.page.spec.ts:588`, `:702` |
| CA4 — Ação restrita ao dono de carona agendada e aviso quando o servidor informa que ela já estava cancelada | atendido | `ride-details.page.spec.ts:561`, `:579`, `:737` |
| CA5 — Confirmação aberta no horário da saída apresenta o motivo da recusa do servidor | atendido | `ride-details.page.spec.ts:716` |
| CA6 e CA8 — Bloqueio de envio duplicado e nova tentativa após falha recuperável, inclusive após perda da resposta | atendido | `ride-details.page.spec.ts:588`, `:737` |
| CA9 — Detalhes passam a «Cancelada» após a confirmação. A lista move a carona para o histórico mesmo quando lê `SCHEDULED` antes da conclusão do POST | atendido | `ride-details.page.spec.ts:588`, `:638`, `:676` |
| US12 — Edição de vagas e navegação entre detalhes preservadas | atendido | `ride-details.page.spec.ts:763`, `:793`, `:823` |
| CA2–4, CA6 e CA7 — Autorização, janelas, penalidade e efeitos transacionais no banco | fora desta tarefa | Tarefa 1 |

As quatro suítes passaram, com 116 testes. `git diff --check` passou. Os arquivos não rastreados eram registros de revisão. A ordem de implementação dos testes não pode ser determinada pelo diff.

## Apontamentos
