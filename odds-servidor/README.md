# Comparador de odds e surebets

Futebol pré-jogo (resultado final e os outros mercados) e NBA (pontos e handicap). Precisa do Node 20 ou mais novo e não instala nada.

## Ligar na VPS (é daqui que o BetWise lê)

Passo a passo completo em [docs/LIGAR_ODDS_NA_VPS.md](../docs/LIGAR_ODDS_NA_VPS.md). Em resumo: `sudo bash vps/instalar.sh`, https na frente, e `ODDS_API_URL` e `ODDS_API_TOKEN` na Vercel.

Com a senha ligada, só `/api/v1/*` responde: `estado`, `superodds`, `surebets`, `sugestoes`, `jogos?liga=` e `jogo?id=`.
`surebets?fora=id,id` refaz a conta sem essas casas.
Sem as duas variáveis na Vercel, a área Odds mostra "As odds ainda não estão ligadas" e o resto do BetWise funciona igual.

## Dados de exemplo, sem pedido às casas

`node exemplo/servidor.js` (porta 4020). As quatro surebets, a pausa da BotaFicha e a leitura incompleta da RecSports são inventadas.
No site, fora da produção, `/odds-exemplo` abre as mesmas telas com esses dados, sem login. Lá uma Super Odd é lançada por minuto, para testar o aviso com som.

## Abrir o painel antigo neste computador

`ABRIR.bat`, ou `ODDS_SEM_SENHA=1 node server.js`. **Faz pedidos às casas pelo IP deste computador.**
Depois abra http://localhost:3000. As odds são buscadas ao iniciar e a cada 3 minutos.

- `/`: jogos e odds de cada casa
- `/superodds`: Golden Boost e Odds Turbinadas da Betaro, 99play, BR365, VelvetSpin e Bettou, com aviso quando lançam
- `/surebets`: só as combinações com lucro cobrindo 1, X e 2
- `/casas`: quantos jogos vieram de cada casa e os erros

## Casas

Ficam em `casas.json`. Se uma casa trocar de endereço, mude `site` e `base`.
`coleta` liga a casa e diz o formato: `matches`, `recsports`, `v2` ou `bota`. Com `null`, nada é pedido a ela (nem as Super Odds) e `motivo` aparece na tela.
`formato` guarda o valor que volta para `coleta` ao religar a casa.

### Casa desligada que passar a aceitar a VPS

1. Se ela combinar um cabeçalho secreto, ponha em `/etc/betwise-odds.env`, na VPS: `CASA_BINGOCASA_CABECALHO="X-Nome: valor"`. Nunca no repositório. Ele só vai para o endereço da própria casa.
2. Faça um pedido de teste: `sudo ODDS_CONFERIR=vps node vps/testar-casa.js bingocasa`. Se não aceitar, pare: nada aqui contorna bloqueio ou verificação.
3. Se aceitar, falta saber o formato dela. Se for um dos quatro, troque `coleta` em `casas.json` e a casa entra no comparador, nas surebets e nos outros mercados. Se for outro, o leitor precisa ser escrito antes.

## Proteções contra lucro falso

- Só junta jogos com o mesmo horário e times equivalentes. Na dúvida, deixa separado.
- O mesmo time com outro nome ("PSG" e "Paris Saint Germain") está em `APELIDOS`, em `lib/times.js`. Só entra ali o que não deixa dúvida.
- Feminino, base, reservas e jogo simulado são separados pelo nome do time ou da liga. Ligas conhecidas diferentes nunca juntam.
- Se uma casa põe os times na ordem contrária, a odd troca de lado e a perna avisa qual marcar lá.
- Descarta odd suspensa, jogo que já começou e odd lida há mais de 6 minutos, contados da resposta da casa.
- Mostra quando uma odd está 15% ou mais acima das outras casas.
- Exige os três resultados e pelo menos duas casas.
- Marca "Alta demais" e põe no fim quando o lucro passa de 5%.

