# Auditoria Final — Issue #12
**Veredito:** PRONTO PARA PR

## Critérios de aceite da spec
| # | Critério | Situação | Evidência (arquivo:linha / teste) |
| --- | --- | --- | --- |
| CA1 | Criação de conta (`signUp`, sync `User` + `Wallet`, JWT e redirect) | Atendido | `apps/web/src/app/core/auth/auth.service.ts:51-111,250-327`; `apps/web/src/app/features/auth/pages/register/register.page.ts:279-305`; `auth.service.spec.ts` (26/26) / `register.page.spec.ts` (15/15) (`npm test`: 447/447) |
| CA2 | Login com e-mail e senha (`signInWithPassword`, sem mínimo local, JWT e redirect) | Atendido | `apps/web/src/app/core/auth/auth.service.ts:113-149`; `apps/web/src/app/features/auth/pages/login/login.page.ts:230-233,260-284`; `auth.service.spec.ts` / `login.page.spec.ts` (20/20) |
| CA3 | Persistência ao recarregar (`getSession()` antes da decisão dos guards) | Atendido | `apps/web/src/app/core/auth/auth.service.ts:151-168,179-248`; `apps/web/src/app/core/auth/auth.guard.ts:7-12,15-47`; `auth.guard.spec.ts` (15/15) |
| CA4 | Logout (`supabase.auth.signOut()`, limpa sessão e vai para `/entrar`) | Atendido | `apps/web/src/app/core/auth/auth.service.ts:170-177,337-343`; `apps/web/src/app/core/layout/app-shell/app-shell.component.ts:130-133`; `app-shell.component.spec.ts` (29/29) |
| CA5 | Mensagens de erro em português (sem revelar mínimo de 8 caracteres em `/entrar`) | Atendido | `apps/web/src/app/core/auth/auth.service.ts:18-28,349-367`; `apps/web/src/app/features/auth/pages/login/login.page.ts:100-104,167-171,246-254`; `apps/web/src/app/features/auth/pages/register/register.page.ts:154-158,202-224`; `login.page.spec.ts` / `register.page.spec.ts` / `auth.service.spec.ts` |
| CA6 | Rotas abertas vs. protegidas e remoção de `/validar-codigo` | Atendido | `apps/web/src/app/app.routes.ts:5-54`; `apps/web/src/app/features/auth/auth.routes.ts:5-26`; `apps/web/src/app/core/auth/auth.guard.ts:15-38`; `app.routes.spec.ts` (16/16) / `home.page.spec.ts` (7/7) |
| CA7 | Proteção contra open redirect e redirect de usuário já logado em `/entrar` e `/criar-conta` | Atendido | `apps/web/src/app/core/auth/return-url.util.ts:7-26`; `apps/web/src/app/core/auth/auth.guard.ts:41-47`; `apps/web/src/app/features/auth/auth.routes.ts:15,21`; `apps/web/src/app/features/auth/pages/login/login.page.ts:197-198,276`; `apps/web/src/app/features/auth/pages/register/register.page.ts:183-184,297`; `return-url.util.spec.ts` (3/3) |
| CA8 | Exclusividade de administrador em `/pontos-de-encontro` (`adminGuard`) | Atendido | `apps/web/src/app/app.routes.ts:34-40`; `apps/web/src/app/core/auth/auth.guard.ts:26-38`; `auth.guard.spec.ts` / `app.routes.spec.ts` |
| CA9 | Injeção automática de `Authorization: Bearer <access_token>` para `/api/...` | Atendido | `apps/web/src/app/core/auth/auth.interceptor.ts:9-25`; `apps/web/src/app/app.config.ts:23`; `auth.interceptor.spec.ts` (9/9) |
| CA10 | Isolamento de APIs externas (ex.: `https://viacep.com.br/...` sem `Authorization`) | Atendido | `apps/web/src/app/core/auth/auth.interceptor.ts:9-20`; `apps/web/src/app/features/meeting-points/services/cep.service.ts:11,43`; `auth.interceptor.spec.ts` |
| CA11 | Remoção do header manual em `MeetingPointsService` e tratamento centralizado de `401` | Atendido | `apps/web/src/app/features/meeting-points/services/meeting-points.service.ts:100-105,129-131`; `apps/web/src/app/core/auth/auth.interceptor.ts:27-35`; `meeting-points.service.spec.ts` (18/18) / `auth.interceptor.spec.ts` |
| CA12 | Carteira ligada à sessão real (remoção de `SIMULATED_USER_ID`) | Atendido | `apps/web/src/app/features/wallet/models/wallet.model.ts:1-5`; `apps/web/src/app/features/wallet/services/wallet.service.ts:54,82-89,219-283,678-690`; `wallet.model.spec.ts` (13/13) / `wallet.service.spec.ts` (39/39) |
| CA13 | Rotas administrativas em `apps/api/server.cjs` aceitando Bearer JWT do Supabase | Atendido | `apps/api/server.cjs:14-36,48-97,100,138-147`; `node --test apps/api/server.test.cjs` (4/4) |
| CA14 | Suíte inteira executando offline com `SUPABASE_CLIENT` mockado | Atendido | `apps/web/src/app/core/auth/supabase-client.token.ts:7-10`; `apps/web/src/app/core/auth/auth.service.ts:345-347`; `supabase-client.token.spec.ts` (3/3) e `npm test` (30 arquivos, 447 testes) |
| CA15 | Barra dinâmica de força de senha somente em `/criar-conta`, mostrar/ocultar senha em ambas e sem aviso antigo de PIN | Atendido | `apps/web/src/app/core/auth/password-strength.ts:10-66`; `apps/web/src/app/features/auth/components/password-strength-bar/password-strength-bar.component.ts:31-80`; `apps/web/src/app/features/auth/pages/register/register.page.ts:93-160,250-291`; `apps/web/src/app/features/auth/pages/login/login.page.ts:107-172,230-258`; `password-strength.spec.ts` (4/4) / `password-strength-bar.component.spec.ts` (5/5) / `register.page.spec.ts` (15/15) / `login.page.spec.ts` (20/20) |

