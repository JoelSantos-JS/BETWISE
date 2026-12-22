import { cents, recordedLegs } from './bankroll';
import { recordedLayAmounts, winningLegReturn, hasRecordedLay, needsLayConfirmation } from './recorded-lay';
import type { Bet } from './types';

type Terms = Parameters<typeof recordedLegs>[0] & Pick<Bet, 'betType'>;

export function settleBetProfit(bet: Terms, status: Bet['status'], winners: readonly number[] = [], cashOut?: number | null): number | null {
    if (status === 'pending' || status === 'void' || bet.subBets?.some(needsLayConfirmation)) return null;
    const legs = recordedLegs(bet).map(raw => {
        const leg = { ...raw, stake: Number(raw.stake), odds: Number(raw.odds) };
        if (!('lay' in leg) || !leg.lay) return leg;
        return { ...leg, stake: recordedLayAmounts(leg.odds, leg.lay)?.liabilityBrl ?? 0, isFreebet: false };
    });
    if (legs.some(leg => 'lay' in leg && leg.lay && leg.stake <= 0)) return null;
    const cashStake = legs.reduce((sum, leg) => sum + (leg.isFreebet ? 0 : cents(leg.stake)), 0);
    if (status === 'lost') return -cashStake / 100 || 0;
    if (status === 'cashed_out') return cashOut != null && Number.isFinite(cashOut) && cents(cashOut) >= -cashStake ? cents(cashOut) / 100 : null;
    const selected = bet.type === 'single' ? [0] : [...new Set(winners)];
    if (!selected.length || (bet.type !== 'pa_surebet' && !hasRecordedLay(bet.subBets) && selected.length !== 1)) return null;
    let payout = 0;
    for (const index of selected) {
        const leg = legs[index];
        if (!Number.isInteger(index) || !leg || !Number.isFinite(leg.odds) || leg.odds <= 1 || !Number.isFinite(leg.stake) || leg.stake <= 0) return null;
        payout += cents(winningLegReturn(leg));
    }
    return (payout - cashStake) / 100;
}

/** Quanto voltou em cada casa quando você marca à mão as pernas que pagaram. */
export function winnerReturns(bet: Terms, winners: readonly number[]) {
    return recordedLegs(bet).map((leg, i) => winners.includes(i) ? cents(winningLegReturn(leg)) / 100 : 0);
}

export function sameSettlementTerms(previous: Pick<Bet, 'status'> & Terms, next: Pick<Bet, 'status'> & Terms) {
    if (previous.type !== next.type || previous.status !== next.status) return false;
    const oldLegs = recordedLegs(previous);
    const newLegs = recordedLegs(next);
    return oldLegs.length === newLegs.length && oldLegs.every((a, i) => {
        const b = newLegs[i];
        return a.bookmaker === b.bookmaker && (a.bookmakerId ?? null) === (b.bookmakerId ?? null)
            && sameLay('lay' in a ? a.lay : null, 'lay' in b ? b.lay : null)
            && a.stake === b.stake && a.odds === b.odds && Boolean(a.isFreebet) === Boolean(b.isFreebet)
            && ('betType' in a ? a.betType : previous.betType)
                === ('betType' in b ? b.betType : next.betType);
    });
}

function sameLay(a: import('./recorded-lay').RecordedLay | null | undefined, b: import('./recorded-lay').RecordedLay | null | undefined) {
    return !a || !b ? !a && !b : a.currency === b.currency && a.rate === b.rate && a.anchor === b.anchor && a.amount === b.amount;
}
