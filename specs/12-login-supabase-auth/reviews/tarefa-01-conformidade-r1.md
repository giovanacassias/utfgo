# Parecer de Conformidade — Tarefa 1

**Veredito:** APROVADO

## Critérios verificados
| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| **CA7 — Proteção contra redirecionamento aberto e usuário já logado** *(parte da Tarefa 1: sanitização de `returnUrl` contra URLs externas como `https://...` e `//...`, com fallback para `/inicio`; redirecionamento pós-login e `guestGuard` pertencem às Tarefas 4 e 5)* | atendido | `apps/web/src/app/core/auth/return-url.util.ts:1-26`, `apps/web/src/app/core/auth/return-url.util.spec.ts:5-32` |
| **CA14 — Testes sem chamadas reais ao Supabase** *(parte da Tarefa 1: dependência `@supabase/supabase-js` instalada, `InjectionToken` `SUPABASE_CLIENT` criado em `core/auth` usando `environment.supabaseUrl` e `environment.supabasePublishableKey`, e testes unitários com `@supabase/supabase-js` mockado e override de `SUPABASE_CLIENT`)* | atendido | `apps/web/package.json:22`, `apps/web/src/app/core/auth/supabase-client.token.ts:1-10`, `apps/web/src/app/core/auth/supabase-client.token.spec.ts:11-47` |
| **CA15 — Experiência de senha e barra dinâmica de força** *(parte da Tarefa 1: avaliação pura das faixas `< 8` insuficiente/não aceitável, `Fraca` `>= 8` com um tipo, `Média` `>= 8` com letras e números e `Forte` `> 8` com maiúscula, minúscula, número e símbolo, listando o que falta para fortalecer; UI da barra e botões nas telas pertencem à Tarefa 5)* | atendido | `apps/web/src/app/core/auth/password-strength.ts:1-66`, `apps/web/src/app/core/auth/password-strength.spec.ts:5-77`, `apps/web/src/app/core/models/auth.model.ts:14-26` |

## Apontamentos
*(Nenhum apontamento. Os modelos legados `OtpPurpose`/`OtpChallenge` e `password?: string` em `apps/web/src/app/core/models/auth.model.ts:20-38` foram mantidos provisoriamente com `TODO #12` para preservar a compilação da suíte até as Tarefas 2 e 4, e os termos técnicos e rótulos de interface respeitam o glossário de `docs/architecture.md` e as regras de `specs/12-login-supabase-auth/spec.md`.)*
