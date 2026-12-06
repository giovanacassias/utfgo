# Parecer de Código — Tarefa 2

**Veredito:** APROVADO

O código atende aos padrões arquiteturais do `docs/architecture.md` (§2.1 e §5.3): utiliza exclusivamente injeção funcional com `inject()` (sem construtores), gerencia o estado reativo via `signal()` e `.asReadonly()`, encapsula o cliente do Supabase em `core/auth` via token `SUPABASE_CLIENT`, não contém segredos ou URLs hardcoded, mapeia erros de forma explícita e mantém os testes isolados sem chamadas reais de rede.

## Apontamentos (bloqueiam)
*(Nenhum apontamento bloqueante encontrado.)*

## Sugestões (não bloqueiam)
- **Documentar a injeção tardia de `SUPABASE_CLIENT`** (`apps/web/src/app/core/auth/auth.service.ts:41, 43, 358-360`): `getSupabase()` resolve `SUPABASE_CLIENT` via `this.injector.get(SUPABASE_CLIENT)` em vez de `inject(SUPABASE_CLIENT)` no campo da classe para evitar instanciar o cliente do Supabase quando `AuthService` é apenas construído (comportamento inclusive verificado em teste). Um breve comentário explicando essa motivação ajuda a evitar que refatorações futuras convertam o campo para `inject(SUPABASE_CLIENT)` e quebrem esse isolamento.
- **Remoção programada do legado OTP** (`apps/web/src/app/core/auth/auth.service.ts:31-35, 51-53, 387-619`): os métodos legados (`confirmOtp`, `sendLoginOtp`, `sendRegistrationOtp`, `resendOtp`) estão corretamente marcados com `TODO #12` para remoção nas Tarefas 4 e 5. Garantir essa limpeza ao migrar as páginas de UI reduzirá o arquivo em ~240 linhas e eliminará a coexistência temporária de dois fluxos de autenticação.
- **Observabilidade em falhas de sincronização na restauração** (`apps/web/src/app/core/auth/auth.service.ts:251-260`): `restoreFromSupabase()` captura exceções de `syncSessionFromSupabaseUser()` e retorna `null` para manter o comportamento seguro de fallback nos guards durante o boot. Em falhas inesperadas de rede/API (distintas de conta `SUSPENDED`/`BANNED`), registrar um `console.warn` em desenvolvimento pode facilitar o diagnóstico sem quebrar o contrato de retorno `AuthSession | null`.
- **Cobertura adicional de bordas nos testes** (`apps/web/src/app/core/auth/auth.service.spec.ts`): vale considerar testes dedicados para evento `SIGNED_IN`/`TOKEN_REFRESHED` com e-mail distinto da sessão ativa (`auth.service.ts:210`) e para restauração via `getSession()` retornando e-mail não institucional (`auth.service.ts:244-249`).

## Observações fora do escopo deste diff
- `apps/web/src/app/core/models/auth.model.ts:24-38` ainda mantém `password?: string` opcional em `RegistrationData` e os tipos `OtpPurpose`/`OtpChallenge` aguardando a remoção das telas legadas de OTP nas próximas tarefas (já sinalizado com `TODO #12`).
- `apps/web/angular.json:75-80` ativa `"isolate": true` no builder `@angular/build:unit-test` por conta do uso de `vi.mock('@supabase/supabase-js')` em suíte anterior (`supabase-client.token.spec.ts`); embora aumente levemente o overhead por arquivo no Vitest, mantém a isolação entre suítes.
