# Parecer de Código — Tarefa 5

**Veredito:** APONTAMENTOS

## Apontamentos (bloqueiam)

1. **A edição duplica a validação de vagas usada na publicação.** As duas páginas definem o mesmo validador de inteiro e a mesma composição de preenchimento obrigatório e intervalo de 1 a 4. A regra de revisão reprova duplicação de regra existente, e `docs/architecture.md` §4 organiza a lógica da funcionalidade dentro da feature. Compartilhar os validadores em `rides` evita que uma mudança futura de faixa ou formato seja aplicada à publicação e esquecida na edição. [Edição](<//wsl.localhost/Ubuntu/home/ddzin-dev/projects/utfgo/apps/web/src/app/features/rides/pages/ride-details/ride-details.page.ts:144>) · [Publicação](<//wsl.localhost/Ubuntu/home/ddzin-dev/projects/utfgo/apps/web/src/app/features/rides/pages/ride-create/ride-create.page.ts:226>) · [Arquitetura](<//wsl.localhost/Ubuntu/home/ddzin-dev/projects/utfgo/docs/architecture.md:126>)

## Sugestões (não bloqueiam)

- Derivar o relógio de teste do `departure_time` da própria carona enviada ao resolver. Os cenários de 61 e 60 minutos calculam a antecedência com uma data e renderizam com outra representação do mesmo instante. Alterar uma das fixtures pode deslocar o teste da fronteira sem ficar evidente. [Teste](<//wsl.localhost/Ubuntu/home/ddzin-dev/projects/utfgo/apps/web/src/app/features/rides/pages/ride-details/ride-details.page.spec.ts:100>)

## Observações fora do escopo deste diff

Nenhuma.

## Verificação

Os 16 testes da página passaram. `git diff --check` passou, e o status listou somente os dois arquivos modificados da página, sem arquivos novos.
