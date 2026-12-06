# Parecer de Código — Tarefa 1

**Veredito** — APONTAMENTOS

## Apontamentos (bloqueiam)

1. **O esquema consolidado deixa a edição de vagas sem a nova proteção.** A arquitetura define `supabase/schema.sql` como o caminho para recriar tabelas, funções e políticas em um projeto com Supabase Auth inicializado. O arquivo mantém a permissão de atualizar `total_seats`, mas a função de edição e o gatilho existem apenas na migração. Um banco criado pelo caminho documentado aceita que o dono altere diretamente o total fora da janela e fica sem a operação de edição. Sincronizar o esquema consolidado com a migração. [Arquitetura](//wsl.localhost/Ubuntu/home/ddzin-dev/projects/utfgo/docs/architecture.md:299) · [Esquema](//wsl.localhost/Ubuntu/home/ddzin-dev/projects/utfgo/supabase/schema.sql:740) · [Migração](//wsl.localhost/Ubuntu/home/ddzin-dev/projects/utfgo/supabase/migrations/20261206001916_enforce_ride_seat_edit_window.sql:31)

## Sugestões (não bloqueiam)

- Versionar um teste em duas sessões que inicie a edição antes do limite e libere o bloqueio depois dele. O teste atual congela o relógio em uma sessão e cobre os limites estáticos. A espera merece uma regressão própria porque `clock_timestamp()` precisa ser lido após a obtenção do bloqueio. [Teste SQL](//wsl.localhost/Ubuntu/home/ddzin-dev/projects/utfgo/supabase/tests/update_ride_total_seats.sql:5) · [Relógios do PostgreSQL](https://www.postgresql.org/docs/current/functions-datetime.html) · [Execução de gatilhos](https://www.postgresql.org/docs/current/trigger-definition.html)

## Observações fora do escopo deste diff

- As permissões existentes permitem atualizar `departure_time` e `status` separadamente. As regras dessas transições pertencem às histórias de edição de horário e de cancelamento. [Permissões existentes](//wsl.localhost/Ubuntu/home/ddzin-dev/projects/utfgo/supabase/migrations/20261205015416_revoke_unsafe_table_privileges.sql:35)

## Verificação

O teste SQL passou no PGlite em uma sessão, com as migrações do repositório e um esquema mínimo de autenticação. Nenhum arquivo foi alterado nesta revisão.
