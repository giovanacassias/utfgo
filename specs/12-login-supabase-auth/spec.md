---
issue: 12
status: aprovada   # rascunho | aprovada
---

# Spec — US21: Autenticação com Supabase Auth, Guard e Interceptor

**Issue:** [#12 — US21 — Autenticação com Supabase Auth, Guard e Interceptor](https://github.com/giovanacassias/utfgo/issues/12)  
**Fonte de verdade funcional:** [docs/prd.md](../../docs/prd.md) (`US21`, `RN01`, `RNF01`, `RNF11`)  
**Arquitetura e padrões:** [docs/architecture.md](../../docs/architecture.md) (`§2`, `§2.1`, `§5.3`)  
**Design Tokens e Estilo:** [docs/design-tokens.md](../../docs/design-tokens.md) e Tailwind CSS v4

---

## 1. Contexto e Motivação (O Problema)

Na etapa de MVP (US01 e US02), o **UTFgo** simulava autenticação por OTP localmente no `json-server` e fixava a identidade da carteira em uma constante (`SIMULATED_USER_ID = 'user-1'`). Além disso, o token de autorização só era enviado manualmente em um serviço específico (`MeetingPointsService`), sem interceptor HTTP global.

Esta história substitui a identidade simulada pela autenticação real com **Supabase Auth** (`@supabase/supabase-js`), garantindo:
1. Criação de conta, entrada, persistência/restauração de sessão ao recarregar a página e saída utilizando JWT emitido pelo **Supabase Auth**;
2. Proteção de rotas por **Functional Route Guards** (`authGuard` e `adminGuard`), impedindo acesso anônimo às telas internas e redirecionando de volta para a rota pretendida após entrar;
3. Envio automático do header `Authorization: Bearer <access_token>` nas requisições para a API interna por meio de um **Functional Interceptor** (`authInterceptor`), mantendo requisições a APIs externas livres do token;
4. Remoção da "pessoa fixa" (`SIMULATED_USER_ID`) para que a carteira e demais fluxos operem com o usuário autenticado da sessão, enquanto os dados de domínio ainda permanecem no `json-server`.

### Decisões Acordadas na Entrevista

- **Rotas abertas e rotas protegidas:**
  - **Abertas:** `/` (landing), `/entrar` e `/criar-conta`.
  - **Protegidas para qualquer usuário autenticado (`authGuard`):** `/inicio`, `/caronas`, `/cofrinho` (e sub-rotas), `/meu-historico` e `/meu-perfil`.
  - **Protegidas exclusivamente para administrador (`authGuard` + `adminGuard`):** `/pontos-de-encontro` (e sub-rotas).
  - **Usuário já autenticado em `/entrar` ou `/criar-conta`:** redirecionado automaticamente para `/inicio`.
  - **Remoção da tela de PIN:** a rota `/validar-codigo` (`VerifyPinPage`) e os endpoints simulados de OTP deixam de ser usados no fluxo de entrada e cadastro.
- **Destino pós-login / cadastro:**
  - Quando o `authGuard` barra um acesso anônimo, captura a URL tentada no parâmetro de query `returnUrl`. Após entrar ou criar conta com sucesso, o app redireciona para `returnUrl` (somente se for rota interna relativa iniciando com `/` e que não comece com `//`) ou para `/inicio` por padrão.
- **Esqueci a senha:**
  - Fica para depois (**fora do escopo** desta história).
- **Método de autenticação no Supabase Auth:**
  - **E-mail institucional da UTFPR + senha** (`@alunos.utfpr.edu.br`, `@utfpr.edu.br`), com senha de no mínimo **8 caracteres** (alinhado à configuração do projeto no Supabase com `Confirm email` desativado em desenvolvimento e `Minimum password length = 8`).
  - Operações via `@supabase/supabase-js`: `signUp` (com `email`, `password` e `options.data: { name, campus }`), `signInWithPassword`, `getSession`, `onAuthStateChange` e `signOut`.
- **Frontend (`/entrar` e `/criar-conta`) e Barra Dinâmica de Força de Senha:**
  - Remoção do texto antigo *"Sem campo de senha necessário. Enviaremos um código PIN de uso único."* das telas `/entrar` e `/criar-conta`.
  - Campo de senha nas duas telas (`/entrar` e `/criar-conta`) com **botão acessível de mostrar/ocultar senha**.
  - **Barra dinâmica de força de senha exibida somente em `/criar-conta`**, atualizada de forma reativa (`Signals`) a cada caractere digitado, indicando em tempo real a categoria atual, o que falta para fortalecer e se a senha já é aceitável:
    - **Menos de 8 caracteres:** senha insuficiente (não aceitável — bloqueia o envio do formulário e exibe quantos caracteres faltam para atingir o mínimo de 8).
    - **Fraca** *(aceitável — libera envio)*: `>= 8` caracteres com apenas um tipo de caractere (ex.: somente letras ou somente números), exibindo o rótulo `Fraca`, status de senha aceitável e orientação do que falta para fortalecer (ex.: combinar letras e números).
    - **Média** *(aceitável — libera envio)*: `>= 8` caracteres combinando letras e números (sem atender a todos os critérios de `Forte`), exibindo o rótulo `Média`, status de senha aceitável e orientação do que falta para atingir `Forte` (mais de 8 caracteres, letra maiúscula, minúscula, número e símbolo).
    - **Forte** *(aceitável — libera envio)*: **mais de 8 caracteres (`> 8`)** combinando letra maiúscula, letra minúscula, número e símbolo/caractere especial, exibindo o rótulo `Forte` e status sem pendências.
  - Em `/entrar`, exibe-se apenas o campo de senha com botão de mostrar/ocultar (sem barra de força, sem placeholder/dica de tamanho mínimo e sem validação local de mínimo de 8 caracteres — o erro de senha aparece apenas na tentativa de login).
- **Restauração de sessão no reload:**
  - Ao recarregar a página (`F5`), o `AuthService` consulta a sessão ativa no Supabase (`getSession()`) e sincroniza o perfil/carteira do usuário antes de o `authGuard` / `adminGuard` decidir redirecionar, evitando falso logout durante o carregamento.
- **Functional Interceptor (`authInterceptor`) e tratamento centralizado:**
  - Registrado globalmente em `app.config.ts` com `provideHttpClient(withInterceptors([authInterceptor]))`.
  - Anexa `Authorization: Bearer <access_token>` apenas em requisições destinadas à API da aplicação (`/api/...` ou prefixo de `environment.apiUrl`), **nunca** vazando o JWT do Supabase para domínios externos (ex.: `https://viacep.com.br`).
  - Remove a montagem manual do header `Authorization` em `MeetingPointsService`.
  - Trata respostas `401 Unauthorized` da API de forma centralizada (limpando sessão local inválida quando aplicável, preservando a propagação do erro para feedback claro ao usuário).
- **Remoção da "pessoa fixa" (`SIMULATED_USER_ID`) e ponte com o `json-server`:**
  - `WalletService` passa a ler o usuário autenticado a partir de `AuthService.session()`, removendo a dependência de `SIMULATED_USER_ID = 'user-1'`.
  - Ao criar conta ou entrar pelo Supabase Auth, o `AuthService` garante a sincronização do registro `User` (por `email`, criando-o com `role: 'PASSENGER'`, `status: 'ACTIVE'` se ainda não existir) e sua `Wallet` zerada no `json-server`, respeitando contas `SUSPENDED` e `BANNED`.
  - O mock local (`apps/api/server.cjs`) passa a aceitar o JWT Bearer emitido pelo Supabase (decodificando o payload do token para identificar o usuário administrador ativo em `/meeting-points`) enquanto os dados permanecem no `json-server`.
- **Mensagens de erro em português:**
  - E-mail vazio, malformado ou fora do domínio institucional: `"Informe um e-mail institucional da UTFPR."`
  - Nome vazio ao criar conta: `"Informe seu nome completo."`
  - Câmpus vazio ao criar conta: `"Informe seu câmpus."`
  - Senha vazia ou com menos de 8 caracteres ao criar conta: `"A senha deve ter pelo menos 8 caracteres."`
  - Senha vazia ao entrar: `"Informe sua senha."` (no login, senhas preenchidas com menos de 8 caracteres não exibem política de tamanho mínimo e seguem para autenticação, retornando `"E-mail ou senha incorretos."` quando inválidas).
  - Credenciais inválidas no login (`Invalid login credentials` / 400): `"E-mail ou senha incorretos."`
  - E-mail já cadastrado no Supabase (`User already registered`): `"Este e-mail já está cadastrado. Entre na sua conta."`
  - Conta suspensa: `"Sua conta está suspensa."`
  - Conta banida: `"Sua conta está banida."`
  - Falha de rede ou erro inesperado do Supabase: `"Não foi possível concluir a autenticação. Verifique sua conexão e tente novamente."`
- **Isolamento de testes (sem rede real):**
  - O cliente do Supabase é injetado via `InjectionToken` (`SUPABASE_CLIENT`) em `core/auth`, garantindo que nenhum teste automatizado (`Vitest`) realize chamadas reais ao Supabase.

---

## 2. Cenários de Usuário

### Cenário 1: Criar conta com e-mail institucional e senha
1. O visitante acessa `/criar-conta`.
2. Preenche **Nome completo**, **E-mail institucional** (`@alunos.utfpr.edu.br` ou `@utfpr.edu.br`), **Câmpus** e **Senha** (mínimo 8 caracteres, podendo alternar a visibilidade da senha).
3. Enquanto digita a senha, a barra dinâmica exibe em tempo real a categoria (`Insuficiente < 8` / `Fraca` / `Média` / `Forte`), o que falta para fortalecer e se já está aceitável (`>= 8` caracteres).
4. Ao clicar em **"Criar conta"**, o `AuthService` chama `supabase.auth.signUp(...)`, recebe a sessão JWT, sincroniza `User` e `Wallet` no `json-server` e redireciona para `/inicio` (ou `returnUrl`).
5. O usuário passa a aparecer em **Authentication → Users** no painel do Supabase.

### Cenário 2: Entrar com conta existente e envio de Bearer Token
1. O usuário acessa `/entrar`, informa seu e-mail institucional e senha, e clica em **"Entrar"**.
2. O `AuthService` chama `supabase.auth.signInWithPassword(...)`, armazena a sessão com o JWT (`access_token`) e redireciona para `returnUrl` (ou `/inicio`).
3. Ao navegar para `/cofrinho`, as requisições HTTP para `/api/...` passam pelo `authInterceptor` levando automaticamente o cabeçalho `Authorization: Bearer <jwt>`.

### Cenário 3: Recarregar a página e sair
1. Autenticado em `/cofrinho` ou `/inicio`, o usuário recarrega a página no navegador (`F5`).
2. O `authGuard` aguarda a restauração da sessão do Supabase (`getSession()`), mantém o usuário logado e exibe a tela normalmente.
3. Ao clicar em **"Sair"** na casca (`AppShellComponent`), o `AuthService` executa `supabase.auth.signOut()`, limpa o estado de sessão e navega para `/entrar`.

### Cenário 4: Acesso bloqueado pelo Guard (usuário deslogado)
1. Sem estar autenticado, o visitante tenta abrir diretamente `/cofrinho` ou `/inicio`.
2. O `authGuard` bloqueia o acesso e redireciona para `/entrar?returnUrl=%2Fcofrinho`.
3. Ao entrar em seguida, o app redireciona automaticamente para `/cofrinho`.

### Cenário 5: Caminhos tristes (validação, credenciais inválidas, e-mail duplicado)
1. O usuário tenta entrar com senha incorreta: a tela `/entrar` exibe `"E-mail ou senha incorretos."` em português.
2. O usuário tenta criar conta com e-mail não institucional (ex.: `@gmail.com`) ou senha curta (`123`): o formulário impede o envio e exibe a mensagem em português correspondente.
3. O usuário tenta criar conta com um e-mail já registrado no Supabase: a tela `/criar-conta` exibe `"Este e-mail já está cadastrado. Entre na sua conta."`.

---

## 3. Critérios de Aceite

### Autenticação com Supabase Auth (`ID21`)
- [ ] **CA1 — Criação de conta:** Dado um visitante em `/criar-conta` com nome, e-mail institucional válido, câmpus e senha (`>= 8` caracteres), quando submete o formulário, então o `AuthService` cria a conta no Supabase Auth (`signUp`), sincroniza usuário e carteira no `json-server`, inicia sessão com JWT e redireciona para `returnUrl` válido ou `/inicio`.
- [ ] **CA2 — Login com e-mail e senha:** Dado um usuário cadastrado com status `ACTIVE`, quando informa e-mail institucional válido e senha preenchida em `/entrar`, então o `AuthService` autentica via `signInWithPassword` (sem exigir tamanho mínimo local no login), mantém o `access_token` na sessão e redireciona para `returnUrl` válido ou `/inicio`.
- [ ] **CA3 — Persistência ao recarregar:** Dado um usuário autenticado no Supabase Auth, quando recarrega a aplicação em uma rota protegida, então a sessão é restaurada assincronamente antes da decisão do guard e o usuário permanece conectado.
- [ ] **CA4 — Logout:** Dado um usuário autenticado, quando aciona sair, então o `AuthService` chama `supabase.auth.signOut()`, zera a sessão reativa e redireciona para `/entrar`.
- [ ] **CA5 — Mensagens de erro em português:** Dado e-mail não institucional, campos obrigatórios vazios, senha `< 8` caracteres no cadastro, senha vazia no login, credenciais inválidas, e-mail duplicado, conta suspensa/banida ou falha de rede, quando a ação é executada, então a interface exibe exatamente as mensagens de erro em português definidas na seção 1 (sem revelar a política de mínimo de 8 caracteres na tela `/entrar`).
- [ ] **CA15 — Experiência de senha e barra dinâmica de força:** Dado o formulário em `/criar-conta`, quando o usuário digita a senha, então a barra dinâmica classifica em tempo real entre insuficiente (`< 8` caracteres, bloqueando o envio), `Fraca` (`>= 8` com um tipo de caractere, aceitável), `Média` (`>= 8` com letras e números, aceitável) e `Forte` (`> 8` com maiúscula, minúscula, número e símbolo, aceitável), exibindo o que falta para fortalecer; a barra, dicas de tamanho mínimo e validação de mínimo de 8 caracteres não aparecem em `/entrar`; e ambas as telas (`/entrar` e `/criar-conta`) possuem botão acessível para mostrar/ocultar a senha e não exibem o aviso antigo de PIN sem senha.

### Proteção de Rotas (`ID19`)
- [ ] **CA6 — Rotas abertas vs. protegidas:** Dado um visitante não autenticado, quando acessa `/`, `/entrar` ou `/criar-conta`, então tem acesso liberado; quando acessa `/inicio`, `/caronas`, `/cofrinho`, `/meu-historico`, `/meu-perfil` ou `/pontos-de-encontro`, então o `authGuard` redireciona para `/entrar` preservando `returnUrl`.
- [ ] **CA7 — Proteção contra redirecionamento aberto e usuário já logado:** Dado um `returnUrl` externo (ex.: `https://evil.com` ou `//evil.com`), quando o login conclui, então o app ignora a URL externa e navega para `/inicio`. Dado um usuário já autenticado que acessa `/entrar` ou `/criar-conta`, então é redirecionado para `/inicio`.
- [ ] **CA8 — Exclusividade de administrador:** Dado um usuário autenticado com papel diferente de `ADMIN`, quando acessa `/pontos-de-encontro`, então o `adminGuard` bloqueia o acesso e redireciona para `/inicio`.

### Interceptor Funcional (`ID23`)
- [ ] **CA9 — Injeção automática do Bearer Token:** Dado um usuário autenticado com JWT na sessão, quando qualquer serviço realiza requisição `HttpClient` para a API interna (`/api/...`), então o `authInterceptor` acrescenta o cabeçalho `Authorization: Bearer <access_token>`.
- [ ] **CA10 — Isolamento de APIs externas:** Dado um usuário autenticado, quando uma requisição `HttpClient` é feita para URL externa (ex.: `https://viacep.com.br/...`), então o `authInterceptor` **não** envia o cabeçalho `Authorization`.
- [ ] **CA11 — Remoção de cabeçalho manual e tratamento de `401`:** Dado `MeetingPointsService` e `app.config.ts`, então `MeetingPointsService` não monta mais manualmente o header `Authorization` (delegando ao interceptor global) e respostas `401` são tratadas centralmente no interceptor sem ocultar feedback ao usuário.

### Fim da "Pessoa Fixa" e Testes Isolados
- [ ] **CA12 — Carteira ligada à sessão real:** Dado `WalletService`, então não utiliza mais `SIMULATED_USER_ID` fixo (`'user-1'`) e carrega/cria pedidos usando o usuário autenticado em `AuthService`.
- [ ] **CA13 — Rotas administrativas no mock com JWT:** Dado o mock `apps/api/server.cjs`, quando recebe `Authorization: Bearer <jwt>` válido de um usuário administrador ativo em `db.json`, então autoriza `POST /meeting-points` e `PATCH /meeting-points/:id`.
- [ ] **CA14 — Testes sem chamadas reais ao Supabase:** Dado o comando `npm test`, então toda a suíte executa com o cliente do Supabase mockado via `SUPABASE_CLIENT` e passa integralmente sem acessar a rede.

---

## 4. Fora de Escopo

- Recuperação de senha ("Esqueci a senha" / reset por e-mail).
- Envio de código PIN / OTP por e-mail via Custom SMTP ou confirmação obrigatória de e-mail.
- Migração das tabelas de domínio (`users`, `wallets`, `orders`, `payments`, `meeting-points`) do `json-server` para o banco PostgreSQL do Supabase (pertence à Atividade 15).
- Login social (Google, GitHub, etc.).

---

## 5. Dúvidas em Aberto

*(Nenhuma — escopo, rotas, redirecionamentos e mensagens em português definidos na entrevista com o usuário.)*