Confira sempre a odd no site da casa antes de apostar. PA (pagamento antecipado) segue a regra de cada casa.

## Surebets de todos os mercados

`surebets` devolve também `mercados`, com três listas: `surebets`, `intervalos` e `conferir`. O código está em `lib/mercados.js` (entende o nome que cada casa usa), `lib/pares.js` (faz a conta) e `lib/estante.js` (guarda as páginas de jogo por até 6 minutos, só na memória).

- **Futebol:** gols, escanteios, faltas, cartões, chutes e impedimentos (do jogo, de um time ou de um tempo), handicap, dupla chance, empate anula e ambas marcam. **NBA:** pontos e handicap, do jogo, de um time, de um tempo ou de um quarto.
- **Fora:** mercado de jogador, placar exato, combinados e qualquer nome que o código não conheça inteiro.
- Só cruza o mesmo jogo, mercado, time, período e regra, em casas diferentes. Cartão amarelo, cartão e ponto de cartão nunca se misturam.
- A conta é feita resultado por resultado. Linha inteira pode devolver a aposta, e as de ,25 e ,75 devolvem metade: o lucro mostrado é o do pior caso, e a tela avisa quando um número exato devolve tudo.
- **Intervalo:** mais de 220 numa casa e menos de 227 na outra. Perde um pouco fora do meio (até 8%) e ganha as duas dentro dele. Não é lucro garantido. Só aparece se algum resultado pagar as duas apostas inteiras e se, na média, o meio compensar a perda: -4,5 com +5 fica de fora.
- **Conferir:** quando não dá para saber se as duas casas seguem a mesma regra (prorrogação no basquete; cartões, faltas, chutes e impedimentos entre fornecedores diferentes). Depois de conferir na casa, anote em `casas.json`, por exemplo `"regras": { "prorrogacao": "com", "cartoes": "vermelho vale 1" }`. Textos iguais cruzam como surebet; diferentes nunca cruzam.
- Os dois lados de uma linha na mesma casa precisam somar entre 99% e 135%. Fora disso a linha cai, porque o mercado foi entendido errado.

Os mercados vêm da lista de jogos de cada casa, das páginas que as Super Odds e o valor justo abrem e, desde 01/01/2027 (ok do Joel), da página dos jogos em sete casas. VelvetSpin e Bettou ficam sem essa leitura: já pedem para ir mais devagar.
Para ler a página dos outros jogos, ponha na casa `"mercados": { "porMinuto": 4, "basquete": true }`. É o teto de pedidos desse leitor por minuto, um por vez, só para jogos das próximas 24 horas. **Aumenta os pedidos à casa: só com o ok do Joel.** Sem esse campo, o leitor não faz nada. Casas do mesmo fornecedor mandam a mesma odd: elas se revezam nos jogos, e os que estão nos dois fornecedores vêm antes.

Para ver como cada casa escreve os mercados, na VPS: `ODDS_CONFERIR=vps node vps/amostras.js todas`. Grava `amostras/resumo.txt`.

## Duplo green

P.A. no 1 numa casa, P.A. no 2 em outra e o melhor X. Mostra o custo da entrada (até 6%) e quanto dá se duas pernas pagarem.
O painel não sabe a regra da P.A. de cada casa: confira a vantagem exigida e se ela aceita cobrir os outros resultados.

## Quando uma casa recusa

O servidor para na hora e deixa a casa em pausa: 30 min a 6 h se negou o acesso, 10 min a 1 h se pediu calma, ou o tempo que ela mandar.
Reiniciar não apaga a pausa nem antecipa a próxima leitura. A tela Situação das casas mostra a pausa e a nova tentativa.
As últimas odds dela continuam valendo até fazerem 6 minutos, contados da hora em que ela mandou, e as telas avisam que a casa está em pausa. Depois somem.
Se a recusa vier no meio da leitura, só as ligas (ou os dias) que faltaram usam as odds anteriores, com o mesmo prazo. Liga lida por inteiro nunca usa odd antiga.
A pausa vale para as odds normais e para as Super Odds da casa. Se ela continuar recusando, desligue em `casas.json`.
Leitura que veio pela metade aparece como "Incompleta".

