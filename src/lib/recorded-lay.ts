import { calculateLayAmounts, type LayAnchor, type LegCurrency } from './scenario-calculator';

export interface RecordedLay {
  currency: LegCurrency;
  rate: number; // BRL per currency unit when the bet was recorded.
  anchor: LayAnchor;
  amount: number;
}

export function hasRecordedLay(legs?: readonly { lay?: RecordedLay | null }[] | null) {
  return legs?.some(leg => leg.lay != null) ?? false;
}

/** A legacy text label is a prompt for review, not proof of side or of currency. */
export function needsLayConfirmation(leg: { lay?: RecordedLay | null; betType?: string | null }) {
  return !leg.lay && typeof leg.betType === 'string' && /\blay\b/i.test(leg.betType);
}

const money = (value: number) => Math.round(value * 100) / 100;

export function recordedLayAmounts(odd: number, lay?: RecordedLay | null) {
  if (!lay) return null;
  const rate = lay.currency === 'BRL' ? 1 : Number(lay.rate);
  if (!Number.isFinite(rate) || rate <= 0) return null;
  const pair = calculateLayAmounts(Number(odd), Number(lay.amount), lay.anchor);
  if (!pair) return null;
  const stakeBrl = money(pair.stake * rate);
  const liabilityBrl = money(pair.liability * rate);
  if (stakeBrl <= 0 || liabilityBrl <= 0 || ![stakeBrl, liabilityBrl].every(n => Number.isSafeInteger(Math.round(n * 100)))) return null;
  return { ...pair, stakeBrl, liabilityBrl };
}

/** Gross cash returned by a winning leg, including its released cash exposure. */
export function winningLegReturn(leg: { stake?: number; odds?: number; isFreebet?: boolean; lay?: RecordedLay | null }) {
  const stake = Number(leg.stake ?? 0);
  const odds = Number(leg.odds ?? 0);
  if (leg.lay) {
    const amounts = recordedLayAmounts(odds, leg.lay);
    return amounts ? amounts.liabilityBrl + amounts.stakeBrl : 0;
  }
  return stake * (odds - (leg.isFreebet ? 1 : 0));
}
