# Firebase Studio

This is a NextJS starter in Firebase Studio.

To get started, take a look at src/app/page.tsx.
# BETWISE

Ligar a área Odds (servidor na VPS): [docs/LIGAR_ODDS_NA_VPS.md](docs/LIGAR_ODDS_NA_VPS.md).

### Painel: previsto e movimentos por casa

- **Ver previsto** é uma preferência da conta em `settings/dashboard`. O gráfico usa a data informada no registro. Ele exibe cenários de pendentes de hoje em diante, separados do liquidado; a meta diária usa apenas resultados liquidados. Não é uma probabilidade, promessa de resultado ou recomendação de aposta.
- A seção de bancas antigas saiu do painel sem apagar documentos. Cadastre as casas que quer usar nos novos registros, com nome e link opcional. Cada cadastro novo começa zerado e tem seu próprio ID, mesmo que o nome apareça no histórico. Cada perna é vinculada pelo ID da casa; o histórico guarda o nome usado à época.
- O movimento em dinheiro de cada grupo novo deriva do registro: débito do valor comprometido (responsabilidade no Lay), crédito pelo valor efetivamente recebido e estorno de valores em dinheiro em uma anulação total. Em grupos com várias pernas, informe o crédito de cada casa, inclusive a devolução da stake quando houver. Não se presume a distribuição pelo lucro total. Alterar ou excluir o registro recalcula a contribuição dele, sem um segundo débito. Freebet, como bônus, não é dinheiro debitado.
- O app não transfere fundos nem registra apostas nas casas. Apostas históricas anteriores a este fluxo mantêm os dados e não são reaplicadas à contabilidade.

Teste dos cálculos: `node --import tsx --test tests/dashboard-ledger.test.ts` (Node 24).

### Histórico por período

- **Minhas apostas** consulta o Firestore pelo período selecionado. O padrão é o mês atual; use o seletor de mês ou um intervalo de até 93 dias. Os filtros ficam salvos neste navegador por conta.
- O histórico e os relatórios refletem o período. A lista mostra inicialmente 40 registros; para planilhas de todos os períodos, use **Estatísticas → Exportar Excel → Histórico completo**. Essa exportação é uma leitura separada, feita só sob demanda.
- O registro não carrega apostas antigas. O histórico aceita tanto as datas gravadas como Timestamp quanto formatos legados indexáveis (ISO, BR, milissegundos e mapas com segundos), sem migrar nem apagar documentos. O dashboard mantém os indicadores gerais.
