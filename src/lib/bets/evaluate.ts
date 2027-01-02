// Avaliar uma aposta antes de salvar: a chance de green estimada pelos jogos recentes dos dois times
// (ou do jogador) contra o que a odd pede, mais o histórico do Joel com aquele time e aquele mercado.
// Cálculo puro (sem rede): a busca dos jogos na ESPN fica em /api/avaliar.
// Não é garantia de nada: é uma forma organizada de olhar os números antes de apostar.

import { parseMarket, STAT_LABEL, type Market, type StatKey } from '../results/market';
import { marketOutcome, type BetScore, type Outcome, type TeamStats } from '../results/settle';
import { findPlayer, playerStat, SOCCER_STAT_LABEL, type PlayerLine, type PlayerMarket } from '../results/player-market';
import { projectProp, propText, statValue, type GameLine, type InjuryStatus, type PlayerProp } from '../props/model';
import { fickleMarks, pickOf } from './fickle';
import { nbaExpected, nbaMarket } from './nba-game';
import type { Squad } from './squad';
import type { Bet } from '../types';

/** Um jogo recente do time, do ponto de vista dele. */
export type TeamGame = {
  date: string; opponent: string; home: boolean; gf: number; ga: number;
  ht?: { gf: number; ga: number } | null;
  stats?: { for: TeamStats; against: TeamStats } | null;
  /** Jogadores deste time no jogo (só quando a aposta é de jogador). */
  players?: PlayerLine[] | null;
};
/** Jogos mais novos primeiro. */
export type TeamForm = { name: string; games: TeamGame[]; /** Escudo na ESPN. */ logo?: string | null };
export type SoccerForm = { team1: TeamForm; team2: TeamForm; competition?: string | null; kickoff?: string | null; notes?: string[];
  /** O time 1 da aposta joga em casa (true), fora (false) ou não se sabe (null/ausente). */
  team1Home?: boolean | null;
  /** Jogadores importantes e desfalques de cada time. */
  squads?: { team1: Squad; team2: Squad } | null;
  /** Últimos confrontos entre os dois, do ponto de vista do time 1. */
  headToHead?: { date: string; gf: number; ga: number }[] };
/** Os mesmos dados servem para a NBA (gf e ga em pontos). */
export type GameForm = SoccerForm;
export type NbaForm = { prop: PlayerProp; games: GameLine[]; status: InjuryStatus };
/** Resposta de /api/avaliar. */
type Compare = { compare?: { sport: 'football' | 'basketball'; form: GameForm } | null };
export type EvalData = ({ kind: 'soccer'; form: SoccerForm } | { kind: 'nba'; form: NbaForm } | { kind: 'nbaGame'; form: GameForm } | { kind: 'error'; error: string })
  /** Os dois times do jogo, quando a aposta em si não é de time (jogador) ou não deu para avaliar. */
  & Compare;

export type EvalVerdict = 'valor' | 'equilibrado' | 'cara' | 'fora' | 'sem_dados';
export type Evaluation = {
  verdict: EvalVerdict;
  /** Chance de green (meio green conta metade). */
  chance: number | null;
  /** Chance que a odd pede para empatar a conta. */
  implied: number | null;
  /** Lucro esperado por 1 de stake (no lay, por 1 de responsabilidade). */
  ev: number | null;
  /** Jogos usados. */
  sample: number;
  /** As poucas razões do veredito. */
  reasons: string[];
  /** Onde os dados foram poucos. */
  thin: string[];
  /** O histórico do Joel com esse time/jogador e esse tipo de mercado. */
  history: string[];
};

export const VERDICT_LABEL: Record<EvalVerdict, string> = {
  valor: 'Vale a pena', equilibrado: 'No limite', cara: 'Não vale', fora: 'Jogador fora', sem_dados: 'Sem dados suficientes',
};

/** Quantos jogos recentes de cada time contam. */
export const FORM_GAMES = 10;
/** Peso de cada jogo mais antigo em relação ao seguinte. */
const DECAY = 0.9;
/** Lucro esperado mínimo para dizer que vale (mesma régua dos props da NBA). */
export const VALUE_EV = 0.08;
const FAIR_EV = -0.03;
/** Gols a mais de quem joga em casa (e a menos de quem visita) no modelo. */
const HOME_EDGE = 1.1;
/** Média de gols de um time qualquer, com o peso de 1,5 jogo: no resultado, poucos jogos exageram a diferença entre os times. */
const PRIOR = { goals: 1.35, games: 1.5 };

