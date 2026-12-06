# Parecer de Código — Tarefa 5

**Veredito:** APROVADO

## Apontamentos (bloqueiam)

Nenhum. Publicação e edição usam o mesmo conjunto de validadores de vagas. Os limites também são compartilhados pelos campos numéricos e pela validação de publicação. [Validadores compartilhados](<//wsl.localhost/Ubuntu/home/ddzin-dev/projects/utfgo/apps/web/src/app/features/rides/total-seats-validators.ts:8>)

## Sugestões (não bloqueiam)

- Derivar o relógio do `departure_time` enviado ao resolver nos testes de fronteira. Isso evita que uma alteração em uma das duas datas de teste desloque os cenários de 61 e 60 minutos. [Teste](<//wsl.localhost/Ubuntu/home/ddzin-dev/projects/utfgo/apps/web/src/app/features/rides/pages/ride-details/ride-details.page.spec.ts:100>)

## Observações fora do escopo deste diff

Nenhuma.

## Verificação

Os 46 testes passaram nos três arquivos solicitados. `git diff --check` passou. O status confirmou que o novo arquivo de validadores ainda está sem rastreamento.
