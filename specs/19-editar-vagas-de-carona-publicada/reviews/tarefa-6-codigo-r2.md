# Parecer de Código — Tarefa 6, segunda rodada

**Veredito:** APONTAMENTOS

## Apontamentos (bloqueiam)

1. **A resposta do salvamento pode se perder durante o retorno à carona.** [ride.service.ts](//wsl.localhost/Ubuntu/home/ddzin-dev/projects/utfgo/apps/web/src/app/features/rides/services/ride.service.ts:184), [ride-details.page.ts](//wsl.localhost/Ubuntu/home/ddzin-dev/projects/utfgo/apps/web/src/app/features/rides/pages/ride-details/ride-details.page.ts:181)  
   **Regra violada.** O estado reativo da integração (§2.1 de `docs/architecture.md`) guarda a pendência por conta e carona, mas entrega a conclusão apenas à página inscrita naquele momento. A tarefa exige atualizar os detalhes com a resposta ou preservar o valor em caso de falha.  
   **Prejuízo concreto.** Ao voltar a A, o `GET` pode ler o total antigo e ficar aguardando a contagem de reservas. Se o `POST` terminar nesse intervalo, a página de A ainda não consegue aplicar a resposta. A navegação termina exibindo o total antigo, que também preenche o formulário. Se a resposta for uma falha, o erro e o valor digitado se perdem. Os testes de retorno entregam a resposta do `POST` após a ativação de A.

## Sugestões (não bloqueiam)

- Nenhuma.

## Observações fora do escopo deste diff

- Nenhuma.

## Verificação

O bloqueio original foi corrigido. Voltar a A enquanto seu `POST` está pendente impede outro envio, inclusive se a página foi recriada. Os 70 testes de detalhes, rotas e serviço passaram, assim como `git diff --check`. Li os três registros não rastreados da primeira rodada. A perda de resposta durante o carregamento foi identificada por inspeção do fluxo.
