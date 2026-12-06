# Parecer de Conformidade — Tarefa 4

**Veredito:** APONTAMENTOS

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| O `POST` autenticado envia o ID da carona e o novo total pelo endereço PostgREST. | atendido | `ride.service.ts:130`, `ride.service.spec.ts:315`, `app.config.ts:14` |
| O serviço disponibiliza o total e as vagas livres confirmados pelo servidor. | atendido | `ride.service.ts:141`, `20261206003044_validate_ride_seat_capacity.sql:67` |
| O teste comprova que ambos os valores vêm da resposta. | não atendido | `ride.service.spec.ts:319` |
| A ausência de sessão impede o envio e retorna uma mensagem ao condutor. | atendido | `ride.service.ts:125`, `ride.service.spec.ts:327` |
| Prazo expirado, conflito de capacidade e falha de rede retornam mensagens que a página pode exibir. | atendido | `ride.service.ts:237`, `ride.service.spec.ts:339` |

## Apontamentos

1. **O teste de sucesso não verifica a origem do total retornado.** — `ride.service.spec.ts:319`  
   Critério violado: `plan.md:30` pede verificar que os dados retornados atualizam o total e as vagas livres.  
   Evidência: o teste envia `4` e simula `total_seats: 4`, portanto também passaria se o serviço devolvesse o valor enviado como `totalSeats`. A implementação usa `row.total_seats` e os 20 testes do `RideService` passaram.
