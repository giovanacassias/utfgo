# Parecer de Código — Tarefa 6

**Veredito:** APROVADO

## Apontamentos (bloqueiam)
*(Nenhum apontamento bloqueante.)*

## Sugestões (não bloqueiam)
- **`apps/web/src/app/features/wallet/services/wallet.service.ts:696-704` (`clearWalletState`):** ao encerrar ou trocar de sessão, `clearWalletState()` limpa usuário, carteira, pedidos, pagamentos e seleção ativa, mas mantém `_draftTokensCount` e `_statementFilter` em memória. Resetar `_draftTokensCount.set(null)` (e opcionalmente `_statementFilter.set('ALL')`) evita que rascunho de compra ou filtro de extrato de um usuário anterior permaneça ativo se outro usuário entrar na mesma aba sem recarregar a página.
- **`apps/web/src/app/features/wallet/services/wallet.service.ts:267-279` (`loadWalletData` no bloco `catch`):** caso a sessão troque de um usuário A para um usuário B enquanto a requisição do usuário A ainda está em voo e falha, `this.getAuthenticatedUserId()` será truthy (usuário B) e o serviço registrará o erro de rede da requisição do usuário A. Verificar `this.getAuthenticatedUserId() !== userId` antes de gravar `_error` (como já é feito no caminho de sucesso na linha 246) elimina essa condição de corrida.

## Observações fora do escopo deste diff
- `apps/web/src/app/features/wallet/pages/buy-tokens/buy-tokens.page.spec.ts` e `apps/web/src/app/features/wallet/pages/wallet-overview/wallet-overview.page.spec.ts` mantêm `'user-1'` em objetos de fixture (sem importação de `SIMULATED_USER_ID`, pois dublam `WalletService` diretamente).
- Na execução de `npm test` registrada no log, constam emissões pré-existentes em `stderr` fora do escopo da carteira (`NG0956` em `register.page.spec.ts` e `password-strength-bar.component.spec.ts`; `ReferenceError: IntersectionObserver is not defined` em `auth.guard.spec.ts` e `home.page.spec.ts`), candidatas a Issue de manutenção.