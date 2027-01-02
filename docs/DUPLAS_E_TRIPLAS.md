# Aba Sugestões: duplas e triplas

Medido em 02/01/2027 em 10.650 jogos de futebol (17 ligas, temporadas 24/25 a 26/27, football-data.co.uk), sempre prevendo o jogo só com os anteriores e com o código do site.

## A regra (`src/lib/odds/multiplas.ts`)

- Cada perna passou na régua das simples (bateu em pelo menos **70%** dos 20 jogos), com odd de **1,30 a 1,65** e no máximo 5% abaixo da odd justa.
- Um jogo por perna. No mesmo jogo uma aposta puxa a outra e a multiplicação das chances daria errado.
- Todas as pernas na mesma casa, com a odd **dessa casa** (`porCasa`, mandado pelo servidor de odds). Com o servidor antigo, só a casa da melhor odd.
- Cada jogo aparece numa dupla só (e numa tripla só).
- "Vale": lucro esperado de 3% ou mais e nenhuma perna mais de 2% abaixo da justa. O resto aparece como "Odd baixa".

## Multiplicar as chances dá certo?

Mercados sem odd no arquivo (mais 1,5, menos 3,5 e 4,5, dupla chance, escanteios), juntando jogos do mesmo dia:

| Nos 20 jogos | Pernas | Bilhetes | Multiplicando os "x de 20" | Pela chance do site | Bateu |
|---|---|---|---|---|---|
| 70% a 80% | 1 | 9.888 | 75,4% | 74,8% | 75,0% |
| 70% a 80% | 2 | 4.803 | 57,1% | 56,0% | 56,5% |
| 70% a 80% | 3 | 3.127 | 43,3% | 42,1% | 42,4% |
| 80% ou mais | 1 | 10.457 | 88,5% | 86,2% | 85,6% |
| 80% ou mais | 2 | 5.088 | 78,8% | 74,5% | 73,7% |
| 80% ou mais | 3 | 3.304 | 70,5% | 64,6% | 63,4% |

Por isso a tela multiplica a chance do site, e não os "x de 20": nas pernas de 90% ou mais, esses prometiam 85,9% na dupla e ela bateu 78,3%.

## Dá lucro?

**Não está provado.** O arquivo só tem odd de resultado e de mais/menos 2,5. Com odd de 1,30 a 1,65 e 70% ou mais nos 20 jogos, apostando na melhor odd entre as casas:

| Pernas | Apostas | Odd média | Bateu | Lucro | Margem de erro |
|---|---|---|---|---|---|
| 1 | 356 | 1,48 | 67,1% | −1,0% | ±3,7% |
| 2 | 116 | 2,20 | 49,1% | +7,4% | ±10,2% |
| 3 | 44 | 3,33 | 36,4% | +26,9% | ±25,5% |

São poucas apostas: a margem de erro é maior que o lucro. Com 80% ou mais sobraram 18 pernas e 1 dupla: por isso a régua ficou em 70%.
A múltipla também junta a margem da casa: duas pernas 2% abaixo da justa viram uma dupla 4% abaixo.
