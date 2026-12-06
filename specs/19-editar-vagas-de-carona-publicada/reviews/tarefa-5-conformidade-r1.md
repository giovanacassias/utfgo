# Parecer de Conformidade — Tarefa 5

**Veredito:** APROVADO

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| O condutor pode abrir o formulário aos 61 minutos e vê o total atual. | atendido | `ride-details.page.spec.ts:121` |
| A ação respeita titularidade, estado `SCHEDULED` e prazo superior a 60 minutos. | atendido | `ride-details.page.spec.ts:132`, `ride-details.page.spec.ts:154`, `ride-details.page.spec.ts:163` |
| O formulário reativo tem um campo numérico rotulado. | atendido | `ride-details.page.ts:85` |
| A tela sinaliza campo vazio, 0, 5 e 2,5 como inválidos. | atendido | `ride-details.page.spec.ts:170` |

Os 16 testes da página passaram. O diff permite verificar a cobertura, mas a ordem entre a escrita dos testes e a implementação não é verificável pelo diff.

## Apontamentos
