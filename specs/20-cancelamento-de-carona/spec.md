---
issue: 20
status: rascunho
---

# Spec — US13 — Cancelamento de Carona pelo Condutor

**Issue** [#20 — US13 — Cancelamento de Carona pelo Condutor](https://github.com/giovanacassias/utfgo/issues/20)

**Fonte de verdade** [PRD](../../docs/prd.md), US13, RN13/14, RN22, US06 e RN37/38.

## Objetivo

O condutor pode cancelar uma carona que publicou quando souber que não poderá oferecê-la. Os passageiros recuperam as fichas retidas pelas reservas afetadas, e a carona permanece no histórico como cancelada.

## Regras de negócio

- A ação começa nos detalhes em `/caronas/:id`. Somente a conta autenticada dona da carona pode cancelar uma carona `SCHEDULED` antes do horário de saída. O servidor verifica a condição no salvamento.
- O cancelamento com pelo menos 60 minutos de antecedência aplica zero pontos. Com menos de 60 minutos e antes da saída, acrescenta 2 pontos à carteira do condutor. Usar o relógio do servidor após obter o bloqueio da carona.
- Em qualquer uma das duas janelas, cada reserva `PENDING` ou `CONFIRMED` da carona passa a `CANCELLED` e o passageiro recebe integralmente o respectivo `tokenCost` na sua carteira de fichas. O fluxo usa o modelo de fichas já retidas da US06. Reservas em estados finais conservam seu histórico e saldo.
- Alteração da carona, cancelamento de reservas, devolução de fichas e eventual penalidade fazem parte de uma transação. Uma repetição da operação para a mesma carona cancelada é tratada como já concluída, sem repetir os efeitos. Gravações concorrentes devem respeitar esse mesmo resultado.
- Antes de enviar, a interface pede confirmação e informa a regra de penalidade e a devolução de fichas. O salvamento bloqueia envio duplicado. Após a resposta, os detalhes apresentam a carona cancelada e, na lista **Minhas caronas**, ela aparece no histórico. Em falha recuperável, a tela mantém a confirmação aberta e permite uma nova tentativa.
- A suspensão automática ao acumular pontos é a regra transversal RN17/19. A US13 registra os pontos na carteira. Cancelamento pelo passageiro, expiração por falta de início e devolução de dinheiro pelo gateway são fluxos próprios.

## Critérios de aceite

| # | Cenário | Resultado |
| --- | --- | --- |
| 1 | Dono autenticado abre os detalhes de uma carona agendada antes da saída. | Há uma ação de cancelamento com confirmação. Desistir da confirmação não envia gravação. |
| 2 | O dono confirma a 61 minutos ou exatamente 60 minutos. | A carona e suas reservas ativas ficam canceladas. Cada passageiro afetado recebe o seu `tokenCost` e a carteira do condutor não recebe pontos. |
| 3 | O dono confirma a 59 minutos. | As mesmas devoluções são registradas e o condutor recebe exatamente 2 pontos. |
| 4 | Outro usuário, visitante ou dono de carona fora de `SCHEDULED` tenta cancelar. | O servidor rejeita sem efeito. Uma repetição autorizada para a própria carona já cancelada retorna que o cancelamento já ocorreu. |
| 5 | O horário de saída chega com a confirmação aberta. | O servidor recusa a tentativa e a tela informa o motivo. |
| 6 | O cancelamento é repetido após perda de resposta ou concorre com outra gravação da mesma carona. | Carona e reservas permanecem consistentes. As fichas e os pontos são aplicados somente uma vez. |
| 7 | Há reservas pendentes, confirmadas e já finalizadas. | O cancelamento devolve fichas apenas das pendentes e confirmadas de acordo com cada reserva. |
| 8 | A gravação falha. | A interface informa que não confirmou o cancelamento e permite tentar novamente. Um novo envio faz outra verificação no servidor. |
| 9 | O cancelamento é confirmado pelo servidor. | Os detalhes mostram a carona cancelada e a listagem a organiza no histórico. |

## Decisões para revisão antes da publicação

O PRD distingue mais e menos de uma hora e não define o instante exato. Esta implementação trata exatamente 60 minutos como isento, em linha com o critério explícito de penalidade apenas abaixo de uma hora. A devolução de fichas atende aos passageiros em ambas as janelas. A janela de cancelamento termina na saída para preservar o fluxo de expiração por falta de início da RN22.

A execução local e a triagem foram autorizadas nesta conversa. O status do frontmatter fica disponível para o registro de aprovação humana antes da publicação.
