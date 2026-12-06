# Plano — US13 — Cancelamento de Carona pelo Condutor

[Spec](./spec.md) · [Issue #20](https://github.com/giovanacassias/utfgo/issues/20)

Base local `45a415a` da `develop`, que integra a US12. Branch `feature/20-cancelamento-de-carona`.

## Tarefas

- [x] **1. Cancelar a carona e aplicar devoluções e penalidade em uma transação.**
  - Testar primeiro em PostgreSQL com sessões e papéis da aplicação. Cobrir titularidade, estado e fronteiras de 61, 60, 59 minutos e horário de saída. Verificar a devolução por `tokenCost`, a penalidade, a repetição do pedido, a falha atômica, o acesso direto ao estado e a concorrência.
  - Criar a migração da RPC autenticada e sincronizar `supabase/schema.sql`. Usar o bloqueio da carona, restringir a transição direta para `CANCELLED` por clientes e impedir novas confirmações em carona cancelada. Manter os efeitos na mesma transação e preservar os outros caminhos existentes.
- [x] **2. Integrar o cancelamento ao `RideService`.**
  - Testar primeiro o POST autenticado, o retorno de cancelamento realizado e já concluído, a ausência de sessão e os erros de prazo, estado, permissão e rede.
  - Usar o interceptor HTTP e o padrão do serviço para devolver estado e resultado confirmados. A página recebe apenas o necessário para mostrar o desfecho.
- [ ] **3. Entregar a confirmação e o resultado nos detalhes da carona.**
  - Testar primeiro a entrada pela rota normal, apresentação para o dono antes da saída, desistência, prevenção de envio duplicado, erro com nova tentativa e confirmação pelo servidor. Verificar o histórico por meio das regras da lista existente.
  - Conectar a ação em `/caronas/:id` ao serviço. Informar o prazo da penalidade antes da confirmação e atualizar o estado com a resposta. Preservar os comportamentos de edição de vagas e de navegação da US12.

Cada tarefa passa por TDD e revisões independentes de conformidade e código. Os apontamentos aceitos serão tratados em sequência. Ao fechar, auditar a spec, rodar Angular, lint, build e SQL em PostgreSQL descartável pelos dois caminhos de inicialização. Registrar a documentação e os commits locais antes de devolver o controle para publicação.
