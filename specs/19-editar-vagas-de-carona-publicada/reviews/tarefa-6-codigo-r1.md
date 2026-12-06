# Parecer de Código — Tarefa 6

**Veredito:** APONTAMENTOS

## Apontamentos (bloqueiam)

1. **Voltar à mesma carona permite outro envio enquanto o primeiro está pendente.** [ride-details.page.ts](//wsl.localhost/Ubuntu/home/ddzin-dev/projects/utfgo/apps/web/src/app/features/rides/pages/ride-details/ride-details.page.ts:165)  
   **Regra violada.** O estado reativo da página (§2.1 de `docs/architecture.md`) perde a informação usada para impedir envios duplicados, exigência explícita da tarefa 6. Ao navegar da carona A para B e voltar a A, `seatSave` volta a `idle`, enquanto a primeira requisição continua ativa na instância reutilizada.  
   **Prejuízo concreto.** A página permite um segundo `POST` para A. Se o servidor processar o primeiro por último, ele pode sobrescrever o valor mais recente, enquanto os detalhes seguem exibindo o resultado do segundo. O teste de navegação atual cobre a resposta de A chegando após a troca para B, mas termina em B.

## Sugestões (não bloqueiam)

- Nenhuma.

## Observações fora do escopo deste diff

- Nenhuma.

## Verificação

Os 47 testes de detalhes e rotas passaram. `git diff --check` passou e o status mostrou apenas os três arquivos modificados, sem arquivos não rastreados. O problema de reenvio foi identificado por inspeção do fluxo.
