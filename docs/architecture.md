# 🛠️ Architecture / Software Design Document

**Projeto:** UTFgo  
**Versão:** 1.0.0  
**Última atualização:** 2026-10-02  

> 🤖 **O `prd.md` responde _o quê_ o produto faz. Este responde _onde as coisas moram e como se chamam_.** Detalhe de tela — rota, componente, contrato — **não** se decide aqui: isso é trabalho da spec de cada história.
>
> ✍️ **Documento gerado e validado via `/utf-architecture`:** Define as quatro declarações que o `/utf-setup` exige: **framework do backend, framework do frontend, estrutura do monorepo e como rodar os testes.**

---

## 🤖 1. Fontes de Contexto para a IA

> Onde a IDE agêntica busca a verdade. **Isto é o índice; a configuração mora nos arquivos** — documento não configura ferramenta.

| Fonte | Onde configurar | Serve para |
| :---- | :-------------- | :--------- |
| Constituição da IA | `.agents/rules/utf-rules.md` (via `CLAUDE.md` / `GEMINI.md`) | Regras inegociáveis: fases do SDD, 2 rodadas, revisores distintos, Git Flow |
| Fluxos da IA | `.agents/workflows/` | PRD, architecture, setup, backlog, ciclo por tarefa, tutor |
| Agentes (subagentes) | `.agents/agents/` | Implementador, revisor de conformidade, revisor de código, auditor e tutor |
| Ficha da disciplina | `docs/checklist.md` | Regras do projeto, IDs e entregas da disciplina |
| Requisitos do Produto | `docs/prd.md` | Escopo funcional (stories), regras de negócio (RN) e glossário ubíquo |

---

## 📦 2. Stack Tecnológica

> Definição **estrita**: nenhuma dependência entra sem aparecer aqui. Esta seção e o `package.json` contam a mesma história.

- **BaaS / Autenticação:** **Supabase (Supabase Auth)** integrado ao frontend via `@supabase/supabase-js` (`apps/web`). Os dados de domínio permanecem temporariamente no `json-server` local até a etapa seguinte de migração.
- **Backend:** NestJS (v12) + TypeScript.
- **ORM:** Prisma ORM.
- **Banco de Dados Relacional:** PostgreSQL 16.
- **Frontend:** Angular (v22).
- **Estilo:** Tailwind CSS v4 com tokens semânticos definidos em `apps/web/src/styles.css` via `@theme`.
- **Testes:** **Vitest** unificado para Backend e Frontend, com **Supertest** para testes de integração/e2e na API.

### 🎯 2.1. Padrões de Código do Frontend (Angular v22)
- **Componentes Standalone nativos:** Padrão do Angular 22 (não se escreve `standalone: true`).
- **Reatividade com Signals:** Estado gerenciado via `signal()`, `computed()` e `effect()` para reatividade granular.
- **Controle de Fluxo Moderno:** Uso exclusivo da nova sintaxe de templates (`@if`, `@for`, `@switch`), vetando diretivas legadas (`*ngIf`, `*ngFor`).
- **Inputs e Outputs Reativos:** Uso de funções reativas `input()` e `output()`.
- **Injeção de Dependências:** Uso exclusivo da função funcional `inject()`, abolindo a injeção em construtores.
- **Roteamento:** Lazy loading configurado por rotas de feature via `loadComponent` ou `loadChildren`.
- **Regra de Ouro da Camada de Dados:** **Componente não fala com o servidor.** Todo acesso à API passa obrigatoriamente por uma camada de serviços/repositórios dedicada. No MVP da US01, o frontend usa `HttpClient` contra o `json-server` local; mudanças de contrato afetam apenas essa camada, nunca a interface gráfica.
- **Autenticação e Sessão (Supabase Auth):**
  - Identidade (criação de conta, login, restauração de sessão e logout) gerenciada pelo **Supabase Auth** via `@supabase/supabase-js`, encapsulada em `core/auth` (componentes nunca importam o cliente do Supabase diretamente).
  - Emissão de token **JWT** anexado automaticamente às requisições do `HttpClient` por meio de **Functional Interceptor** (`Authorization: Bearer <token>`).
  - Proteção de rotas via **Functional Route Guards** (`CanActivateFn`), redirecionando usuários não autenticados para `/entrar`.
  - Nos testes automatizados (`Vitest`), o cliente do Supabase é sempre mockado/dublado (nunca realiza chamadas reais ao Supabase).

