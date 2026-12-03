# Parecer de Código — Tarefa 7

**Veredito:** APROVADO

## Apontamentos (bloqueiam)
*(Nenhum apontamento bloqueante identificado no diff.)*

## Sugestões (não bloqueiam)
- **Evitar pequena duplicação na checagem de administrador ativo e na leitura de identidade do payload** — `apps/api/server.cjs:64-67`, `apps/api/server.cjs:87-95`:
  - A condição `user.role === 'ADMIN' && user.status === 'ACTIVE'` aparece em `activeAdmin` (`apps/api/server.cjs:66`) e invertida em `requireAdmin` (`apps/api/server.cjs:93`). Extrair um helper booleano (ex.: `isActiveAdmin(user)`) centralizaria essa regra.
  - A extração/normalização de `payload.email` e `payload.sub` ocorre primeiro em `hasIdentity` (`apps/api/server.cjs:87`) e novamente em `findUserFromJwtPayload` (`apps/api/server.cjs:55-63`). Consolidar a extração da identidade em uma única passagem reduziria a repetição no `requireAdmin`.

## Observações fora do escopo deste diff
- **Documentação do mock da US04 em `docs/architecture.md:140`:** a seção ainda afirma que `POST /meeting-points` e `PATCH /meeting-points/:id` exigem exclusivamente uma sessão emitida pelo mock; vale atualizar em tarefa de manutenção para refletir também o aceite de Bearer JWT do Supabase enquanto o `json-server` estiver ativo.
- **Normalização de e-mail em `POST /users` (`apps/api/server.cjs:201-202`):** o código pré-existente fora do diff ainda usa `trim().toLowerCase()` inline em vez de reutilizar `normalizeEmail`.
- **Validação criptográfica de assinatura na migração para NestJS (`docs/architecture.md` §2.2 ID9 e §3):** o mock `decodeJwtPayload` decodifica o payload sem validar assinatura (coerente com o ambiente local sem segredos da `spec.md` §1); na substituição futura pelo backend real em NestJS, o `JwtAuthGuard` deverá verificar a assinatura do JWT emitido pelo Supabase.
- **Avisos pré-existentes no stderr da suíte web (`npm test`):** embora os 30 arquivos (447 testes) tenham passado sem falhas, o log registra avisos pré-existentes de `NG0956` (`register.page.spec.ts` e `password-strength-bar.component.spec.ts`) e `IntersectionObserver is not defined` (`auth.guard.spec.ts` e `home.page.spec.ts`), candidatos a Issue de manutenção.