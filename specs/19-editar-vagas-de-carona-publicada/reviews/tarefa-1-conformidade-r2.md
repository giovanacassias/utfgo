# Parecer de Conformidade — Tarefa 1

**Veredito:** APROVADO

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| O dono autenticado consegue editar uma carona `SCHEDULED` a 61 minutos da saída. | atendido | `supabase/tests/update_ride_total_seats.sql:67` |
| O servidor rejeita outro usuário e ausência de sessão. | atendido | `supabase/tests/update_ride_total_seats.sql:84`, `supabase/tests/update_ride_total_seats.sql:127` |
| O servidor rejeita a edição fora de `SCHEDULED` ou a 60 minutos ou menos da saída. | atendido | `supabase/tests/update_ride_total_seats.sql:34` |
| A operação recebe apenas o ID e o novo total. A atualização direta de `total_seats` passa pelas mesmas regras de autorização, estado e prazo. | atendido | `supabase/migrations/20261206001916_enforce_ride_seat_edit_window.sql:31` |
| O servidor revalida o prazo após espera por bloqueio. | atendido | `supabase/migrations/20261206001916_enforce_ride_seat_edit_window.sql:20`. No teste da primeira rodada em PostgreSQL 18, a operação e a atualização direta cruzaram o limite durante a espera, retornaram `PT409` e preservaram o total gravado. |
| O snapshot aplica as mesmas regras da migração. | atendido | `supabase/schema.sql:972`. O bloco SQL coincide com a migração e o teste versionado passou em PGlite tanto pelo snapshot quanto pela cadeia de migrações. |
| Validação do valor e das reservas, concorrência com confirmação e comportamento da tela. | fora desta tarefa | `specs/19-editar-vagas-de-carona-publicada/spec.md:21`, `specs/19-editar-vagas-de-carona-publicada/spec.md:30` |

## Apontamentos
