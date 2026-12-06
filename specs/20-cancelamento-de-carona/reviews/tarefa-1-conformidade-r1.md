# Parecer de Conformidade — Tarefa 1

**Veredito:** APONTAMENTOS

## Critérios verificados

| Critério da spec | Situação | Onde |
| --- | --- | --- |
| 2 e 3. Cancelar a 61, 60 e 59 minutos, aplicar a penalidade correta e devolver o `tokenCost` por reserva em cada janela | não atendido na verificação das devoluções por janela | `supabase/tests/cancel_ride.sql:32`, `:49`, `:169` |
| 4. Restringir a RPC ao titular autenticado, rejeitar os estados inválidos e reconhecer um cancelamento anterior do próprio titular | atendido | `supabase/tests/cancel_ride.sql:70`, `:76`, `:116`, `:134` |
| 5. Recusar no horário de saída e usar o relógio do servidor após obter o bloqueio | atendido no servidor | `supabase/tests/cancel_ride.sql:76`, `supabase/tests/ride_cancel_concurrency.sh:179` |
| 6. Aplicar devoluções e pontos uma vez e manter carona e reservas consistentes sob concorrência | não atendido para gravações concorrentes de estados finais de reserva | `supabase/tests/ride_cancel_concurrency.sh:170`, `supabase/schema.sql:842`, `:1271` |
| 7. Devolver fichas das reservas pendentes e confirmadas, preservando as reservas já finalizadas | atendido | `supabase/tests/cancel_ride.sql:169`, `:180` |
| 8. Reverter toda a gravação em caso de falha e verificar novamente na próxima tentativa | atendido no servidor | `supabase/tests/cancel_ride.sql:195`, `supabase/tests/ride_cancel_concurrency.sh:184` |
| Impedir alteração direta da carona para `CANCELLED` pelo cliente e novas confirmações em carona cancelada | atendido | `supabase/tests/cancel_ride.sql:88`, `:100`, `:153` |
| Sincronizar o schema e preservar a capacidade e a edição de vagas | atendido nos dois bancos descartáveis | `supabase/schema.sql:1099`, `supabase/tests/ride_seat_concurrency.sh` |
| 1 e 9, comunicação de falha e apresentação do horário encerrado na interface | fora desta tarefa | `specs/20-cancelamento-de-carona/spec.md:22`, `:29`, `:33`, `:36`, `:37` |

## Execução local

`migrations full` e `schema full` passaram em instâncias PostgreSQL descartáveis, incluindo as suítes de cancelamento, concorrência e edição de vagas.

## Apontamentos

1. **Uma gravação concorrente pode sobrescrever o estado cancelado de uma reserva após a devolução de fichas.** — `supabase/schema.sql:842`, `supabase/migrations/20261206063837_cancel_ride_transactionally.sql:175`  
   Critério violado em `specs/20-cancelamento-de-carona/spec.md:21` e `:34`.  
   Evidência no código. A guarda de atualização ainda permite ao condutor gravar `COMPLETED` ou `NO_SHOW` sem verificar o estado anterior da reserva. Como o novo gatilho só cobre destinos `PENDING` e `CONFIRMED`, uma gravação concorrente pode retomar após o bloqueio e mudar uma reserva para um estado final após o cancelamento ter devolvido as fichas. A suíte passou para a corrida com confirmação.

2. **O teste mede a soma dos estornos das três caronas.** — `supabase/tests/cancel_ride.sql:32`, `:49`, `:169`  
   Critério violado em `specs/20-cancelamento-de-carona/spec.md:30` e `:31`.  
   Evidência no teste. As três caronas compartilham a mesma distribuição de passageiros e custos. Como o saldo só é comparado após a sequência completa, um estorno a mais em uma janela pode compensar um estorno a menos em outra e manter o teste verde.
