# Parecer de Conformidade — Tarefa 1, rodada 3

**Veredito:** APROVADO

## Critérios verificados

| Critério | Situação | Onde |
| --- | --- | --- |
| 6. O cancelamento vence a disputa com o `service_role` | atendido. O banco recusa `COMPLETED` e `NO_SHOW`, mantém a reserva cancelada, devolve 3 fichas e aplica 2 pontos uma vez. | `supabase/tests/ride_cancel_concurrency.sh:180` |
| 6. A finalização pelo `service_role` vence a disputa | atendido. O banco preserva `COMPLETED` ou `NO_SHOW`, cancela a carona com 2 pontos e conserva o saldo do passageiro. | `supabase/tests/ride_cancel_concurrency.sh:189` |
| 6. Um pedido concorrente repete o cancelamento | atendido. O segundo pedido reconhece o cancelamento e mantém os efeitos da primeira gravação. | `supabase/tests/ride_cancel_concurrency.sh:170` |

As suítes `migrations full` e `schema full` passaram em PostgreSQL local descartável. A proteção é idêntica na migração e no schema consolidado.

## Apontamentos