### 🧱 2.2. Backend — Regras Estruturais (IDs da Disciplina)
- **Separação Estrita de Camadas (ID6):**
  - **Controllers:** Tratam a requisição HTTP, acionam DTOs e delegam para o Service. Sem lógica de negócio ou chamadas diretas ao Prisma.
  - **Services:** Concentram a lógica de domínio, regras de negócio e transações de banco com `prisma.$transaction`.
  - **Modules:** Encapsulam e exportam estritamente o necessário para comunicação entre domínios.
- **Validação de Entrada e Blindagem da API (ID7):**
  - Uso global de `ValidationPipe` com `{ whitelist: true, forbidNonWhitelisted: true, transform: true }`.
  - Todas as requisições de escrita tipadas com DTOs e validadas via decorators de `class-validator` e `class-transformer`.
- **Autenticação, Autorização e Controle de Acesso (ID9):**
  - Autenticação stateless com tokens **JWT** (via Bearer Token no header `Authorization`).
  - `JwtAuthGuard` aplicado globalmente na API, com exceção de rotas marcadas com o decorator `@Public()`.
  - `RolesGuard` gerenciando permissões baseadas no enum de papéis (`PASSENGER`, `DRIVER`, `ADMIN`) via decorator `@Roles(...)`.
- **Padronização Global de Respostas e Erros (ID10):**
  - **Interceptor Global:** Envelopa todas as respostas com sucesso no padrão `{ "data": ..., "timestamp": "...", "path": "..." }`.
  - **Exception Filter Global:** Trata `HttpException` e exceções do Prisma (`PrismaClientKnownRequestError`), devolvendo `{ "statusCode": ..., "message": ..., "error": ..., "timestamp": "..." }`.
- **Validação de Variáveis de Ambiente Fail-Fast (ID17):**
  - `@nestjs/config` com `ConfigModule.forRoot({ isGlobal: true, validate })`.
  - Reutilização de `class-validator` e `class-transformer` em classe de validação de ambiente (`EnvironmentVariables`), abortando imediatamente o bootstrap em caso de chave ausente ou formato inválido. Nenhuma chave no repositório.
- **Gateway de Pagamento Sandbox e Webhooks (ID20 / ID21):**
  - Gateway exclusivo: **Mercado Pago** em ambiente sandbox (aderente às regras do UTFgo com Pix e moeda BRL).
  - Webhooks tratados em endpoint dedicado `@Public()` com verificação obrigatória de assinatura criptográfica HMAC SHA256 (`x-signature`), garantindo a consistência do status do pedido e da transação.

### 🌐 2.3. O Contrato da API (ID14)
- Documentação interativa **OpenAPI/Swagger** gerada do código através de decorators (`@ApiTags`, `@ApiOperation`, `@ApiResponse`) e servida pela própria API no endpoint `/docs`.
- O contrato é vivo; nenhum arquivo estático (ex.: `swagger.json`) é commitado no repositório.

### 🧪 2.4. Comandos Exatos de Testes e Lint
- **Backend (`apps/api`):**
  - Mock local: `npm run api` (executa `node apps/api/server.cjs` na porta `3000`)
  - Ambiente de desenvolvimento em um só terminal: `npm run dev` (sobe o backend e o frontend juntos, com logs prefixados). O script `backend` é o ponto de troca: hoje aponta para o mock (`npm run api`); ao migrar para um BaaS ou para um backend real, basta apontar `backend` para o novo comando (ou removê-lo, deixando `dev` só com o frontend).
- **Frontend (`apps/web`):**
  - Execução de testes: `npm test` (executa `ng test --watch=false`)
  - Testes em modo watch (TDD): `npm run test:watch` (executa `ng test`)
  - Linting: `npm run lint` (executa `eslint src`)
- **Raiz do Monorepo (para CI / GitHub Actions — ID18):**
  - Testes do frontend nesta etapa: `npm test` (delegado a `apps/web`)
  - Lint do frontend nesta etapa: `npm run lint` (delegado a `apps/web`)

