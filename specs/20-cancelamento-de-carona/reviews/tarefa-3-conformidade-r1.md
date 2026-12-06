# Parecer de Conformidade — Tarefa 3

**Veredito:** APONTAMENTOS

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA1 — Ação em `/caronas/:id` para o dono autenticado, antes da saída, com desistência sem gravação | atendido | `ride-details.page.spec.ts:536`, `:554`, `:561` |
| Regra da confirmação — Informa a janela de 60 minutos, os 2 pontos e a devolução das fichas | atendido | `ride-details.page.ts:193` |
| CA2 e CA3 — Detalhes exibem o resultado de pontos e devoluções recebido do servidor | atendido | `ride-details.page.spec.ts:588`, `:638` |
| CA4 — Interface restringe a ação ao dono da carona agendada e informa quando ela já estava cancelada | atendido | `ride-details.page.spec.ts:561`, `:579`, `:673` |
| CA5 — Confirmação aberta no horário da saída exibe o motivo da recusa do servidor | atendido | `ride-details.page.spec.ts:652` |
| CA6 e CA8 — Bloqueia o envio duplicado e permite nova tentativa após falha recuperável, inclusive após perda da resposta | atendido | `ride-details.page.spec.ts:588`, `:673` |
| CA2–4, CA6 e CA7 — Autorização, janela, devoluções, penalidade e efeitos transacionais no banco | fora desta tarefa | Tarefa 1 |
| CA9 — Detalhes mudam para «Cancelada» após confirmação do servidor | atendido | `ride-details.page.spec.ts:588` |
| CA9 — «Minhas caronas» apresenta a carona cancelada no histórico | não atendido quando a lista abre antes da confirmação | `ride-details.page.ts:54`, `rides-list.page.ts:146`, `:152` |
| US12 — Edição de vagas e navegação entre detalhes continuam funcionando | atendido | `ride-details.page.spec.ts:699`, `:729`, `:759` |

## Apontamentos

1. **A lista pode manter a carona como agendada após o servidor confirmar o cancelamento.** — `rides-list.page.ts:152`  
   Critério violado: `specs/20-cancelamento-de-carona/spec.md:22` e `:37` exigem que a carona confirmada como cancelada apareça no histórico.  
   Evidência: o link «Voltar para minhas caronas» continua disponível durante o POST. Se a leitura da lista retornar `SCHEDULED` enquanto o POST está pendente, o componente apresenta a carona entre as próximas. A lista carrega uma vez e não recebe o resultado posterior do cancelamento. O teste em `ride-details.page.spec.ts:612` só abre a lista depois de concluir o POST.

Os 76 testes de detalhes, lista e rotas passaram. `git diff --check` passou e não havia arquivos não rastreados. A ordem em que os testes e a implementação foram escritos não é verificável pelo diff. A revisão não alterou arquivos do repositório nem o remoto.
