# Parecer de Código — Tarefa 3

**Veredito:** APROVADO

## Apontamentos (bloqueiam)
Nenhum.

Os arquivos da Tarefa 3 respeitam integralmente `docs/architecture.md`:
- **Interceptor funcional e DI funcional (`§2.1`):** `authInterceptor` (`apps/web/src/app/core/auth/auth.interceptor.ts`) é implementado como `HttpInterceptorFn` usando `inject(AuthService)` e `inject(API_URL)`, e registrado globalmente em `apps/web/src/app/app.config.ts` com `provideHttpClient(withInterceptors([authInterceptor]))`.
- **Isolamento de token e tratamento de erro:** `isInternalApiUrl` verifica fronteira de segmento/query (`=== apiBase`, `/` ou `?`), impedindo vazamento do JWT para domínios externos (ex.: ViaCEP) ou prefixos parecidos (`/api-fake`). Respostas `401` da API interna limpam a sessão local e repropaga o erro (`throwError(() => error)`) sem engolir falhas.
- **Camada de serviço (`§2.1` / `§4`):** `MeetingPointsService` (`apps/web/src/app/features/meeting-points/services/meeting-points.service.ts`) usa `inject()` e delega o header `Authorization` ao interceptor global, mantendo o tratamento de erro em sinal (`error`) para `401`/`403`.
- **Segredos e isolamento de testes (`§2.1` / `§5.3`):** Nenhuma chave ou URL sensível hardcoded; `auth.interceptor.spec.ts` e `meeting-points.service.spec.ts` exercitam os fluxos via `HttpTestingController` e mockam `SUPABASE_CLIENT` no teste com `appConfig.providers`, sem chamadas reais ao Supabase e sem acoplamento a detalhes privados.

## Sugestões (não bloqueiam)
- Em `apps/web/src/app/core/auth/auth.interceptor.ts:30`, `authService.clearLocalSession?.()` usa optional chaining embora `AuthService.clearLocalSession()` seja método obrigatório na classe real (`auth.service.ts:186`). Se a intenção for apenas tolerar mocks parciais em testes, vale manter; caso contrário, chamar `authService.clearLocalSession()` diretamente deixa o contrato mais estrito.
- Em `apps/web/src/app/core/auth/auth.interceptor.spec.ts:195-230`, o teste com `appConfig.providers` chama `TestBed.resetTestingModule()` dentro de um `describe` cujo `afterEach` verifica o `httpTesting` capturado no `beforeEach` anterior, e declara `localClear = vi.fn()` sem asserção sobre ele. Mover esse teste para um `describe` separado (ou atribuir `httpTesting = appHttpTesting`) deixa o ciclo de verificação do `HttpTestingController` mais limpo.

## Observações fora do escopo deste diff
- A normalização `inject(API_URL).replace(/\/+$/, '')` aparece repetida em `apps/web/src/app/core/auth/auth.service.ts:40`, `apps/web/src/app/core/auth/auth.interceptor.ts:16` e `apps/web/src/app/features/meeting-points/services/meeting-points.service.ts:27` (comportamento já existente antes deste diff; pode virar um helper ou já sair normalizado de `API_URL` em manutenção futura).
- `apps/web/src/app/core/auth/auth.service.ts` ainda mantém constantes e métodos legados de OTP com `TODO #12` para remoção nas Tarefas 4 e 5.
