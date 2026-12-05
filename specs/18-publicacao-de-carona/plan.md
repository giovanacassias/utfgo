# Plan — US05: Publicação de Carona

**Spec:** [specs/18-publicacao-de-carona/spec.md](./spec.md)  
**Issue:** [#18 — US05 — Publicação de Carona](https://github.com/giovanacassias/utfgo/issues/18)  
**Revisão:** Tarefas 1 a 10 implementadas. As duas migrations da US05 foram aplicadas ao Supabase e a publicação foi validada em uma transação revertida.

## 1. Decisões Técnicas

- **Feature:** criar `apps/web/src/app/features/rides/`, seguindo a organização lazy-loaded de `docs/architecture.md`.
- **Integração:** usar `HttpClient` com `SUPABASE_REST_URL` e PostgREST. `RideService` concentra leitura, criação, mapeamento snake_case/camelCase e mensagens de erro; páginas não fazem HTTP.
- **Autenticação:** todas as leituras de lista, detalhe e agregado exigem sessão. Sem sessão, não enviar requisição ao PostgREST.
- **Vagas disponíveis:** `availableSeats = totalSeats - quantidade de reservas CONFIRMED`. Obter a quantidade por um agregado seguro no servidor (RPC PostgREST ou equivalente), sem retornar registros individuais de `bookings`.
- **Autorização do agregado:** o servidor só retorna a contagem para caronas que a pessoa autenticada pode consultar segundo as regras de leitura da carona. Conferir o contrato SQL/policies existentes antes de implementar; se não houver definição rastreável, criar migração versionada e testes/validação sem ampliar a visibilidade das reservas.
- **Modelo:** respeitar a entidade `Ride` da arquitetura. `availableSeats` é calculado em tempo de execução, não persistido como campo independente.
- **TDD:** em cada tarefa, criar e executar primeiro o teste que demonstra o comportamento esperado; depois implementar o mínimo necessário e refatorar.

## 2. Tarefas de Implementação (TDD)

- [x] **Tarefa 1 — Modelo Ride e leituras PostgREST autenticadas**
  - Cobre: `CA10`, parte de `CA12`, parte de `CA16`.
  - Teste primeiro (`ride.service.spec.ts` com `HttpTestingController`): valida mapeamento de uma linha Supabase e GET para listar caronas do motorista e buscar uma carona por ID; cobre lista vazia, 404 e ausência de sessão sem envio de requisição.
  - Implementar o modelo e as leituras base no `RideService`. O cálculo de `availableSeats` fica para a Tarefa 2, que depende desta leitura.
  - Arquivos previstos: `features/rides/models/ride.model.ts`, `features/rides/services/ride.service.ts` e `ride.service.spec.ts`.

- [x] **Tarefa 2 — Agregado autorizado de reservas confirmadas**
  - Cobre: `CA12`, `CA16`.
  - Teste primeiro: valida chamada autenticada ao agregado, mapeamento da quantidade para `availableSeats`, nenhuma chamada sem sessão e propagação de erros. Inclui verificação de que somente `CONFIRMED` reduz as vagas.
  - Verificar a relação e as policies do banco antes de definir o endpoint. Se necessário, criar migração SQL versionada para um agregado que devolva apenas a contagem de reservas `CONFIRMED` e só para caronas que o usuário autenticado pode ler; não expor reservas individuais nem contornar RLS.
  - Arquivos previstos: migração SQL em `supabase/migrations/` somente se necessária, `ride.service.ts`, `ride.model.ts` e `ride.service.spec.ts`.
  - A migração permite a contagem para o motorista em qualquer estado e para caronas `SCHEDULED` consultáveis por usuários autenticados. A RPC pública executa com os privilégios do chamador e delega o cálculo a uma função no schema privado.

- [x] **Tarefa 3 — Regras de validação da publicação**
  - Cobre: `CA3`, `CA4`, `CA5`, `CA6`.
  - Teste primeiro: valida antecedência mínima de 90 minutos (incluindo o limite exato), vagas inteiras de 1 a 4, ponto ativo e intervalo inferior a 30 minutos entre rides `SCHEDULED`/`IN_PROGRESS` do mesmo condutor; confirma que 30 minutos exatos é permitido e estados terminais não bloqueiam.
  - Implementar validações de domínio reutilizáveis, sem duplicar regras entre formulário e service.
  - Arquivos previstos: `features/rides/models/ride-validation.ts` e seu spec.

- [x] **Tarefa 4 — Elegibilidade do condutor e autorização de criação**
  - Cobre: `CA1`, `CA6`, `CA7`, parte de `CA16`.
  - Teste primeiro: comprova que usuário sem conta ativa/perfil aprovado/documentos válidos não publica, não pode definir outro `driverId`, e que as restrições de intervalo são aplicadas no servidor.
  - Conferir a RLS e `private.can_create_ride()` atuais. Se não cobrirem os critérios, ajustar a policy/helper com migração e adicionar verificação de regressão; não confiar apenas na validação do frontend.
  - Arquivos previstos: testes de service/policy e migração SQL apenas se necessária.
  - A migration exige conta ativa, papel de condutor, perfil aprovado e documentos preenchidos. Outros usuários autenticados veem caronas `SCHEDULED`. O banco valida antecedência, ponto ativo, vagas e intervalo, e um advisory lock serializa criações simultâneas pelo mesmo condutor.

- [x] **Tarefa 5 — Lista “Minhas caronas”**
  - Cobre: `CA10`, `CA11`.
  - Teste primeiro (`rides-list.page.spec.ts`): valida filtro do motorista, todos os estados, próximas/em andamento primeiro, histórico da mais recente para a mais antiga, estado vazio, carregamento, erro e nova tentativa.
  - Implementar a página de listagem e os estados visuais com os padrões e tokens existentes.
  - Arquivos previstos: `features/rides/pages/rides-list/rides-list.page.ts` e seu spec.
  - A página está pronta; a substituição do placeholder e a integração lazy das rotas ficam para a Tarefa 10.

- [x] **Tarefa 6 — Formulário de publicação**
  - Cobre: `CA1`, `CA2`, `CA3`, `CA4`, `CA5`.
  - Teste primeiro (`ride-create.page.spec.ts`): valida campos, limites, seleção apenas de pontos ativos e orientação para usuário não elegível.
  - Implementar formulário reativo em `/caronas/nova`, consumindo os pontos ativos pelo service existente.
  - Arquivos previstos: `features/rides/pages/ride-create/ride-create.page.ts` e seu spec.
  - Implementado com estados de elegibilidade, erro/retry dos dados e validação; 7 testes direcionados, suíte completa (420 testes), lint e build passaram. O build mantém o aviso preexistente de budget do bundle inicial (562 kB/500 kB).

- [x] **Tarefa 7 — Envio, prevenção de duplicatas e recuperação de erros**
  - Cobre: `CA7`, `CA8`, `CA9`.
  - Teste primeiro: valida POST com `driverId` da sessão e os campos graváveis. O banco preenche `SCHEDULED`; confirma botão em carregamento, uma criação por envio, retorno à lista após sucesso e que falha de rede/validação/RLS preserva os valores e permite nova tentativa sem sucesso falso.
  - Implementar criação no `RideService` e conectar o formulário ao fluxo de sucesso/erro.
  - Arquivos previstos: `ride.service.ts`, `ride.service.spec.ts`, `ride-create.page.ts` e specs correspondentes.
  - Implementado com POST autenticado que define `driver_id` da sessão, bloqueio de envio duplicado, retorno à lista com confirmação e preservação dos dados em falha; 426 testes, lint e build passaram. O build mantém o aviso de budget do bundle inicial (562 kB/500 kB).

- [x] **Tarefa 8 — Resolver e tela de detalhes**
  - Cobre: `CA12`, `CA13`, `CA14`, parte de `CA16`.
  - Teste primeiro (`ride-details.page.spec.ts` e testes de rota): valida carregamento antes da ativação, dados permitidos pelo contrato, 404 separado de falha de rede e nova tentativa em falha recuperável.
  - Implementar `ResolveFn<RideDetails>` e a página de detalhes sem ações de editar/cancelar.
  - Arquivos previstos: `features/rides/rides.routes.ts`, `features/rides/pages/ride-details/ride-details.page.ts` e seus specs.
  - Implementado com carregamento agregado antes da ativação, distinção entre 404 e falha recuperável, retry e rota lazy da feature; 429 testes, lint e build passaram.

- [x] **Tarefa 9 — Página não encontrada e rota coringa**
  - Cobre: `CA13`, `CA15`.
  - Teste primeiro (`app.routes.spec.ts` e spec da página): valida `/caronas/999999`, `/qualquer-coisa`, posição final da rota `**` e caminho de volta para `/inicio`.
  - Implementar a página compartilhada de não encontrado e a rota coringa por último em `app.routes.ts`.
  - Arquivos previstos: página compartilhada de não encontrado, `app.routes.ts` e specs correspondentes.
  - Implementado com página compartilhada, redirect de carona 404 e wildcard final; 21 testes direcionados e lint passaram.

- [x] **Tarefa 10 — Integração das rotas e fechamento documental**
  - Cobre: `CA1`, `CA7`, `CA10`, `CA12`, `CA15`, `CA16`.
  - Teste primeiro: valida navegação protegida, lista, publicação, detalhe/resolver e página não encontrada na configuração real do app, sem chamadas reais ao Supabase.
  - Integrar as rotas lazy-loaded; depois de todos os critérios passarem, atualizar `docs/architecture.md`, `docs/prd.md` e `specs/README.md` conforme o fluxo final da Issue. Executar testes, lint e build.
  - Arquivos previstos: `app.routes.ts`, specs de integração e documentação relacionada.
  - Rotas lazy integradas e documentação atualizada. O resolver redireciona para a página não encontrada quando o ID é inválido ou a consulta vem vazia. Os 437 testes, o lint e o build passaram. O build mantém o aviso de tamanho do bundle inicial. No Supabase, a validação com o papel `authenticated` confirmou a criação, a leitura e a contagem de vagas, além dos bloqueios por antecedência, horário conflitante e perfil inelegível.

## 3. Cobertura dos Critérios

Todos os critérios `CA1` a `CA16` estão associados às tarefas acima. A contagem de vagas confirmadas precisa ser feita no servidor sem expor registros individuais de reservas; testes unitários de `HttpClient` não comprovam, sozinhos, a aplicação real das policies RLS.
