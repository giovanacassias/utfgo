# Auditoria Final — Issue #12
**Veredito:** NÃO PRONTO

## Critérios de aceite da spec
| # | Critério | Situação | Evidência (arquivo:linha / teste) |
| --- | --- | --- | --- |
| CA1 | Criação de conta (`signUp`, sync `User` + `Wallet`, JWT e redirect) | Atendido | `apps/web/src/app/core/auth/auth.service.ts:63-123,264-341`; `apps/web/src/app/features/auth/pages/register/register.page.ts:279-305`; `auth.service.spec.ts` / `register.page.spec.ts` (`npm test`: 447/447) |
| CA2 | Login com e-mail e senha (`signInWithPassword`, sem mínimo local, JWT e redirect) | Atendido | `apps/web/src/app/core/auth/auth.service.ts:125-161`; `apps/web/src/app/features/auth/pages/login/login.page.ts:230-233,260-284`; `auth.service.spec.ts` / `login.page.spec.ts` |
| CA3 | Persistência ao recarregar (`getSession()` antes da decisão dos guards) | Atendido | `apps/web/src/app/core/auth/auth.service.ts:163-180,222-262`; `apps/web/src/app/core/auth/auth.guard.ts:7-12,15-47`; `auth.guard.spec.ts` (15/15) |
| CA4 | Logout (`supabase.auth.signOut()`, limpa sessão e vai para `/entrar`) | Atendido | `apps/web/src/app/core/auth/auth.service.ts:182-191`; `apps/web/src/app/core/layout/app-shell/app-shell.component.ts:130-133`; `app-shell.component.spec.ts` (29/29) |
| CA5 | Mensagens de erro em português (sem revelar mínimo de 8 caracteres em `/entrar`) | Atendido | `apps/web/src/app/core/auth/auth.service.ts:20-30,363-381`; `apps/web/src/app/features/auth/pages/login/login.page.ts:100-104,167-171,246-254`; `apps/web/src/app/features/auth/pages/register/register.page.ts:154-158,202-224`; `login.page.spec.ts` / `register.page.spec.ts` / `auth.service.spec.ts` |
| CA6 | Rotas abertas vs. protegidas e remoção de `/validar-codigo` | Atendido | `apps/web/src/app/app.routes.ts:5-54`; `apps/web/src/app/features/auth/auth.routes.ts:5-26`; `apps/web/src/app/core/auth/auth.guard.ts:15-38`; `app.routes.spec.ts` (16/16) / `home.page.spec.ts` (7/7) |
| CA7 | Proteção contra open redirect e redirect de usuário já logado em `/entrar` e `/criar-conta` | Atendido | `apps/web/src/app/core/auth/return-url.util.ts:7-26`; `apps/web/src/app/core/auth/auth.guard.ts:41-47`; `apps/web/src/app/features/auth/auth.routes.ts:15,21`; `apps/web/src/app/features/auth/pages/login/login.page.ts:197-198,276`; `apps/web/src/app/features/auth/pages/register/register.page.ts:183-184,297`; `return-url.util.spec.ts` (3/3) |
| CA8 | Exclusividade de administrador em `/pontos-de-encontro` (`adminGuard`) | Atendido | `apps/web/src/app/app.routes.ts:34-40`; `apps/web/src/app/core/auth/auth.guard.ts:26-38`; `auth.guard.spec.ts` / `app.routes.spec.ts` |
| CA9 | Injeção automática de `Authorization: Bearer <access_token>` para `/api/...` | Atendido | `apps/web/src/app/core/auth/auth.interceptor.ts:9-25`; `apps/web/src/app/app.config.ts:23`; `auth.interceptor.spec.ts` (9/9) |
| CA10 | Isolamento de APIs externas (ex.: `https://viacep.com.br/...` sem `Authorization`) | Atendido | `apps/web/src/app/core/auth/auth.interceptor.ts:9-20`; `apps/web/src/app/features/meeting-points/services/cep.service.ts:11,43`; `auth.interceptor.spec.ts` |
| CA11 | Remoção do header manual em `MeetingPointsService` e tratamento centralizado de `401` | Atendido | `apps/web/src/app/features/meeting-points/services/meeting-points.service.ts:100-105,129-131`; `apps/web/src/app/core/auth/auth.interceptor.ts:27-33`; `meeting-points.service.spec.ts` (18/18) / `auth.interceptor.spec.ts` |
| CA12 | Carteira ligada à sessão real (remoção de `SIMULATED_USER_ID`) | Atendido | `apps/web/src/app/features/wallet/models/wallet.model.ts:1-5`; `apps/web/src/app/features/wallet/services/wallet.service.ts:54,82-89,219-283,700-723`; `wallet.model.spec.ts` (13/13) / `wallet.service.spec.ts` (39/39) |
| CA13 | Rotas administrativas em `apps/api/server.cjs` aceitando Bearer JWT do Supabase | Atendido | `apps/api/server.cjs:14-36,48-97,100,138-147`; `node --test apps/api/server.test.cjs` (4/4) |
| CA14 | Suíte inteira executando offline com `SUPABASE_CLIENT` mockado | Atendido | `apps/web/src/app/core/auth/supabase-client.token.ts:6-9`; `apps/web/src/app/core/auth/auth.service.ts:359-361`; `supabase-client.token.spec.ts` (3/3) e `npm test` (30 arquivos, 447 testes) |
| CA15 | Barra dinâmica de força de senha somente em `/criar-conta`, mostrar/ocultar senha em ambas e sem aviso antigo de PIN | Atendido | `apps/web/src/app/core/auth/password-strength.ts:20-66`; `apps/web/src/app/features/auth/components/password-strength-bar/password-strength-bar.component.ts:38-80`; `apps/web/src/app/features/auth/pages/register/register.page.ts:93-160,256-289`; `apps/web/src/app/features/auth/pages/login/login.page.ts:107-172,230-258`; `password-strength.spec.ts` (4/4) / `password-strength-bar.component.spec.ts` (5/5) / `register.page.spec.ts` (15/15) / `login.page.spec.ts` (20/20) |

