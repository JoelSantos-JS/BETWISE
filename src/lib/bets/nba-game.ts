// Chance de cada desfecho de um jogo da NBA pelos últimos jogos dos dois times: saldo de pontos, mando de quadra e desfalques.
// Cálculo puro (sem rede). É estimativa, não promessa.

import type { Market } from '../results/market';
import type { Outcome } from '../results/settle';
import type { GameForm, TeamForm } from './evaluate';

/** Peso de cada jogo mais antigo em relação ao seguinte (igual ao do futebol). */
const DECAY = 0.9;
/** Pontos de vantagem de jogar em casa. */
const HOME_POINTS = 2.5;
/** Quanto a margem, o total e os pontos de um time variam de um jogo para o outro. */
const SD = { margin: 13, total: 18, team: 12 };
export type NbaTuning = { decay: number; priorGames: number; sd: typeof SD };
/** Jogos "neutros" somados à amostra: poucos jogos exageram a diferença entre os times. */
const PRIOR_GAMES = 3.5;

const erf = (x: number) => {
  const s = Math.sign(x), a = Math.abs(x), t = 1 / (1 + 0.3275911 * a);
  return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a));
};
const cdf = (x: number, mean: number, sd: number) => 0.5 * (1 + erf((x - mean) / (sd * Math.SQRT2)));

function mean(xs: number[], prior = 0, decay = DECAY) {
  let sum = 0, w = prior;
  xs.forEach((x, i) => { const k = Math.pow(decay, i); sum += x * k; w += k; });
  return w ? sum / w : 0;
}

export type NbaExpected = { margin: number; total: number; points: [number, number]; sd?: typeof SD };

/** Margem do time 1 e total de pontos esperados. null com menos de 3 jogos de algum time. */
export function nbaExpected(form: GameForm, tuning?: NbaTuning): NbaExpected | null {
  const g1 = form.team1.games, g2 = form.team2.games;
  if (g1.length < 3 || g2.length < 3) return null;
  // Goleada conta no máximo 25: depois disso é tempo de reservas.
  const diff = (t: TeamForm) => mean(t.games.map(g => Math.max(-25, Math.min(25, g.gf - g.ga))), tuning?.priorGames ?? PRIOR_GAMES, tuning?.decay);
  const loss1 = form.squads?.team1.loss.points ?? 0, loss2 = form.squads?.team2.loss.points ?? 0;
  const home = form.team1Home === true ? HOME_POINTS : form.team1Home === false ? -HOME_POINTS : 0;
  const margin = diff(form.team1) - diff(form.team2) + home - loss1 + loss2;
  const pf = (t: TeamForm) => mean(t.games.map(g => g.gf), 0, tuning?.decay), pa = (t: TeamForm) => mean(t.games.map(g => g.ga), 0, tuning?.decay);
  const total = (pf(form.team1) + pa(form.team2)) / 2 + (pf(form.team2) + pa(form.team1)) / 2 - 0.5 * (loss1 + loss2);
  return { margin, total, points: [(total + margin) / 2, (total - margin) / 2], ...(tuning ? { sd: tuning.sd } : {}) };
}

/** Vitória do time 1, contando a prorrogação. */
export const nbaWinChance = (e: NbaExpected) => 1 - cdf(0, e.margin, (e.sd ?? SD).margin);

/** Acima da linha, com devolução na linha inteira. */
function above(line: number, m: number, sd: number): Outcome {
  if (!Number.isInteger(line)) { const win = 1 - cdf(line, m, sd); return { win, push: 0, lose: 1 - win }; }
  const win = 1 - cdf(line + 0.5, m, sd), lose = cdf(line - 0.5, m, sd);
  return { win, push: Math.max(0, 1 - win - lose), lose };
}

/** Chance do mercado de time ou de total. error quando não sei avaliar. */
export function nbaMarket(m: Market, e: NbaExpected): Outcome | { error: string } {
  if (m.period !== 'ft') return { error: 'No basquete eu só avalio o jogo todo, não quarto nem tempo.' };
  const sd = e.sd ?? SD;
  if (m.kind === '1x2' && m.pick !== 'draw') {
    const p = nbaWinChance(e), win = m.pick === 'team1' ? p : 1 - p;
    return { win, push: 0, lose: 1 - win };
  }
  if (m.kind === 'ah') return above(-m.line, m.pick === 'team1' ? e.margin : -e.margin, sd.margin);
  if (m.kind === 'total') {
    // "Fulano mais de 20,5 pontos" sem o jogador reconhecido não pode virar total do jogo.
    if (m.line < (m.team ? 70 : 140)) return { error: 'Essa linha não parece total do jogo nem de um time. Se é de jogador, confira o nome.' };
    const o = m.team ? above(m.line, e.points[m.team === 'team1' ? 0 : 1], sd.team) : above(m.line, e.total, sd.total);
    return m.dir === 'over' ? o : { win: o.lose, push: o.push, lose: o.win };
  }
  return { error: 'No basquete eu avalio vitória, handicap, total de pontos e aposta de jogador.' };
}