## Quantos pedidos cada casa recebe

Nas casas do formato `v2`, um pedido por vez, com 0,4 s entre eles. A lista de campeonatos vale por 10 minutos.
Se a casa manda `ETag`, a leitura seguinte usa `If-None-Match`: sem mudança, ela responde 304 e a odd conta como lida agora.

## Super Odds

A vitrine de cada casa é lida a cada 10 s e a contagem por jogo a cada 20 s. Casas com a mesma lista (Betaro e VelvetSpin) leem a vitrine intercaladas, uma no segundo 0 e a outra no 5: o lançamento é visto a cada 5 s sem nenhum pedido a mais. Se uma pausa, a outra não acelera.
O lançamento é avisado antes do detalhe do jogo e da conta da surebet, que entram depois no mesmo aviso. Com o aviso ligado, a tela mostra quanto passou entre o servidor ver a oferta e o aviso sair; a medida fica só na memória.
 Deixe a aba aberta e clique em `Ligar aviso com som`.
O que já estava no ar ao ligar não conta como lançamento. O servidor não grava histórico: em `data/` fica só a última leitura das odds, com as pausas.
O valor justo (`justo`) entra depois do aviso: a mesma linha com os dois lados abertos, na Jogada7 e na casa parceira, sem a margem. Com as duas, vale a mais exigente. Lê um jogo por vez, a cada 15 s, e relê cada jogo depois de 30 min. Aposta só de um lado (marcar gol, por exemplo) fica sem.
A surebet só aparece se a Golden Boost estiver confirmada no jogo e o lado contrário cobrir todos os resultados.

## Golden no celular

Com `BETWISE_URL` no ambiente, cada Golden nova de 1,50 a 2,00 (pontas incluídas) é enviada ao site, que avisa os celulares cadastrados. A mesma Golden na Betaro e na VelvetSpin é um aviso só. O que já estava à venda ao ligar não avisa, e nenhuma casa recebe pedido a mais. A faixa está em `lib/golden.js`.

## Ícones

Cada casa tem um selo com as iniciais, em `src/components/odds/icone-casa.tsx`. Para usar o ícone de verdade, coloque o arquivo em `public/casas/` e escreva o caminho em `arquivo`. O site não busca ícone nas casas.

## Ligas

O comparador e as surebets usam só as ligas de `lib/ligas.js`. Super Odds mostra todos os esportes.

## Testes

`node --test testes/*.test.js`

## Sugestões

`sugestoes` devolve, por jogo das próximas 36 horas, a melhor odd de cada aposta simples e a odd justa das outras casas (`lib/sugestoes.js`). As linhas de jogador da NBA saem das mesmas páginas (`lib/jogadores.js`) e não entram nas surebets. Nenhum pedido a mais às casas.

Aqui não há estatística: os últimos jogos, a chance e o histórico da pessoa são contados no navegador (`src/lib/odds/sugestoes.ts`).

Para incluir outro esporte: os nomes dos mercados em `lib/mercados.js`, uma linha em `ESPORTES` de `lib/sugestoes.js` e outra em `ESPORTES` de `src/lib/odds/sugestoes.ts`, e os últimos jogos dele em `/api/avaliar`.

### Ordem da varredura

O leitor das páginas de jogo nunca passa de `porMinuto` em cada casa. Dentro desse teto, o jogo que começa em até 2 horas volta antes, os de hoje vêm depois e os de amanhã ficam com o que sobrar (`alvoDeLeitura` em `lib/estante.js`). O dia vira às 5h de Brasília.