## Pendências que bloqueiam o PR
1. **Dívida interna inacabada (`TODO #12`) e código morto de OTP no repositório:**
   - `apps/web/src/app/core/auth/auth.service.ts` (linhas `32-36`, `52-54`, `388-620`) mantém constantes e métodos legados de OTP (`confirmOtp`, `sendLoginOtp`, `sendRegistrationOtp`, `resendOtp`, `createRegistrationUserLegacy`, `createWalletLegacy`, `findUsersByEmailLegacy`, `requireLoginUserLegacy`, `createChallenge`, `sendChallenge`, `authenticateLegacy`, `recoveryKey`) com comentários `// TODO #12: remover constantes/métodos legados de OTP nas Tarefas 4 e 5.`
   - `apps/web/src/app/core/models/auth.model.ts` (linhas `24-25` e `28-38`) mantém `password?: string` opcional em `RegistrationData` (`// TODO #12: tornar password obrigatório após migrar AuthService e testes legados na Tarefa 2.`) e as definições legadas `OtpPurpose` e `OtpChallenge` (`// TODO #12: remover OtpPurpose e OtpChallenge após migrar AuthService e VerifyPinPage nas Tarefas 2 e 4.`).
   - Como as Tarefas 2, 4 e 5 já foram concluídas e `VerifyPinPage` já foi excluída, esse código morto e os `TODO #12` internos precisam ser removidos (ou, se houvesse alguma dívida real remanescente, vinculada a nova Issue aberta — o que não é o caso aqui).
2. **`docs/prd.md` com status desatualizado:**
   - `docs/prd.md:118` mantém `US21 — Autenticação com Supabase Auth, Guard e Interceptor` com `Status: Ready` em vez de `Status: Live`.
3. **`specs/README.md` desatualizado:**
   - `specs/README.md:1-7` não registra a spec da Issue `#12` (`12-login-supabase-auth/spec.md`) com estado `implementada`.
4. **`docs/architecture.md` parcialmente desatualizado:**
   - As seções `§3` (linhas `107`, `115-116`), `§4` (linha `140`) e `§6` (linhas `301-306`) ainda descrevem apenas o fluxo legado de OTP da US01/US04 sem refletir a US21 (remoção de `/validar-codigo`, novos artefatos em `core/auth` e `auth.model.ts`, `guestGuard`/`authGuard`/`adminGuard`, `authInterceptor` e aceitação de JWT Bearer do Supabase em `apps/api/server.cjs`).

*(Observação não bloqueante: `npm run build` passou com exit code 0 e 1 aviso de initial bundle budget: `563.66 kB > 500.00 kB`; `npm test` passou com 447/447 testes e `npm run lint` passou sem erros/avisos.)*

## Documentação
- `prd.md`: precisa mudar o status da `US21` na linha `118` de `Ready` para `Live` (`RN01` e `RNF01` já estão atualizados).
- `architecture.md`: seções `§2`, `§2.1` e `§5.3` estão alinhadas, mas precisa atualizar `§3` (estrutura de `apps/api/server.cjs`, `core/auth` e `core/models`), `§4` (mock local da US04 agora também aceita Bearer JWT do Supabase para admin ativo) e `§6` (Mapa de Domínios e Rotas ainda não registra a US21 e afirma que o mock faz apenas OTP da US01).
- `specs/README.md`: precisa adicionar a linha da Issue `#12` (`[US21 — Autenticação com Supabase Auth, Guard e Interceptor](12-login-supabase-auth/spec.md)`) com estado `implementada`.

## Matéria-prima para a seção "O que este PR faz e por quê"
- Substitui a autenticação local simulada por OTP pela integração real com Supabase Auth (`@supabase/supabase-js` via `SUPABASE_CLIENT`) em `AuthService`, `LoginPage` (`/entrar`) e `RegisterPage` (`/criar-conta`), removendo a rota `/validar-codigo` e adicionando barra reativa de força de senha no cadastro.
- Atualiza `authGuard`, `adminGuard` e introduz `guestGuard` e `sanitizeReturnUrl` para aguardar a restauração assíncrona de sessão no reload (`ensureSessionRestored()`), preservar `returnUrl` interno com segurança e bloquear usuários já logados nas telas públicas de autenticação.
- Adiciona o interceptor funcional global `authInterceptor` em `app.config.ts` para enviar `Authorization: Bearer <access_token>` apenas às requisições da API interna (mantendo chamadas externas como ViaCEP sem token), tratar `401` centralmente e remover a montagem manual de cabeçalhos em `MeetingPointsService`.
- Remove a constante `SIMULATED_USER_ID` de `WalletService` e `wallet.model.ts`, vinculando carteira e pedidos ao usuário autenticado na sessão e atualizando `apps/api/server.cjs` para validar JWT Bearer em `POST /meeting-points` e `PATCH /meeting-points/:id`.
- Garante execução offline determinística da suíte completa (447 testes no frontend + 4 testes no mock da API) por meio da injeção de `SUPABASE_CLIENT` mockado nos testes.