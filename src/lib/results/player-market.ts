// Apostas de jogador no futebol: "Vini Jr (RMA) mais 0,5 chutes ao gol", "Haaland para marcar",
// "Saka receber cartão", "Bruno Fernandes mais de 1,5 finalizações". Lê o texto, acha o jogador
// na escalação da ESPN e conta a estatística dele. Cálculo puro: a busca fica no servidor.
import { nameTokens, plain, splitEvent } from './market';

export type SoccerStat = 'goals' | 'shots' | 'shotsOnTarget' | 'assists' | 'goalOrAssist' | 'cards' | 'fouls' | 'foulsSuffered' | 'offsides' | 'saves';
export type PlayerMarket = {
  kind: 'player'; player: string; initial: string | null; teamHint: string | null;
  stat: SoccerStat; dir: 'over' | 'under'; line: number; period: 'ft';
};

export const SOCCER_STAT_LABEL: Record<SoccerStat, { one: string; many: string }> = {
  goals: { one: 'gol', many: 'gols' }, shots: { one: 'finalização', many: 'finalizações' },
  shotsOnTarget: { one: 'chute no gol', many: 'chutes no gol' }, assists: { one: 'assistência', many: 'assistências' },
  goalOrAssist: { one: 'gol ou assistência', many: 'gols + assistências' }, cards: { one: 'cartão', many: 'cartões' },
  fouls: { one: 'falta', many: 'faltas' }, foulsSuffered: { one: 'falta sofrida', many: 'faltas sofridas' },
  offsides: { one: 'impedimento', many: 'impedimentos' }, saves: { one: 'defesa', many: 'defesas' },
};

/** Linha do jogador na escalação da ESPN. */
export type PlayerLine = {
  name: string; short?: string | null; team: 'home' | 'away'; played: boolean;
  /** Começou jogando. */
  starter?: boolean;
  /** Foto do jogador na ESPN, quando tem. */
  photo?: string | null;
  stats: Partial<Record<'goals' | 'shots' | 'shotsOnTarget' | 'assists' | 'yellow' | 'red' | 'fouls' | 'foulsSuffered' | 'offsides' | 'saves', number>>;
};
export type Lineups = { home: PlayerLine[]; away: PlayerLine[]; teams?: { home: string[]; away: string[] };
  /** Lances do jogo em ordem (escanteios e gols), para corrida de escanteios, quem marcou primeiro e escanteios por tempo. */
  timeline?: Timeline | null };

/** Um lance: lado, tempo (1, 2; 3 e 4 = prorrogação) e a ordem dentro do jogo. */
export type TimelineEvent<S extends string = 'home' | 'away'> = { team: S; period: number; seq: number };
export type TimelineGoal<S extends string = 'home' | 'away'> = TimelineEvent<S> & { scorer: string | null; own: boolean };
export type Timeline<S extends string = 'home' | 'away'> = {
  corners: TimelineEvent<S>[]; goals: TimelineGoal<S>[];
  /** Escanteios no box score. Quando bate com a contagem dos lances, a ordem dos escanteios é confiável. */
  cornerTotals: Record<S, number> | null;
};