---

## 🗂️ 3. Estrutura do Repositório (Monorepo)

> Monorepo com duas aplicações autônomas (`apps/api` e `apps/web`). O frontend é um workspace npm com `package.json` próprio; o mock da API é executado pelo script `api` definido no `package.json` da raiz. A estrutura de diretórios é materializada previamente no setup para evidenciar a arquitetura.

```text
.
├── .agents/                 # Constituição, workflows e prompts dos agentes
├── README.md                # Vitrine e instruções de execução
├── docker-compose.yml       # Banco PostgreSQL 16 local (porta 5432)
├── docs/                    # prd.md, architecture.md, checklist.md
├── specs/                   # Especificações, planos e revisões por história
└── apps/
    ├── api/                 # Mock json-server do MVP; backend real fica para evolução futura
    │   ├── db.json          # Seed local do mock (usuários e carteiras da US01; pedidos e pagamentos da US02)
    │   ├── server.cjs       # Mock json-server + validação Bearer JWT nas rotas admin
    │   └── README.md
    └── web/                 # Frontend Angular 22 Standalone
        ├── .postcssrc.json  # Plugin oficial do Tailwind CSS v4
        ├── proxy.conf.json  # Proxy de /api para o mock local
        ├── src/
        │   ├── app/
        │   │   ├── core/    # Services, guards, layout e modelos compartilhados
        │   │   │   ├── auth/    # AuthService (Supabase Auth), SUPABASE_CLIENT, authGuard/adminGuard/guestGuard, authInterceptor, password-strength e return-url.util
        │   │   │   └── models/  # User, LoginCredentials, RegistrationData, AuthSession e Wallet
        │   │   ├── shared/  # Componentes reutilizáveis, pipes e diretivas
        │   │   └── features/# Módulos verticais por funcionalidade (lazy-loaded)
        │   │       ├── auth/
        │   │       ├── wallet/
        │   │       ├── rides/
        │   │       ├── bookings/
        │   │       └── admin/
        │   ├── main.ts
        │   ├── index.html
        │   └── styles.css
        ├── package.json
        └── angular.json
```

---

## 🏗️ 4. Arquitetura Frontend

- **Organização por Feature:** Cada pasta em `src/app/features/` agrupa as páginas (Smart Components), componentes de apresentação (Dumb Components) e a camada de serviço/repositório específica daquele domínio.
- **Isolamento de Requisições:** Telas e componentes visuais jamais injetam clientes HTTP ou efetuam `fetch`. Eles consomem Signals providos pelos serviços da feature.
- **Roteamento Modular:** O arquivo de rotas principal (`app.routes.ts`) apenas mapeia caminhos para as rotas das features com `loadChildren` ou `loadComponent`.
- **Tema visual:** `apps/web/.postcssrc.json` habilita `@tailwindcss/postcss`; `apps/web/src/styles.css` importa Tailwind CSS v4 e declara a paleta, tipografia, espaçamento, raios e breakpoints semânticos no bloco `@theme`; templates usam as classes geradas por esses tokens.
- **Mock local da US01:** `apps/api/server.cjs` serve `apps/api/db.json` na porta `3000`, garante unicidade de e-mail e criação idempotente de carteira no processo do mock; o proxy de desenvolvimento `apps/web/proxy.conf.json` remove o prefixo `/api` e encaminha as chamadas do frontend.
- **Mock local da US04:** `GET /meeting-points` e `GET /meeting-points/:id` consultam os pontos oficiais. `POST /meeting-points` e `PATCH /meeting-points/:id` aceitam `Authorization: Bearer <jwt>` emitido pelo Supabase Auth (decodificando o payload e validando um usuário `ADMIN` ativo em `db.json`), além de manter compatibilidade com sessões legadas do mock. O cadastro aplica unicidade por nome e endereço normalizados e valida os limites de latitude e longitude. A alteração de status atualiza apenas `isActive`.
- **ViaCEP (US04):** o frontend consulta a API pública pelo CEP para preencher logradouro, bairro e cidade/UF. O administrador informa as coordenadas do embarque manualmente.

