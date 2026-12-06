# Decisões — Tarefa 2, rodada 1

| # | Apontamento (resumo) | Parecer | Decisão | Justificativa |
| --- | --- | --- | --- | --- |
| 1 | A instalação pelo `supabase/schema.sql` deixa a transação aberta. | Conformidade e código | Aceito | O usuário autorizou restaurar o `COMMIT;` ao fim de `supabase/schema.sql` e rodar a segunda revisão. |
