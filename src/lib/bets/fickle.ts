// Selo "não dá nem água": jogador ou time que o Joel pega sempre e que entrega pouco.
// Cálculo puro sobre o histórico de apostas simples (sem rede), usado na Operação.

import { parseMarket, plain, splitEvent, type TeamRef } from '../results/market';
import type { Bet } from '../types';

/** Quantas apostas resolvidas recentes contam (as mais novas). */
export const FICKLE_RECENT = 10;
/** Mínimo de apostas resolvidas para dizer que ele pega sempre. */
export const FICKLE_MIN_PICKS = 5;
/** Marca quando os greens ficam abaixo desta fração das recentes. */
export const FICKLE_MAX_RATE = 0.5;

export type PickKind = 'player' | 'team';
export type Picked = { kind: PickKind; key: string; label: string };
export type FickleMark = Picked & { greens: number; picks: number };
export type FickleMarks = Map<string, FickleMark>;

const words = (s: string) => plain(s).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
// Sem sufixos de clube, para "Flamengo" e "CR Flamengo" contarem juntos.
const CLUB_NOISE = new Set(['fc', 'cf', 'sc', 'ec', 'ac', 'afc', 'cd', 'ca', 'club', 'clube', 'cr', 'se', 'sa', 'ud', 'rc', 'fk', 'sk', 'bk', 'ssc', 'futebol', 'football', 'calcio']);
export const teamKey = (name: string) => 'team:' + words(name).split(' ').filter(w => w && !CLUB_NOISE.has(w)).join(' ');
const ALIAS: Record<string, string> = { jr: 'junior', jnr: 'junior', vini: 'vinicius' };
export const playerKey = (name: string) => 'player:' + words(name).split(' ').filter(w => w.length > 1).map(w => ALIAS[w] ?? w).join(' ');
type BetLike = Partial<Pick<Bet, 'type' | 'event' | 'betType' | 'prop' | 'status' | 'date'>>;

const title = (s: string) => s.replace(/\s+/g, ' ').trim().replace(/(^|\s)(\p{L})/gu, (_, a, b) => a + b.toUpperCase());

function teamPick(market: { kind: string } & Record<string, unknown>): TeamRef | null {
  const one = (p: unknown) => p === 'team1' || p === 'team2' ? p : null;
  switch (market.kind) {
    case '1x2': case 'ah': case 'eh': case 'qualify': case 'statAh': case 'race': case 'goalOrder': return one(market.pick);
    case 'total': case 'stat': return one(market.team);
    case 'dc': {
      const teams = (market.picks as string[]).filter(p => p !== 'draw');
      return teams.length === 1 ? one(teams[0]) : null;
    }
    default: return null;
  }
}

/** Em quem a aposta simples foi: o jogador do prop ou o time escolhido. null quando não tem um só. */
export function pickOf(bet: BetLike): Picked | null {
  if (bet.type !== 'single') return null;
  if (bet.prop?.athleteName) return { kind: 'player', key: playerKey(bet.prop.athleteName), label: bet.prop.athleteName };
  if (!bet.betType || !bet.event) return null;
  const parsed = parseMarket(bet.betType, bet.event);
  if (!parsed || parsed.lay) return null;
  const m = parsed.market;
  if (m.kind === 'player') return m.player ? { kind: 'player', key: playerKey(m.player), label: title(m.player) } : null;
  if (m.kind === 'scorerOrder') return { kind: 'player', key: playerKey(m.player), label: title(m.player) };
  const side = teamPick(m as never);
  const teams = splitEvent(bet.event);
  if (!side || !teams) return null;
  const name = teams[side === 'team1' ? 0 : 1];
  return { kind: 'team', key: teamKey(name), label: name };
}

/** Jogadores e times que ele pega sempre e que bateram em menos da metade das últimas apostas. */
export function fickleMarks(bets: BetLike[]): FickleMarks {
  const done = bets
    .filter(b => b.status === 'won' || b.status === 'lost')
    .sort((a, b) => (b.date?.getTime?.() ?? 0) - (a.date?.getTime?.() ?? 0));
  const seen = new Map<string, { pick: Picked; greens: number; picks: number }>();
  for (const b of done) {
    const pick = pickOf(b);
    if (!pick || pick.key.endsWith(':')) continue;
    const row = seen.get(pick.key) ?? { pick, greens: 0, picks: 0 };
    if (row.picks >= FICKLE_RECENT) continue;
    row.picks++;
    if (b.status === 'won') row.greens++;
    seen.set(pick.key, row);
  }
  const out: FickleMarks = new Map();
  for (const { pick, greens, picks } of seen.values())
    if (picks >= FICKLE_MIN_PICKS && greens < picks * FICKLE_MAX_RATE) out.set(pick.key, { ...pick, greens, picks });
  return out;
}

export const fickleText = (m: FickleMark) =>
  `Inconstante: ${m.label} deu green em ${m.greens} das últimas ${m.picks} apostas`;
