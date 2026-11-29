import type { Bet, Bookmaker, FreeSpin } from './types';

export const normalizedHouse = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
export function exactHouse(houses: Bookmaker[], name: string) {
    const key = normalizedHouse(name);
    if (!key) return undefined;
    const matches = houses.filter(h => normalizedHouse(h.name) === key);
    return matches.length === 1 ? matches[0] : undefined;
}

function distance(a: string, b: string) {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 0; i < a.length; i++) {
        const prev = row;
        row = [i + 1];
        for (let j = 0; j < b.length; j++) {
            row.push(Math.min(row[j] + 1, prev[j + 1] + 1, prev[j] + (a[i] !== b[j] ? 1 : 0)));
        }
    }
    return row[b.length];
}
export function searchHouses(houses: Bookmaker[], query: string) {
    const key = normalizedHouse(query).slice(0, 80);
    return houses.filter(h => {
        const name = normalizedHouse(h.name);
        return !key || name.includes(key) || (key.length >= 4 && Math.abs(name.length - key.length) <= 1 && distance(key, name) <= 1);
    });
}

export function safeHouseUrl(value?: string | null) {
    try {
        const url = new URL(value?.trim() ?? '');
        return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
    } catch { return null; }
}

export const cents = (amount: number) => Number.isFinite(amount) ? Math.round((amount + Number.EPSILON) * 100) : 0;
export const currencyRound = (amount: number) => cents(amount) / 100;

export function recordedLegs(bet: Pick<Bet, 'type' | 'subBets' | 'bookmaker' | 'bookmakerId' | 'stake' | 'odds'>) {
    if (bet.type === 'single') return [{
        bookmaker: bet.bookmaker ?? '', bookmakerId: bet.bookmakerId, stake: bet.stake ?? 0,
        odds: bet.odds ?? 0, isFreebet: false,
    }];
    return bet.subBets ?? [];
}

export function needsHouseReturns(bet: Pick<Bet, 'type'>, status: Bet['status']) {
    return bet.type !== 'single' && status !== 'pending';
}

export function refundedStakes(bet: Parameters<typeof recordedLegs>[0]) {
    return recordedLegs(bet).map(l => l.isFreebet ? 0 : cents(l.stake) / 100);
}
export function settledHouseProfit(bet: Pick<Bet, 'type' | 'subBets' | 'bookmaker' | 'bookmakerId' | 'stake' | 'odds'>, payouts: number[]) {
    return (payouts.reduce((sum, p) => sum + cents(p), 0) -
        recordedLegs(bet).reduce((sum, l) => sum + (l.isFreebet ? 0 : cents(l.stake)), 0)) / 100;
}

export function cashLegs(bet: Bet) {
    if (bet.bankrollTracked !== true) return [];
    return recordedLegs(bet).map((leg, index) => {
        const stake = leg.isFreebet ? 0 : cents(leg.stake);
        let payout = 0;
        if (bet.status !== 'pending') {
            if (bet.type !== 'single') {
                // Never infer which house received the payout from overall status.
                payout = cents(bet.houseReturns?.[index] ?? 0);
            } else if (bet.status === 'void') payout = stake;
            else if (bet.realizedProfit != null) payout = Math.max(0, stake + cents(bet.realizedProfit));
            else if (bet.status === 'won') payout = cents(leg.stake * leg.odds);
        }
        return { id: leg.bookmakerId, name: leg.bookmaker, stake, payout, delta: payout - stake };
    });
}

// Rebuilt from current records. Edits replace a movement and deletions
// remove it; there is no separate increment that can run twice.
export function bankrollMovements(bets: Bet[], spins: FreeSpin[]) {
    const moves = new Map<string, number>();
    const add = (id: string | null | undefined, delta: number) => {
        if (id) moves.set(id, (moves.get(id) ?? 0) + delta);
    };
    for (const bet of bets) {
        for (const leg of cashLegs(bet)) add(leg.id, leg.delta);
    }
    for (const spin of spins) {
        if (spin.bankrollTracked === true) add(spin.bookmakerId, cents(spin.wonAmount));
    }
    return moves;
}

export const availableBalance = (house: Bookmaker, moves: ReadonlyMap<string, number>) =>
    (cents(house.currentBalance ?? house.initialBankroll ?? 0) + (moves.get(house.id) ?? 0)) / 100;
