# Parecer de Conformidade — Tarefa 2

**Veredito:** APROVADO

## Critérios verificados
| Critério (da spec) | Situação | Onde |
| --- | --- | --- |
| CA1 — Criação de conta (`AuthService.register`: `signUp` com `options.data: { name, campus }`, sincronização de `User` `PASSENGER`/`ACTIVE` e `Wallet` zerada no `json-server`, sessão com JWT; tela `/criar-conta` e redirecionamento na Tarefa 5) | atendido | `apps/web/src/app/core/auth/auth.service.ts:62-122`, `263-340`; `apps/web/src/app/core/auth/auth.service.spec.ts:135-342` |
| CA2 — Login com e-mail e senha (`AuthService.login`: `signInWithPassword`, validação de status `ACTIVE`/`SUSPENDED`/`BANNED`, manutenção do `access_token` na sessão reativa; tela `/entrar` e redirecionamento na Tarefa 5) | atendido | `apps/web/src/app/core/auth/auth.service.ts:124-160`, `263-340`; `apps/web/src/app/core/auth/auth.service.spec.ts:344-495` |
| CA3 — Persistência ao recarregar (`AuthService.ensureSessionRestored`: restauração assíncrona via `getSession()` sem disparos concorrentes duplicados, sincronização de perfil/carteira, listener `onAuthStateChange` para `TOKEN_REFRESHED`/`SIGNED_IN`/`SIGNED_OUT` com unsubscribe no `DestroyRef`; chamada nos guards na Tarefa 4) | atendido | `apps/web/src/app/core/auth/auth.service.ts:162-179`, `192-261`; `apps/web/src/app/core/auth/auth.service.spec.ts:497-663` |
| CA4 — Logout (`AuthService.logout`: chamada a `supabase.auth.signOut()` e limpeza da sessão reativa; botão e redirecionamento na casca na Tarefa 4) | atendido | `apps/web/src/app/core/auth/auth.service.ts:181-190`, `350-356`; `apps/web/src/app/core/auth/auth.service.spec.ts:665-713` |
| CA5 — Mensagens de erro em português (exatamente as 9 strings da seção 1 da `spec.md` para e-mail não institucional/vazio/malformado, nome vazio, câmpus vazio, senha `< 8`, credenciais inválidas, e-mail duplicado, conta suspensa, conta banida e falha de rede/erro inesperado) | atendido | `apps/web/src/app/core/auth/auth.service.ts:20-29`, `68-159`, `271-281`, `342-348`, `362-385`; `apps/web/src/app/core/auth/auth.service.spec.ts:136-174`, `256-341`, `345-359`, `441-494` |
| CA14 — Testes sem chamadas reais ao Supabase (injeção via `SUPABASE_CLIENT`, `auth.service.spec.ts` com dublê de `SUPABASE_CLIENT` + `HttpTestingController`, e `"isolate": true` em `angular.json` para isolamento entre suítes; suíte `npm test` e `npm run lint` reportadas como aprovadas pelo despacho — este revisor possui apenas `read_file`) | atendido | `apps/web/src/app/core/auth/auth.service.ts:41`, `358-360`; `apps/web/src/app/core/auth/auth.service.spec.ts:16-52`, `81-107`; `apps/web/angular.json:75-80` |

## Apontamentos

*(Nenhum apontamento. A terminologia em código (`User`, `Wallet`, `PASSENGER`, `ACTIVE`, `SUSPENDED`, `BANNED`) está alinhada ao glossário do `docs/architecture.md` §5.1, todas as mensagens em português coincidem literalmente com a seção 1 do `spec.md`, os métodos legados de OTP com `TODO #12` foram mantidos apenas para preservar a compilação até as Tarefas 4 e 5, e a alteração em `apps/web/angular.json` garante o isolamento exigido pelo `CA14`.)*