---

## 🗄️ 5. Arquitetura de Dados

### 📖 5.1. Glossário Técnico (Mapeamento PRD §2 → Entidades)

> Código, atributos e entidades em inglês; interface e termos negociais em português.

| Termo PRD (PT-BR) | Entidade Técnica (EN) | Atributos Principais |
| :---------------- | :-------------------- | :------------------- |
| **Usuário** | `User` | `id`, `email`, `name`, `campus`, `role` (`PASSENGER`, `DRIVER`, `ADMIN`), `status` (`ACTIVE`, `SUSPENDED`, `BANNED`), `createdAt` |
| **Perfil de Condutor** | `DriverProfile` | `id`, `userId`, `cnhNumber`, `crlvNumber`, `status` (`PENDING`, `APPROVED`, `REJECTED`), `approvedAt` |
| **Carteira Digital** | `Wallet` | `id`, `userId`, `tokenBalance`, `penaltyPoints`, `updatedAt` |
| **Pedido de Fichas** | `Order` | `id`, `userId`, `tokensCount`, `amountCents`, `status` (`PENDING`, `COMPLETED`, `CANCELLED`), `createdAt` |
| **Pagamento (Gateway)** | `Payment` | `id`, `orderId`, `gatewayPaymentId`, `method` (`PIX`, `CREDIT_CARD`), `amountCents`, `status` (`PENDING`, `PAID`, `FAILED`, `REFUNDED`), `paidAt` |
| **Saque Condutor** | `Payout` | `id`, `userId`, `tokensCount`, `amountCents`, `pixKey`, `status` (`PENDING`, `COMPLETED`, `REJECTED`), `requestedAt`, `processedAt` |
| **Ponto de Encontro** | `MeetingPoint` | `id`, `name`, `address`, `latitude`, `longitude`, `isActive`, `createdAt` |
| **Carona** | `Ride` | `id`, `driverId`, `meetingPointId`, `direction` (`TO_CAMPUS`, `FROM_CAMPUS`), `departureTime`, `totalSeats`, `status` (`SCHEDULED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`, `EXPIRED`) |
| **Reserva** | `Booking` | `id`, `rideId`, `passengerId`, `tokenCost`, `status` (`PENDING`, `CONFIRMED`, `CANCELLED`, `COMPLETED`, `NO_SHOW`), `createdAt` |
| **Contestação** | `Dispute` | `id`, `bookingId`, `reason`, `status` (`OPEN`, `RESOLVED_REFUND`, `DISMISSED`), `adminNotes`, `createdAt` |

*Nota arquitetural:* `availableSeats` em `Ride` é um atributo **calculado em tempo de execução** ($\text{totalSeats} - \text{bookings ativos}$), e o passageiro da contestação é acessado via `Dispute -> Booking -> passengerId`, evitando redundâncias e garantindo a 3ª Forma Normal.

### 📊 5.2. Diagrama ER (Mermaid)

```mermaid
erDiagram
    User ||--o| DriverProfile : "possui"
    User ||--|| Wallet : "possui"
    User ||--o{ Order : "cria"
    User ||--o{ Payout : "solicita saque"
    User ||--o{ Ride : "conduz"
    User ||--o{ Booking : "reserva"

    Order ||--o{ Payment : "possui tentativas"
    MeetingPoint ||--o{ Ride : "local de embarque"
    Ride ||--o{ Booking : "possui"
    Booking ||--o| Dispute : "pode originar"

    User {
        string id PK "dono: auth.uid()"
        string email UK
        string name
        string campus
        string role
        string status
        datetime createdAt
    }

    DriverProfile {
        string id PK
        string userId FK "dono"
        string cnhNumber
        string crlvNumber
        string status
        datetime approvedAt
    }

    Wallet {
        string id PK
        string userId FK "dono"
        int tokenBalance
        int penaltyPoints
        datetime updatedAt
    }

    Order {
        string id PK
        string userId FK "dono"
        int tokensCount
        int amountCents
        string status
        datetime createdAt
    }

    Payment {
        string id PK
        string orderId FK "dono via Order.userId"
        string gatewayPaymentId UK
        string method
        int amountCents
        string status
        datetime paidAt
        datetime createdAt
    }

    Payout {
        string id PK
        string userId FK "dono"
        int tokensCount
        int amountCents
        string pixKey
        string status
        datetime requestedAt
        datetime processedAt
    }

    MeetingPoint {
        string id PK "catálogo compartilhado; sem dono individual"
        string name
        string address
        float latitude
        float longitude
        boolean isActive
    }

    Ride {
        string id PK
        string driverId FK "dono"
        string meetingPointId FK
        string direction
        datetime departureTime
        int totalSeats
        string status
        datetime createdAt
    }

    Booking {
        string id PK
        string rideId FK
        string passengerId FK "dono"
        int tokenCost
        string status
        datetime createdAt
    }

    Dispute {
        string id PK
        string bookingId FK "dono via Booking.passengerId"
        string reason
        string status
        string adminNotes
        datetime createdAt
    }
```

