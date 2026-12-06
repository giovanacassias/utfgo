# Auditoria Final — Issue #19

**Veredito: NÃO PRONTO.** Os nove critérios de comportamento passaram no commit `f314cb4`. Restam as atualizações de documentação do fechamento.

## Critérios de aceite da spec

| # | Critério | Situação | Evidência |
| --- | --- | --- | --- |
| 1 | Condutor abre a edição aos 61 minutos e vê o total atual | Aprovado | `ride-details.page.spec.ts:122` |
| 2 | Servidor rejeita aos 60 minutos ou menos e a tela informa o prazo encerrado, inclusive com o formulário aberto | Aprovado | `update_ride_total_seats.sql:38`, `ride-details.page.spec.ts:238` |
| 3 | Servidor rejeita edição por outro usuário ou em carona fora de `SCHEDULED` | Aprovado | `update_ride_total_seats.sql:38` e `:84` |
| 4 | Aumento de 2 para 4 com uma reserva confirmada mostra 3 vagas disponíveis | Aprovado | `update_ride_total_seats_capacity.sql:73`, `ride-details.page.spec.ts:206` |
| 5 | Redução de 4 para 2 mostra 0 vagas disponíveis e preserva duas confirmadas e três pendentes | Aprovado | `update_ride_total_seats_capacity.sql:80` e `:100`, `ride-details.page.spec.ts:206` |
| 6 | Redução abaixo do número de confirmadas é rejeitada com mensagem específica | Aprovado | `update_ride_total_seats_capacity.sql:87`, `ride-details.page.spec.ts:259` |
| 7 | Formulário e RPC rejeitam vazio, 0, 5 e 2,5 | Aprovado | `ride-details.page.spec.ts:171`, `update_ride_total_seats_capacity.sql:114` |
| 8 | Confirmação e redução concorrentes preservam a capacidade, com mensagem quando a redução perde a disputa | Aprovado | `ride_seat_concurrency.sh:149`, `ride-details.page.spec.ts:259` |
| 9 | Falha de rede informa que o salvamento não pôde ser confirmado, preserva o valor e oferece nova tentativa | Aprovado | `ride-details.page.spec.ts:281`, `ride.service.ts:296` |

## Pendências que bloqueiam o PR

**Comportamento.** Nenhuma identificada. A suíte Angular passou com 469 testes em 38 arquivos. No PostgreSQL 18 descartável, a instalação pelas migrações e a instalação pelo `schema.sql` passaram os testes SQL e as três corridas. O Angular usou respostas HTTP simuladas. A API do Supabase remoto ficou sem verificação.

**Escopo.** O diff com `origin/main` contém 430 arquivos, incluindo entregas anteriores. A comparação no GitHub confirmou que `develop` e a base `09722ea` têm o mesmo conteúdo, portanto `develop` é a base adequada para revisar o PR da US12. O delta da US12 mantém o fluxo de confirmação ou recusa, a edição de horário e o cancelamento fora da entrega. A spec não declara premissas que exijam TODO ou issue de acompanhamento.

## Documentação

- `docs/prd.md:100` ainda marca a US12 como `Ready`. Atualizar para `Live` conforme a definição do repositório e alinhar a descrição à edição do total, ao limite de 1 a 4 e ao piso das reservas confirmadas.
- `docs/architecture.md:298` e `:314` precisam registrar a edição em `/caronas/:id`, o retorno de total e vagas disponíveis da RPC, e a validação concorrente entre edição e confirmação. Registrar a situação da aplicação remota das migrações.
- `specs/README.md` precisa da entrada da issue #19 como implementada. O frontmatter `status: aprovada` da spec registra a aprovação humana e deve ser preservado.

## Matéria-prima para “O que este PR faz e por quê”

- Os detalhes da carona oferecem ao condutor um formulário preenchido com o total atual quando faltam mais de 60 minutos para a saída de uma carona agendada.
- A RPC valida titularidade, estado, prazo e capacidade na gravação e devolve o total salvo e as vagas disponíveis.
- Edição e confirmação se serializam pela mesma linha da carona para manter a capacidade consistente. Uma redução aceita preserva as reservas confirmadas e as solicitações pendentes.
- A tela apresenta a resposta do servidor e conserva o valor digitado quando o salvamento falha, permitindo uma nova tentativa após falha de rede.

## Fechamento

**Veredito atualizado: PRONTO PARA PR com base em `develop`.**

As três pendências documentais foram resolvidas. O PRD marca a US12 como `Live` e registra as regras de edição. A arquitetura documenta a rota, a RPC, a proteção contra concorrência e a verificação remota pendente. O índice registra a issue #19 como implementada.

Confirmei que `develop` tem o mesmo conteúdo da base auditada. O checkout mantém o commit de implementação `f314cb4`, com as três alterações documentais e o parecer de auditoria ainda locais.
