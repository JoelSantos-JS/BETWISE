import type { Bet } from './types';

export type ResolveUpdate = { status: Bet['status']; realizedProfit: number | null; outcomeScenario: Bet['outcomeScenario'] | null;
  /** Surebet: quanto voltou em cada casa, na ordem das pernas. */
  houseReturns?: number[] | null };

/**
 * O que gravar quando você finaliza ou corrige o resultado à mão.
 * Se a aposta tinha conferência automática, ela não volta a conferir por cima da sua correção.
 */
export function manualResolution(bet: Bet, update: ResolveUpdate): Partial<Bet> {
  const partial: Partial<Bet> = {
    status: update.status,
    realizedProfit: update.realizedProfit,
    outcomeScenario: update.outcomeScenario ?? null,
    bankrollTracked: false,
    houseReturns: update.houseReturns ?? null,
  };
  if (bet.autoCheck) {
    partial.autoCheck = update.status === 'pending'
      ? { ...bet.autoCheck, state: 'manual', nextCheckAt: null, note: 'Você corrigiu a conferência automática. Finalize à mão.' }
      : null;
  }
  return partial;
}
