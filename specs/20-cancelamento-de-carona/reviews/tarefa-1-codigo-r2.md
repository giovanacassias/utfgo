# Parecer de Código — Tarefa 1, rodada 2

**Veredito — APROVADO**

## Apontamentos da rodada anterior

- **Histórico das reservas.** O cancelamento bloqueia a mudança concorrente para `COMPLETED`. Se a conclusão ocorrer primeiro, o cancelamento preserva `COMPLETED` e não devolve fichas daquela reserva. A suíte também confirma que o condutor não pode alterar uma reserva já reembolsada para `COMPLETED` ou `NO_SHOW`.
- **Devoluções por janela.** O teste verifica o saldo de cada passageiro imediatamente após os cancelamentos a 61, 60 e 59 minutos, com a identidade autenticada do próprio passageiro.
- **Prazo e reabertura.** O banco rejeita alterações tardias de horário e a reabertura de caronas terminais por clientes. A edição permitida de uma carona agendada continua coberta.

## Verificação

As suítes completas passaram com as migrações e com `supabase/schema.sql`, em PostgreSQL descartável com sockets exclusivos e TCP desativado. Os testes da US12 também passaram. Confirmei a equivalência entre a migração e o bloco do esquema consolidado. `git diff --check` passou. A revisão foi somente leitura.

## Sugestão

No teste de contenção, validar `55P03` pelo SQLSTATE evita depender do idioma do servidor.
