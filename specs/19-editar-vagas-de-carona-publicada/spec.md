---
issue: 19
status: aprovada
---

# Spec — US12 — Editar Vagas de Carona Publicada

**Issue:** [#19 — US12 — Editar Vagas de Carona Publicada](https://github.com/giovanacassias/utfgo/issues/19)

**Regras de negócio:** US12 e RN36 do [PRD da branch da US05](https://github.com/giovanacassias/utfgo/blob/feature/18-publicacao-de-carona/docs/prd.md)

## Contexto

Como condutor, quero aumentar ou reduzir o total de vagas de uma carona que publiquei para ajustar a oferta de assentos com antecedência e cumprir as reservas já confirmadas.

A edição começa nos detalhes da carona, em `/caronas/:id`, a partir da tela entregue pela US05. O formulário exibe o total atual e permite informar o novo total. Ao salvar, a tela apresenta o total atualizado e as vagas disponíveis.

## Regras acordadas

- O condutor pode editar o total de vagas da própria carona enquanto ela estiver agendada (`SCHEDULED`) e faltarem mais de 60 minutos para a saída.
- O novo total deve ser um número inteiro entre 1 e 4 e ser maior ou igual ao número de reservas confirmadas (`CONFIRMED`). As vagas disponíveis são o novo total menos o número de reservas confirmadas.
- A redução preserva todas as solicitações pendentes (`PENDING`), mesmo quando elas superam o número de vagas disponíveis após a edição.
- Na gravação, o servidor valida a titularidade, o estado, o prazo, a faixa de valores e a contagem atual de reservas confirmadas. A validação e a atualização devem manter a capacidade consistente se uma reserva for confirmada durante a edição.
- Se o salvamento falhar, a tela mantém o valor digitado e informa o motivo quando ele puder ser determinado. Em falha de rede, oferece uma nova tentativa. Cada tentativa passa pelas regras vigentes naquele momento.

## Critérios de aceite

| Cenário | Resultado esperado |
| --- | --- |
| O condutor abre os detalhes de sua carona agendada com 61 minutos de antecedência. | A ação de editar vagas está disponível e o formulário mostra o total atual. |
| O condutor tenta salvar quando faltam exatamente 60 minutos ou menos, inclusive se abriu o formulário antes. | O servidor rejeita a alteração e a tela informa que o prazo terminou. |
| Outro usuário tenta editar a carona, ou o condutor tenta editar uma carona em um estado diferente de `SCHEDULED`. | O servidor rejeita a alteração. |
| Com uma reserva confirmada, o condutor aumenta o total de 2 para 4. | O total salvo é 4 e os detalhes exibem 3 vagas disponíveis. |
| Com duas reservas confirmadas e três solicitações pendentes, o condutor reduz o total de 4 para 2. | O total salvo é 2, os detalhes exibem 0 vagas disponíveis, e as duas reservas confirmadas e as três solicitações pendentes são preservadas. |
| Com duas reservas confirmadas, o condutor tenta reduzir o total para 1. | O servidor rejeita a alteração e a tela informa que o novo total precisa cobrir as reservas confirmadas. |
| O condutor informa um valor vazio, 0, 5 ou 2,5. | O formulário sinaliza um valor inválido. O servidor também rejeita esses valores caso sejam enviados diretamente. |
| Uma confirmação de reserva e uma redução de vagas concorrem. | O resultado gravado respeita o total de reservas confirmadas. Se a redução já não couber, o servidor a rejeita e a tela informa o conflito. |
| A conexão falha durante o salvamento. | A tela informa que não conseguiu confirmar o salvamento, mantém o valor digitado e permite tentar novamente. |

## Escopo

A entrega cobre a alteração do total de vagas e a atualização de sua exibição nos detalhes. Aceitar ou recusar solicitações pertence à US11, editar horário pertence à US12b e cancelar a carona pertence à US13.
