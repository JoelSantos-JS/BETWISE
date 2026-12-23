// Elenco de um time para a comparação de um jogo: quem são os jogadores importantes nos últimos jogos,
// quem está fora ou em dúvida, e quanto isso pesa na conta. Cálculo puro (sem rede).

import { plain } from '../results/market';
import type { PlayerLine } from '../results/player-market';

/** Um nome na lista de desfalques da fonte. */
export type InjuryRow = { id: string | null; name: string; status: string; returnDate?: string | null };
export type Absence = { name: string; state: 'out' | 'risk'; note: string };
export type KeyPlayer = { name: string; text: string; state: 'ok' | 'out' | 'risk' };
export type Squad = {
  keys: KeyPlayer[];
  absences: Absence[];
  /** De onde vieram os desfalques: a escalação do jogo, a lista da ESPN, ou null quando não deu para saber. */
  source: 'escalacao' | 'lista' | null;
  /** Peso dos desfalques: fração do ataque e da defesa (futebol) ou pontos de margem (NBA). */
  loss: { attack: number; defense: number; points: number };
  /** Desfalques que entraram na conta (os outros quase não jogaram nos jogos analisados). */
  counted: string[];
};
/** Jogador da NBA num jogo passado. */
export type NbaLine = { id: string; name: string; min: number; pts: number; reb: number; ast: number };

