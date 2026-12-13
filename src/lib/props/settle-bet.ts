import { settleBetProfit } from '../bet-settlement';
import { betTerms, type AutoCheck } from '../results/auto-check';
import type { Bet } from '../types';
import { PROP_MARKETS, type PlayerProp, type PropResult } from './model';

const n1 = (n: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(n);
export const propResultText = (p: Pick<PlayerProp, 'market'>, r: PropResult) =>
  r.value === null ? (r.note ?? 'Conferir à mão') : `${n1(r.value)} ${r.value === 1 ? PROP_MARKETS[p.market].one : PROP_MARKETS[p.market].many}`;

/** O que gravar na aposta ligada a um prop quando o prop é conferido. */
export function propBetUpdate(bet: Bet, prop: PlayerProp, result: PropResult): Partial<Bet> & { autoCheck: AutoCheck } {
  const base: AutoCheck = {
    state: result.state, terms: betTerms(bet), provider: 'espn', fixtureId: `espn:nba:${prop.eventId}`, kickoff: prop.gameDate,
    fixture: prop.home ? `${prop.teamName} x ${prop.opponentName}` : `${prop.opponentName} x ${prop.teamName}`,
    nextCheckAt: null, note: result.note ?? null, score: result.value === null ? null : propResultText(prop, result),
  };
  if (result.state !== 'settled' || !result.outcome) return { autoCheck: base };
  const status: Bet['status'] = result.outcome === 'win' ? 'won' : result.outcome === 'loss' ? 'lost' : 'void';
  return {
    status, realizedProfit: settleBetProfit(bet, status), outcomeScenario: null, bankrollTracked: false, houseReturns: null,
    autoCheck: { ...base, settledAt: result.settledAt, legs: [{ label: bet.betType ?? '', outcome: result.outcome === 'win' ? 'win' : result.outcome === 'push' ? 'push' : 'loss' }] },
  };
}

export type PropLink = { reason: string; note: string; terms: string; at: string };

/** Acompanhamento novo para uma aposta já registrada, e o que gravar na aposta. */
export function trackerForBet(prop: PlayerProp, bet: Pick<Bet, 'id' | 'bookmaker' | 'stake'>, trackerId: string) {
  const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date(prop.gameDate));
  return {
    tracker: { ...prop, day, betId: bet.id, bookmaker: bet.bookmaker ?? null, stake: bet.stake ?? null, result: null, linkedFrom: 'bet', createdAt: new Date().toISOString() },
    bet: { prop: { ...prop, trackerId }, propLink: null },
  };
}
