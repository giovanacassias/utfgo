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

- **BaaS / Dados e Autenticação:** **Supabase** (`Supabase Auth` e PostgREST) integrado ao frontend Angular. Os serviços de carteira e pontos de encontro usam PostgREST; operações de pagamento continuam indisponíveis nesta etapa.
- **Backend próprio planejado:** NestJS (v12) + TypeScript; não há uma aplicação `apps/api` em execução neste momento.
- **ORM planejado para o backend próprio:** Prisma ORM.
- **Banco de Dados Relacional:** PostgreSQL gerenciado pelo Supabase.
- **Frontend:** Angular (v22).
- **Estilo:** Tailwind CSS v4 com tokens semânticos definidos em `apps/web/src/styles.css` via `@theme`.
- **Testes:** **Vitest** para o frontend. Testes de API própria não se aplicam enquanto não houver backend próprio.

### 🎯 2.1. Padrões de Código do Frontend (Angular v22)
- **Componentes Standalone nativos:** Padrão do Angular 22 (não se escreve `standalone: true`).
- **Reatividade com Signals:** Estado gerenciado via `signal()`, `computed()` e `effect()` para reatividade granular.
- **Controle de Fluxo Moderno:** Uso exclusivo da nova sintaxe de templates (`@if`, `@for`, `@switch`), vetando diretivas legadas (`*ngIf`, `*ngFor`).
- **Inputs e Outputs Reativos:** Uso de funções reativas `input()` e `output()`.
- **Injeção de Dependências:** Uso exclusivo da função funcional `inject()`, abolindo a injeção em construtores.
- **Roteamento:** Lazy loading configurado por rotas de feature via `loadComponent` ou `loadChildren`.
- **Regra de Ouro da Camada de Dados:** **Componente não fala com o servidor.** Todo acesso aos dados passa por serviços/repositórios dedicados que usam `HttpClient` e PostgREST; mudanças de contrato afetam essa camada, nunca a interface gráfica.
- **Autenticação e Sessão (Supabase Auth):**
  - Identidade (criação de conta, login, restauração de sessão e logout) gerenciada pelo **Supabase Auth** via `@supabase/supabase-js`, encapsulada em `core/auth` (componentes nunca importam o cliente do Supabase diretamente).
  - O interceptor inclui `apikey` e `Authorization: Bearer <access_token>` somente nas requisições ao Supabase; chamadas a serviços externos, como ViaCEP, não recebem esses cabeçalhos.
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
- **Frontend (`apps/web`):**
  - Desenvolvimento: `npm run dev` ou `npm start` (inicia o frontend; não há servidor local de API).
  - Execução de testes: `npm test` (executa `ng test --watch=false`)
  - Testes em modo watch (TDD): `npm run test:watch` (executa `ng test`)
  - Linting: `npm run lint` (executa `eslint src`)
- **Raiz do Monorepo (para CI / GitHub Actions — ID18):**
  - Testes do frontend nesta etapa: `npm test` (delegado a `apps/web`)
  - Lint do frontend nesta etapa: `npm run lint` (delegado a `apps/web`)

---

## 🗂️ 3. Estrutura do Repositório (Monorepo)

> Monorepo com uma aplicação executável (`apps/web`). O frontend é um workspace npm com `package.json` próprio e acessa Supabase diretamente pelos serviços da aplicação; não há API local nem proxy `/api`.

```text
.
├── .agents/                 # Constituição, workflows e prompts dos agentes
├── README.md                # Vitrine e instruções de execução
├── docker-compose.yml       # Banco PostgreSQL 16 local (porta 5432)
├── docs/                    # prd.md, architecture.md, checklist.md
├── specs/                   # Especificações, planos e revisões por história
└── apps/
    └── web/                 # Frontend Angular 22 Standalone
        ├── .postcssrc.json  # Plugin oficial do Tailwind CSS v4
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
- **Dados no Supabase:** os serviços de carteira e pontos de encontro acessam as tabelas via PostgREST e dependem das policies RLS para autorização. A URL base é fornecida pelo token `SUPABASE_REST_URL`; não há proxy local nem servidor intermediário.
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

*Nota arquitetural:* `availableSeats` em `Ride` é um atributo **calculado em tempo de execução** (`totalSeats - quantidade de reservas CONFIRMED`). A API retorna somente a contagem agregada autorizada, sem expor registros individuais de `Booking`. O passageiro da contestação é acessado via `Dispute -> Booking -> passengerId`, evitando redundâncias e garantindo a 3ª Forma Normal.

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
        int totalSeats "1 a 4, cobre as reservas confirmadas"
        string status "CANCELLED mantém a carona no histórico"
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
| **Local** | Frontend Angular em `http://localhost:4200` | Conecta ao projeto Supabase configurado nos arquivos de ambiente |
| **CI (GitHub Actions)** | Vitest, lint e build do frontend | Testes mockam os serviços externos |
| **Produção** | Frontend a implantar; dados e autenticação no Supabase | `supabaseUrl` e chave publicável configuradas no frontend |

