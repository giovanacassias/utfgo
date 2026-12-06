# Parecer de Conformidade — Tarefa 4

**Veredito:** APROVADO

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| A chamada autenticada usa o interceptor e envia o ID da carona e o novo total ao endereço PostgREST. | atendido | `ride.service.ts:130`, `ride.service.spec.ts:315`, `app.config.ts:14` |
| O teste comprova que o total e as vagas livres vêm da resposta. Envia `4` e verifica os valores retornados, `3` e `2`. | atendido | `ride.service.spec.ts:318` |
| O serviço disponibiliza à página o total e as vagas livres confirmados pelo servidor. | atendido | `ride.service.ts:141` |
| A ausência de sessão impede o envio. | atendido | `ride.service.ts:125`, `ride.service.spec.ts:327` |
| Prazo expirado, conflito de capacidade e falha de rede retornam mensagens para o condutor. | atendido | `ride.service.ts:237`, `ride.service.spec.ts:339` |

Os 20 testes do `RideService` passaram na segunda rodada.

## Apontamentos
