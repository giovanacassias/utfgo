# Auditoria Final — Issue #20

**Veredito — NÃO PRONTO.** No HEAD `9183d3b`, uma gravação privilegiada concorrente pode registrar como concluída uma reserva cuja carona foi cancelada e cujas fichas já foram devolvidas.

## Critérios de aceite da spec

| # | Critério | Situação | Evidência |
| --- | --- | --- | --- |
| 1 | Titular confirma ou desiste sem gravar | Atendido | `ride-details.page.spec.ts:536`, `:561` |
| 2 | A 61 ou 60 minutos, cancela e devolve o `tokenCost` sem pontos | Atendido | `cancel_ride.sql:112`, `:129` |
| 3 | A 59 minutos, devolve as fichas e aplica exatamente 2 pontos | Atendido | `cancel_ride.sql:114`, `:121`, `:129` |
| 4 | Rejeita visitante, não titular e estados inválidos. Reconhece uma repetição do titular | Atendido | `cancel_ride.sql:146`, `:152`, `:202`, `:218` |
| 5 | Na saída, recusa a confirmação aberta e informa o motivo | Atendido | `ride-details.page.spec.ts:716`, `ride_cancel_concurrency.sh:184` |
| 6 | Repetição e gravações concorrentes preservam estados e aplicam os efeitos uma vez | **Parcial** | A suíte cobre repetição e gravações autenticadas. O teste adicional com executor privilegiado terminou em `CANCELLED\|COMPLETED\|3\|2` |
| 7 | Estorna apenas reservas pendentes e confirmadas | Atendido | `cancel_ride.sql:129`, `:265` |
| 8 | Falha reverte a transação, mantém a confirmação aberta e permite nova tentativa | Atendido | `cancel_ride.sql:282`, `ride-details.page.spec.ts:737`, `ride_cancel_concurrency.sh:189` |
| 9 | Detalhes mostram a carona cancelada e a lista a move para o histórico | Atendido | `ride-details.page.spec.ts:588`, `:637` |

## Pendência que bloqueia o PR

O gatilho em `20261206063837_cancel_ride_transactionally.sql:201` só verifica mudanças para estados finais quando o papel efetivo é `anon` ou `authenticated`. No PostgreSQL descartável, a atualização privilegiada aguardou o cancelamento terminar e depois gravou `COMPLETED`. A devolução de 3 fichas e a aplicação de 2 pontos permaneceram registradas. O cenário usa o papel efetivo de uma rotina privilegiada. O checkout ainda não possui a rotina de conclusão.

## Verificações locais

- Suíte web completa com **504 testes aprovados em 38 arquivos**.
- SQL e concorrência aprovados em `migrations full` e `schema full`, incluindo a regressão da US12. O cenário privilegiado adicional falhou independentemente.
- A comparação com `origin/develop` isolou a #20. `git diff --check` passou em `apps` e `supabase` e apontou seis linhas com espaços finais em dois pareceres históricos.
- A interface foi exercitada com HTTP simulado e a RPC diretamente em PostgreSQL descartável. O contrato via PostgREST e a aplicação no Supabase remoto seguem sem verificação.

## Documentação

- `docs/prd.md:102` e `:148` precisam explicitar a isenção com 60 minutos ou mais e a devolução nas duas janelas. `Ready` condiz com o estado da entrega.
- `docs/architecture.md:314` precisa registrar a rota, o contrato da RPC, a transação e o alcance da validação local.
- `specs/README.md` precisa incluir a #20 e registrar o estado local com aceite humano pendente. O frontmatter `rascunho` foi mantido conforme a decisão do usuário.
- `docs/checklist.md:117`, `:170` e `:171` ainda descrevem caronas e histórico como provisórios. O registro acadêmico e a implantação permanecem pendentes.
- A US06 segue em `Draft`. Os testes SQL criam as reservas diretamente e exercitam o estorno com o `tokenCost`. A integração entre retenção e devolução ainda depende do fluxo de reserva.

## Matéria-prima para a seção “O que este PR faz e por quê”

- Confirmação de cancelamento nos detalhes da carona, com informação sobre devolução e penalidade.
- RPC autenticada com validação de titularidade, estado e horário após o bloqueio.
- Estorno por reserva e eventual penalidade na mesma transação, com retorno idempotente.
- Atualização dos detalhes e do histórico após a confirmação do servidor, inclusive quando a lista abriu durante a gravação.

## Fechamento

**Veredito atualizado — PRONTO PARA PR após o aceite humano.** Os nove critérios de aceite passaram na verificação local. A correção fecha o bloqueio do critério 6. Se o cancelamento ocorre primeiro, o banco rejeita a alteração posterior da reserva para `COMPLETED` ou `NO_SHOW`. Se a transição terminal ocorre primeiro, o cancelamento preserva a reserva e não devolve suas fichas.

`migrations full` e `schema full` passaram, incluindo os quatro cenários de concorrência com `service_role` e a regressão da US12. O `git diff --check` da correção passou. O frontend segue no mesmo estado da execução anterior, em que os 504 testes passaram.

O PRD mantém a US13 como `Ready` e documenta a isenção aos 60 minutos. A arquitetura e o índice refletem a implementação local. A spec permanece em `rascunho` para o aceite humano antes da publicação. A aplicação no Supabase remoto e a verificação via PostgREST real seguem pendentes.
