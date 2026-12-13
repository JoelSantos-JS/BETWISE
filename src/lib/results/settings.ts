import type { DailyProviderId } from './fixtures';

/** users/{uid}/settings/results */
export type ResultsSettings = {
  enabled: boolean;
  espn: boolean; // placar e estatística grátis da ESPN (sem chave); ligado por padrão
  provider: DailyProviderId; token: string; // football-data.org ou API-Football: todos os jogos do dia
  serpToken: string; // SerpApi: uma busca no Google por aposta, depois do fim do jogo
};

export const RESULTS_SETTINGS_EVENT = 'betwise:results-settings-changed';
export const BETS_CHANGED_EVENT = 'betwise:bets-changed';
/** Uma aposta foi criada ou editada: vale conferir já. */
export const BET_SAVED_EVENT = 'betwise:bet-saved';

export function readResultsSettings(data: Record<string, unknown> | undefined): ResultsSettings {
  return {
    enabled: data?.enabled === true,
    espn: data?.espn !== false,
    provider: data?.provider === 'api-football' ? 'api-football' : 'football-data',
    token: typeof data?.token === 'string' ? data.token : '',
    serpToken: typeof data?.serpToken === 'string' ? data.serpToken : '',
  };
}

/** Firestore recusa undefined: tira os campos vazios de qualquer nível. */
export function withoutUndefined<T>(value: T): T {
  if (Array.isArray(value)) return value.map(withoutUndefined) as T;
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).map(([k, v]) => [k, withoutUndefined(v)])) as T;
  }
  return value;
}