/** Lances do summary da ESPN: escanteios dos comentários e gols dos lances-chave. Sem disputa de pênaltis. */
export function fromEspnTimeline(body: any): Timeline | null {
  const comps = body?.header?.competitions?.[0]?.competitors;
  const sides = new Map<string, 'home' | 'away'>();
  for (const c of Array.isArray(comps) ? comps : []) {
    const side = c?.homeAway === 'home' ? 'home' : c?.homeAway === 'away' ? 'away' : null;
    if (!side) continue;
    for (const k of [c?.team?.id, c?.id, c?.team?.displayName]) if (k != null) sides.set(String(k), side);
  }
  const sideOf = (team: any) => {
    for (const k of [team?.id, team?.displayName]) if (k != null && sides.has(String(k))) return sides.get(String(k))!;
    return null;
  };
  if (!sides.size) return null;
  const corners: TimelineEvent[] = [];
  const comm = Array.isArray(body?.commentary) ? body.commentary : [];
  comm.forEach((c: any, i: number) => {
    const play = c?.play;
    if (!play || !/corner/i.test(String(play?.type?.text ?? ''))) return;
    const team = sideOf(play.team), period = num(play?.period?.number);
    if (!team || !period) return;
    corners.push({ team, period, seq: (c?.sequence != null ? num(c.sequence) : null) ?? i });
  });
  corners.sort((a, b) => a.seq - b.seq);
  const goals: TimelineGoal[] = [];
  const keys = Array.isArray(body?.keyEvents) ? body.keyEvents : [];
  keys.forEach((e: any, i: number) => {
    if (e?.scoringPlay !== true || e?.shootout === true) return;
    const team = sideOf(e.team), period = num(e?.period?.number);
    if (!team || !period || period > 4) return;
    const first = Array.isArray(e?.participants) ? e.participants[0]?.athlete?.displayName : null;
    goals.push({ team, period, seq: i, scorer: typeof first === 'string' ? first : null, own: /own goal/i.test(String(e?.type?.text ?? '')) });
  });
  let cornerTotals: Record<'home' | 'away', number> | null = null;
  for (const t of Array.isArray(body?.boxscore?.teams) ? body.boxscore.teams : []) {
    const side = t?.homeAway === 'home' || t?.homeAway === 'away' ? t.homeAway as 'home' | 'away' : sideOf(t?.team);
    const st = Array.isArray(t?.statistics) ? t.statistics.find((x: any) => x?.name === 'wonCorners') : null;
    const v = st ? num(st.value ?? st.displayValue) : null;
    if (!side || v === null) continue;
    cornerTotals = { ...(cornerTotals ?? { home: NaN, away: NaN }), [side]: v };
  }
  if (cornerTotals && !(Number.isFinite(cornerTotals.home) && Number.isFinite(cornerTotals.away))) cornerTotals = null;
  return { corners, goals, cornerTotals };
}

/** A ordem dos escanteios só vale quando a contagem dos lances bate com o box score. */
export function cornersComplete<S extends string>(t: Timeline<S>, sides: [S, S]) {
  if (!t.cornerTotals) return false;
  return sides.every(s => t.corners.filter(c => c.team === s).length === t.cornerTotals![s]);
}

/** Mercados de jogador que precisam da ordem dos gols ou de algo que a fonte não traz. */
export const PLAYER_UNSUPPORTED = /primeiro a marcar|primeiro gol|first (goal ?)?scorer|ultimo a marcar|ultimo gol|last (goal ?)?scorer|hat.?trick|de cabeca|header|fora da area|outside the box|de falta|penalti|penalty|1o tempo|2o tempo|primeiro tempo|segundo tempo|\b[12]t\b|1st half|2nd half|\bht\b|intervalo/;

/** Palavras de mercado de time ou do jogo: se aparecem, não é aposta de jogador. */
const TEAM_MARKET = /pontos? de cart|booking points|corrida|race to|ambas|ambos marcam|btts|both teams|handicap|\bah\b|empate|\bdraw\b|vitoria|vence|resultado|dupla chance|double chance|placar|escanteio|\bcantos?\b|corner|\b1x2\b|\bdnb\b|anula|\bml\b|moneyline|to win|ganhar a partida/;

const STATS: [SoccerStat, RegExp][] = [
  ['goalOrAssist', /gol ou assistencia|marcar ou (dar )?assist|goal or assist|participac(ao|oes) (em|de) gol|\bg ?\+ ?a\b/],
  ['shotsOnTarget', /(chutes?|finalizac(ao|oes)|remates?|tentativas?) (certos?|no gol|ao gol|a gol|no alvo|ao alvo|em direcao ao gol|na direcao do gol)|chutes? certos|shots? on (target|goal)|\bsot\b/],
  ['foulsSuffered', /faltas? sofridas?|sofrer (uma )?falta|fouls? (suffered|won|drawn)|be fouled|ser faltado/],
  ['assists', /assistenc|\bassist/],
  ['shots', /chutes?|finalizac|remates?|\bshots?\b|tentativas de gol/],
  ['cards', /cart(ao|oes)|amarelo|\bcards?\b|booked|booking|advertido|receber (um )?cart/],
  ['fouls', /faltas?( cometidas?)?|\bfouls?\b|cometer (uma )?falta/],
  ['offsides', /impediment|offsides?/],
  ['saves', /defesas?|\bsaves?\b/],
  ['goals', /\bgols?\b|\bmarcar\b|\bmarca\b|\bmarcador\b|goleador|artilheiro|anytime|\bscorer\b|\bto score\b|balancar a rede|\bgoal\b/],
];

