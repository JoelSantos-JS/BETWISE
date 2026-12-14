// Props de jogador da NBA: mercados, projeção, forma recente, progresso ao vivo e conferência.
// Tudo aqui é cálculo puro (sem rede), usado no navegador e na conferência do servidor.

export type NbaStat = 'pts' | 'reb' | 'ast' | 'threes' | 'stl' | 'blk' | 'to';
export type PropMarket = 'points' | 'rebounds' | 'assists' | 'threes' | 'steals' | 'blocks' | 'turnovers' | 'pra' | 'pr' | 'pa' | 'ra' | 'dd' | 'td';
export type PropDir = 'over' | 'under';

export const PROP_MARKETS: Record<PropMarket, { label: string; one: string; many: string; short: string; parts: NbaStat[] }> = {
  points: { label: 'Pontos', one: 'ponto', many: 'pontos', short: 'PTS', parts: ['pts'] },
  rebounds: { label: 'Rebotes', one: 'rebote', many: 'rebotes', short: 'REB', parts: ['reb'] },
  assists: { label: 'Assistências', one: 'assistência', many: 'assistências', short: 'AST', parts: ['ast'] },
  threes: { label: 'Cestas de 3', one: 'cesta de 3', many: 'cestas de 3', short: '3PT', parts: ['threes'] },
  steals: { label: 'Roubos de bola', one: 'roubo', many: 'roubos', short: 'ROB', parts: ['stl'] },
  blocks: { label: 'Tocos', one: 'toco', many: 'tocos', short: 'TOC', parts: ['blk'] },
  turnovers: { label: 'Erros (turnovers)', one: 'erro', many: 'erros', short: 'ERR', parts: ['to'] },
  pra: { label: 'Pontos + rebotes + assistências', one: 'P+R+A', many: 'P+R+A', short: 'PRA', parts: ['pts', 'reb', 'ast'] },
  pr: { label: 'Pontos + rebotes', one: 'P+R', many: 'P+R', short: 'P+R', parts: ['pts', 'reb'] },
  pa: { label: 'Pontos + assistências', one: 'P+A', many: 'P+A', short: 'P+A', parts: ['pts', 'ast'] },
  ra: { label: 'Rebotes + assistências', one: 'R+A', many: 'R+A', short: 'R+A', parts: ['reb', 'ast'] },
  // Duplo e triplo-duplo: conta as categorias (pontos, rebotes, assistências, roubos, tocos) com 10 ou mais.
  // "Sim" é mais de 1,5 (duplo) ou 2,5 (triplo); "Não" é menos.
  dd: { label: 'Duplo-duplo', one: 'categoria com 10+', many: 'categorias com 10+', short: 'DD', parts: ['pts', 'reb', 'ast', 'stl', 'blk'] },
  td: { label: 'Triplo-duplo', one: 'categoria com 10+', many: 'categorias com 10+', short: 'TD', parts: ['pts', 'reb', 'ast', 'stl', 'blk'] },
};
/** Mercados que contam categorias com 10+ em vez de somar. */
export const COUNTS_DOUBLES = (m: PropMarket) => m === 'dd' || m === 'td';
export const isPropMarket = (m: unknown): m is PropMarket => typeof m === 'string' && m in PROP_MARKETS;

export type StatLine = Partial<Record<NbaStat, number>> & { min?: number };
/** Um jogo do jogador na temporada. */
export type GameLine = StatLine & { eventId: string; date: string; home: boolean; opponent: string; opponentName?: string; season?: 'current' | 'previous' };

export type InjuryStatus = { status: string; date?: string | null } | null;

/** A aposta acompanhada: guardada em users/{uid}/playerProps e, quando tem stake, copiada na aposta. */
export type PlayerProp = {
  league: 'nba';
  athleteId: string;
  athleteName: string;
  headshot?: string | null;
  jersey?: string | null;
  teamId: string;
  teamAbbr: string;
  teamName: string;
  opponentName: string;
  opponentAbbr?: string | null;
  home: boolean;
  eventId: string;
  gameDate: string; // ISO UTC
  market: PropMarket;
  dir: PropDir;
  line: number;
  odds?: number | null;
};