const f1 = (n: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(n);
const nameKey = (s: string) => plain(s).replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();

/** Fora, em dúvida ou disponível. Quem volta até o dia do jogo conta como dúvida. */
export function injuryState(row: InjuryRow, kickoff: Date): Absence['state'] | null {
  const s = row.status.toLowerCase();
  if (/active|available|probable/.test(s) && !/inactive|unavailable/.test(s)) return null;
  if (/day|question|doubt|gtd|d[uú]vida/.test(s)) return 'risk';
  const back = row.returnDate ? Date.parse(row.returnDate.slice(0, 10) + 'T00:00:00Z') : NaN;
  if (Number.isFinite(back) && back <= kickoff.getTime()) return 'risk';
  return /out|suspend|injur|inactive|unavailable|reserve/.test(s) ? 'out' : 'risk';
}

function listAbsences(rows: InjuryRow[] | null, kickoff: Date): (Absence & { id: string | null })[] {
  const out: (Absence & { id: string | null })[] = [];
  for (const r of rows ?? []) {
    const state = injuryState(r, kickoff);
    if (state) out.push({ id: r.id, name: r.name, state, note: state === 'out' ? 'fora' : 'dúvida' });
  }
  return out;
}

/** Quanto pesa um desfalque em relação a um jogador que certamente não joga. */
const weightOf = (s: Absence['state']) => s === 'out' ? 1 : 0.5;

/**
 * Futebol. games = jogadores do time em cada jogo recente (null quando a ESPN não trouxe a escalação) e os gols do time.
 * lineup = relacionados do time para o jogo da aposta (null antes de sair a escalação).
 * O peso sai do que o jogador fez nos jogos analisados: quem já estava fora não pesa de novo.
 */
export function soccerSquad(games: { players: PlayerLine[] | null; gf: number }[], injuries: InjuryRow[] | null, lineup: PlayerLine[] | null, kickoff: Date): Squad {
  const seen = games.filter(g => g.players?.length);
  const by = new Map<string, { name: string; starts: number; played: number; goals: number; assists: number }>();
  for (const g of seen) for (const p of g.players!) {
    const k = nameKey(p.name), x = by.get(k) ?? { name: p.name, starts: 0, played: 0, goals: 0, assists: 0 };
    if (p.starter) x.starts++;
    if (p.played) x.played++;
    x.goals += p.stats.goals ?? 0;
    x.assists += p.stats.assists ?? 0;
    by.set(k, x);
  }
  const regular = (x?: { starts: number }) => !!x && seen.length >= 3 && x.starts / seen.length >= 0.6;
  const named = lineup && lineup.filter(p => p.starter).length >= 10 ? lineup : null;
  let absences: Absence[];
  if (named) {
    // Escalação publicada: ela manda. Titular de costume que não está nela é desfalque; no banco, meio desfalque.
    const inside = new Map(named.map(p => [nameKey(p.name), p]));
    absences = [...by].filter(([k, x]) => regular(x) && !inside.get(k)?.starter)
      .map(([k, x]) => inside.has(k) ? { name: x.name, state: 'risk' as const, note: 'no banco' } : { name: x.name, state: 'out' as const, note: 'fora da escalação' });
  } else absences = listAbsences(injuries, kickoff).map(({ name, state, note }) => ({ name, state, note }));

  const teamGoals = seen.reduce((a, g) => a + g.gf, 0);
  const share = (x: { goals: number; assists: number }) => teamGoals ? Math.min(1, (x.goals + 0.5 * x.assists) / (1.5 * teamGoals)) : 0;
  const loss = { attack: 0, defense: 0, points: 0 };
  const counted: string[] = [];
  for (const a of absences) {
    const x = by.get(nameKey(a.name));
    if (!x) continue;
    const w = weightOf(a.state), attack = 0.5 * share(x) * w, defense = regular(x) ? 0.03 * w : 0;
    if (attack + defense < 0.01) continue;
    loss.attack += attack; loss.defense += defense;
    counted.push(a.name);
  }
  loss.attack = Math.min(0.25, loss.attack);
  loss.defense = Math.min(0.12, loss.defense);
  const stateOf = new Map(absences.map(a => [nameKey(a.name), a.state]));
  const keys = [...by].filter(([, x]) => x.goals + x.assists > 0).sort((a, b) => (b[1].goals + 0.5 * b[1].assists) - (a[1].goals + 0.5 * a[1].assists) || b[1].starts - a[1].starts).slice(0, 3)
    .map(([k, x]): KeyPlayer => ({ name: x.name, state: stateOf.get(k) ?? 'ok',
      text: [x.goals ? `${x.goals} ${x.goals === 1 ? 'gol' : 'gols'}` : '', x.assists ? `${x.assists} ${x.assists === 1 ? 'assistência' : 'assistências'}` : ''].filter(Boolean).join(' e ') + ` em ${x.played} ${x.played === 1 ? 'jogo' : 'jogos'}` }));
  return { keys, absences, source: named ? 'escalacao' : injuries ? 'lista' : null, loss, counted };
}

/** NBA. games = jogadores do time em cada jogo recente (null quando a ESPN não trouxe o box score). */
export function nbaSquad(games: (NbaLine[] | null)[], injuries: InjuryRow[] | null, kickoff: Date): Squad {
  const seen = games.filter((g): g is NbaLine[] => !!g?.length);
  const by = new Map<string, { id: string; name: string; n: number; min: number; pts: number; reb: number; ast: number }>();
  for (const g of seen) for (const p of g) {
    if (p.min <= 0) continue;
    const x = by.get(p.id) ?? { id: p.id, name: p.name, n: 0, min: 0, pts: 0, reb: 0, ast: 0 };
    x.n++; x.min += p.min; x.pts += p.pts; x.reb += p.reb; x.ast += p.ast;
    by.set(p.id, x);
  }
  const all = [...by.values()];
  type Total = (typeof all)[number];
  const value = (x: Total) => (x.pts + 0.4 * x.reb + 0.7 * x.ast) / x.n;
  // Pontos de margem que o time perde sem ele, na proporção dos jogos analisados em que ele jogou.
  const impact = (x: Total) => 0.18 * Math.max(0, value(x) - 8) * (x.n / seen.length);
  const list = listAbsences(injuries, kickoff);
  const find = (a: { id: string | null; name: string }) => (a.id ? by.get(a.id) : undefined) ?? all.find(x => nameKey(x.name) === nameKey(a.name));
  const loss = { attack: 0, defense: 0, points: 0 };
  const counted: string[] = [];
  const stateOf = new Map<string, Absence['state']>();
  for (const a of list) {
    const x = find(a);
    if (!x) continue;
    stateOf.set(x.id, a.state);
    const pts = impact(x) * weightOf(a.state);
    if (pts < 0.2) continue;
    loss.points += pts;
    counted.push(a.name);
  }
  loss.points = Math.min(10, loss.points);
  const keys = all.filter(x => x.min / x.n >= 15 && x.n >= seen.length * 0.3).sort((a, b) => value(b) - value(a)).slice(0, 3)
    .map((x): KeyPlayer => ({ name: x.name, state: stateOf.get(x.id) ?? 'ok', text: `${f1(x.pts / x.n)} pontos por jogo` }));
  return { keys, absences: list.map(({ name, state, note }) => ({ name, state, note })), source: injuries ? 'lista' : null, loss, counted };
}
