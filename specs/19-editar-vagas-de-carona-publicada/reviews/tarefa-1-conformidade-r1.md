# Parecer de Conformidade — Tarefa 1

**Veredito:** APROVADO

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| O servidor aceita a edição pelo dono autenticado de uma carona `SCHEDULED` a 61 minutos da saída. | atendido | `supabase/tests/update_ride_total_seats.sql:67` |
| O servidor rejeita outro usuário e ausência de sessão. | atendido | `supabase/tests/update_ride_total_seats.sql:84`, `supabase/tests/update_ride_total_seats.sql:127` |
| O servidor rejeita carona fora de `SCHEDULED` e edição a exatamente 60 minutos ou menos. | atendido | `supabase/tests/update_ride_total_seats.sql:34` |
| A operação recebe somente o ID da carona e o novo total. As mesmas regras se aplicam à atualização direta de `total_seats`. | atendido | `supabase/migrations/20261206001916_enforce_ride_seat_edit_window.sql:31` |
| O prazo é revalidado após espera por bloqueio. | atendido | `supabase/migrations/20261206001916_enforce_ride_seat_edit_window.sql:20` |
| Validação de valores e reservas, concorrência com confirmação de reserva e comportamento da tela. | fora desta tarefa | `specs/19-editar-vagas-de-carona-publicada/spec.md:21`, `specs/19-editar-vagas-de-carona-publicada/spec.md:30` |

O teste SQL versionado passou em PGlite e PostgreSQL 18. Em um teste separado no PostgreSQL 18, a RPC e a atualização direta iniciaram com mais de 60 minutos de antecedência, cruzaram o limite enquanto aguardavam o bloqueio e retornaram `PT409` após a liberação da linha. O total persistido permaneceu em 2.

## Apontamentos