export type PropResult = {
  state: 'settled' | 'manual';
  value: number | null;
  outcome: 'win' | 'loss' | 'push' | null;
  note?: string | null;
  settledAt: string;
};

export const statValue = (s: StatLine | null | undefined, market: PropMarket): number | null => {
  if (!s) return null;
  let total = 0;
  const count = COUNTS_DOUBLES(market);
  for (const k of PROP_MARKETS[market].parts) {
    const v = s[k];
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      // Box score sem roubos/tocos ainda conta pontos, rebotes e assistências no duplo-duplo.
      if (count && (k === 'stl' || k === 'blk')) continue;
      return null;
    }
    total += count ? (v >= 10 ? 1 : 0) : v;
  }
  return total;
};

const lineText = (n: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(n);
export const propText = (p: Pick<PlayerProp, 'athleteName' | 'market' | 'dir' | 'line'>) =>
  COUNTS_DOUBLES(p.market) ? `${p.athleteName} · ${p.dir === 'over' ? '' : 'Sem '}${p.dir === 'over' ? PROP_MARKETS[p.market].label : PROP_MARKETS[p.market].label.toLowerCase()}`
    : `${p.athleteName} · ${p.dir === 'over' ? 'Mais de' : 'Menos de'} ${lineText(p.line)} ${PROP_MARKETS[p.market].many}`;

/** Resultado de um valor final contra a linha. */
export function propOutcome(value: number, dir: PropDir, line: number): 'win' | 'loss' | 'push' {
  if (value === line) return 'push';
  return (value > line) === (dir === 'over') ? 'win' : 'loss';
}

// ----- Projeção -----

const erf = (x: number) => {
  // Abramowitz-Stegun 7.1.26
  const s = Math.sign(x), a = Math.abs(x), t = 1 / (1 + 0.3275911 * a);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
  return s * y;
};
const cdf = (x: number, mean: number, sd: number) => 0.5 * (1 + erf((x - mean) / (sd * Math.SQRT2)));
const mean = (xs: number[]) => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export type FormTile = { label: string; games: number; avg: number | null; min: number | null; hits: number; rate: number | null };
export type Verdict = 'valor' | 'equilibrado' | 'cara' | 'fora' | 'sem_dados';
export type Projection = {
  projection: number | null;
  chance: number | null; // chance de ganhar a aposta (0-1)
  push: number;
  implied: number | null; // o que a odd pede
  ev: number | null;
  verdict: Verdict;
  sample: number;
  hits: number;
  adjustments: string[];
  summary: string;
  tiles: FormTile[];
};

const RISKY = /day|questionable|doubtful|d[uú]vida|quest/i;
export const statusText = (s: InjuryStatus) => {
  if (!s?.status) return 'Disponível';
  const t = s.status.toLowerCase();
  if (t.includes('out')) return 'Fora';
  if (t.includes('day')) return 'Dia a dia';
  if (t.includes('doubt')) return 'Duvidoso';
  if (t.includes('question')) return 'Questionável';
  if (t.includes('probable')) return 'Provável';
  return s.status;
};
export const statusTone = (s: InjuryStatus): 'ok' | 'risk' | 'out' =>
  !s?.status ? 'ok' : /out/i.test(s.status) ? 'out' : RISKY.test(s.status) ? 'risk' : 'ok';

function tile(label: string, games: GameLine[], market: PropMarket, dir: PropDir, line: number): FormTile {
  const vals = games.map(g => statValue(g, market)).filter((v): v is number => v !== null);
  const mins = games.map(g => g.min).filter((v): v is number => typeof v === 'number');
  const hits = vals.filter(v => propOutcome(v, dir, line) === 'win').length;
  return { label, games: vals.length, avg: vals.length ? mean(vals) : null, min: mins.length ? mean(mins) : null, hits, rate: vals.length ? hits / vals.length : null };
}

/**
 * Leitura de um prop. Forma recente manda (jogos novos pesam mais), casa/fora entra de leve,
 * a temporada é âncora. A chance mistura um modelo normal com o acerto contra a linha.
 * Não é garantia de nada: é só uma forma organizada de olhar os números.
 */
export function projectProp(input: {
  games: GameLine[]; // mais novo primeiro, só jogos em que entrou
  market: PropMarket; dir: PropDir; line: number; odds?: number | null;
  home?: boolean | null; status?: InjuryStatus;
}): Projection {
  const { market, dir, line } = input;
  const odds = input.odds && input.odds > 1 ? input.odds : null;
  const implied = odds ? 1 / odds : null;
  const played = input.games.filter(g => (g.min ?? 1) > 0 && statValue(g, market) !== null);
  const current = played.filter(g => g.season !== 'previous');
  const tiles = [
    tile('Temporada', current, market, dir, line),
    tile('Últimos 5', played.slice(0, 5), market, dir, line),
    tile('Últimos 10', played.slice(0, 10), market, dir, line),
  ];
  const tone = statusTone(input.status ?? null);
  const base = { push: 0, implied, tiles, hits: 0, sample: 0 };
  if (tone === 'out') return { ...base, projection: null, chance: null, ev: null, verdict: 'fora', adjustments: ['status: fora do jogo'], summary: 'O jogador está fora do jogo na última atualização.' };
  const recent = played.slice(0, 20);
  if (!recent.length || !Number.isFinite(line) || line < 0) return { ...base, projection: null, chance: null, ev: null, verdict: 'sem_dados', adjustments: [], summary: 'Sem jogos suficientes para projetar.' };
  const vals = recent.map(g => statValue(g, market)!);
  const w = recent.map((g, i) => Math.pow(0.88, i) * (g.season === 'previous' ? 0.5 : 1));
  const wSum = w.reduce((a, b) => a + b, 0);
  const wMean = vals.reduce((a, v, i) => a + v * w[i], 0) / wSum;
  const seasonVals = current.map(g => statValue(g, market)!);
  let proj = seasonVals.length >= 5 ? 0.8 * wMean + 0.2 * mean(seasonVals) : wMean;
  const adjustments: string[] = [];
  if (typeof input.home === 'boolean') {
    const side = recent.filter(g => g.home === input.home), other = recent.filter(g => g.home !== input.home);
    if (side.length >= 3 && other.length >= 3) {
      const all = mean(vals), sideMean = mean(side.map(g => statValue(g, market)!));
      if (all > 0) {
        const f = clamp(1 + 0.5 * (sideMean / all - 1), 0.9, 1.1);
        if (Math.abs(f - 1) >= 0.02) adjustments.push(`${input.home ? 'em casa' : 'fora de casa'} ${f > 1 ? 'rende mais' : 'rende menos'}`);
        proj *= f;
      }
    }
  }
  const variance = vals.reduce((a, v, i) => a + w[i] * (v - wMean) ** 2, 0) / wSum;
  const sd = Math.max(Math.sqrt(variance), 0.9 * Math.sqrt(Math.max(proj, 1)), 0.6);
  const t = Math.floor(line) + 0.5;
  const integer = Number.isInteger(line);
  const pOverModel = 1 - cdf(t, proj, sd);
  const pPush = integer ? cdf(line + 0.5, proj, sd) - cdf(line - 0.5, proj, sd) : 0;
  const hitsOver = vals.reduce((a, v, i) => a + (v > line ? w[i] : 0), 0);
  const k = 3;
  const pOverHit = (hitsOver + k * pOverModel) / (wSum + k);
  const pOver = 0.5 * pOverModel + 0.5 * pOverHit;
  let chance = dir === 'over' ? pOver : 1 - pOver - pPush;
  const hits = vals.filter(v => propOutcome(v, dir, line) === 'win').length;
  const anchor = implied ?? 0.5;
  if (tone === 'risk') { chance = chance + 0.25 * (anchor - chance); adjustments.push(`status: ${statusText(input.status ?? null).toLowerCase()}`); }
  if (recent.length < 8) { chance = chance + 0.2 * (anchor - chance); adjustments.push(`amostra curta (${recent.length} jogos)`); }
  if (recent.some(g => g.season === 'previous')) adjustments.push('inclui fim da temporada passada');
  const clamped = clamp(chance, 0.05, 0.95);
  if (clamped !== chance) adjustments.push('sem veredito extremo');
  chance = clamped;
  const lose = Math.max(0, 1 - chance - pPush);
  const ev = odds ? chance * (odds - 1) - lose : null;
  const verdict: Verdict = ev === null ? 'equilibrado' : ev >= 0.08 ? 'valor' : ev >= -0.03 ? 'equilibrado' : 'cara';
  const f1 = (n: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(n);
  const word = PROP_MARKETS[market].many;
  const summary = `Projeção de ~${f1(proj)} ${word} para ${dir === 'over' ? 'mais' : 'menos'} de ${f1(line)}; bateu em ${hits}/${recent.length} dos jogos recentes analisados.`;
  return { projection: proj, chance, push: pPush, implied, ev, verdict, sample: recent.length, hits, adjustments, summary, tiles };
}

// ----- Ao vivo -----

export type BoxPlayer = StatLine & { dnp?: boolean };
export type BoxScore = {
  eventId: string;
  state: 'pre' | 'in' | 'post';
  completed: boolean;
  postponed?: boolean;
  detail: string;
  period: number;
  clock: string;
  home: { abbr: string; score: number | null };
  away: { abbr: string; score: number | null };
  players: Record<string, BoxPlayer>;
};

/** Quanto do jogo já passou (0-1; prorrogação passa de 1). */
export function gameElapsed(box: Pick<BoxScore, 'state' | 'period' | 'clock'>): number {
  if (box.state === 'pre') return 0;
  if (box.state === 'post') return 1;
  const [m, s] = box.clock.split(':').map(Number);
  const left = (Number.isFinite(m) ? m : 0) + (Number.isFinite(s) ? s : 0) / 60;
  const p = Math.max(1, box.period);
  if (p <= 4) return ((p - 1) * 12 + (12 - Math.min(12, left))) / 48;
  return 1 + ((p - 5) * 5 + (5 - Math.min(5, left))) / 48;
}

export type PropProgress = {
  current: number | null;
  target: number; // para "mais de": o número que bate; para "menos de": o máximo que pode fazer
  headline: string; // "0/3 assistências"
  hint: string; // "Faltam 3 para bater a linha"
  ratio: number; // 0-1 da barra
  state: 'waiting' | 'live' | 'won' | 'lost' | 'push' | 'dnp';
  pace: number | null; // ritmo projetado para o fim
};

export function propProgress(p: Pick<PlayerProp, 'athleteId' | 'market' | 'dir' | 'line'>, box: BoxScore | null): PropProgress {
  const word = PROP_MARKETS[p.market].many;
  const over = p.dir === 'over';
  const target = over ? Math.floor(p.line) + 1 : Math.ceil(p.line) - 1;
  const player = box?.players[p.athleteId];
  const current = player ? statValue(player, p.market) : null;
  const shown = current ?? 0;
  const headline = over ? `${shown}/${target} ${word}` : `${shown} de no máximo ${Math.max(0, target)} ${word}`;
  if (!box || box.state === 'pre') {
    return { current: null, target, headline, hint: over ? `${target === 1 ? 'Falta' : 'Faltam'} ${target} para bater a linha` : `Pode fazer até ${Math.max(0, target)}`, ratio: 0, state: 'waiting', pace: null };
  }
  if (box.state === 'post' && (!player || player.dnp || (player.min ?? 0) <= 0)) return { current: null, target, headline, hint: 'Não entrou em quadra: aposta devolvida', ratio: 0, state: 'dnp', pace: null };
  if (box.state === 'in' && (!player || player.dnp || (player.min ?? 0) <= 0)) {
    const late = box.period >= 2;
    return { current: player?.dnp || !player ? null : 0, target, headline, hint: late ? 'Ainda não entrou em quadra. Se não jogar, a casa devolve' : 'Ainda não entrou em quadra', ratio: 0, state: 'dnp', pace: null };
  }
  const elapsed = gameElapsed(box);
  const pace = current !== null && elapsed > 0.1 && box.state === 'in' ? current / Math.min(1, elapsed) : null;
  if (box.state === 'post' && current !== null) {
    const o = propOutcome(current, p.dir, p.line);
    return { current, target, headline, hint: o === 'win' ? 'Bateu a linha' : o === 'push' ? 'Ficou na linha: devolvida' : 'Não bateu a linha', ratio: over ? Math.min(1, current / Math.max(1, target)) : 1, state: o === 'win' ? 'won' : o === 'push' ? 'push' : 'lost', pace: null };
  }
  if (over) {
    const left = Math.max(0, target - shown);
    return { current, target, headline, hint: left ? `${left === 1 ? 'Falta' : 'Faltam'} ${left} para bater a linha` : 'Já bateu a linha', ratio: Math.min(1, shown / Math.max(1, target)), state: 'live', pace };
  }
  const spare = target - shown;
  return { current, target, headline, hint: spare >= 0 ? (spare ? `${spare === 1 ? 'Sobra' : 'Sobram'} ${spare} até estourar` : 'No limite: mais um estoura') : 'Estourou a linha', ratio: Math.min(1, shown / Math.max(1, target + 1)), state: 'live', pace };
}

/** O jogador ainda não pisou em quadra neste box score (fora da súmula, DNP ou 0 minuto). */
export function notPlayed(box: Pick<BoxScore, 'players'>, athleteId: string) {
  const pl = box.players[athleteId];
  return !pl || !!pl.dnp || (pl.min ?? 0) <= 0;
}

/** Intervalo entre quartos, intervalo do meio ou fim do tempo: bom momento para confirmar a linha. */
export function atBreak(box: Pick<BoxScore, 'state' | 'clock' | 'detail'>) {
  if (box.state !== 'in') return false;
  return /^0(?::00|\.0|:00\.0)?$/.test(box.clock.trim()) || /end of|halftime|half time|intervalo|fim do/i.test(box.detail);
}

/** Linha já decidida com o jogo rolando: "mais de" que já bateu, ou "menos de" que já estourou. */
export function lineDecided(p: Pick<PlayerProp, 'athleteId' | 'market' | 'dir' | 'line'>, box: BoxScore): 'win' | 'loss' | null {
  if (box.state !== 'in' || notPlayed(box, p.athleteId)) return null;
  const v = statValue(box.players[p.athleteId], p.market);
  if (v === null) return null;
  if (p.dir === 'over' && v > p.line) return 'win';
  if (p.dir === 'under' && v > p.line) return 'loss';
  return null;
}

/** Depois de ver a linha batida, espera este tempo e confere de novo antes de fechar. */
export const RECHECK_AFTER = 3 * 60_000;

/**
 * Conferência pelo box score. Fecha no fim do jogo, ou antes quando a linha já está decidida
 * (a estatística não diminui): no intervalo de um quarto ou quando a mesma leitura se repete
 * depois de RECHECK_AFTER desde a primeira vez (hitAt). null enquanto não dá para fechar.
 */
export function settleProp(p: Pick<PlayerProp, 'athleteId' | 'market' | 'dir' | 'line'>, box: BoxScore, now: Date, hitAt?: string | null): PropResult | null {
  const at = now.toISOString();
  if (box.postponed) return { state: 'manual', value: null, outcome: null, note: 'Jogo adiado ou cancelado: confira a regra da casa.', settledAt: at };
  if (box.state === 'in') {
    const decided = lineDecided(p, box);
    const waited = hitAt ? now.getTime() - new Date(hitAt).getTime() >= RECHECK_AFTER : false;
    if (!decided || !(atBreak(box) || waited)) return null;
    const value = statValue(box.players[p.athleteId], p.market)!;
    const when = box.period > 4 ? 'na prorrogação' : `no ${box.period}º quarto`;
    return { state: 'settled', value, outcome: decided, note: decided === 'win' ? `Linha batida ${when}.` : `Linha estourada ${when}.`, settledAt: at };
  }
  if (box.state !== 'post' || !box.completed) return null;
  if (!Object.keys(box.players).length) return { state: 'manual', value: null, outcome: null, note: 'A ESPN não trouxe o box score deste jogo.', settledAt: at };
  if (notPlayed(box, p.athleteId)) {
    // Regra das casas (Bet365, Betano e outras): jogador que não entra em quadra, aposta devolvida.
    return { state: 'settled', value: null, outcome: 'push', note: 'Não entrou em quadra: aposta devolvida.', settledAt: at };
  }
  const value = statValue(box.players[p.athleteId], p.market);
  if (value === null) return { state: 'manual', value: null, outcome: null, note: 'A ESPN não trouxe esta estatística no box score.', settledAt: at };
  return { state: 'settled', value, outcome: propOutcome(value, p.dir, p.line), settledAt: at };
}
