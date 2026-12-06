# Plano — US12 — Editar Vagas de Carona Publicada

**Spec aprovada:** [spec.md](./spec.md), commit `b1c429f`

**Issue:** [#19 — Editar Vagas de Carona Publicada](https://github.com/giovanacassias/utfgo/issues/19)

## Base de implementação

A US12 depende da tela `/caronas/:id`, do `RideService` e das migrations da US05, presentes na referência local `feature/18-publicacao-de-carona` (`09722ea`). O checkout `develop` em que a spec foi aprovada ainda não contém essa base. Na abertura da branch da issue, conforme o fluxo do repositório, confirmar que a base de implementação reúne a US05 e o commit da spec aprovada.

Usar os Reactive Forms do Angular 22 e o `HttpClient` já adotado pelo `RideService`. No banco, a invariável da capacidade precisa valer para a edição e para a confirmação de reservas. As migrations da US05 concedem atualização de `rides.total_seats` e de `bookings.status` à sessão autenticada, sujeita às políticas existentes. A validação precisa cobrir também as gravações permitidas por esses caminhos. [Funções do Supabase](https://supabase.com/docs/guides/database/functions) e [bloqueios no PostgreSQL](https://www.postgresql.org/docs/current/explicit-locking.html).

## Tarefas

Executar uma tarefa por vez pelo `/utf-task`. Em cada tarefa de implementação, executar primeiro o teste novo em RED, implementar o mínimo para GREEN e refatorar. Submeter o resultado às revisões de conformidade e de código e aguardar a triagem antes de avançar.

- [x] **1. Autorizar a edição e aplicar a janela de 60 minutos.**
  - **Teste primeiro:** com sessão autenticada e relógio controlado, aceitar o dono da carona `SCHEDULED` a 61 minutos da saída. Rejeitar outro usuário, ausência de sessão, estado diferente e tentativas a exatamente 60 minutos ou menos.
  - **Implementação:** criar uma operação de edição que receba somente o ID e o novo total. Revalidar identidade, estado e prazo no banco no momento da gravação, inclusive após espera por bloqueio. Aplicar as mesmas regras às gravações via atualização de `total_seats`.

- [x] **2. Validar o total com as reservas gravadas.**
  - **Teste primeiro:** aceitar somente inteiros de 1 a 4. Com uma reserva confirmada, aumentar de 2 para 4 e retornar 3 vagas livres. Com duas confirmadas e três pendentes, reduzir de 4 para 2 e retornar 0 vagas livres, preservando as cinco reservas. Rejeitar a redução para 1, além de valor ausente, 0, 5 e 2,5.
  - **Implementação:** validar o valor recebido antes de convertê-lo para inteiro. Na mesma transação, usar a contagem atual de `CONFIRMED`, gravar o novo total e retornar o total e a disponibilidade calculada.

- [x] **3. Garantir a capacidade em gravações concorrentes.**
  - **Teste primeiro:** em duas sessões de banco, disputar a última vaga entre uma redução e uma confirmação. Exercitar as duas ordens de execução. Se a confirmação gravar primeiro e a redução ficar abaixo do mínimo, a redução falha. Se a redução gravar primeiro, a confirmação só prossegue se ainda houver vaga.
  - **Implementação:** serializar as operações pela mesma carona, reler a capacidade e a contagem depois de obter o bloqueio e aplicar a proteção ao caminho de confirmação existente. Conferir os caminhos de gravação permitidos pelo banco com os papéis reais da aplicação.

- [x] **4. Integrar a edição ao `RideService`.**
  - **Teste primeiro:** com `HttpTestingController`, verificar que a chamada autenticada envia ID e novo total, que dados retornados atualizam o total e as vagas livres e que ausência de sessão impede o envio. Cobrir respostas de prazo expirado, conflito de capacidade e falha de rede.
  - **Implementação:** usar o interceptor, o endereço PostgREST e o mapeamento de erros existentes. Disponibilizar à página o resultado confirmado pelo servidor e erros que ela possa apresentar ao condutor.

- [ ] **5. Exibir o formulário nos detalhes da carona.**
  - **Teste primeiro:** em `ride-details.page.spec.ts`, verificar que a ação aparece para o dono da carona agendada a 61 minutos, que o campo começa com o total atual e que as regras de titularidade, estado, prazo e valores inválidos são refletidas na tela.
  - **Implementação:** adicionar um campo numérico rotulado ao formulário reativo da página existente e aplicar as validações de preenchimento, intervalo e número inteiro.

- [ ] **6. Salvar, atualizar os detalhes e recuperar falhas.**
  - **Teste primeiro:** enviar pela rota normal, impedir envio duplicado enquanto a resposta está pendente e exibir o novo total e a disponibilidade devolvidos pelo servidor. Simular o prazo vencendo com o formulário aberto, conflito de capacidade e falha de rede. Verificar que o valor digitado é preservado e que uma nova tentativa consulta o servidor.
  - **Implementação:** conectar a página ao `RideService`, usar o resultado do salvamento para atualizar os detalhes e anunciar sucesso ou erro com os padrões de feedback existentes.

## Verificação e encerramento

Após as seis tarefas, executar os testes SQL com dados descartáveis, incluindo a disputa em duas sessões, e rodar `npm test`, `npm run lint` e `npm run build`. Validar o fluxo autenticado em `/caronas/:id` com aumento, redução com pendências, limite de 60 minutos e tentativa após falha de rede.

Ao finalizar a auditoria contra a spec, atualizar o status da US12 no PRD, a documentação de arquitetura afetada e o índice em `specs/README.md`, conforme o fluxo da issue.
