'use client';

import { useSyncExternalStore } from 'react';
import type { Bet } from '../types';
import type { Fixture } from './fixtures';

/** Uma aposta pendente com jogo hoje: o que mostrar no painel ao vivo. */
export type LiveEntry = {
  bet: Bet;
  /** Jogo da ESPN com placar e estatística; null quando ainda não temos dado ao vivo. */
  fixture: Fixture | null;
  swapped: boolean;
  kickoff: string | null;
};
export type LiveState = {
  entries: LiveEntry[]; checkedAt: number | null; error: string | null;
  /** Pendentes de agora que não dá para acompanhar sozinho, com o motivo. */
  skipped?: { bet: Bet; reason: string }[];
  /** Aviso geral: conferência ou ESPN desligada. */
  notice?: string | null;
  /** A conferência já leu as pendentes pelo menos uma vez. */
  ready?: boolean;
};

let state: LiveState = { entries: [], checkedAt: null, error: null };
const listeners = new Set<() => void>();

export function publishLive(next: Partial<LiveState>) {
  state = { ...state, ...next };
  listeners.forEach(l => l());
}

const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l); };
const EMPTY: LiveState = { entries: [], checkedAt: null, error: null };

export function useLiveScores(): LiveState {
  return useSyncExternalStore(subscribe, () => state, () => EMPTY);
}
