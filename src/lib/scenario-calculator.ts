export type ScenarioLeg = {
  id: string;
  bookmaker: string;
  amount: number;
  oddBack: number;
  isLay: boolean;
  oddLay: number;
  layStake?: number;
  commission: number;
  createsFreebet: boolean;
  freebetValue: number;
  freebetCondition: 'win' | 'loss';
  cashbackPercent: number;
  cashbackCap: number;
};

const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const nonnegative = (n: number) => Number.isFinite(n) && n >= 0;

export type LegCurrency = 'BRL' | 'USD' | 'EUR';
export type LayAnchor = 'liability' | 'stake';
export type FxRates = Record<Exclude<LegCurrency, 'BRL'>, number>;

export function rateToBrl(currency: LegCurrency, rates: FxRates): number | null {
  if (currency === 'BRL') return 1;
  const rate = rates[currency];
  return Number.isFinite(rate) && rate > 0 ? rate : null;
}

/** Liability is the amount at risk; stake is the amount won before commission. */
export function calculateLayAmounts(odd: number, amount: number, anchor: LayAnchor) {
  if (!Number.isFinite(odd) || odd <= 1 || !Number.isFinite(amount) || amount <= 0) return null;
  const entered = round(amount);
  const stake = anchor === 'stake' ? entered : round(entered / (odd - 1));
  const liability = anchor === 'liability' ? entered : round(entered * (odd - 1));
  return Number.isSafeInteger(Math.round(stake * 100)) && Number.isSafeInteger(Math.round(liability * 100))
    ? { stake, liability } : null;
}

/** Run the scenario engine on a single currency, using the native amounts shown in the form. */
export function priceScenarioLeg(leg: ScenarioLeg, rate: number | null, lay?: ReturnType<typeof calculateLayAmounts>): ScenarioLeg {
  if (rate == null) return { ...leg, amount: NaN };
  return {
    ...leg,
    amount: leg.isLay ? (lay ? round(lay.liability * rate) : NaN) : round(leg.amount) * rate,
    layStake: leg.isLay && lay ? lay.stake * rate : undefined,
    cashbackCap: round(leg.cashbackCap * rate),
    freebetValue: round(leg.freebetValue * rate),
  };
}

export function amountInLegCurrency(amountInBrl: number, rate: number | null) {
  return rate == null ? null : round(amountInBrl / rate);
}

export function effectiveOdd(leg: ScenarioLeg) {
  const odd = leg.isLay ? leg.oddLay : leg.oddBack;
  if (!Number.isFinite(odd) || odd <= 1 || !nonnegative(leg.commission) || leg.commission >= 100) return null;
  const net = 1 - leg.commission / 100;
  return leg.isLay ? 1 + net / (odd - 1) : 1 + (odd - 1) * net;
}

export function allocateExposure(legs: ScenarioLeg[], total: number, fixed?: { id: string; amount: number }) {
  const odds = legs.map(effectiveOdd);
  if (legs.length < 2 || odds.some(odd => odd === null)) return null;
  const validOdds = odds as number[];
  const fixedIndex = fixed ? legs.findIndex(leg => leg.id === fixed.id) : -1;
  if (fixed) {
    if (fixedIndex < 0 || !nonnegative(fixed.amount) || Math.round(fixed.amount * 100) < 1) return null;
    const fixedAmount = round(fixed.amount);
    const payout = fixedAmount * validOdds[fixedIndex];
    const amounts = validOdds.map((odd, index) => index === fixedIndex ? fixedAmount : round(payout / odd));
    return amounts.every(n => Number.isFinite(n) && n > 0) ? amounts : null;
  }
  const cents = Math.round(total * 100);
  if (!Number.isSafeInteger(cents) || cents < legs.length) return null;
  const inverseSum = validOdds.reduce((sum, odd) => sum + 1 / odd, 0);
  const raw = validOdds.map(odd => cents / (odd * inverseSum));
  const paid = raw.map(Math.floor);
  const ranks = raw.map((n, i) => ({ i, fraction: n - paid[i] })).sort((a, b) => b.fraction - a.fraction || a.i - b.i);
  const remaining = cents - paid.reduce((sum, n) => sum + n, 0);
  if (remaining < 0 || remaining > paid.length) return null;
  for (let i = 0; i < remaining; i++) paid[ranks[i].i]++;
  return paid.every(n => n > 0) ? paid.map(n => n / 100) : null;
}

export function evaluateScenarios(legs: ScenarioLeg[]) {
  if (legs.length < 2 || legs.some(leg => effectiveOdd(leg) === null ||
      !nonnegative(leg.amount) || round(leg.amount) <= 0 ||
      (leg.isLay && leg.layStake !== undefined && (!nonnegative(leg.layStake) || leg.layStake <= 0)) ||
      !nonnegative(leg.cashbackPercent) || leg.cashbackPercent > 100 ||
      !nonnegative(leg.cashbackCap) ||
      (leg.createsFreebet && !nonnegative(leg.freebetValue)))) return null;
  const total = round(legs.reduce((sum, leg) => sum + round(leg.amount), 0));
  const scenarios = legs.map(winner => {
    const amount = round(winner.amount);
    const returnValue = winner.isLay && winner.layStake !== undefined
      ? amount + round(winner.layStake * (1 - winner.commission / 100))
      : round(amount * effectiveOdd(winner)!);
    const cashback = round(legs.reduce((sum, leg) => {
      if (leg.id === winner.id) return sum;
      const refund = round(leg.amount) * leg.cashbackPercent / 100;
      return sum + round(leg.cashbackCap > 0 ? Math.min(refund, leg.cashbackCap) : refund);
    }, 0));
    const freebetCredit = round(legs.reduce((sum, leg) => {
      if (!leg.createsFreebet) return sum;
      const earns = (leg.id === winner.id) === (leg.freebetCondition === 'win');
      return earns ? sum + leg.freebetValue : sum;
    }, 0));
    return { legId: winner.id, bookmaker: winner.bookmaker, returnValue, cashback, freebetCredit,
      profit: round(returnValue + cashback - total) };
  });
  const minProfit = Math.min(...scenarios.map(s => s.profit));
  return { total, scenarios, minProfit, roi: round(minProfit / total * 100) };
}

export function calculateEarlyPayoutCover({ payout, original, odd, commission }: {
  payout: number; original: number; odd: number; commission: number;
}) {
  if (![payout, original, odd, commission].every(Number.isFinite) ||
      payout <= 0 || original <= 0 || odd <= 1 || commission < 0 || commission >= 100) return null;
  const adjustedOdd = 1 + (odd - 1) * (1 - commission / 100);
  const cover = round(payout / adjustedOdd);
  if (!Number.isFinite(cover) || cover <= 0) return null;
  const returnFromCover = round(cover * adjustedOdd);
  return {
    cover,
    returnFromCover,
    keptAndCoverLoses: round(payout - original - cover),
    keptAndCoverWins: round(payout + returnFromCover - original - cover),
    reversedAndCoverWins: round(returnFromCover - original - cover),
    bothAbsent: round(-original - cover),
  };
}
