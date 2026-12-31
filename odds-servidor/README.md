# Comparador de odds e surebets

Futebol pré-jogo, resultado final (1/X/2). Precisa do Node 20 ou mais novo e não instala nada.

## Ligar na VPS (é daqui que o BetWise lê)

Passo a passo completo em [docs/LIGAR_ODDS_NA_VPS.md](../docs/LIGAR_ODDS_NA_VPS.md). Em resumo: `sudo bash vps/instalar.sh`, https na frente, e `ODDS_API_URL` e `ODDS_API_TOKEN` na Vercel.

Com a senha ligada, só `/api/v1/*` responde: `estado`, `superodds`, `surebets`, `jogos?liga=` e `jogo?id=`.
Sem essas variáveis, a área Odds mostra "As odds ainda não estão ligadas" e o resto do BetWise funciona igual.

## Dados de exemplo, sem pedido às casas

`node exemplo/servidor.js` (porta 4020). As quatro surebets dele são inventadas.

## Abrir o painel antigo neste computador

`ABRIR.bat`, ou `ODDS_SEM_SENHA=1 node server.js`. **Faz pedidos às casas pelo IP deste computador.**
Depois abra http://localhost:3000. As odds são buscadas ao iniciar e a cada 3 minutos.

- `/`: jogos e odds de cada casa
- `/superodds`: Golden Boost e Odds Turbinadas da Betaro, 99play, BR365, VelvetSpin e Bettou, com aviso quando lançam
- `/surebets`: só as combinações com lucro cobrindo 1, X e 2
- `/casas`: quantos jogos vieram de cada casa e os erros

## Casas

Ficam em `casas.json`. Se uma casa trocar de endereço, mude `site` e `base`.
`coleta` diz o formato: `matches`, `recsports`, `v2` ou `bota`. Com `null`, a casa fica sem coleta e `motivo` aparece na tela.

## Proteções contra lucro falso

- Só junta jogos com o mesmo horário e times equivalentes. Na dúvida, deixa separado.
- Descarta odd suspensa, jogo que já começou e odds com mais de 6 minutos.
- Exige os três resultados e pelo menos duas casas.
- Marca "ALTA DEMAIS: CONFIRA" quando o lucro passa de 5%.

Confira sempre a odd no site da casa antes de apostar. PA (pagamento antecipado) segue a regra de cada casa.

## Super Odds

A vitrine de cada casa é lida a cada 10 s e a contagem por jogo a cada 20 s. Deixe a aba aberta e clique em `Ligar aviso com som`.
O que já estava no ar ao ligar não conta como lançamento. Os lançamentos ficam em `data/superodds-novas.jsonl`.
A surebet só aparece se a Golden Boost estiver confirmada no jogo e o lado contrário cobrir todos os resultados.

## Ligas

O comparador e as surebets usam só as ligas de `lib/ligas.js`. Super Odds mostra todos os esportes.

## Testes

`node --test testes/*.test.js`
