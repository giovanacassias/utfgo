# Parecer de Conformidade — Tarefa 3

**Veredito:** APROVADO

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| A confirmação e a redução disputam a mesma carona. A capacidade e a contagem são verificadas após o bloqueio. | atendido | `supabase/schema.sql:1001`, `supabase/schema.sql:1065` |
| Se a confirmação gravar primeiro e o novo total ficar abaixo do número de reservas confirmadas, a redução falha. | atendido | `supabase/tests/ride_seat_concurrency.sh:150` |
| Se a redução gravar primeiro, a confirmação falha quando esgota a capacidade e prossegue se ainda houver vaga. | atendido | `supabase/tests/ride_seat_concurrency.sh:158`, `supabase/tests/ride_seat_concurrency.sh:166` |
| O caminho existente de confirmação e os caminhos de redução por RPC e atualização direta são verificados com o papel `authenticated` assumido por `authenticator`. | atendido | `supabase/schema.sql:738`, `supabase/schema.sql:1092`, `supabase/tests/ride_seat_concurrency.sh:70` |
| A tela informa o conflito ao condutor. | fora desta tarefa | `specs/19-editar-vagas-de-carona-publicada/spec.md:37` |

Reproduzi os três cenários concorrentes e as duas suítes SQL de edição em PostgreSQL 18, com inicialização por migrações e por `schema.sql`. Todas passaram.

## Apontamentos
