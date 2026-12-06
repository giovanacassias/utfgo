# Parecer de Conformidade — Tarefa 2

**Veredito:** APONTAMENTOS

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| O servidor aceita inteiros de 1 a 4 e rejeita valor ausente, 0, 5 e 2,5 (§ Regras acordadas e critérios de aceite). | atendido | `supabase/tests/update_ride_total_seats_capacity.sql:106` |
| Com uma reserva confirmada, a RPC aumenta o total de 2 para 4 e retorna 3 vagas disponíveis. | atendido | `supabase/tests/update_ride_total_seats_capacity.sql:73` |
| Com duas reservas confirmadas e três pendentes, a RPC reduz de 4 para 2, retorna 0 vagas disponíveis e preserva as cinco reservas. | atendido | `supabase/tests/update_ride_total_seats_capacity.sql:80` |
| Com duas reservas confirmadas, o servidor rejeita a redução para 1 e preserva o total anterior. | atendido | `supabase/tests/update_ride_total_seats_capacity.sql:87` |
| O schema de instalação nova grava as funções que aplicam as regras de capacidade. | não atendido | `supabase/schema.sql:1050` |

## Apontamentos

1. **A instalação pelo `schema.sql` deixa a transação aberta** — [`supabase/schema.sql`](//wsl.localhost/Ubuntu/home/ddzin-dev/projects/utfgo/supabase/schema.sql:1050)  
   Critério violado: `spec.md:23` exige que o servidor valide a faixa e a contagem atual na gravação. `docs/architecture.md:299` estabelece `supabase/schema.sql` como caminho de instalação em um projeto novo.  
   Evidência: o diff remove o `COMMIT;` e mantém o `BEGIN;` na linha 4. Se o arquivo for aplicado com `psql -f`, o encerramento da sessão desfaz a instalação. Os dois testes passaram em PGlite tanto pelo caminho das migrações quanto pelo caminho do schema. Neste último, o executor roda os testes na mesma conexão que carregou o schema, onde as funções ainda estão visíveis dentro da transação aberta.
