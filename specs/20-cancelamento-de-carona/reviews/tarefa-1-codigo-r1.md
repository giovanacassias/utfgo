# Parecer de Código — Tarefa 1

**Veredito: APONTAMENTOS**

## Apontamentos que bloqueiam

1. **Uma reserva reembolsada pode acabar registrada como concluída.** O novo trigger só verifica alterações para `PENDING` ou `CONFIRMED`. A regra de atualização existente ainda permite que o condutor mude uma reserva `CANCELLED` para `COMPLETED` ou `NO_SHOW`. Em PostgreSQL, a RPC cancelou a reserva e devolveu 3 fichas. Em seguida, a sessão do condutor registrou a reserva como `COMPLETED`, e repetir a RPC preservou esse estado e o crédito. Isso contraria a regra de histórico da arquitetura (§5.3) e a consistência exigida pelo critério 6 da US13. A proteção deve preservar o cancelamento da reserva quando a carona foi cancelada. [Trigger da migração](<//wsl.localhost/Ubuntu/home/ddzin-dev/projects/utfgo/supabase/migrations/20261206063837_cancel_ride_transactionally.sql:175>) · [Regra de atualização da reserva](<//wsl.localhost/Ubuntu/home/ddzin-dev/projects/utfgo/supabase/schema.sql:843>)

2. **A edição direta do horário permite evitar a nova penalidade.** A RPC verifica o horário atual da carona, mas a permissão existente permite que o condutor altere `departure_time` dentro da janela proibida pelo PRD. Em uma sessão com o papel da aplicação, uma carona a 30 minutos da saída foi reagendada e cancelada com zero pontos. Uma carona expirada também pôde voltar a `SCHEDULED` com horário futuro e ser cancelada. O grant preexiste, mas seu efeito sobre as novas regras de cancelamento é concreto. A arquitetura (§5.3) exige que os prazos sejam garantidos no banco. [Grant de edição](<//wsl.localhost/Ubuntu/home/ddzin-dev/projects/utfgo/supabase/schema.sql:740>) · [Checagem da RPC](<//wsl.localhost/Ubuntu/home/ddzin-dev/projects/utfgo/supabase/migrations/20261206063837_cancel_ride_transactionally.sql:58>) · [PRD](<//wsl.localhost/Ubuntu/home/ddzin-dev/projects/utfgo/docs/prd.md:65>)

## Sugestão

- No teste de contenção, valide `55P03` pelo SQLSTATE. A mensagem textual do PostgreSQL pode variar conforme o idioma do servidor.

## Verificação

As suítes completas passaram tanto com as migrações quanto com `supabase/schema.sql`, em instâncias PostgreSQL descartáveis com sockets exclusivos e TCP desativado. Elas cobriram titularidade, estados, os limites de 61, 60 e 59 minutos, horário de saída, reembolso por `tokenCost`, penalidade, repetição, rollback, bloqueio da transição direta para `CANCELLED` e concorrência com confirmação. Os testes existentes da US12 também passaram. Os dois apontamentos foram confirmados em verificações adicionais usando o papel da aplicação. A revisão manteve o repositório e o ambiente remoto intactos.
