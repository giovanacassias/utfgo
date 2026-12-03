# Plan — US21: Autenticação com Supabase Auth, Guard e Interceptor

**Spec aprovada:** [specs/12-login-supabase-auth/spec.md](./spec.md)  
**Issue:** [#12 — US21 — Autenticação com Supabase Auth, Guard e Interceptor](https://github.com/giovanacassias/utfgo/issues/12)

---

## 1. Decisões Técnicas

- **Cliente Supabase isolado por `InjectionToken` (`core/auth`):**
  - Instalação de `@supabase/supabase-js` em `apps/web/package.json`.
  - Criação de `apps/web/src/app/core/auth/supabase-client.token.ts` expondo `SUPABASE_CLIENT` (fábrica padrão com `createClient(environment.supabaseUrl, environment.supabasePublishableKey)`), garantindo que componentes nunca importem o cliente Supabase diretamente e que toda a suíte `Vitest` execute 100% com mocks sem tocar na rede.
- **Utilitários puros e tipagem (`core/auth` e `core/models`):**
  - `apps/web/src/app/core/models/auth.model.ts`: atualização dos modelos para credenciais com senha (`LoginCredentials`, `RegistrationData` com `password`, `AuthSession` com JWT `access_token` do Supabase), removendo tipos obsoletos de desafio OTP.
  - `apps/web/src/app/core/auth/password-strength.ts`: função pura de avaliação de força de senha em tempo real (`< 8` caracteres = insuficiente/não aceitável; `>= 8` com um tipo = `Fraca` aceitável; `>= 8` com letras e números = `Média` aceitável; `> 8` com maiúscula, minúscula, número e símbolo = `Forte` aceitável) e lista de pendências do que falta para fortalecer.
  - `apps/web/src/app/core/auth/return-url.util.ts`: função pura `sanitizeReturnUrl(value)` que aceita apenas caminhos internos relativos iniciando com `/` e não `//`, retornando `/inicio` como fallback contra *Open Redirect*.
- **`AuthService` integrado ao Supabase Auth + ponte temporária `json-server`:**
  - `apps/web/src/app/core/auth/auth.service.ts`: migração para `signUp`, `signInWithPassword`, `getSession`, `onAuthStateChange` e `signOut` do Supabase Auth, com restauração assíncrona (`ensureSessionRestored()`) sem disparos concorrentes duplicados.
  - Sincronização do perfil `User` (por e-mail, criando com `role: 'PASSENGER'` e `status: 'ACTIVE'` se ainda não existir) e `Wallet` zerada no `json-server`, bloqueando contas `SUSPENDED` e `BANNED` e encerrando a sessão no Supabase nesses casos.
  - Tradução explícita dos erros do Supabase e de validação para as mensagens em português da `spec.md`.
- **Interceptor funcional global (`authInterceptor`):**
  - `apps/web/src/app/core/auth/auth.interceptor.ts`: injeta `Authorization: Bearer <access_token>` somente em requisições destinadas à API interna (`/api/...` ou prefixo de `API_URL`/`environment.apiUrl`), nunca anexando o token em chamadas externas (como ViaCEP).
  - Centraliza tratamento de resposta `401 Unauthorized` da API interna limpando a sessão local inválida e propagando o erro para a camada chamadora exibir feedback ao usuário.
  - Registrado globalmente em `apps/web/src/app/app.config.ts` via `provideHttpClient(withInterceptors([authInterceptor]))`, removendo o cabeçalho manual em `MeetingPointsService`.
- **Guards assíncronos e Roteamento:**
  - `apps/web/src/app/core/auth/auth.guard.ts`: `authGuard` e `adminGuard` aguardam `ensureSessionRestored()`, redirecionando visitantes não autenticados para `/entrar?returnUrl=<url>` e não-administradores para `/inicio`; inclusão de `guestGuard` para redirecionar usuários já autenticados em `/entrar` ou `/criar-conta` para `/inicio`.
  - Remoção da rota `/validar-codigo` em `apps/web/src/app/features/auth/auth.routes.ts` e dos arquivos obsoletos de `VerifyPinPage`.
  - Atualização de `AppShellComponent` para logout assíncrono aguardando `authService.logout()`.
- **Interface de Login/Cadastro e Barra Dinâmica de Força:**
  - Criação do componente reutilizável `<app-password-strength-bar>` (`apps/web/src/app/features/auth/components/password-strength-bar/password-strength-bar.component.ts`) usando `input()`/`computed()` e tokens de `docs/design-tokens.md`.
  - Atualização de `LoginPage` (`/entrar`) e `RegisterPage` (`/criar-conta`) com campo de senha, botão acessível de mostrar/ocultar senha, remoção do aviso antigo de PIN sem senha, exibição da barra dinâmica apenas em `/criar-conta`, e navegação pós-sucesso usando `sanitizeReturnUrl`.
- **Fim da "pessoa fixa" (`SIMULATED_USER_ID`) e compatibilidade do Mock:**
  - Remoção de `SIMULATED_USER_ID` em `apps/web/src/app/features/wallet/models/wallet.model.ts` e atualização de `WalletService` para operar com o usuário da sessão ativa em `AuthService`.
  - Atualização de `apps/api/server.cjs` para aceitar `Authorization: Bearer <jwt>` emitido pelo Supabase (decodificando o payload JWT para localizar o administrador ativo em `db.json` em `POST /meeting-points` e `PATCH /meeting-points/:id`), mantendo o comportamento dos demais recursos no `json-server`.

---

## 2. Tarefas de Implementação (TDD)

- [x] **Tarefa 1 — Dependência `@supabase/supabase-js`, token `SUPABASE_CLIENT`, modelos e utilitários puros**
  - Cobre: `CA7`, `CA14`, `CA15`
  - Teste primeiro (`password-strength.spec.ts` e `return-url.util.spec.ts`): valida as faixas `< 8` (insuficiente/não aceitável), `Fraca` (`>= 8` com um tipo), `Média` (`>= 8` com letras e números) e `Forte` (`> 8` com maiúscula, minúscula, número e símbolo), mensagens do que falta para fortalecer, e sanitização de `returnUrl` contra URLs externas (`https://...`, `//...`).
  - Arquivos previstos: `apps/web/package.json`, `apps/web/src/app/core/auth/supabase-client.token.ts`, `apps/web/src/app/core/models/auth.model.ts`, `apps/web/src/app/core/auth/password-strength.ts`, `apps/web/src/app/core/auth/password-strength.spec.ts`, `apps/web/src/app/core/auth/return-url.util.ts`, `apps/web/src/app/core/auth/return-url.util.spec.ts`

- [x] **Tarefa 2 — Migração do `AuthService` para Supabase Auth com sincronização `json-server` e restauração assíncrona**
  - Cobre: `CA1`, `CA2`, `CA3`, `CA4`, `CA5`, `CA14`
  - Teste primeiro (`auth.service.spec.ts` com mock de `SUPABASE_CLIENT` e `HttpTestingController`): prova `register()` (`signUp` + criação/sincronização de `User` e `Wallet`), `login()` (`signInWithPassword` + verificação de status `ACTIVE`/`SUSPENDED`/`BANNED`), `ensureSessionRestored()` via `getSession()` e `onAuthStateChange`, `logout()` via `signOut()`, e todas as mensagens de erro em português sem chamar a rede real.
  - Arquivos previstos: `apps/web/src/app/core/auth/auth.service.ts`, `apps/web/src/app/core/auth/auth.service.spec.ts`

- [x] **Tarefa 3 — Interceptor funcional (`authInterceptor`), registro em `app.config.ts` e limpeza do `MeetingPointsService`**
  - Cobre: `CA9`, `CA10`, `CA11`, `CA14`
  - Teste primeiro (`auth.interceptor.spec.ts` e `meeting-points.service.spec.ts`): prova injeção de `Authorization: Bearer <access_token>` para `/api/...`, ausência do header em URLs externas (ex.: `https://viacep.com.br/...`), tratamento centralizado de `401` limpando a sessão local inválida e propagando o erro, e remoção da montagem manual do header em `MeetingPointsService`.
  - Arquivos previstos: `apps/web/src/app/core/auth/auth.interceptor.ts`, `apps/web/src/app/core/auth/auth.interceptor.spec.ts`, `apps/web/src/app/app.config.ts`, `apps/web/src/app/features/meeting-points/services/meeting-points.service.ts`, `apps/web/src/app/features/meeting-points/services/meeting-points.service.spec.ts`

- [x] **Tarefa 4 — Guards assíncronos (`authGuard`, `adminGuard`, `guestGuard`), rotas de autenticação e logout na casca**
  - Cobre: `CA3`, `CA4`, `CA6`, `CA7`, `CA8`
  - Teste primeiro (`auth.guard.spec.ts`, `app.routes.spec.ts` e `app-shell.component.spec.ts`): prova espera assíncrona por `ensureSessionRestored()` no reload em rotas protegidas, redirecionamento de anônimo para `/entrar?returnUrl=...`, bloqueio de não-admin em `/pontos-de-encontro`, redirecionamento de usuário já logado em `/entrar` e `/criar-conta` para `/inicio`, remoção de `/validar-codigo`, e logout assíncrono no `AppShellComponent`.
  - Arquivos previstos: `apps/web/src/app/core/auth/auth.guard.ts`, `apps/web/src/app/core/auth/auth.guard.spec.ts`, `apps/web/src/app/features/auth/auth.routes.ts`, `apps/web/src/app/app.routes.spec.ts`, `apps/web/src/app/core/layout/app-shell/app-shell.component.ts`, `apps/web/src/app/core/layout/app-shell/app-shell.component.spec.ts`, remoção de `apps/web/src/app/features/auth/pages/verify-pin/verify-pin.page.ts` e `verify-pin.page.spec.ts`

- [x] **Tarefa 5 — Telas de Entrar (`/entrar`) e Criar Conta (`/criar-conta`) com senha, mostrar/ocultar e barra dinâmica de força**
  - Cobre: `CA1`, `CA2`, `CA5`, `CA7`, `CA15`
  - Teste primeiro (`auth.service.spec.ts`, `password-strength-bar.component.spec.ts`, `login.page.spec.ts`, `register.page.spec.ts`): prova validação de e-mail institucional, validação de senha `>= 8` apenas em `/criar-conta` (e no login sem dicas nem mínimo de 8 caracteres, exigindo apenas preenchimento na tentativa de login com `"Informe sua senha."` e enviando senhas curtas preenchidas para autenticação), alternância de visibilidade da senha em ambas as telas, ausência do texto antigo de PIN sem senha, exibição e atualização em tempo real da barra de força (`< 8` bloqueia, `Fraca`/`Média`/`Forte` liberam envio e mostram pendências) apenas em `/criar-conta`, mensagens em português para erros de autenticação, e redirecionamento usando `sanitizeReturnUrl`.
  - Arquivos previstos: `apps/web/src/app/core/auth/auth.service.ts`, `apps/web/src/app/core/auth/auth.service.spec.ts`, `apps/web/src/app/features/auth/components/password-strength-bar/password-strength-bar.component.ts`, `apps/web/src/app/features/auth/components/password-strength-bar/password-strength-bar.component.spec.ts`, `apps/web/src/app/features/auth/pages/login/login.page.ts`, `apps/web/src/app/features/auth/pages/login/login.page.spec.ts`, `apps/web/src/app/features/auth/pages/register/register.page.ts`, `apps/web/src/app/features/auth/pages/register/register.page.spec.ts`

- [x] **Tarefa 6 — Remoção da "pessoa fixa" (`SIMULATED_USER_ID`) em `WalletService` e testes da carteira**
  - Cobre: `CA12`, `CA14`
  - Teste primeiro (`wallet.model.spec.ts`, `wallet.service.spec.ts` e specs das páginas da carteira): prova que `WalletService` carrega carteira/pedidos e cria pedidos com o `user.id` da sessão ativa em `AuthService` (sem depender de `SIMULATED_USER_ID = 'user-1'`) e trata ausência de sessão autenticada com clareza.
  - Arquivos previstos: `apps/web/src/app/features/wallet/models/wallet.model.ts`, `apps/web/src/app/features/wallet/models/wallet.model.spec.ts`, `apps/web/src/app/features/wallet/services/wallet.service.ts`, `apps/web/src/app/features/wallet/services/wallet.service.spec.ts`, `apps/web/src/app/features/wallet/pages/*/*.spec.ts`

- [x] **Tarefa 7 — Compatibilidade do mock `apps/api/server.cjs` com Bearer JWT do Supabase nas rotas administrativas**
  - Cobre: `CA13`, `CA14`
  - Teste primeiro (`apps/api/server.test.cjs`): prova que `POST /meeting-points` e `PATCH /meeting-points/:id` aceitam Bearer JWT cujo payload identifica um usuário `ADMIN` ativo no `db.json` (retornando `201`/`200`), rejeitam tokens ausentes/inválidos (`401`) e rejeitam usuários não administradores ou inativos (`403`).
  - Arquivos previstos: `apps/api/server.cjs`, `apps/api/server.test.cjs`

---

## 3. Critérios sem tarefa

*(Nenhum — todos os critérios `CA1` a `CA15` da [spec aprovada](./spec.md) estão estritamente cobertos pelas 7 tarefas acima.)*
