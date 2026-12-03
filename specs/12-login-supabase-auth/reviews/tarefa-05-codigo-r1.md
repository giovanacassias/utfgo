<Parecer de Código — Tarefa 5>
**Veredito:** APROVADO

## Apontamentos (bloqueiam)
Nenhum.

## Sugestões (não bloqueiam)
- **`track hint` causa recriação de nó DOM e warning `NG0956`** — `apps/web/src/app/features/auth/components/password-strength-bar/password-strength-bar.component.ts:57`
  Como a mensagem de pendência muda a cada caractere digitado quando há menos de 8 caracteres (ex.: `"Adicione mais 8 caracteres..."` para `"Adicione mais 5 caracteres..."`), `track hint` dispara o warning `NG0956` observado na execução do `npm test`. Trocar para `track $index` evita recriar o `<li>` desnecessariamente e limpa o stderr dos testes.
- **Duplicação de bloco de senha com alternância de visibilidade e validador de e-mail entre `/entrar` e `/criar-conta`** — `apps/web/src/app/features/auth/pages/login/login.page.ts:107-173`, `apps/web/src/app/features/auth/pages/register/register.page.ts:93-158`
  Ambas as páginas repetem ~60 linhas de template/SVG do botão de mostrar/ocultar senha, o `AUTH_FALLBACK_ERROR` (também presente em `AuthService` como `AUTH_NETWORK_ERROR`) e a função inline de validação de e-mail institucional. Caso surjam novas telas com senha (ex.: "Esqueci a senha" / redefinição), vale extrair um componente de campo de senha em `features/auth/components/` e um `ValidatorFn` compartilhado.
- **Checagem redundante de comprimento mínimo na submissão de cadastro** — `apps/web/src/app/features/auth/pages/register/register.page.ts:250-253`, `apps/web/src/app/features/auth/pages/register/register.page.ts:286-291`
  O controle `password` já valida `Validators.required` e `Validators.minLength(8)`, enquanto `register()` checa novamente `!evaluatePasswordStrength(...).isAcceptable` (que testa `length < 8`). Unificar em um único validador no `FormControl` (ou derivar da própria função de avaliação) evita que a regra mínima precise ser alterada em dois pontos caso mude no futuro.

## Observações fora do escopo deste diff
- **Código legado de OTP ainda presente após migração das páginas** — `apps/web/src/app/core/auth/auth.service.ts:31-35,51-53,387-619` e `apps/web/src/app/core/models/auth.model.ts:24-38`: ainda existem constantes, signals e métodos legados de OTP marcados com `TODO #12` (`confirmOtp`, `sendLoginOtp`, `sendRegistrationOtp`, `resendOtp`, `OtpChallenge`, `OtpPurpose`, `pendingRegistration`) que devem ser removidos quando o fluxo legado for definitivamente encerrado.
- **Warning de `IntersectionObserver is not defined` em jsdom** — `apps/web/src/app/core/auth/auth.guard.spec.ts` e `apps/web/src/app/features/home/home.page.spec.ts` (observado no log de `npm test`): testes com rotas que usam `@defer (on viewport)` registram `ReferenceError: IntersectionObserver is not defined` no stderr por ausência de stub global no setup de testes.
</Parecer de Código — Tarefa 5>