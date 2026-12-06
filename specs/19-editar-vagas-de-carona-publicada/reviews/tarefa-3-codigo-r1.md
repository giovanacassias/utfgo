# Parecer de Código — Tarefa 3

**Veredito** — APROVADO

## Apontamentos (bloqueiam)

Nenhum. A confirmação e a redução disputam o bloqueio da mesma carona. O gatilho aplica o limite à confirmação pelo condutor e aos caminhos privilegiados de inserção e alteração de reservas, preservando os grants e as políticas RLS da arquitetura.

## Sugestões (não bloqueiam)

- Exercitar a disputa em `REPEATABLE READ` para verificar por teste o motivo de gravar uma nova versão da carona.
- Exercitar uma inserção privilegiada de reserva `CONFIRMED` com a carona cheia. A suíte atual testa a atualização de `PENDING` para `CONFIRMED`.

## Verificação

Reproduzi os três cenários de concorrência e as regressões SQL das Tarefas 1 e 2 em PostgreSQL 18 descartável, tanto com o histórico de migrações quanto com `supabase/schema.sql`. Todos passaram.

## Observações fora do escopo deste diff

Nenhuma.
