# Parecer de Conformidade — Tarefa 6

**Veredito:** APROVADO

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| Salvar pela rota `/caronas/:id` usando o `RideService`. | atendido | `app.routes.spec.ts:182`, `ride-details.page.ts:252` |
| Impedir um segundo envio para a mesma carona enquanto o primeiro está pendente, inclusive no retorno A → B → A. | atendido | `ride.service.ts:145`, `ride-details.page.spec.ts:353` |
| Exibir o total e a disponibilidade devolvidos pelo servidor, inclusive quando o POST termina entre a leitura da carona e a consulta das reservas confirmadas. | atendido | `ride.service.ts:228`, `ride-details.page.spec.ts:413` |
| Informar que o prazo terminou com o formulário aberto e preservar o valor digitado. | atendido | `ride-details.page.spec.ts:238` |
| Informar o conflito de capacidade e preservar o valor digitado. | atendido | `ride-details.page.spec.ts:260` |
| Em falha de rede, preservar o valor, informar o erro e enviar nova requisição na tentativa seguinte, inclusive quando a falha chega antes da ativação da rota. | atendido | `ride-details.page.spec.ts:281`, `ride-details.page.spec.ts:438` |
| Usar a leitura atual do servidor quando o salvamento já terminou antes do início do retorno. | atendido | `ride-details.page.spec.ts:465` |
| Anunciar sucesso e erro com os padrões de feedback existentes. | atendido | `ride-details.page.ts:86`, `ride-details.page.ts:125` |
| Preservar reservas e manter a capacidade consistente sob concorrência no banco. | fora desta tarefa | `spec.md:22`, `spec.md:23` |

Os 73 testes passaram nas três suítes solicitadas. `git diff --check` também passou.

## Apontamentos
