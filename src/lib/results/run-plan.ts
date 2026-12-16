// Rodada da conferência automática, sem Firestore nem rede: quem chama busca e grava.
// O mesmo código roda no app aberto e nos testes contra a ESPN de verdade.
import type { Bet } from '../types';
import type { FeedId, Fixture } from './fixtures';
import { applyFixtures, espnRetryDays, planCheck, type CheckUpdate, type Sources } from './auto-check';
import { sportKind, type SportKind } from './settle';

export type WorkItem = { bet: Bet; days: string[]; provider: FeedId; league?: string | null; sport: SportKind; retry?: boolean };
export type SerpItem = { bet: Bet; query: string; sport: SportKind };
export type RunPlan = { work: WorkItem[]; serpWork: SerpItem[]; wakeAt: number | null; failed: { id: string; event: string }[] };

/** O que buscar para cada pendente. Uma aposta com dado estranho fica de fora sem parar as outras. */
export function planRun(rows: { id: string; bet: () => Bet; event?: string }[], now: Date, sources: Sources): RunPlan {
  const work: WorkItem[] = [], serpWork: SerpItem[] = [], failed: RunPlan['failed'] = [];
  let wakeAt: number | null = null;
  const wake = (t: number) => { wakeAt = wakeAt == null ? t : Math.min(wakeAt, t); };
  for (const row of rows) {
    try {
      const bet = row.bet();
      const plan = planCheck(bet, now, sources);
      const sport = sportKind(bet.sport) ?? 'football';
      if (plan.action === 'wait') wake(plan.at.getTime());
      else if (plan.action === 'lookup') work.push({ bet, days: plan.days, provider: plan.provider, league: plan.league ?? null, sport });
      else if (plan.action === 'result') work.push({ bet, days: [plan.day], provider: plan.provider, league: plan.league, sport });
      else if (plan.action === 'serp') serpWork.push({ bet, query: plan.query, sport: plan.sport });
      // A ESPN não tinha achado antes: procura de novo pelo nome (só grava se achar).
      const espnPlanned = (plan.action === 'lookup' || plan.action === 'result') && plan.provider === 'espn';
      const retryDays = espnPlanned ? null : espnRetryDays(bet, now, sources);
      if (retryDays) { work.push({ bet, days: retryDays, provider: 'espn', sport, retry: true }); wake(now.getTime() + 15 * 60_000); }
    } catch {
      failed.push({ id: row.id, event: row.event || row.id });
    }
  }
  return { work, serpWork, wakeAt, failed };
}

/** Chave de uma consulta: fonte, esporte, dia e liga. */
export const slotOf = (w: Pick<WorkItem, 'provider' | 'league' | 'sport'>, day: string) => `${w.provider}|${w.sport}|${day}|${w.league ?? '*'}`;

/**
 * O que gravar numa aposta depois da busca, ou o motivo de não gravar agora.
 * `partial`: alguma liga não respondeu nesta busca (o "não achei" não vale).
 */
export function updateFor(w: WorkItem, list: Fixture[], partial: boolean, now: Date):
  { write: CheckUpdate } | { skip: 'retry-miss' | 'partial' } {
  const update = applyFixtures(w.bet, list, now, w.provider);
  if (!update.autoCheck.fixtureId) {
    if (w.retry) return { skip: 'retry-miss' };
    if (w.provider === 'espn' && partial) return { skip: 'partial' };
  }
  return { write: update };
}
