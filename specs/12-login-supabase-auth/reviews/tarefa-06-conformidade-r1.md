# Parecer de Conformidade — Tarefa 6
**Veredito:** APROVADO

## Critérios verificados
| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA12 — Remoção de `SIMULATED_USER_ID` em `wallet.model.ts` e `WalletService` | atendido | `apps/web/src/app/features/wallet/models/wallet.model.ts:1-4`, `apps/web/src/app/features/wallet/models/wallet.model.spec.ts:25-31` |
| CA12 — Carregamento da carteira/usuário/pedidos com `user.id` da sessão ativa em `AuthService` | atendido | `apps/web/src/app/features/wallet/services/wallet.service.ts:54,219-266,681-683`, `apps/web/src/app/features/wallet/services/wallet.service.spec.ts:849-877` |
| CA12 — Criação de pedidos usando `user.id` da sessão ativa em `AuthService` | atendido | `apps/web/src/app/features/wallet/services/wallet.service.ts:294-326`, `apps/web/src/app/features/wallet/services/wallet.service.spec.ts:471-481` |
| Tarefa 6 — Tratamento claro da ausência de sessão autenticada e troca/encerramento de sessão | atendido | `apps/web/src/app/features/wallet/services/wallet.service.ts:19-20,82-89,220-224,246-252,268-272,685-704`, `apps/web/src/app/features/wallet/services/wallet.service.spec.ts:879-956` |
| CA14 — Suíte completa executada sem chamadas reais ao Supabase (sessão mockada nos testes da carteira e `SUPABASE_CLIENT` nos testes de autenticação) | atendido | `apps/web/src/app/features/wallet/pages/card-payment/card-payment.page.spec.ts`, `apps/web/src/app/features/wallet/pages/payment-approved/payment-approved.page.spec.ts`, `apps/web/src/app/features/wallet/pages/payment-failed/payment-failed.page.spec.ts`, `apps/web/src/app/features/wallet/pages/payment-method/payment-method.page.spec.ts`, `apps/web/src/app/features/wallet/pages/pix-payment/pix-payment.page.spec.ts`, `npm test` (30 arquivos, 447 testes passando) |
| CA1–CA11, CA13, CA15 — Demais critérios da spec (fora da Tarefa 6) | fora desta tarefa | — |

## Apontamentos