> **Como identificar o dono:** `User.id` corresponde a `auth.uid()`. Nas demais tabelas, o campo marcado como dono aponta para a conta responsável. `Payment` herda o dono de `Order` por `orderId`, e `Dispute` herda o dono de `Booking` por `bookingId`; não repetimos `userId` nessas tabelas. `MeetingPoint` é um catálogo compartilhado, sem dono individual, e sua gestão é exclusiva de administradores.

### 🔐 5.3. Regras de acesso (em português)

Estas regras descrevem o que as policies de acesso do Supabase devem garantir quando os dados de domínio forem migrados. Estar autenticado significa ter uma sessão válida no Supabase Auth; a interface esconder um botão não substitui a regra no banco.

- **Caronas:** qualquer pessoa que entrou pode ver as caronas disponíveis. Só o motorista dono (`Ride.driverId`) pode criar, editar ou cancelar a própria carona, respeitando os prazos e demais regras do produto.
- **Reservas:** o passageiro vê e pode solicitar ou cancelar a própria reserva (`Booking.passengerId`). O motorista também pode ver e decidir as reservas das caronas que dirige; isso não dá acesso às reservas de outros motoristas.
- **Conta e perfil de motorista:** cada pessoa vê e altera os próprios dados e documentos (`User.id` e `DriverProfile.userId`). Só administradores podem aprovar documentos ou mudar papel e situação da conta. Documentos e outros dados sensíveis não ficam visíveis para os demais usuários.
- **Carteira e compras:** cada pessoa vê apenas a própria carteira, pedidos, pagamentos e saques (`Wallet.userId`, `Order.userId`, dono de `Payment` via pedido e `Payout.userId`). O saldo e a confirmação de pagamento são atualizados pelo fluxo confiável do servidor, nunca por uma alteração enviada pelo usuário.
- **Contestações:** o passageiro pode abrir e acompanhar uma contestação da própria reserva. Só administradores podem analisar e decidir o caso; as anotações internas não são públicas.
- **Pontos de encontro:** qualquer pessoa que entrou pode consultar os pontos oficiais. Só administradores podem cadastrar, alterar ou inativar pontos; eles são compartilhados e não pertencem a um usuário específico.
- **Histórico:** cancelamentos e inativações mudam o estado do registro. Não apagamos fisicamente registros de caronas, reservas ou transações.

### 🌍 5.4. Ambientes, Segredos e Projeto Supabase

| Ambiente | Onde roda | Como conecta |
| :--- | :--- | :--- |
| **Local** | Container Docker (`postgres:16-alpine` na porta 5432) | `postgresql://postgres:postgres@localhost:5432/utfgo?schema=public` |
| **CI (GitHub Actions)** | Service Container PostgreSQL oficial na pipeline | Variável de ambiente `DATABASE_URL` fornecida via Action Service Container |
| **Produção** | **Neon.tech** (PostgreSQL Serverless com Connection Pooling) | `DATABASE_URL` segura injetada na plataforma com flag `?sslmode=require&pgbouncer=true` |