const NUM = '(\\d+(?:\\.\\d+)?)';
function sideOf(t: string): { dir: 'over' | 'under'; line: number } | null {
  let m = new RegExp(`(?:mais de|mais|acima de|acima|over|\\bo(?=\\s*\\d+\\.\\d)|maior que|\\+ de)\\s*[:\\-]?\\s*${NUM}`).exec(t);
  if (m) return { dir: 'over', line: Number(m[1]) };
  m = new RegExp(`(?:menos de|menos|abaixo de|abaixo|under|\\bu(?=\\s*\\d+\\.\\d)|menor que)\\s*[:\\-]?\\s*${NUM}`).exec(t);
  if (m) return { dir: 'under', line: Number(m[1]) };
  m = new RegExp(`(?:^|\\s)${NUM}\\s*\\+(?!\\s*\\d)`).exec(t) ?? new RegExp(`\\b(?:pelo menos|no minimo|at least)\\s*${NUM}`).exec(t) ?? new RegExp(`${NUM}\\s*(?:ou mais|or more)\\b`).exec(t);
  if (m && Number.isInteger(Number(m[1]))) return { dir: 'over', line: Number(m[1]) - 0.5 };
  m = new RegExp(`(?:^|\\s)\\+\\s*${NUM}(?:\\s|$)`).exec(t);
  if (m) return { dir: 'over', line: Number(m[1]) };
  return null;
}

/** Sem número: "para marcar", "receber cartão", "dar assistência" = pelo menos 1. */
const AT_LEAST_ONE = /qualquer momento|gol ou assist|goal or assist|anytime|\bpara marcar\b|\bmarcar\b|\bmarca\b|\bto score\b|goleador|marcador|receber|levar|tomar|dar (uma )?assist|\bsim\b|\byes\b|participac/;
const NEGATIVE = /\bnao\b|\bnot\b|\bno\b(?! (gol|alvo))|sem marcar/;

const NOISE = new Set(['mais', 'menos', 'de', 'do', 'da', 'dos', 'das', 'acima', 'abaixo', 'over', 'under', 'o', 'u', 'e', 'and', 'ou', 'or', 'a', 'as', 'os',
  'total', 'totais', 'jogador', 'jogadores', 'player', 'players', 'prop', 'props', 'linha', 'pelo', 'minimo', 'no', 'na', 'ao', 'em', 'at', 'least', 'maior', 'menor', 'que', 'more',
  'mercado', 'aposta', 'simples', 'single', 'live', 'vivo', 'pre', 'jogo', 'partida', 'match', 'game', 'ft', 'tempo', 'regulamentar', 'regular', 'time', '90', 'min', 'minutos',
  'gol', 'gols', 'goal', 'goals', 'marcar', 'marca', 'marcador', 'marcadores', 'goleador', 'artilheiro', 'anytime', 'scorer', 'scorers', 'to', 'score', 'qualquer', 'momento', 'para', 'balancar', 'rede',
  'chute', 'chutes', 'finalizacao', 'finalizacoes', 'remate', 'remates', 'shot', 'shots', 'tentativa', 'tentativas', 'certo', 'certos', 'alvo', 'target', 'on', 'direcao', 'sot',
  'assistencia', 'assistencias', 'assist', 'assists', 'dar', 'uma', 'um', 'participacao', 'participacoes', 'g', 'cartao', 'cartoes', 'amarelo', 'amarelos', 'card', 'cards', 'booked', 'booking', 'advertido', 'receber', 'levar', 'tomar',
  'falta', 'faltas', 'cometida', 'cometidas', 'cometer', 'sofrida', 'sofridas', 'sofrer', 'foul', 'fouls', 'suffered', 'won', 'drawn', 'be', 'fouled', 'ser', 'faltado',
  'impedimento', 'impedimentos', 'offside', 'offsides', 'defesa', 'defesas', 'save', 'saves', 'goleiro', 'sim', 'yes', 'incluindo', 'prorrogacao', 'com', 'the', 'of', 'in', 'por', 'cada', 'equipe', 'gk',
  'futebol', 'soccer', 'football', 'asiatico', 'asiaticos', 'asiatica', 'asiaticas', 'asian', 'linhas', 'tempo', 'normal', 'vencedor', 'ate', 'fim', 'stat', 'estatistica', 'estatisticas', 'especial', 'especiais', 'combo']);

