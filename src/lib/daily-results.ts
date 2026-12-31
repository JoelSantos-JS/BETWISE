import type { Bet, FreeSpin } from './types';
import { calculateSurebet } from './surebet-calculator';
import { currencyRound } from './bankroll';

export type DayResult = {
    day: number; label: string; profit: number; forecast: number | null;
    count: number; settled: number; pending: number; unpriced: number;
};

export function conditionalProfit(bet: Bet): number | null {
    if (bet.status !== 'pending') return null;
    if (bet.type === 'single') {
        if (!(Number(bet.stake) > 0 && Number(bet.odds) > 1) || /\blay\b/i.test(bet.betType ?? '')) return null;
        return currencyRound(Number(bet.stake) * (Number(bet.odds) - 1));
    }
    const legs = bet.subBets ?? [];
    // Back/Lay liability and the result of early payment can't be inferred from
    // a market label. For regular legs show only the modeled standard scenario.
    if (legs.length < 2 || legs.some(l => !(l.odds > 1 && l.stake > 0) || /\blay\b/i.test(l.betType))) return null;
    const projected = calculateSurebet(legs).guaranteedProfit;
    return projected == null ? null : currencyRound(projected);
}

/** 1, 0 ou -1 pelo valor em centavos: sobra de conta como 0,0000001 não pinta o dia. */
export const daySign = (value: number) => Math.sign(Math.round(value * 100)) || 0;

/** Valor curto com sinal para a casinha do calendário: +9,90 · -47 · +1,2k. O valor exato fica no detalhe do dia. */
export function shortSigned(value: number): string {
    const sign = daySign(value);
    if (!sign) return '0';
    const n = Math.abs(value);
    const [amount, digits, suffix] = n < 9.995 ? [n, 2, ''] : n < 999.5 ? [n, 0, ''] : n < 9950 ? [n / 1000, 1, 'k'] : [n / 1000, 0, 'k'];
    return `${sign < 0 ? '-' : '+'}${(amount as number).toFixed(digits as number).replace('.', ',')}${suffix}`;
}

const asValidDate = (value: Date) => {
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date : null;
};

export function buildDailyResults(bets: Bet[], spins: FreeSpin[], month: Date, now: Date, settledNet: (bet: Bet) => number) {
    const year = month.getFullYear();
    const m = month.getMonth();
    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const data: DayResult[] = Array.from({ length: new Date(year, m + 1, 0).getDate() }, (_, i) => ({
        day: i + 1, label: String(i + 1), profit: 0, forecast: null, count: 0, settled: 0, pending: 0, unpriced: 0,
    }));
    const bucketFor = (d: Date) => d.getFullYear() === year && d.getMonth() === m ? data[d.getDate() - 1] : null;
    for (const bet of bets) {
        const date = asValidDate(bet.date);
        const bucket = date && bucketFor(date);
        if (!bucket || !date) continue;
        bucket.count++;
        if (bet.status === 'pending') {
            bucket.pending++;
            if (date.getTime() < startToday) continue;
            const forecast = conditionalProfit(bet);
            if (forecast === null) bucket.unpriced++;
            else bucket.forecast = currencyRound((bucket.forecast ?? 0) + forecast);
        } else {
            bucket.settled++;
            bucket.profit += settledNet(bet);
        }
    }
    for (const spin of spins) {
        const date = asValidDate(spin.date);
        const bucket = date && bucketFor(date);
        if (!bucket) continue;
        bucket.count++;
        bucket.settled++;
        bucket.profit += spin.wonAmount ?? 0;
    }
    return data;
}
