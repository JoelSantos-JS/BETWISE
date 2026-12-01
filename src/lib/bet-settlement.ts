import { cents, recordedLegs } from './bankroll';
import type { Bet } from './types';

type Terms = Parameters<typeof recordedLegs>[0] & Pick<Bet, 'betType'>;

export function settleBetProfit(bet: Terms, status: Bet['status'], winners: readonly number[] = [], cashOut?: number | null): number | null {
    const legs = recordedLegs(bet);
    const cashStake = legs.reduce((sum, leg) => sum + (leg.isFreebet ? 0 : cents(leg.stake)), 0);
    if (status === 'pending' || status === 'void') return null;
    if (status === 'lost') return -cashStake / 100 || 0;
    if (status === 'cashed_out') return cashOut != null && Number.isFinite(cashOut) && cents(cashOut) >= -cashStake ? cents(cashOut) / 100 : null;
    const selected = bet.type === 'single' ? [0] : [...new Set(winners)];
    if (!selected.length || (bet.type !== 'pa_surebet' && selected.length !== 1)) return null;
    let payout = 0;
    for (const index of selected) {
        const leg = legs[index];
        if (!Number.isInteger(index) || !leg || !Number.isFinite(leg.odds) || leg.odds <= 1 || !Number.isFinite(leg.stake) || leg.stake <= 0) return null;
        payout += cents(leg.stake * (leg.odds - (leg.isFreebet ? 1 : 0)));
    }
    return (payout - cashStake) / 100;
}

export function sameSettlementTerms(previous: Pick<Bet, 'status'> & Terms, next: Pick<Bet, 'status'> & Terms) {
    if (previous.type !== next.type || previous.status !== next.status) return false;
    const oldLegs = recordedLegs(previous);
    const newLegs = recordedLegs(next);
    return oldLegs.length === newLegs.length && oldLegs.every((a, i) => {
        const b = newLegs[i];
        return a.bookmaker === b.bookmaker && (a.bookmakerId ?? null) === (b.bookmakerId ?? null)
            && a.stake === b.stake && a.odds === b.odds && Boolean(a.isFreebet) === Boolean(b.isFreebet)
            && ('betType' in a ? a.betType : previous.betType)
                === ('betType' in b ? b.betType : next.betType);
    });
}