## Pendências que bloqueiam o PR
Nenhuma. Todas as 4 pendências apontadas na Rodada 1 foram sanadas:
1. Código morto de OTP e comentários `TODO #12` removidos integralmente de `apps/web/src/app/core/auth/auth.service.ts` e `apps/web/src/app/core/models/auth.model.ts` (`RegistrationData.password` agora obrigatório; `git grep -n "TODO #12" apps/` retornou `ZERO_TODO_12`).
2. `docs/prd.md:118` atualizado para `Status: Live` na `US21`.
3. `specs/README.md:8` atualizado com o registro da Issue `#12` (`implementada`).
4. `docs/architecture.md` atualizado em `§3` (linhas `107`, `115-116`), `§4` (linha `140`), `§6` (linhas `305`, `307`) e `§7` (linha `317`).

*(Verificações registradas nos insumos fornecidos: `node --test apps/api/server.test.cjs` 4/4; `npm test` 30 arquivos / 447 testes offline; `npm run lint` sem erros ou avisos; `npm run build` com exit code 0 e 1 aviso não bloqueante de initial bundle budget: `559.53 kB > 500.00 kB`.)*

## Documentação
- prd.md: ok (`US21` com `Status: Live` na linha `118`; `RN01` e `RNF01` atualizados nas linhas `142` e `180`).
- architecture.md: ok (`§2`, `§2.1`, `§3`, `§4`, `§5.3`, `§6` e `§7` alinhados com a implementação da US21).
- specs/README.md: ok (linha `8` registra a Issue `#12` com estado `implementada`).

## Matéria-prima para a seção "O que este PR faz e por quê"
- Substitui a autenticação local simulada por OTP pela integração real com Supabase Auth (`@supabase/supabase-js` via `SUPABASE_CLIENT`) em `AuthService`, `LoginPage` (`/entrar`) e `RegisterPage` (`/criar-conta`), removendo a rota `/validar-codigo`, o código legado de OTP e adicionando barra reativa de força de senha no cadastro.
- Atualiza `authGuard`, `adminGuard` e introduz `guestGuard` e `sanitizeReturnUrl` para aguardar a restauração assíncrona de sessão no reload (`ensureSessionRestored()`), preservar `returnUrl` interno com segurança e bloquear usuários já logados nas telas públicas de autenticação.
- Adiciona o interceptor funcional global `authInterceptor` em `app.config.ts` para enviar `Authorization: Bearer <access_token>` apenas às requisições da API interna (mantendo chamadas externas como ViaCEP sem token), tratar `401` centralmente e remover a montagem manual de cabeçalhos em `MeetingPointsService`.
- Remove a constante `SIMULATED_USER_ID` de `WalletService` e `wallet.model.ts`, vinculando carteira e pedidos ao usuário autenticado na sessão e atualizando `apps/api/server.cjs` para validar JWT Bearer em `POST /meeting-points` e `PATCH /meeting-points/:id`.
- Garante execução offline determinística da suíte completa (447 testes no frontend + 4 testes no mock da API) por meio da injeção de `SUPABASE_CLIENT` mockado nos testes e atualiza `docs/prd.md`, `docs/architecture.md` e `specs/README.md`.