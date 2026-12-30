// Quais avisos de green e red ainda podem aparecer no topo do app. Puro, para os testes.
import type { SettledCard } from '../props/notice';

/** Aviso é de aposta que acabou de fechar: depois disto, não aparece mais. */
export const NOTICE_FRESH = 60 * 60_000;
/** Marcas guardadas no aparelho. Só importam as da última hora. */
const KEEP_SEEN = 300;

/** O mesmo fechamento é um aviso só; aposta reaberta e fechada de novo é outro. */
export const noticeKey = (c: Pick<SettledCard, 'id' | 'settledAt'>) => `${c.id}@${c.settledAt}`;
export const isFresh = (c: Pick<SettledCard, 'settledAt'>, now: number) => now - Date.parse(c.settledAt) <= NOTICE_FRESH;

/** A fila de avisos: os que já estão na tela ficam até o fim do tempo deles; entram só os recentes e ainda não mostrados. */
export function nextCards(shown: SettledCard[], found: SettledCard[], seen: ReadonlySet<string>, now: number): SettledCard[] {
  const still = shown.flatMap(p => found.find(f => noticeKey(f) === noticeKey(p)) ?? []);
  const have = new Set(still.map(noticeKey));
  const fresh = found.filter(f => !have.has(noticeKey(f)) && !seen.has(noticeKey(f)) && isFresh(f, now)).sort((a, b) => a.settledAt.localeCompare(b.settledAt));
  return [...still, ...fresh];
}

/** Marcas lidas do aparelho (qualquer coisa estranha vira lista vazia). */
export function parseSeen(raw: string | null): string[] {
  try { const v = JSON.parse(raw ?? 'null'); return Array.isArray(v?.ids) ? v.ids.filter((x: unknown): x is string => typeof x === 'string') : []; } catch { return []; }
}
export const withSeen = (ids: string[], key: string) => ids.includes(key) ? ids : [...ids, key].slice(-KEEP_SEEN);
