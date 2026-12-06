# Parecer de Código — Tarefa 2

**Veredito** — APONTAMENTOS

## Apontamentos (bloqueiam)

1. **O schema deixa a transação de instalação aberta.** O diff remove o `COMMIT;` do fim de `supabase/schema.sql` e mantém o `BEGIN;` na linha 4. Ao executar o arquivo sozinho via `psql`, o encerramento da conexão reverte a criação das tabelas, funções e políticas. Isso viola o contrato de provisionamento definido na arquitetura, §5.4. Em PGlite, confirmei que `public.rides` desaparece após um `ROLLBACK` executado depois da carga. Restaure o `COMMIT;` ao fim do arquivo. [schema.sql](/home/ddzin-dev/projects/utfgo/supabase/schema.sql:1050) · [architecture.md](/home/ddzin-dev/projects/utfgo/docs/architecture.md)

## Sugestões (não bloqueiam)

- Verificar a persistência do schema antes de executar as suítes SQL. As quatro execuções solicitadas passaram em PGlite. Nas duas que carregam o schema consolidado, a suíte roda na mesma sessão e enxerga os objetos ainda pendentes de commit.

## Observações fora do escopo deste diff

- Nenhuma. A concorrência com a confirmação de reservas pertence à Tarefa 3.
