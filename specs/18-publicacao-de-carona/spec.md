---
issue: 18
status: aprovada   # rascunho | aprovada
---

# Spec — US05: Publicação de Carona

**Issue:** [#18 — US05 — Publicação de Carona](https://github.com/giovanacassias/utfgo/issues/18)  
**Fonte de verdade funcional:** [docs/prd.md](../../docs/prd.md) (`US05`, `RN02`, `RN03`, `RN04`, `RN11`, `RN34`, `RN35`, `RN36`)  
**Modelo e acesso aos dados:** [docs/architecture.md](../../docs/architecture.md) (`Ride`, `MeetingPoint`, `DriverProfile`, §5.3)  
**Design Tokens e Estilo:** [docs/design-tokens.md](../../docs/design-tokens.md) e Tailwind CSS v4

## 1. Contexto e Motivação

Um condutor aprovado precisa publicar uma carona com sentido, horário de saída, número de vagas e ponto oficial de encontro. Depois de publicar, precisa consultar suas próprias caronas para acompanhar o que ofereceu. As rotas autenticadas `/caronas`, `/caronas/nova` e `/caronas/:id` entregam a lista, o formulário e os detalhes.

Esta história cobre a publicação, a lista **Minhas caronas** e a consulta de detalhes. A busca pública de caronas e a reserva pelo passageiro pertencem à US06; edição de vagas e cancelamento pertencem, respectivamente, às US12 e US13.

## 2. Decisões Acordadas na Entrevista

- **Acesso e elegibilidade:** somente uma pessoa autenticada, com conta ativa, perfil de condutor aprovado e documentos válidos pode publicar. A interface orienta a pessoa quando ela não atende aos requisitos; a autorização não depende apenas de esconder o formulário.
- **Formulário:** sentido (`TO_CAMPUS` ou `FROM_CAMPUS`), data e horário de saída, total de vagas e ponto de encontro ativo. O horário é interpretado no fuso local do campus (`America/Sao_Paulo`).
- **Validações de publicação:**
  - a saída deve ocorrer pelo menos 1h30 depois do momento do envio;
  - o total deve ser um número inteiro de 1 a 4;
  - o ponto escolhido deve estar ativo;
  - o mesmo condutor não pode ter outra carona `SCHEDULED` ou `IN_PROGRESS` com intervalo inferior a 30 minutos; exatamente 30 minutos é permitido. Caronas `COMPLETED`, `CANCELLED` ou `EXPIRED` não contam para esse bloqueio.
- **Persistência:** a criação grava uma `Ride` no Supabase, com `driverId` correspondente à sessão autenticada e `status: SCHEDULED`. O cliente não pode escolher outro dono. `availableSeats` é calculado a partir das vagas totais e reservas ativas, não persistido como campo independente.
- **Minhas caronas:** a lista pertence ao condutor autenticado e inclui todos os estados (`SCHEDULED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`, `EXPIRED`). Caronas agendadas/em andamento aparecem primeiro pela saída mais próxima; o histórico aparece depois, da saída mais recente para a mais antiga.
- **Detalhes:** `/caronas/:id` carrega a carona por resolver antes de abrir a tela. Conforme a arquitetura, usuários autenticados podem consultar dados públicos de caronas disponíveis; o dono também pode consultar suas próprias caronas em qualquer estado. A leitura exige sessão autenticada. `availableSeats` é `totalSeats` menos a quantidade de reservas `CONFIRMED`; o cliente recebe somente essa contagem agregada, não os registros individuais de reservas. O agregado deve respeitar as mesmas regras de leitura da carona e não pode revelar informações de reservas a quem não tem permissão para vê-las. A tela não oferece edição nem cancelamento nesta história.
- **Navegação:** `/caronas` mostra Minhas caronas; `/caronas/nova` abre o formulário; `/caronas/:id` abre os detalhes. Após publicar com sucesso, a pessoa volta para `/caronas` e recebe confirmação.
- **Não encontrado:** uma carona inexistente ou que não possa ser consultada leva à página não encontrada. A rota coringa `**` também exibe essa página e fica por último em `app.routes.ts`. Há um caminho de volta para `/inicio`.
- **Falha de rede:** a publicação não mostra sucesso falso; os dados preenchidos são preservados, uma mensagem compreensível é exibida e a pessoa pode tentar novamente. A lista permite nova tentativa de carregamento.

## 3. Cenários de Usuário

### Cenário 1: Publicar uma carona válida

1. Um condutor autenticado e aprovado acessa `/caronas/nova`.
2. Seleciona o sentido, informa uma saída com pelo menos 1h30 de antecedência, escolhe de 1 a 4 vagas e seleciona um ponto ativo.
3. O sistema valida os dados e a janela mínima entre as caronas do condutor.
4. Ao salvar, o sistema registra a carona como `SCHEDULED`, associada ao condutor da sessão.
5. O sistema retorna a `/caronas`, mostra confirmação e inclui a nova carona no início da seção de próximas caronas.

### Cenário 2: Listar e consultar as próprias caronas

1. O condutor acessa `/caronas`.
2. O sistema carrega as caronas do condutor autenticado, de todos os estados.
3. Caronas agendadas e em andamento aparecem primeiro; o histórico de concluídas, canceladas e expiradas aparece depois.
4. Uma carona selecionada abre `/caronas/:id`; o resolver carrega seus dados antes de exibir os detalhes.

### Cenário 3: Dados inválidos ou indisponibilidade

1. O condutor tenta salvar com horário abaixo de 1h30, vagas fora de 1–4, ponto inativo ou conflito inferior a 30 minutos.
2. O sistema bloqueia a publicação e informa o problema sem enviar uma criação inválida.
3. Se a requisição falhar por rede ou servidor, o formulário mantém os valores e permite nova tentativa.

### Cenário 4: Carona ou rota inexistente

1. Uma pessoa autenticada acessa `/caronas/999999`, ou abre uma rota desconhecida como `/qualquer-coisa`.
2. Se a carona não existir ou não estiver disponível para consulta, o resolver leva à página não encontrada.
3. A rota coringa também apresenta a página não encontrada, com caminho para `/inicio`.
4. Uma falha de rede ao buscar uma carona não é tratada como se ela não existisse: a tela informa a falha e permite tentar novamente.

## 4. Critérios de Aceite

### Acesso, formulário e regras de negócio

- [ ] **CA1 — Acesso do condutor:** visitante é redirecionado pelo `authGuard`; pessoa sem perfil de condutor aprovado, com conta inativa ou documentos inválidos não publica e recebe orientação clara.
- [ ] **CA2 — Campos da publicação:** o formulário coleta sentido, data/horário, total de vagas e ponto de encontro ativo.
- [ ] **CA3 — Antecedência mínima:** uma saída com menos de 1h30 a partir do envio é rejeitada; exatamente 1h30 é aceita.
- [ ] **CA4 — Quantidade de vagas:** somente inteiros de 1 a 4 são aceitos; valores vazios, fracionários ou fora do intervalo são rejeitados.
- [ ] **CA5 — Ponto ativo:** pontos inativos não podem ser selecionados nem aceitos no envio.
- [ ] **CA6 — Intervalo entre caronas:** o servidor rejeita outra carona do mesmo condutor em estado `SCHEDULED` ou `IN_PROGRESS` com diferença inferior a 30 minutos; diferença exatamente igual a 30 minutos é aceita. Registros `COMPLETED`, `CANCELLED` ou `EXPIRED` não bloqueiam uma nova publicação.

### Persistência e lista do condutor

- [ ] **CA7 — Criação no Supabase:** uma publicação válida gera uma requisição `POST` e persiste `driverId` da sessão, `meetingPointId`, sentido, horário, `totalSeats` e estado `SCHEDULED`. RLS impede criar em nome de outra pessoa.
- [ ] **CA8 — Sucesso da publicação:** durante o envio, novos cliques não criam duplicatas. Com sucesso, a pessoa retorna a `/caronas`, vê confirmação e encontra a carona na lista.
- [ ] **CA9 — Falha ao publicar:** em erro de validação do servidor, rede ou Supabase, a interface não indica sucesso, preserva os valores preenchidos e informa uma ação de nova tentativa.
- [ ] **CA10 — Leitura das próprias caronas:** `/caronas` consulta as caronas do condutor autenticado, incluindo todos os estados; nenhum dado privado de outro condutor aparece nessa lista.
- [ ] **CA11 — Ordenação e estados da lista:** agendadas/em andamento aparecem primeiro pela saída mais próxima; concluídas/canceladas/expiradas aparecem depois, da mais recente para a mais antiga. Há estado vazio, carregamento, erro com nova tentativa e conteúdo identificável para cada estado.
- [ ] **CA12 — Consulta de detalhes:** ao abrir `/caronas/:id`, um resolver busca os dados antes de ativar a tela. `availableSeats` é calculado como `totalSeats` menos a quantidade de reservas `CONFIRMED`, por uma leitura agregada autorizada no servidor; os registros individuais de reservas não são expostos.

### Rotas e página não encontrada

- [ ] **CA13 — Carona inexistente ou não consultável:** se o resolver não encontrar uma carona (por exemplo, `/caronas/999999`), a navegação termina na página não encontrada, sem abrir detalhes vazios.
- [ ] **CA14 — Falha ao resolver:** erro de rede/servidor é apresentado como erro recuperável, não como carona inexistente.
- [ ] **CA15 — Rota coringa:** `/qualquer-coisa` apresenta a página não encontrada com caminho de volta para `/inicio`; a rota `**` fica por último em `app.routes.ts`.
- [ ] **CA16 — Leitura protegida:** a lista, o resolver e o agregado de vagas usam Supabase/PostgREST com sessão autenticada; chamadas sem sessão não são enviadas. RLS limita a lista “Minhas caronas” ao dono e a leitura de caronas públicas aos dados permitidos pela policy. O agregado retorna somente a quantidade de reservas `CONFIRMED` e só para caronas que a pessoa autenticada pode consultar.

## 5. Fora de Escopo

- Busca geral, filtros de carona e reserva de vagas pelo passageiro (US06).
- Aceitar/recusar reservas, iniciar ou finalizar caronas e registrar presença (US07/US11).
- Editar vagas ou horário de uma carona publicada (US12/US12b).
- Cancelar ou excluir uma carona (US13).
- Pagamentos, retenção/estorno de fichas, mapa, cálculo de rotas e geolocalização.
- Cadastro ou aprovação de documentos de condutor (US03); esta história consome a situação já registrada.

## 6. Dúvidas em Aberto

Nenhuma após a entrevista. As decisões registradas nesta spec devem ser revisadas pelo usuário antes da aprovação.
