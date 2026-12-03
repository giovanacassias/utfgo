# Parecer de Código — Tarefa 1

**Veredito:** APROVADO

O código entregue na Tarefa 1 respeita integralmente o `docs/architecture.md` (stack `@supabase/supabase-js` alinhada entre `architecture.md` §2 e `apps/web/package.json`, encapsulamento em `core/auth`, uso de `environment` sem segredos hardcoded, mocking do cliente Supabase em testes Vitest e nomenclatura técnica em inglês com textos de interface em português). As funções puras (`evaluatePasswordStrength` e `sanitizeReturnUrl`) e o token de injeção (`SUPABASE_CLIENT`) estão coesos, desacoplados e sustentáveis.

## Apontamentos (bloqueiam)
Nenhum apontamento bloqueante.

## Sugestões (não bloqueiam)
- **`apps/web/src/app/core/auth/return-url.util.spec.ts`**: `sanitizeReturnUrl` aceita um parâmetro opcional `fallback` (linha 9 de `return-url.util.ts`), mas os testes cobrem apenas o fallback padrão (`/inicio`). Adicionar um caso verificando `fallback` customizado deixaria o contrato 100% coberto.
- **`apps/web/src/app/core/auth/password-strength.ts:20-23`**: A regex `/[^A-Za-z0-9]/` classifica letras acentuadas (ex.: `á`, `ç`) como símbolo, e `/[A-Za-z]/` não as reconhece como letra. Caso seja necessário tratar acentos explicitamente no futuro, vale avaliar classes Unicode ou manter apenas ASCII de forma explícita.

## Observações fora do escopo deste diff
- **`apps/web/src/app/core/auth/auth.service.ts:16`**: A constante `API_URL = '/api'` continua hardcoded no serviço legado em vez de ler `environment.apiUrl` (já definido em `apps/web/src/environments/environment.ts`). Como o `AuthService` será migrado na Tarefa 2, vale garantir que a nova versão utilize `environment` de forma consistente ou abrir Issue de manutenção caso algum trecho permaneça usando `/api`.
