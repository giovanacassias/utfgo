# Parecer de Código — Tarefa 3

**Veredito: APONTAMENTOS**

## Apontamentos que bloqueiam

1. **O cancelamento usa duas inscrições manuais para atualizar o estado da página.** A regra Angular local exige `toSignal()` na fronteira assíncrona e detalha o padrão reativo de `docs/architecture.md` §§ 2.1 e 4. Hoje, o envio e a retomada após navegação escrevem o mesmo resultado por caminhos com limpezas distintas. A correção deve preservar o POST em andamento no serviço e a retomada ao voltar aos detalhes. `ride-details.page.ts:319`, `ride-details.page.ts:438`, `.agents/rules/01-angular-strict-rules.md:13`.

## Sugestões que não bloqueiam

- Verificar o sucesso com teclado e leitor de tela. O botão de confirmação desaparece e a região `role="status"` entra no DOM já preenchida. Preservar o foco e atualizar uma região existente tornaria o resultado mais perceptível. `ride-details.page.ts:153`, `:215`.
- Cobrir a navegação para **Minhas caronas** enquanto o POST está em andamento. Se a lista ler os dados antes do commit, poderá manter a carona entre as próximas até uma nova leitura. O teste atual cobre a navegação após a confirmação. `rides-list.page.ts:152`.

## Observações fora do escopo do diff

- Os cartões da lista exibem vagas disponíveis mesmo em estados finais, inclusive para caronas canceladas. `rides-list.page.ts:120`.

## Verificação

As três suítes passaram, com **76 testes aprovados**. `git diff --check` passou. O diff compreende dois arquivos, sem arquivos não rastreados.
