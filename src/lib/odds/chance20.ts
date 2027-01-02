// A chance de uma entrada da aba Sugestões, tirada dos últimos 20 jogos. Cálculo puro, sem rede. É estimativa, não promessa.
//
// Os números daqui foram medidos em jogos reais, sempre prevendo o jogo seguinte só com os anteriores
// (17.720 de futebol em 17 ligas, 3.779 da NBA e 8.122 atuações de 130 jogadores; docs/SUGESTOES_20_JOGOS.md):
// - 20 jogos erram menos que 10 em todos os mercados, e 5 jogos são quase só sorte;
// - time com números extremos volta para perto da média: por isso a conta puxa para ela;
// - a sequência ("bateu em 18 de 20") ajuda pouco depois que a média já entrou: pesa 15%.
import { modelOutcome, type GameForm, type TeamGame } from '../bets/evaluate';
import { nbaExpected, nbaMarket, type NbaTuning } from '../bets/nba-game';
import type { Market } from '../results/market';
import { statValue, type GameLine, type PropDir, type PropMarket } from '../props/model';

export const JOGOS = 20;
/** Peso de cada jogo mais antigo em relação ao seguinte. */
const DECAI = 0.95;
/** Quantos jogos "na média" entram junto com os do time. */
const JOGOS_NA_MEDIA = 20;
const PESO_SEQUENCIA = 0.15;
/** Média de quem joga em casa e de quem joga fora. */
const MEDIA = { gols: { ft: [1.5, 1.2], ht: [0.68, 0.53], '2h': [0.82, 0.67] }, corners: [5.4, 4.5] } as const;
const NBA: NbaTuning = { decay: DECAI, priorGames: 5, sd: { margin: 14, total: 20, team: 13 } };

const limite = (p: number) => Math.min(0.96, Math.max(0.04, p));
const peso = (i: number) => Math.pow(DECAI, i);

function media(valores: (number | null | undefined)[], base: number): number | null {
  let soma = base * JOGOS_NA_MEDIA, w = JOGOS_NA_MEDIA, n = 0;
  valores.slice(0, JOGOS).forEach((v, i) => { if (typeof v === 'number' && Number.isFinite(v)) { soma += v * peso(i); w += peso(i); n++; } });
  return n ? soma / w : null;
}

/** Quantas vezes bateu, com os jogos novos pesando um pouco mais. */
function sequencia(linhas: boolean[][]): number {
  let bateu = 0, w = 0;
  for (const l of linhas) l.forEach((b, i) => { w += peso(i); if (b) bateu += peso(i); });
  return w ? bateu / w : 0.5;
}
const juntar = (modelo: number, linhas: boolean[][]) => limite((1 - PESO_SEQUENCIA) * modelo + PESO_SEQUENCIA * sequencia(linhas));

/** Gols ou escanteios esperados de cada time: o ataque de um contra a defesa do outro, os dois comparados com a média. */
function esperados(m: Market, form: GameForm): [number, number] | null {
  if (m.kind === 'stat' && m.stat !== 'corners') return null;
  const periodo = m.period === 'ht' || m.period === '2h' ? m.period : 'ft';
  const [emCasa, fora] = m.kind === 'stat' ? MEDIA.corners : MEDIA.gols[periodo], meio = (emCasa + fora) / 2;
  const valor = (g: TeamGame, k: 'gf' | 'ga') => m.kind === 'stat' ? g.stats?.[k === 'gf' ? 'for' : 'against'].corners
    : periodo === 'ft' ? g[k] : !g.ht ? null : periodo === 'ht' ? g.ht[k] : g[k] - g.ht[k];
  const de = (games: TeamGame[], k: 'gf' | 'ga') => media(games.map(g => valor(g, k)), meio);
  const f1 = de(form.team1.games, 'gf'), s1 = de(form.team1.games, 'ga'), f2 = de(form.team2.games, 'gf'), s2 = de(form.team2.games, 'ga');
  if (f1 === null || s1 === null || f2 === null || s2 === null) return null;
  const [b1, b2] = form.team1Home === true ? [emCasa, fora] : form.team1Home === false ? [fora, emCasa] : [meio, meio];
  let l1 = b1 * (f1 / meio) * (s2 / meio), l2 = b2 * (f2 / meio) * (s1 / meio);
  // Desfalques: o time marca menos sem quem faz gol, e sofre mais sem os titulares
  const q = form.squads;
  if (q && m.kind !== 'stat') {
    l1 *= (1 - q.team1.loss.attack) * (1 + q.team2.loss.defense);
    l2 *= (1 - q.team2.loss.attack) * (1 + q.team1.loss.defense);
  }
  return [l1, l2];
}

/** Chance de um mercado de futebol. linhas = a aposta conferida nos jogos de cada time. null quando não dá para calcular. */
export function chanceFutebol(m: Market, form: GameForm, linhas: boolean[][]): number | null {
  const l = esperados(m, form), o = l && modelOutcome(m, l[0], l[1]);
  return o ? juntar(o.win / (o.win + o.lose || 1), linhas) : null;
}

/** Chance de um mercado de time da NBA. */
export function chanceNba(m: Market, form: GameForm): number | null {
  const vinte = { ...form, team1: { ...form.team1, games: form.team1.games.slice(0, JOGOS) }, team2: { ...form.team2, games: form.team2.games.slice(0, JOGOS) } };
  const e = nbaExpected(vinte, NBA), o = e && nbaMarket(m, e);
  return o && !('error' in o) ? limite(o.win / (o.win + o.lose || 1)) : null;
}

const erf = (x: number) => {
  const s = Math.sign(x), a = Math.abs(x), t = 1 / (1 + 0.3275911 * a);
  return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a));
};

/** Chance de passar da linha quando a média é m (Poisson). */
function acimaDaLinha(linha: number, m: number) {
  let p = Math.exp(-m), ate = 0;
  for (let k = 0; k <= linha; k++) { ate += p; p *= m / (k + 1); }
  return 1 - ate;
}

/** Os 20 últimos jogos em que o jogador entrou e a casa contaria a estatística. */
export const jogosDoJogador = (games: GameLine[], conta: PropMarket): number[] =>
  games.filter(g => (g.min ?? 1) > 0).map(g => statValue(g, conta)).filter((v): v is number => v !== null).slice(0, JOGOS);

/** Chance de uma linha de jogador da NBA: a média dele e o quanto ele varia de um jogo para o outro. */
export function chanceJogador(valores: number[], dir: PropDir, linha: number, conta: PropMarket): number | null {
  if (valores.length < 2) return null;
  let soma = 0, w = 0;
  valores.forEach((v, i) => { soma += v * peso(i); w += peso(i); });
  const m = soma / w, propria = valores.reduce((a, v) => a + (v - m) ** 2, 0) / (valores.length - 1);
  // Vinte jogos ainda medem mal a variação: metade vem dele, metade do que é comum para aquela média
  const comum = Math.max(m, 0.3) * (/^(points|pr|pa|pra)$/.test(conta) ? 2.3 : 1.25);
  const desvio = Math.sqrt((propria + comum) / 2) * 1.08;
  // Média baixa (tocos, roubos): a curva normal inventaria valor abaixo de zero
  const acima = m < 3 ? acimaDaLinha(linha, m) : 0.5 * (1 - erf((linha - m) / (desvio * Math.SQRT2)));
  return juntar(dir === 'over' ? acima : 1 - acima, [valores.map(v => (v > linha) === (dir === 'over'))]);
}
