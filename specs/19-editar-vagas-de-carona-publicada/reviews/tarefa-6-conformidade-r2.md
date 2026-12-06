# Parecer de Conformidade — Tarefa 6

**Veredito:** APROVADO

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| Salvar pela rota `/caronas/:id` usando o `RideService`. | atendido | `app.routes.spec.ts:182`, `ride-details.page.ts:250` |
| Impedir envio duplicado enquanto a resposta está pendente, inclusive ao navegar de A para B e voltar para A. | atendido | `ride.service.ts:151`, `ride-details.page.spec.ts:353` |
| Exibir o total e as vagas disponíveis devolvidos pelo servidor, mesmo quando a resposta de B chega antes da de A. | atendido | `ride-details.page.spec.ts:207`, `ride-details.page.spec.ts:353` |
| Informar que o prazo terminou com o formulário aberto e preservar o valor digitado. | atendido | `ride-details.page.spec.ts:238` |
| Informar o conflito de capacidade e preservar o valor digitado. | atendido | `ride-details.page.spec.ts:260` |
| Informar a falha de rede, preservar o valor e fazer uma nova requisição ao tentar novamente. | atendido | `ride-details.page.spec.ts:281`, `ride-details.page.spec.ts:388` |
| Anunciar sucesso e erro com os padrões de feedback existentes. | atendido | `ride-details.page.ts:76`, `ride-details.page.ts:115` |
| Preservar reservas e manter a capacidade consistente sob concorrência no banco. | fora desta tarefa | `spec.md:22`, `spec.md:23` |

Os 70 testes solicitados passaram nas três suítes. A resposta de uma carona só atualiza o formulário e o feedback se os detalhes dessa carona estiverem ativos quando ela chega.

## Apontamentos
