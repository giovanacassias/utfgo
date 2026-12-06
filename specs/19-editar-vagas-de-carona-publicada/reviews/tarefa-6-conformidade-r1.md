# Parecer de Conformidade — Tarefa 6

**Veredito:** APONTAMENTOS

## Critérios verificados

| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| Salvar pela rota `/caronas/:id` usando o `RideService`. | atendido | `app.routes.spec.ts:182`, `ride-details.page.ts:223` |
| Impedir envio duplicado enquanto a resposta está pendente. | não atendido | `ride-details.page.ts:165`, `ride-details.page.ts:211` |
| Exibir o total e as vagas disponíveis devolvidos pelo servidor após aumento ou redução. | atendido | `ride-details.page.spec.ts:207`, `ride-details.page.ts:235` |
| Informar o prazo encerrado com o formulário aberto e preservar o valor digitado. | atendido | `ride-details.page.spec.ts:238` |
| Informar o conflito de capacidade e preservar o valor digitado. | atendido | `ride-details.page.spec.ts:260` |
| Informar a falha de rede, preservar o valor e enviar uma nova requisição na tentativa seguinte. | atendido | `ride-details.page.spec.ts:281` |
| Anunciar sucesso e erro com os padrões de feedback existentes. | atendido | `ride-details.page.ts:76`, `ride-details.page.ts:115` |
| Preservar as reservas e manter a capacidade consistente sob concorrência no banco. | fora desta tarefa | `spec.md:22`, `spec.md:23` |

Os 47 testes solicitados passaram nas duas suítes.

## Apontamentos

1. **Voltar à mesma carona em uma rota reaproveitada permite repetir um envio pendente** — `ride-details.page.ts:165`  
   Critério violado: “impedir envio duplicado enquanto a resposta está pendente”.  
   Evidência: o teste em `ride-details.page.spec.ts:326` mostra que a troca de ID reaproveita o componente e que a primeira requisição segue pendente. Ao navegar de A para B e voltar a A antes da resposta, a mudança de `details` reinicia `seatSave` como `idle`, e a proteção do formulário volta a permitir um POST para A. O teste existente troca de A para B e salva em B, deixando o retorno a A sem cobertura.
