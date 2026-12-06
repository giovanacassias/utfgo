# Parecer de Conformidade — Tarefa 1

**Veredito:** APROVADO

## Critérios verificados

| Critério | Situação | Onde |
| --- | --- | --- |
| 2 e 3. Devolver o `tokenCost` em cada janela, com zero pontos a 61 e 60 minutos e 2 pontos a 59 minutos | atendido. O teste confere o saldo de cada passageiro antes do próximo cancelamento. | `supabase/tests/cancel_ride.sql:112`, `:129` |
| 4. Restringir a RPC ao titular autenticado, rejeitar estados inválidos e reconhecer uma repetição autorizada | atendido | `supabase/tests/cancel_ride.sql:146`, `:152`, `:202`, `:218` |
| 5. Recusar no horário de saída, inclusive quando ele chega durante a espera pelo bloqueio | atendido no servidor | `supabase/tests/cancel_ride.sql:152`, `supabase/tests/ride_cancel_concurrency.sh:184` |
| 6. Aplicar fichas e pontos uma vez e preservar a consistência sob concorrência | atendido. A corrida com `COMPLETED` preservou a reserva cancelada, o estorno e a penalidade. Escritas diretas para `COMPLETED` e `NO_SHOW` foram rejeitadas. | `supabase/tests/ride_cancel_concurrency.sh:170`, `:176`, `supabase/tests/cancel_ride.sql:184` |
| 7. Estornar apenas reservas pendentes ou confirmadas e preservar as já finalizadas | atendido | `supabase/tests/cancel_ride.sql:129`, `:265` |
| 8. Reverter os efeitos em caso de falha e verificar novamente na próxima tentativa | atendido no servidor | `supabase/tests/cancel_ride.sql:282`, `supabase/tests/ride_cancel_concurrency.sh:189` |
| Restringir a edição direta do horário dentro da janela e impedir reabertura pelo cliente | atendido. O teste também confirma que o reagendamento permitido continua funcionando. | `supabase/tests/cancel_ride.sql:50`, `:62`, `:80`, `:170` |
| Impedir cancelamento direto da carona e novas confirmações em carona cancelada | atendido | `supabase/tests/cancel_ride.sql:164`, `:176`, `:238` |
| Sincronizar o schema consolidado e preservar a edição de vagas | atendido nas duas execuções PostgreSQL | `supabase/schema.sql:1099`, `supabase/tests/ride_seat_concurrency.sh` |
| Critérios 1 e 9, aviso de saída e recuperação pela interface | fora desta tarefa | `specs/20-cancelamento-de-carona/spec.md:29`, `:33`, `:36`, `:37` |

As execuções `migrations full` e `schema full` passaram em instâncias PostgreSQL locais descartáveis. `git diff --check` também passou.

## Apontamentos