#### Projeto Supabase (Auth / BaaS)
- **URL do projeto:** `https://gxukqqfgvccsslhuwwoy.supabase.co` (região **São Paulo** — `sa-east-1`).
- **Configuração do painel:** Site URL definida como `http://localhost:4200` (`Authentication → URL Configuration`) e `Confirm email` desativado em desenvolvimento (`Authentication → Sign In / Providers → Email`).
- **Onde ficam as configurações no frontend:** `apps/web/src/environments/environment.ts` e `apps/web/src/environments/environment.development.ts` armazenam `supabaseUrl` e `supabasePublishableKey`.
- **Regra de segurança de chaves:** A chave publicável (`sb_publishable_...`) é pública por design e pode ir para o Git; a chave secreta (`sb_secret_...`) concede acesso administrativo total, portanto **nunca** pode ser commitada no repositório nem exposta no frontend.
- **Schema de domínio:** as migrações `create_domain_tables_and_rls` e `harden_rls_helper_functions` criaram no schema `public` as tabelas `users`, `driver_profiles`, `wallets`, `orders`, `payments`, `payouts`, `meeting_points`, `rides`, `bookings` e `disputes`, com RLS habilitado. `private.is_active_admin()` e `private.can_create_ride()` são funções auxiliares fora do schema exposto pela API.
- **SQL versionado:** `supabase/schema.sql` recria as tabelas, funções e políticas em um projeto com Supabase Auth inicializado. Para atualizar um projeto existente, use o histórico em `supabase/migrations/`.
- **Estado da integração:** o frontend usa Supabase Auth e PostgREST para as funcionalidades conectadas. O cliente consulta sua carteira e as alterações de saldo e pontos da US13 são feitas apenas pela RPC de cancelamento. A criação de reservas e os fluxos de pagamento pelo gateway pertencem às histórias correspondentes. A chave `service_role` nunca deve ir para o cliente.

> 🔒 Credenciais e segredos **jamais** aparecem no repositório. O arquivo `.env.example` disponibiliza apenas as chaves modelo sem credenciais reais.

---

## 🗺️ 6. Mapa de Domínios e Rotas

> Este índice crescerá durante o desenvolvimento: **uma linha por história implementada**. As rotas e contratos nascem na spec de cada história.

| Domínio | Rota | Guard | Dados (Service / Repository) | US |
| :------ | :--- | :---- | :--------------------------- | :- |
| Autenticação | `/entrar`, `/criar-conta` | `guestGuard`, `authGuard` | `AuthService`, `SUPABASE_CLIENT` | US21 |
| Carteira (consulta) | `/cofrinho` | `authGuard` | `WalletService` → Supabase PostgREST | US02 |
| Caronas (lista, publicação e detalhes) | `/caronas`, `/caronas/nova`, `/caronas/:id` | `authGuard` | `RideService`, `MeetingPointsService` → Supabase PostgREST; vagas disponíveis via agregado autorizado de reservas confirmadas | US05 |
| Edição de vagas | `/caronas/:id` | `authGuard` | `RideService` → RPC `update_ride_total_seats` | US12 |
| Cancelamento pelo condutor | `/caronas/:id` | `authGuard` | `RideService` → RPC `cancel_ride` | US13 |
| Pontos de encontro | `/pontos-de-encontro` | `authGuard`, `adminGuard` | `MeetingPointsService` → Supabase PostgREST | US04 |

O `authInterceptor` acrescenta as credenciais exigidas somente às requisições Supabase. Os serviços da aplicação isolam os contratos PostgREST dos componentes; operações de pagamento não são executadas nesta etapa. As migrations da US05 versionadas em `supabase/migrations/` ainda precisam ser aplicadas e verificadas no projeto Supabase remoto.

Na edição de vagas (US12), o `RideService` envia `POST /rest/v1/rpc/update_ride_total_seats` com o ID da carona (`p_ride_id`) e o novo total numérico (`p_total_seats`). A RPC autenticada retorna uma linha com `total_seats` e `available_seats`. O banco exige que o editor seja o dono da carona agendada, que faltem mais de 60 minutos para a saída e que o total inteiro de 1 a 4 cubra as reservas confirmadas.

A edição e a confirmação de reservas disputam o bloqueio da mesma linha de `rides` e verificam a capacidade após o bloqueio. A redução altera o total da carona e preserva as reservas confirmadas e as solicitações pendentes. As migrações e o esquema consolidado da US12 foram validados em PostgreSQL 18 local. A aplicação no Supabase remoto ainda precisa ser verificada.

No cancelamento (US13), `RideService` envia `POST /rest/v1/rpc/cancel_ride` com `p_ride_id`. A resposta inclui o estado `CANCELLED`, os pontos aplicados, o número de reservas com devolução e a indicação de cancelamento já concluído. O cliente apresenta o resultado nos detalhes e move a carona para o histórico.

O banco valida o dono, o estado e o horário após bloquear a carona. Cancela as reservas pendentes e confirmadas e devolve seu custo em fichas. Quando faltam menos de 60 minutos para a saída, acrescenta 2 pontos à carteira do condutor na mesma transação. O estado da carona impede duplicação após nova tentativa. As gravações concorrentes de reservas compartilham a trava da carona. A migração e o esquema consolidado foram verificados em PostgreSQL 18 local. A aplicação no Supabase remoto ainda precisa ser verificada.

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