/** Por que o texto não virou aposta de jogador (só um código, para o diagnóstico; nada do texto). */
export function playerMarketMiss(raw: string, event: string): string {
  const t = plain(raw).replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return 'vazio';
  if (TEAM_MARKET.test(t)) return 'palavra_de_time';
  if (PLAYER_UNSUPPORTED.test(t)) return 'nao_suportado';
  if (/\blay\b|\bcontra\b/.test(t)) return 'lay';
  if (!STATS.some(([, re]) => re.test(t))) return 'sem_estatistica';
  if (!sideOf(t) && !(AT_LEAST_ONE.test(t) && !NEGATIVE.test(t))) return 'sem_linha';
  return parsePlayerMarket(raw, event) ? 'ok' : 'nome_jogador:' + (t.split(' ').length) + 'palavras';
}

/**
 * Lê uma aposta de jogador do futebol. null quando não é (ou não dá para ter certeza).
 * Só vale nos 90 minutos e no jogo todo.
 */
export function parsePlayerMarket(raw: string, event: string): PlayerMarket | null {
  if (!raw) return null;
  const teams = splitEvent(event);
  const paren = [...raw.matchAll(/\(([^)]*)\)/g)].map(x => x[1].trim()).filter(x => x && !/prorroga|overtime|\bot\b|incl|90|tempo|regulamentar|regular|normal/i.test(x));
  let t = plain(raw).replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t || TEAM_MARKET.test(t) || PLAYER_UNSUPPORTED.test(t) || /\blay\b|\bcontra\b/.test(t)) return null;
  const stat = STATS.find(([, re]) => re.test(t))?.[0];
  if (!stat) return null;
  let side = sideOf(t);
  if (!side && AT_LEAST_ONE.test(t) && !NEGATIVE.test(t)) side = { dir: 'over', line: 0.5 };
  if (!side || !(side.line >= 0) || side.line > 30 || (side.line * 2) % 1 !== 0) return null;
  t = t.replace(/\b\d+(?:\.\d+)?\b/g, ' ');
  const words = t.replace(/[^a-z0-9.'\- ]/g, ' ').split(/\s+/).map(w => w.replace(/^[.'-]+|[.'-]+$/g, '')).filter(Boolean);
  const teamWords = teams ? [...nameTokens(teams[0]), ...nameTokens(teams[1])] : [];
  const isTeam = (w: string) => teamWords.some(x => x === w || (x.length >= 4 && w.length >= 4 && (x.startsWith(w) || w.startsWith(x))));
  // O nome do time do evento sai ("Real Madrid - Vini Jr"); o que sobra é o jogador.
  let named = words.filter(w => !NOISE.has(w) && /[a-z]/.test(w) && !isTeam(w));
  let teamHint: string | null = paren[0] ?? null;
  // "Marcador - A qualquer momento (Lewandowski)": o jogador veio entre parênteses.
  if (!named.length && paren.length === 1) {
    const inner = plain(paren[0]).replace(/[^a-z0-9.'\- ]/g, ' ').split(/\s+/).filter(w => w && !NOISE.has(w) && /[a-z]/.test(w));
    if (inner.length && !inner.every(isTeam)) { named = inner.filter(w => !isTeam(w)); teamHint = null; }
  }
  const initial = named.length > 1 && named[0].length === 1 ? named[0] : null;
  const name = named.filter(w => w.length > 1);
  if (!name.length || name.join('').length < 3 || name.length > 4) return null;
  return { kind: 'player', player: name.join(' '), initial, teamHint, stat, dir: side.dir, line: side.line, period: 'ft' };
}

// ---- Achar o jogador na escalação ----

const ALIAS: Record<string, string> = { jr: 'junior', jnr: 'junior', vini: 'vinicius' };
const toks = (s: string) => plain(s).replace(/[^a-z0-9 ]/g, ' ').split(' ').filter(w => w.length > 1).map(w => ALIAS[w] ?? w);
const tokHit = (a: string, b: string) => a === b || (a.length >= 3 && b.length >= 3 && (a.startsWith(b) || b.startsWith(a)));

/** Quanto o nome da aposta bate com o jogador (0..1). O sobrenome tem que bater. */
export function playerScore(m: Pick<PlayerMarket, 'player' | 'initial'>, p: Pick<PlayerLine, 'name' | 'short'>) {
  const want = toks(m.player);
  if (!want.length) return 0;
  let best = 0;
  for (const cand of [p.name, p.short ?? '']) {
    const have = toks(cand);
    if (!have.length) continue;
    const hits = want.filter(w => have.some(h => tokHit(w, h))).length;
    const last = have.some(h => tokHit(want[want.length - 1], h));
    // Um nome só ("Haaland", "Vinicius") vale se for o sobrenome ou o primeiro nome do jogador.
    let s = hits / want.length;
    if (!last) s *= 0.5;
    if (m.initial && !have[0]?.startsWith(m.initial)) s *= 0.5;
    best = Math.max(best, s);
  }
  return best;
}

export type FoundPlayer = { player: PlayerLine } | { error: string };

/** Acha o jogador nos dois times. teamHint ("RMA", "Real Madrid") escolhe o lado quando bate. */
export function findPlayer(m: PlayerMarket, lineups: Lineups): FoundPlayer {
  const all = [...lineups.home, ...lineups.away];
  if (!all.length) return { error: 'A ESPN ainda não trouxe as escalações deste jogo.' };
  const hint = m.teamHint ? plain(m.teamHint) : null;
  const sideHint = hint && lineups.teams ? (['home', 'away'] as const).find(s => lineups.teams![s].some(n => {
    const x = plain(n);
    return x === hint || (hint.length >= 4 && (x.includes(hint) || hint.includes(x)));
  })) : undefined;
  const scored = all.map(p => ({ p, s: playerScore(m, p) + (sideHint && p.team === sideHint ? 0.05 : 0) }))
    .filter(x => x.s >= 0.75).sort((a, b) => b.s - a.s);
  if (!scored.length) return { error: `Não achei "${m.player}" na escalação da ESPN.` };
  if (scored[1] && scored[0].s - scored[1].s < 0.1) return { error: `Dois jogadores parecem "${m.player}" na escalação.` };
  return { player: scored[0].p };
}

/** Valor da estatística do jogador (null se a fonte não trouxe). */
export function playerStat(p: PlayerLine, stat: SoccerStat): number | null {
  const s = p.stats;
  const v = (k: keyof PlayerLine['stats']) => typeof s[k] === 'number' ? s[k]! : null;
  switch (stat) {
    case 'goalOrAssist': { const g = v('goals'), a = v('assists'); return g === null || a === null ? null : g + a; }
    case 'cards': { const y = v('yellow'), r = v('red'); return y === null && r === null ? null : (y ?? 0) + (r ?? 0); }
    default: return v(stat);
  }
}

export type PlayerOutcome = { ok: true; value: number; outcome: 'win' | 'loss' | 'push'; note?: string } | { ok: false; reason: string };

/** Resultado da aposta de jogador no jogo encerrado. Não entrou em campo = devolvida. */
export function settlePlayer(m: PlayerMarket, lineups: Lineups | null | undefined, extraTime: boolean): PlayerOutcome {
  if (!lineups) return { ok: false, reason: 'A ESPN não trouxe as estatísticas dos jogadores deste jogo.' };
  const found = findPlayer(m, lineups);
  if ('error' in found) return { ok: false, reason: found.error };
  const p = found.player;
  if (!p.played) return { ok: true, value: 0, outcome: 'push', note: `${p.name} não entrou em campo: aposta devolvida.` };
  if (extraTime) return { ok: false, reason: 'Teve prorrogação, e a ESPN soma os números dela no jogador.' };
  const value = playerStat(p, m.stat);
  if (value === null) return { ok: false, reason: `A ESPN não trouxe ${SOCCER_STAT_LABEL[m.stat].many} de ${p.name}.` };
  if (m.stat === 'cards' && (p.stats.red ?? 0) > 0 && m.line >= 1) return { ok: false, reason: `${p.name} foi expulso: confira como a casa conta os cartões.` };
  const outcome = value === m.line ? 'push' : (value > m.line) === (m.dir === 'over') ? 'win' : 'loss';
  return { ok: true, value, outcome };
}

// ---- Escalação da ESPN (summary?event=) ----

const num = (v: unknown) => { const n = typeof v === 'number' ? v : Number(v); return Number.isFinite(n) ? n : null; };

/** rosters[] do summary de futebol da ESPN. null quando ainda não tem escalação. */
export function fromEspnRosters(body: any): Lineups | null {
  const rosters = Array.isArray(body?.rosters) ? body.rosters : [];
  const out: Lineups = { home: [], away: [], teams: { home: [], away: [] } };
  for (const r of rosters) {
    const side = r?.homeAway === 'away' ? 'away' : r?.homeAway === 'home' ? 'home' : null;
    if (!side) continue;
    out.teams![side] = [r?.team?.displayName, r?.team?.shortDisplayName, r?.team?.abbreviation, r?.team?.name].filter((x): x is string => typeof x === 'string' && !!x);
    for (const e of Array.isArray(r?.roster) ? r.roster : []) {
      const a = e?.athlete;
      if (!a?.displayName) continue;
      const stat = (name: string) => {
        const s = Array.isArray(e?.stats) ? e.stats.find((x: any) => x?.name === name) : null;
        return s ? num(s.value) : null;
      };
      const sub = (v: any) => v === true || v?.didSub === true;
      const appeared = stat('appearances');
      const played = Boolean(e?.starter) || sub(e?.subbedIn) || (appeared !== null && appeared > 0);
      const stats: PlayerLine['stats'] = {};
      const put = (k: keyof PlayerLine['stats'], name: string) => { const v = stat(name); if (v !== null) stats[k] = v; };
      put('goals', 'totalGoals'); put('shots', 'totalShots'); put('shotsOnTarget', 'shotsOnTarget'); put('assists', 'goalAssists');
      put('yellow', 'yellowCards'); put('red', 'redCards'); put('fouls', 'foulsCommitted'); put('foulsSuffered', 'foulsSuffered');
      put('offsides', 'offsides'); put('saves', 'saves');
      const photo = typeof a.headshot?.href === 'string' ? a.headshot.href : typeof a.headshot === 'string' ? a.headshot : null;
      out[side].push({ name: a.displayName, short: a.shortName ?? null, team: side, played, stats, ...(e?.starter === true ? { starter: true } : {}), ...(photo ? { photo } : {}) });
    }
  }
  return out.home.length || out.away.length ? out : null;
}

/** Texto curto do mercado para mostrar: "Vini Jr · mais de 0,5 chutes no gol". */
export function playerMarketText(m: PlayerMarket) {
  const n = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(m.line);
  return `${m.player} · ${m.dir === 'over' ? 'mais de' : 'menos de'} ${n} ${SOCCER_STAT_LABEL[m.stat].many}`;
}
