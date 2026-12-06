# Parecer de Código — Tarefa 4

**Veredito:** APROVADO

## Apontamentos (bloqueiam)
*(Nenhum apontamento bloqueante identificado.)*

## Sugestões (não bloqueiam)
- **Simplificar o fallback defensivo em `resolveSession` após a Tarefa 5** — [`apps/web/src/app/core/auth/auth.guard.ts:7-12`](file:///home/daniel/Documents/utfgo/apps/web/src/app/core/auth/auth.guard.ts#L7-L12) e [`apps/web/src/app/features/home/home.page.spec.ts:22`](file:///home/daniel/Documents/utfgo/apps/web/src/app/features/home/home.page.spec.ts#L22)
  O fallback `typeof authService.ensureSessionRestored === 'function'` e `authService.session?.() ?? null` atende aos dublês parciais de `AuthService` em `home.page.spec.ts`, `login.page.spec.ts` e `register.page.spec.ts` durante a transição. Quando a Tarefa 5 migrar as telas/specs de login e cadastro (e caso `home.page.spec.ts` passe a incluir `ensureSessionRestored`), vale remover esse branch defensivo para que o guard exija o contrato completo de `AuthService` sem mascarar eventuais quebras de assinatura.
- **Reaproveitar o dublê mínimo de `SUPABASE_CLIENT` nos testes de página** — [`apps/web/src/app/features/auth/pages/landing/landing.page.spec.ts:16-23`](file:///home/daniel/Documents/utfgo/apps/web/src/app/features/auth/pages/landing/landing.page.spec.ts#L16-L23) e [`apps/web/src/app/features/auth/pages/register/register.page.spec.ts:113-120`](file:///home/daniel/Documents/utfgo/apps/web/src/app/features/auth/pages/register/register.page.spec.ts#L113-L120)
  Ambos os specs repetem o mesmo stub inline de `SUPABASE_CLIENT` (`getSession` + `onAuthStateChange`). Se a Tarefa 5 introduzir mais testes integrados com `appConfig` ou `AuthService`, extrair um helper compartilhado de dublê em `core/auth` evitará repetição.
- **Reduzir sobreposição de casos entre `auth.guard.spec.ts` e `app.routes.spec.ts`** — [`apps/web/src/app/core/auth/auth.guard.spec.ts:77-118`](file:///home/daniel/Documents/utfgo/apps/web/src/app/core/auth/auth.guard.spec.ts#L77-L118) e [`apps/web/src/app/app.routes.spec.ts:128-161`](file:///home/daniel/Documents/utfgo/apps/web/src/app/app.routes.spec.ts#L128-L161)
  Ambos os arquivos verificam o redirecionamento de anônimos nas rotas protegidas da casca com `returnUrl`. Como `auth.guard.spec.ts` já valida a semântica assíncrona dos guards e `app.routes.spec.ts` valida a tabela completa de rotas (incluindo `guestGuard`, `adminGuard` para `PASSENGER`/`DRIVER` e remoção de `/validar-codigo`), manter o foco distinto evita duplicar manutenção caso novas rotas entrem na casca.

## Observações fora do escopo deste diff
- **Métodos legados de OTP em `AuthService`** — [`apps/web/src/app/core/auth/auth.service.ts:31-35,51-53,387-619`](file:///home/daniel/Documents/utfgo/apps/web/src/app/core/auth/auth.service.ts#L31-L35): os métodos e constantes legados (`confirmOtp`, `sendLoginOtp`, `sendRegistrationOtp`, `resendOtp`) seguem marcados com `// TODO #12` para remoção na Tarefa 5 (e, por consequência, `login.page.spec.ts` e `register.page.spec.ts` mantêm `// TODO #12` temporário para `/validar-codigo`).
- **Leitura direta de arquivos no `AppShellComponent` spec** — [`apps/web/src/app/core/layout/app-shell/app-shell.component.spec.ts:79-91,252-264`](file:///home/daniel/Documents/utfgo/apps/web/src/app/core/layout/app-shell/app-shell.component.spec.ts#L79-L91): testes pré-existentes leem `src/styles.css` e `src/app/app.html` via `fs`, acoplando esses casos à estrutura física de arquivos.