const pct = (x: number) => `${Math.round(x * 100)}%`;
const f1 = (n: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(n);
const oddText = (n: number) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** Média com peso maior nos jogos novos. null sem nenhum valor. */
function wmean(values: (number | null | undefined)[]) {
  let sum = 0, w = 0;
  values.forEach((v, i) => { if (typeof v === 'number' && Number.isFinite(v)) { const k = Math.pow(DECAY, i); sum += v * k; w += k; } });
  return w ? sum / w : null;
}
function shrunk(values: (number | null | undefined)[]) {
  const m = wmean(values);
  if (m === null) return null;
  const w = values.reduce((a: number, v, i) => a + (typeof v === 'number' && Number.isFinite(v) ? Math.pow(DECAY, i) : 0), 0);
  return (m * w + PRIOR.goals * PRIOR.games) / (w + PRIOR.games);
}
const count = (values: (number | null | undefined)[]) => values.filter(v => typeof v === 'number' && Number.isFinite(v)).length;
const blend = (a: number | null, b: number | null) => a === null ? b : b === null ? a : (a + b) / 2;

function poisson(k: number, l: number) {
  let p = Math.exp(-l);
  for (let i = 1; i <= k; i++) p *= l / i;
  return p;
}

/** Mercados que o modelo não sabe ler: devolve o motivo. */
function unsupported(m: Market): string | null {
  if (m.kind === 'race') return 'Corrida de escanteios eu ainda não avalio.';
  if (m.kind === 'qualify') return 'Classificação no mata-mata eu ainda não avalio.';
  if (m.kind === 'scorerOrder') return 'Primeiro ou último marcador eu ainda não avalio.';
  if ((m.kind === 'stat' || m.kind === 'statAh') && m.period !== 'ft') return 'Estatística por tempo eu ainda não avalio.';
  if (m.period.startsWith('q')) return 'Mercado por quarto eu ainda não avalio.';
  return null;
}

type Need = 'goals' | 'stats' | 'player';
const needOf = (m: Market): Need => m.kind === 'stat' || m.kind === 'statAh' ? 'stats' : m.kind === 'player' ? 'player' : 'goals';
/** O que a busca na ESPN precisa trazer para este mercado. */
export function formNeeds(m: Market) {
  return { stats: needOf(m) === 'stats', players: needOf(m) === 'player', ht: m.period === 'ht' || m.period === '2h' };
}

const addOutcome = (acc: Outcome, o: Outcome, p: number) => { acc.win += o.win * p; acc.push += o.push * p; acc.lose += o.lose * p; };
const norm = (o: Outcome): Outcome | null => {
  const t = o.win + o.push + o.lose;
  return t > 0 ? { win: o.win / t, push: o.push / t, lose: o.lose / t } : null;
};

/** Placar de um jogo do ponto de vista da aposta (period só muda onde fica o placar). */
function scoreOf(m: Market, a: number, b: number, extra: Partial<BetScore> = {}): BetScore {
  if (m.period === 'ht') return { ft: [a, b], ht: [a, b], ...extra };
  if (m.period === '2h') return { ft: [a, b], ht: [0, 0], ...extra };
  return { ft: [a, b], ht: null, ...extra };
}

/** Chance pelo modelo de Poisson nas médias de gols (ou da estatística) dos dois times. */
export function modelOutcome(m: Market, l1: number, l2: number): Outcome | null {
  const top = Math.ceil(Math.max(l1, l2) * 2 + 10);
  const acc: Outcome = { win: 0, push: 0, lose: 0 };
  for (let a = 0; a <= top; a++) for (let b = 0; b <= top; b++) {
    const p = poisson(a, l1) * poisson(b, l2);
    if (p < 1e-9) continue;
    let o: Outcome | null;
    if (m.kind === 'stat' || m.kind === 'statAh') {
      o = marketOutcome(m, { ft: [0, 0], ht: null, stats: { team1: { [m.stat]: a }, team2: { [m.stat]: b } } });
    } else {
      o = marketOutcome(m, scoreOf(m, a, b));
      // Os dois marcaram: quem fez o primeiro (ou o último) vai pela força de cada ataque.
      if (!o && m.kind === 'goalOrder') {
        const share = m.pick === 'none' ? 0 : (m.pick === 'team1' ? l1 : l2) / (l1 + l2 || 1);
        o = { win: share, push: 0, lose: 1 - share };
      }
    }
    if (o) addOutcome(acc, o, p);
  }
  return norm(acc);
}

function playerModel(m: PlayerMarket, mean: number): Outcome {
  const acc: Outcome = { win: 0, push: 0, lose: 0 };
  for (let k = 0; k <= Math.ceil(mean * 3 + 12); k++) {
    const p = poisson(k, mean);
    addOutcome(acc, k === m.line ? { win: 0, push: 1, lose: 0 } : (k > m.line) === (m.dir === 'over') ? { win: 1, push: 0, lose: 0 } : { win: 0, push: 0, lose: 1 }, p);
  }
  return norm(acc)!;
}

type Sample = { o: Outcome; w: number };
const weighted = (s: Sample[]): Outcome | null => {
  const acc: Outcome = { win: 0, push: 0, lose: 0 };
  for (const x of s) addOutcome(acc, x.o, x.w);
  return norm(acc);
};

/** Jogo do time 1 como está; do time 2, virado (o adversário dele fica no lugar do time 1). */
function pastScore(m: Market, g: TeamGame, side: 'team1' | 'team2'): BetScore | null {
  const flip = side === 'team2';
  const [a, b] = flip ? [g.ga, g.gf] : [g.gf, g.ga];
  const stats = g.stats ? (flip ? { team1: g.stats.against, team2: g.stats.for } : { team1: g.stats.for, team2: g.stats.against }) : null;
  if (m.period === 'ft') return { ft: [a, b], ht: null, stats };
  if (!g.ht) return null;
  const [ha, hb] = flip ? [g.ht.ga, g.ht.gf] : [g.ht.gf, g.ht.ga];
  return { ft: [a, b], ht: [ha, hb], stats };
}

/** Quem ganha (com ou sem handicap) no jogo todo. */
const isResult = (m: Market) => m.period === 'ft' && (m.kind === '1x2' || m.kind === 'dc' || m.kind === 'ah' || m.kind === 'eh');

/** Chance de vitória do time 1, empate e vitória do time 2. null com menos de 3 jogos de algum time. */
export function soccerResult(form: SoccerForm): [number, number, number] | null {
  if (form.team1.games.length < 3 || form.team2.games.length < 3) return null;
  const p = (['team1', 'draw', 'team2'] as const).map(pick => {
    const c = soccerCore({ kind: '1x2', pick, period: 'ft' }, form);
    return 'error' in c ? null : c.outcome.win;
  });
  return p[0] === null || p[1] === null || p[2] === null ? null : [p[0], p[1], p[2]];
}

type Core = { outcome: Outcome; sample: number; reasons: string[]; thin: string[] };

function soccerCore(m: Market, form: SoccerForm): Core | { error: string } {
  const why = unsupported(m);
  if (why) return { error: why };
  const g1 = form.team1.games.slice(0, FORM_GAMES), g2 = form.team2.games.slice(0, FORM_GAMES);
  const n1 = form.team1.name, n2 = form.team2.name;
  const thin: string[] = [...(form.notes ?? [])];
  const reasons: string[] = [], missing: string[] = [];
  for (const [g, n] of [[g1, n1], [g2, n2]] as const) if (g.length < 4) thin.push(g.length ? `Só ${g.length} jogo${g.length > 1 ? 's' : ''} recente${g.length > 1 ? 's' : ''} do ${n} na ESPN.` : `Nenhum jogo recente do ${n} na ESPN.`);

  if (m.kind === 'player') return playerCore(m, form, g1, g2, thin);

  // Empírico: o mercado conferido em cada jogo recente dos dois times.
  const samples: Sample[] = [];
  let hits = 0;
  for (const [games, side] of [[g1, 'team1'], [g2, 'team2']] as const) games.forEach((g, i) => {
    const score = pastScore(m, g, side);
    const o = score ? marketOutcome(m, score) : null;
    if (!o) return;
    samples.push({ o, w: Math.pow(DECAY, i) });
    if (o.win > 0.5) hits++;
  });
  const emp = weighted(samples);

  // Modelo: médias a favor e contra de cada time.
  let model: Outcome | null = null;
  if (m.kind === 'stat' || m.kind === 'statAh') {
    const stat: StatKey = m.stat;
    const forOf = (g: TeamGame[]) => g.map(x => x.stats?.for[stat] ?? null), againstOf = (g: TeamGame[]) => g.map(x => x.stats?.against[stat] ?? null);
    const f1v = wmean(forOf(g1)), a1v = wmean(againstOf(g1)), f2v = wmean(forOf(g2)), a2v = wmean(againstOf(g2));
    const l1 = blend(f1v, a2v), l2 = blend(f2v, a1v);
    const withStat = count(forOf(g1)) + count(forOf(g2));
    if (withStat < 6) thin.push(withStat ? `Só ${withStat} jogos com ${STAT_LABEL[stat].many} na ESPN.` : `A ESPN não trouxe ${STAT_LABEL[stat].many} dos jogos recentes.`);
    if (stat === 'cards') thin.push('Cartões contam só os amarelos da ESPN; confira se a casa conta o vermelho.');
    if (l1 !== null && l2 !== null) model = modelOutcome(m, l1, l2);
    const side = (f: number | null, a: number | null, n: string) => f === null ? null : `${n} ${f1(f)} a favor e ${a === null ? '?' : f1(a)} contra`;
    const avg = [side(f1v, a1v, n1), side(f2v, a2v, n2)].filter(Boolean).join('; ');
    if (avg) reasons.push(`${STAT_LABEL[stat].many[0].toUpperCase()}${STAT_LABEL[stat].many.slice(1)} por jogo: ${avg}.`);
  } else {
    const pick = (g: TeamGame[], k: 'gf' | 'ga') => g.map(x => m.period === 'ft' ? x[k] : !x.ht ? null : m.period === 'ht' ? x.ht[k] : x[k] - x.ht[k]);
    let gf1 = wmean(pick(g1, 'gf')), ga1 = wmean(pick(g1, 'ga')), gf2 = wmean(pick(g2, 'gf')), ga2 = wmean(pick(g2, 'ga'));
    if (m.period !== 'ft' && count(pick(g1, 'gf')) + count(pick(g2, 'gf')) < 4) {
      // Sem o placar do intervalo: o 1º tempo costuma ter uns 45% dos gols.
      const k = m.period === 'ht' ? 0.45 : 0.55;
      const all = (g: TeamGame[], key: 'gf' | 'ga') => { const v = wmean(g.map(x => x[key])); return v === null ? null : v * k; };
      gf1 = all(g1, 'gf'); ga1 = all(g1, 'ga'); gf2 = all(g2, 'gf'); ga2 = all(g2, 'ga');
      thin.push(`Sem o placar do intervalo dos jogos: estimei o ${m.period === 'ht' ? '1º' : '2º'} tempo pelo jogo todo.`);
    }
    const result = isResult(m);
    let l1 = result ? blend(shrunk(pick(g1, 'gf')), shrunk(pick(g2, 'ga'))) : blend(gf1, ga2);
    let l2 = result ? blend(shrunk(pick(g2, 'gf')), shrunk(pick(g1, 'ga'))) : blend(gf2, ga1);
    // Mando de campo: quem joga em casa marca um pouco mais.
    if (l1 !== null && l2 !== null && typeof form.team1Home === 'boolean') {
      const [h, a] = form.team1Home ? [HOME_EDGE, 2 - HOME_EDGE] : [2 - HOME_EDGE, HOME_EDGE];
      l1 *= h; l2 *= a;
    }
    // Desfalques: o time marca menos sem quem faz gol e dá passe, e sofre mais sem os titulares.
    const q = form.squads;
    if (l1 !== null && l2 !== null && q) {
      l1 *= (1 - q.team1.loss.attack) * (1 + q.team2.loss.defense);
      l2 *= (1 - q.team2.loss.attack) * (1 + q.team1.loss.defense);
      for (const [n, t] of [[n1, q.team1], [n2, q.team2]] as const) if (t.counted.length) missing.push(`${n}: ${t.counted.slice(0, 3).join(', ')}`);
    }
    if (l1 !== null && l2 !== null) model = modelOutcome(m, l1, l2);
    const side = (f: number | null, a: number | null, n: string) => f === null ? null : `${n} marca ${f1(f)} e sofre ${a === null ? '?' : f1(a)}`;
    const avg = [side(gf1, ga1, n1), side(gf2, ga2, n2)].filter(Boolean).join('; ');
    if (avg) reasons.push(`Gols por jogo${m.period === 'ht' ? ' no 1º tempo' : m.period === '2h' ? ' no 2º tempo' : ''}: ${avg}.`);
  }

  if (missing.length) reasons.push(`Desfalques ou dúvidas que pesaram: ${missing.join('; ')}.`);
  // Resultado: só o modelo, que junta a força dos dois times, o mando e os desfalques.
  const outcome = isResult(m) && model ? model : emp && model && samples.length >= 4 ? mix(emp, model) : model ?? (emp && samples.length >= 3 ? emp : null);
  if (!outcome) return { error: 'Poucos jogos com dados na ESPN para avaliar esse mercado.' };
  if (samples.length) reasons.unshift(`Bateu em ${hits} de ${samples.length} jogos recentes dos dois times.`);
  return { outcome, sample: samples.length, reasons, thin };
}

const mix = (a: Outcome, b: Outcome): Outcome => ({ win: (a.win + b.win) / 2, push: (a.push + b.push) / 2, lose: (a.lose + b.lose) / 2 });

/** Os jogos recentes em que o jogador entrou. O time dele é o lado em que aparece mais nas escalações. */
export function playedGames(m: PlayerMarket, g1: TeamGame[], g2: TeamGame[]): { side: 'team1' | 'team2'; played: PlayerLine[]; /** Tem jogador com esse nome nos dois times. */ both: boolean } {
  const lines = (games: TeamGame[]) => games.map(g => {
    if (!g.players?.length) return null;
    const found = findPlayer(m, { home: g.players, away: [] });
    return 'player' in found ? found.player : null;
  });
  const l1 = lines(g1), l2 = lines(g2);
  const n1 = l1.filter(Boolean).length, n2 = l2.filter(Boolean).length;
  const first = n1 >= n2;
  return { side: first ? 'team1' : 'team2', played: (first ? l1 : l2).filter((p): p is PlayerLine => !!p && p.played), both: n1 > 0 && n2 > 0 };
}

function playerCore(m: PlayerMarket, form: SoccerForm, g1: TeamGame[], g2: TeamGame[], thin: string[]): Core | { error: string } {
  const { played } = playedGames(m, g1, g2);
  const values = played.map(p => playerStat(p, m.stat));
  const vals = values.filter((v): v is number => v !== null);
  const label = SOCCER_STAT_LABEL[m.stat].many;
  const name = played[0]?.name ?? m.player;
  if (!vals.length) return { error: g1.some(g => g.players?.length) || g2.some(g => g.players?.length) ? `Não achei ${m.player} com ${label} nos jogos recentes da ESPN.` : 'A ESPN não trouxe as escalações dos jogos recentes.' };
  if (vals.length < 4) thin.push(`Só ${vals.length} jogo${vals.length > 1 ? 's' : ''} de ${name} com ${label} na ESPN.`);
  const samples: Sample[] = vals.map((v, i) => ({ o: v === m.line ? { win: 0, push: 1, lose: 0 } : (v > m.line) === (m.dir === 'over') ? { win: 1, push: 0, lose: 0 } : { win: 0, push: 0, lose: 1 }, w: Math.pow(DECAY, i) }));
  const hits = samples.filter(s => s.o.win === 1).length;
  const mean = wmean(vals)!;
  const emp = weighted(samples)!;
  const outcome = vals.length >= 4 ? mix(emp, playerModel(m, mean)) : playerModel(m, mean);
  return {
    outcome, sample: vals.length, thin,
    reasons: [`Bateu em ${hits} de ${vals.length} jogos recentes de ${name}.`, `Média de ${f1(mean)} ${label} por jogo.`],
  };
}

/** Chance, o que a odd pede e o veredito, a partir do desfecho da seleção. */
function finish(core: Core, odds: number | null, lay: boolean, history: string[]): Evaluation {
  const back = core.outcome;
  const o: Outcome = lay ? { win: back.lose, push: back.push, lose: back.win } : back;
  const thin = [...core.thin];
  let win = o.win;
  // Amostra curta: puxa a chance para o que a odd pede.
  const implied = odds ? (lay ? 1 - 1 / odds : 1 / odds) : null;
  if (core.sample < 8 && implied !== null) win = win + 0.2 * (implied - win);
  win = clamp(win, 0.03, 0.97 - o.push);
  const lose = Math.max(0, 1 - win - o.push);
  const ev = !odds ? null : lay ? (win - lose * (odds - 1)) / (odds - 1) : win * (odds - 1) - lose;
  const verdict: EvalVerdict = ev === null ? 'equilibrado' : ev >= VALUE_EV ? 'valor' : ev >= FAIR_EV ? 'equilibrado' : 'cara';
  const head = implied === null
    ? `Chance estimada de green: ${pct(win)}.`
    : `Chance estimada de green: ${pct(win)}. A odd ${oddText(odds!)} pede ${pct(implied)}.`;
  if (o.push >= 0.05) thin.push(`Chance de devolver a aposta: ${pct(o.push)}.`);
  if (!odds) thin.push('Sem a odd não dá para dizer se vale: coloque a odd e avalie de novo.');
  return { verdict, chance: win, implied, ev, sample: core.sample, reasons: [head, ...core.reasons].slice(0, 4), thin, history };
}

const empty = (reason: string, history: string[], thin: string[] = []): Evaluation =>
  ({ verdict: 'sem_dados', chance: null, implied: null, ev: null, sample: 0, reasons: [reason], thin, history });

export type EvalInput = { event: string; betType: string; odds?: number | null };

/** Avalia a aposta com os dados da ESPN e o histórico de apostas. */
export function evaluateBet(input: EvalInput, data: EvalData, bets: Bet[] = []): Evaluation {
  const odds = Number(input.odds) > 1 ? Number(input.odds) : null;
  if (data.kind === 'error') return empty(data.error, historyLines(input, bets));
  if (data.kind === 'nba') return evaluateNba(data.form, odds, historyLines(input, bets, data.form.prop.athleteName));
  const parsed = parseMarket(input.betType, input.event);
  const history = historyLines(input, bets);
  if (!parsed) return empty('Não entendi o mercado da aposta para avaliar.', history);
  if (data.kind === 'nbaGame') {
    const core = nbaCore(parsed.market, data.form);
    return 'error' in core ? empty(core.error, history) : finish(core, odds, parsed.lay, history);
  }
  const core = soccerCore(parsed.market, data.form);
  if ('error' in core) return empty(core.error, history, data.form.notes ?? []);
  return finish(core, odds, parsed.lay, history);
}

/** Vitória, handicap e total de um jogo da NBA. */
function nbaCore(m: Market, form: GameForm): Core | { error: string } {
  const e = nbaExpected(form);
  if (!e) return { error: 'Poucos jogos dos dois times na ESPN para avaliar.' };
  const outcome = nbaMarket(m, e);
  if ('error' in outcome) return outcome;
  const n1 = form.team1.name, n2 = form.team2.name;
  const missing = ([[n1, form.squads?.team1], [n2, form.squads?.team2]] as const).filter(([, s]) => s?.counted.length).map(([n, s]) => `${n}: ${s!.counted.slice(0, 3).join(', ')}`);
  return {
    outcome, sample: form.team1.games.length + form.team2.games.length, thin: [],
    reasons: [`Placar esperado: ${n1} ${Math.round(e.points[0])} x ${Math.round(e.points[1])} ${n2}.`, ...(missing.length ? [`Desfalques ou dúvidas que pesaram: ${missing.join('; ')}.`] : [])],
  };
}

function evaluateNba(form: NbaForm, odds: number | null, history: string[]): Evaluation {
  const { prop } = form;
  const p = projectProp({ games: form.games, market: prop.market, dir: prop.dir, line: prop.line, odds, home: prop.home, status: form.status });
  const base = { sample: p.sample, history, thin: p.adjustments.map(a => `Ajuste: ${a}.`) };
  if (p.verdict === 'fora') return { ...base, verdict: 'fora', chance: null, implied: p.implied, ev: null, reasons: [p.summary] };
  if (p.verdict === 'sem_dados' || p.chance === null) return { ...base, verdict: 'sem_dados', chance: null, implied: p.implied, ev: null, reasons: [p.summary] };
  const head = p.implied === null ? `Chance estimada de green: ${pct(p.chance)}.` : `Chance estimada de green: ${pct(p.chance)}. A odd ${oddText(odds!)} pede ${pct(p.implied)}.`;
  const tiles = p.tiles.filter(t => t.games && t.label !== 'Temporada').map(t => `${t.label}: ${t.hits}/${t.games}`).join(' · ');
  return {
    ...base, verdict: p.verdict === 'valor' ? 'valor' : p.verdict === 'cara' ? 'cara' : 'equilibrado', chance: p.chance, implied: p.implied, ev: p.ev,
    reasons: [head, `${propText(prop)}: ${p.summary.replace(/^Projeção/, 'projeção')}`, ...(tiles ? [`Bateu nos jogos: ${tiles}.`] : [])],
  };
}

// ---- Quantas vezes bateu ----

/** [vezes que bateu, jogos]. Jogo em que a aposta seria devolvida não conta. */
export type Hits = [number, number];
export type RecentHits = { name: string; last5: Hits; last10: Hits };

/** Quantas vezes a aposta teria batido nos últimos 5 e 10 jogos do jogador ou de cada time. Vazio quando não dá para conferir. */
export function recentHits(input: Pick<EvalInput, 'event' | 'betType'>, data: EvalData): RecentHits[] {
  return pastResults(input, data).flatMap(({ name, results }) => {
    const hits = (n: number): Hits => {
      const valid = results.slice(0, n).filter(r => r !== null);
      return [valid.filter(Boolean).length, valid.length];
    };
    return hits(10)[1] ? [{ name, last5: hits(5), last10: hits(10) }] : [];
  });
}

/** Jogo a jogo, do mais novo para o mais antigo: bateu, não bateu, ou null quando não deu para conferir (ou a aposta seria devolvida). */
export type PastResults = { name: string; results: (boolean | null)[] };

/** A aposta conferida em cada um dos últimos jogos do jogador ou de cada time. Vazio quando não dá para conferir. */
export function pastResults(input: Pick<EvalInput, 'event' | 'betType'>, data: EvalData, max = FORM_GAMES): PastResults[] {
  const row = (name: string, games: (Outcome | null)[]): PastResults | null => {
    const results = games.map(o => (o && o.win + o.lose > 0 ? o.win > 0.5 : null));
    return results.some(r => r !== null) ? { name, results } : null;
  };
  const side = (v: number, line: number, dir: 'over' | 'under'): Outcome =>
    v === line ? { win: 0, push: 1, lose: 0 } : (v > line) === (dir === 'over') ? { win: 1, push: 0, lose: 0 } : { win: 0, push: 0, lose: 1 };
  const some = (rows: (PastResults | null)[]) => rows.filter((r): r is PastResults => r !== null);

  if (data.kind === 'error') return [];
  if (data.kind === 'nba') {
    const { prop, games } = data.form;
    const played = games.filter(g => (g.min ?? 1) > 0).map(g => statValue(g, prop.market)).filter((v): v is number => v !== null);
    return some([row(prop.athleteName, played.map(v => side(v, prop.line, prop.dir)))]);
  }
  const parsed = parseMarket(input.betType, input.event);
  if (!parsed || parsed.lay || (data.kind === 'nbaGame' ? parsed.market.period !== 'ft' : unsupported(parsed.market))) return [];
  const m = parsed.market, { team1, team2 } = data.form;
  const g1 = team1.games.slice(0, max), g2 = team2.games.slice(0, max);
  if (m.kind === 'player') {
    const { played, both } = playedGames(m, g1, g2);
    if (both) return []; // não dá para saber de quem é a aposta
    return some([row(played[0]?.name ?? m.player, played.map(p => { const v = playerStat(p, m.stat); return v === null ? null : side(v, m.line, m.dir); }))]);
  }
  // Total de um time: dele contam os gols (ou pontos) feitos; do adversário, os que ele cedeu.
  const only = (m.kind === 'total' || m.kind === 'stat') ? m.team : null;
  const team = (f: TeamForm, games: TeamGame[], who: 'team1' | 'team2') =>
    row(only && only !== who ? `${f.name} cedeu` : f.name, games.map(g => { const s = pastScore(m, g, who); return s ? marketOutcome(m, s) : null; }));
  const rows = [team(team1, g1, 'team1'), team(team2, g2, 'team2')];
  return some(only === 'team2' ? rows.reverse() : rows);
}

// ---- Histórico do Joel ----

/** Família do mercado para comparar com o histórico: escanteios, total de gols, resultado... */
export function marketFamily(m: Market): { key: string; label: string } {
  switch (m.kind) {
    case 'stat': case 'statAh': return { key: `stat:${m.stat}`, label: STAT_LABEL[m.stat].many };
    case 'player': return { key: `player:${m.stat}`, label: `${SOCCER_STAT_LABEL[m.stat].many} de jogador` };
    case 'total': return { key: m.team ? 'teamTotal' : 'total', label: m.team ? 'gols de um time' : 'total de gols' };
    case '1x2': case 'dc': return { key: 'result', label: 'resultado' };
    case 'ah': case 'eh': return { key: 'handicap', label: 'handicap' };
    case 'btts': return { key: 'btts', label: 'ambas marcam' };
    case 'score': return { key: 'score', label: 'placar exato' };
    case 'goalOrder': case 'scorerOrder': return { key: 'order', label: 'quem marca primeiro' };
    case 'race': return { key: 'race', label: 'corrida de escanteios' };
    case 'qualify': return { key: 'qualify', label: 'classificação' };
  }
}

/** Quantas apostas resolvidas recentes contam no histórico. */
const HISTORY_LIMIT = 300;

function profitText(rows: Bet[]) {
  const known = rows.filter(b => typeof b.realizedProfit === 'number' || (typeof b.stake === 'number' && typeof b.odds === 'number'));
  if (known.length < rows.length * 0.8) return '';
  const profit = known.reduce((a, b) => a + (typeof b.realizedProfit === 'number' ? b.realizedProfit
    : b.status === 'won' ? b.stake! * (b.odds! - 1) : -b.stake!), 0);
  return `, ${profit >= 0 ? 'lucro' : 'prejuízo'} de ${Math.abs(profit).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`;
}

/** O histórico com esse time ou jogador e com esse tipo de mercado, nas apostas simples resolvidas. */
export function historyLines(input: EvalInput, bets: Bet[], athlete?: string): string[] {
  const done = bets.filter(b => b.type === 'single' && (b.status === 'won' || b.status === 'lost'))
    .sort((a, b) => (b.date?.getTime?.() ?? 0) - (a.date?.getTime?.() ?? 0)).slice(0, HISTORY_LIMIT);
  const out: string[] = [];
  const me = { type: 'single' as const, event: input.event, betType: input.betType, ...(athlete ? { prop: { athleteName: athlete } as Bet['prop'] } : {}) };
  const pick = pickOf(me);
  if (pick && !pick.key.endsWith(':')) {
    const same = done.filter(b => pickOf(b)?.key === pick.key);
    if (same.length) {
      const greens = same.filter(b => b.status === 'won').length;
      out.push(`Você com ${pick.label}: ${greens} green${greens === 1 ? '' : 's'} em ${same.length} aposta${same.length === 1 ? '' : 's'}${profitText(same)}.`);
      if (fickleMarks(same).has(pick.key)) out.push(`${pick.label} está com o selo "não dá nem água" na Operação.`);
    }
  }
  const parsed = athlete ? null : parseMarket(input.betType, input.event);
  if (parsed) {
    const fam = marketFamily(parsed.market);
    const same = done.filter(b => { const x = b.betType && b.event ? parseMarket(b.betType, b.event) : null; return x && x.lay === parsed.lay && marketFamily(x.market).key === fam.key; });
    if (same.length >= 3) {
      const greens = same.filter(b => b.status === 'won').length;
      out.push(`Você em ${fam.label}${parsed.lay ? ' (lay)' : ''}: ${greens} greens em ${same.length} (${pct(greens / same.length)})${profitText(same)}.`);
    }
  }
  if (!out.length) out.push('Você ainda não tem apostas resolvidas parecidas com esta.');
  return out;
}
