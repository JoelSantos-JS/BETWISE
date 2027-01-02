# Aba Sugestões: 20 jogos para tudo

Medido em 02/01/2027, sempre prevendo o jogo seguinte só com os jogos anteriores.

Dados: 17.720 jogos de futebol (17 ligas, football-data.co.uk), 3.779 jogos da NBA e 8.122 atuações de 130 jogadores (ESPN).

## A regra

- Cada time (ou o jogador) precisa de **20 jogos conferidos**. Com 19, não entra. Jogo sem o dado (escanteio que a ESPN não trouxe, jogador que não entrou) não conta: a conta puxa o jogo anterior. Por isso `/api/avaliar` manda 24.
- Bateu em pelo menos **70%** somando os dois times, e nenhum time abaixo de 60%.
- O cartão mostra 5, 10, 15 e 20 jogos, e o total. Só o de 20 decide: o de 5 e o de 10 são informação.
- Avaliação pelo total de 20 jogos: 90% ou mais "Muito forte", 80% "Forte", 70% "Boa".

## Quanto cada avaliação bateu no jogo seguinte

Com o código do site (`conferir`), em 3.634 jogos de futebol fora do ajuste (metade das temporadas 25/26 e 26/27), nos 3.779 da NBA e em 5.390 atuações:

| Avaliação | Time: tinha batido | Time: bateu depois | Jogador: tinha batido | Jogador: bateu depois |
|---|---|---|---|---|
| Muito forte | 91,8% | 88,3% | 93,7% | 89,3% |
| Forte | 82,8% | 80,4% | 82,5% | 80,8% |
| Boa | 73,6% | 72,6% | 72,6% | 71,9% |

A regra antiga (7 de 10 ou 5 de 5) prometia 75,9% e batia 71,1%.

Pontos mais fracos: ambas marcam "Boa" bateu 53,8% (só 186 casos) e gols no 1º tempo "Forte" bateu 69,4% (745 casos).
Os números são taxa de acerto, não lucro: linha fácil bate muito e paga pouco.

## A conta da chance (`src/lib/odds/chance20.ts`)

Erro médio (log loss, menor é melhor):

| Mercado | 10 jogos (antes) | 20 jogos (agora) |
|---|---|---|
| Gols do jogo | 0,6222 | 0,6098 |
| Gols de um time | 0,6097 | 0,6001 |
| Ambas marcam | 0,6977 | 0,6878 |
| Gols no 1º tempo | 0,6365 | 0,6224 |
| Escanteios do jogo | 0,6469 | 0,6336 |
| Escanteios de um time | 0,6544 | 0,6335 |
| NBA, vitória | 0,6271 | 0,6171 |
| NBA, jogador | 0,5840 | 0,5780 |

- Jogo mais novo pesa um pouco mais (0,95 por jogo).
- Os números do time são puxados para a média geral (como se ele tivesse mais 20 jogos na média; na NBA, 5).
- A sequência pesa 15%. Sozinha, a dos últimos 5 jogos erra mais que não olhar o time.

## O peso da odd

Em 17.719 jogos com odd de mais/menos de 2,5 gols, a odd sem margem sozinha errou menos (0,6740) que qualquer mistura: 20% para os jogos deu 0,6750 e 50%, como era antes, 0,6810.
Apostando na melhor odd quando a tela dizia "Vale", a conta antiga perdia 6,9% em 2.089 apostas; 20 jogos com peso de 25% perdeu 1,5% em 266.

Por isso os jogos pesam 20%, a odd justa 80%, e odd mais de 2% abaixo da justa nunca vira "Vale".
**"Vale" quer dizer odd boa para a chance estimada. Não há prova de lucro.**