#### Projeto Supabase (Auth / BaaS)
- **URL do projeto:** `https://gxukqqfgvccsslhuwwoy.supabase.co` (região **São Paulo** — `sa-east-1`).
- **Configuração do painel:** Site URL definida como `http://localhost:4200` (`Authentication → URL Configuration`) e `Confirm email` desativado em desenvolvimento (`Authentication → Sign In / Providers → Email`).
- **Onde ficam as configurações no frontend:** `apps/web/src/environments/environment.ts` e `apps/web/src/environments/environment.development.ts` armazenam `supabaseUrl` e `supabasePublishableKey`.
- **Regra de segurança de chaves:** A chave publicável (`sb_publishable_...`) é pública por design e pode ir para o Git; a chave secreta (`sb_secret_...`) concede acesso administrativo total, portanto **nunca** pode ser commitada no repositório nem exposta no frontend.
- **Schema de domínio:** as migrações `create_domain_tables_and_rls` e `harden_rls_helper_functions` criaram no schema `public` as tabelas `users`, `driver_profiles`, `wallets`, `orders`, `payments`, `payouts`, `meeting_points`, `rides`, `bookings` e `disputes`, com RLS habilitado. `private.is_active_admin()` e `private.can_create_ride()` são funções auxiliares fora do schema exposto pela API.
- **Estado da integração:** a criação do schema não migrou nem conectou os dados da aplicação. Até a integração do backend, o frontend/API continuam usando os dados locais descritos na seção 6 e o PostgreSQL de produção continua no Neon. Escritas financeiras e a criação de reservas devem passar pelo backend confiável; a chave `service_role` nunca deve ir para o cliente.

> 🔒 Credenciais e segredos **jamais** aparecem no repositório. O arquivo `.env.example` disponibiliza apenas as chaves modelo sem credenciais reais.

---

## 🗺️ 6. Mapa de Domínios e Rotas

> Este índice crescerá durante o desenvolvimento: **uma linha por história implementada**. As rotas e contratos nascem na spec de cada história.

| Domínio | Rota | Guard | Dados (Service / Repository) | US |
| :------ | :--- | :---- | :--------------------------- | :- |
| Auth | `POST /auth/otp/send`, `POST /auth/otp/verify` | `@Public()` | `AuthService`, `UsersService` | US01 |
| Wallet / Payments | `POST /payments/orders`, `POST /payments/webhook` | `JwtAuthGuard` / `@Public()` | `PaymentsService`, `WalletService` | US02 |
| Auth (Supabase Auth) | `/entrar`, `/criar-conta`, rotas protegidas e `/pontos-de-encontro` | `guestGuard`, `authGuard`, `adminGuard`, `authInterceptor` | `AuthService`, `SUPABASE_CLIENT`, `WalletService`, `MeetingPointsService` | US21 |

Na US21, a autenticação foi migrada no frontend para o **Supabase Auth** (removendo `/validar-codigo` e o uso de `SIMULATED_USER_ID` na carteira), com envio automático de `Authorization: Bearer <access_token>` via `authInterceptor` apenas para a API interna. Os dados de domínio (`users`, `wallets`, `orders`, `payments`, `meeting-points`) permanecem temporariamente no `json-server` local (`apps/api/server.cjs`), que valida o payload do Bearer JWT nas rotas administrativas de pontos de encontro enquanto o backend NestJS e a migração para o PostgreSQL do Supabase não entram.

---

## 📅 7. Histórico

| Data | Versão | O que mudou |
| :--- | :----- | :---------- |
| 2026-10-02 | 1.0.0 | Versão inicial completa produzida via `/utf-architecture` e aprovada pelo Arquiteto. |
| 2026-11-30 | 1.1.0 | Inclusão do Supabase Auth, `@supabase/supabase-js`, estratégia de guard/interceptor e configuração de ambientes/segredos (`chore/supabase-auth`). |
| 2026-12-03 | 1.2.0 | Conclusão da US21: Supabase Auth, guards assíncronos, `authInterceptor`, remoção de `SIMULATED_USER_ID` e validação Bearer JWT no mock local. |

---

## 🛑 O que ainda **não** está neste documento

Detalhes de funcionalidade — DTOs de endpoints específicos, máquinas de estado de uma história e regras de tela — **não entram aqui**: nascem sob demanda no `spec.md` de cada história. Este documento guarda só o que vale para o sistema inteiro.
