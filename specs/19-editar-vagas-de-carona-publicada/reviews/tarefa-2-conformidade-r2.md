# Parecer de Conformidade — Tarefa 2

**Veredito:** APROVADO

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| O servidor aceita inteiros de 1 a 4 e rejeita valor ausente, 0, 5 e 2,5 antes da conversão para inteiro. | atendido | `supabase/migrations/20261206003044_validate_ride_seat_capacity.sql:49`, `supabase/tests/update_ride_total_seats_capacity.sql:106` |
| Com uma reserva confirmada, o servidor salva o aumento de 2 para 4 e retorna 3 vagas disponíveis. | atendido | `supabase/tests/update_ride_total_seats_capacity.sql:73` |
| Com duas reservas confirmadas e três pendentes, o servidor salva a redução de 4 para 2, retorna 0 vagas disponíveis e preserva as cinco reservas. | atendido | `supabase/tests/update_ride_total_seats_capacity.sql:80`, `supabase/tests/update_ride_total_seats_capacity.sql:100` |
| Com duas reservas confirmadas, o servidor rejeita reduzir para 1 e preserva o total gravado. | atendido | `supabase/tests/update_ride_total_seats_capacity.sql:87` |
| A mesma transação valida a contagem de `CONFIRMED`, grava o total e retorna a disponibilidade calculada. | atendido | `supabase/migrations/20261206003044_validate_ride_seat_capacity.sql:26`, `supabase/migrations/20261206003044_validate_ride_seat_capacity.sql:58` |
| A instalação nova confirma a transação do schema, com `public.rides` acessível após `ROLLBACK` no verificador e com a RPC exercitada pela suíte. | atendido | `supabase/schema.sql:1052` |

As duas suítes de SQL passaram no PGlite tanto pelo schema quanto pelas migrações. A verificação de persistência retornou `rides_persisted: 1`. A equipe também confirmou a instalação e as suítes em novas conexões no PostgreSQL 18.

## Apontamentos
