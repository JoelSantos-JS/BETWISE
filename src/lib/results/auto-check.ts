import type { Bet } from '../types';
import type { LegCheck } from './settle';
import type { Fixture, ProviderId } from './fixtures';
import { betScore, matchFixture } from './fixtures';
import { settleFromScore } from './settle';

export type AutoCheckState = 'waiting' | 'scheduled' | 'not_found' | 'manual' | 'postponed' | 'settled';
export type AutoCheck = {
  state: AutoCheckState;
  terms: string; // Evento + mercados na hora da conferência; se mudar, confere de novo.
  provider?: ProviderId | null;
  fixtureId?: string | null;
  kickoff?: string | null; // ISO (UTC)
  fixture?: string | null; // "Mandante x Visitante · Competição"
  swapped?: boolean | null;
  nextCheckAt?: string | null; // ISO
  note?: string | null;
  score?: string | null; // "2 x 1 (1º tempo 1 x 0)", na ordem do evento
  legs?: LegCheck[] | null;
  settledAt?: string | null;
};

const MIN = 60_000, HOUR = 60 * MIN;
/** Depois do apito inicial, quando olhar o placar: 90 min + intervalo + acréscimos. */
export const FIRST_CHECK_AFTER = 115 * MIN;
const RETRY_LIVE = 15 * MIN;
const RETRY_NOT_FOUND = 3 * HOUR;
const GIVE_UP_AFTER = 3 * 24 * HOUR;

export const brDay = (d: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(d);
export const brKickoff = (d: Date) => new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
}).format(d).replace(' ', 'T');
export const shiftBrDay = (day: string, n: number) => {
  const d = new Date(day + 'T12:00:00-03:00');
  d.setUTCDate(d.getUTCDate() + n);
  return brDay(d);
};

export function betTerms(bet: Pick<Bet, 'event' | 'type' | 'betType' | 'subBets' | 'tipKickoff'>) {
  const markets = bet.type === 'single' ? [bet.betType ?? ''] : (bet.subBets ?? []).map(l => `${l.betType}|${l.lay ? 'lay' : 'back'}|${l.odds}|${l.stake}`);
  return JSON.stringify([bet.event.trim(), bet.tipKickoff ?? '', markets]);
}

export const isFootball = (bet: Pick<Bet, 'sport'>) => !bet.sport || /futebol|soccer|football/i.test(bet.sport) && !/americano/i.test(bet.sport);

/** Kickoff informado na aposta (Brasília) ou null. */
export function typedKickoff(bet: Pick<Bet, 'tipKickoff'>) {
  if (!bet.tipKickoff || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(bet.tipKickoff)) return null;
  const d = new Date(bet.tipKickoff + ':00-03:00');
  return Number.isFinite(d.getTime()) ? d : null;
}

export type Plan =
  | { action: 'skip' }
  | { action: 'wait'; at: Date }
  | { action: 'lookup'; days: string[] }
  | { action: 'result'; day: string };

/** O que fazer com uma aposta pendente agora. Não toca em nada; só decide. */
export function planCheck(bet: Bet, now: Date): Plan {
  if (bet.status !== 'pending' || !isFootball(bet)) return { action: 'skip' };
  const check = bet.autoCheck && bet.autoCheck.terms === betTerms(bet) ? bet.autoCheck : null;
  const next = check?.nextCheckAt ? new Date(check.nextCheckAt) : null;
  if (check && (check.state === 'manual' || check.state === 'settled')) return { action: 'skip' };
  if (check && !next && (check.state === 'postponed' || check.state === 'not_found')) return { action: 'skip' };
  if (next && next > now) return { action: 'wait', at: next };
  if (check?.fixtureId && check.kickoff) {
    const kickoff = new Date(check.kickoff);
    const due = new Date(kickoff.getTime() + FIRST_CHECK_AFTER);
    if (due > now) return { action: 'wait', at: due };
    return { action: 'result', day: brDay(kickoff) };
  }
  const kickoff = typedKickoff(bet);
  const day = brDay(kickoff ?? new Date(bet.date));
  // Sem horário informado, o jogo pode ser no dia do registro ou no seguinte.
  return { action: 'lookup', days: kickoff ? [day] : [day, shiftBrDay(day, 1)] };
}

export type CheckUpdate = { autoCheck: AutoCheck; tipKickoff?: string } & Partial<Pick<Bet, 'status' | 'realizedProfit' | 'outcomeScenario' | 'bankrollTracked' | 'houseReturns'>>;

const scoreText = (s: NonNullable<ReturnType<typeof betScore>>) =>
  `${s.ft[0]} x ${s.ft[1]}` + (s.ht ? ` (1º tempo ${s.ht[0]} x ${s.ht[1]})` : '');

/** Resultado de uma busca de jogos: devolve o que gravar na aposta. */
export function applyFixtures(bet: Bet, fixtures: Fixture[], now: Date, provider: ProviderId): CheckUpdate {
  const terms = betTerms(bet);
  const prior = bet.autoCheck && bet.autoCheck.terms === terms ? bet.autoCheck : null;
  const kickoff = typedKickoff(bet) ?? undefined;
  const known = prior?.fixtureId ? fixtures.find(f => f.id === prior.fixtureId && f.provider === provider) : undefined;
  const match = known ? { fixture: known, swapped: Boolean(prior?.swapped) } : matchFixture(bet.event, fixtures, kickoff);
  const base = { terms, provider, note: null } satisfies Partial<AutoCheck>;
  if (!match) {
    const age = now.getTime() - (kickoff ?? new Date(bet.date)).getTime();
    return { autoCheck: { ...base, state: 'not_found', nextCheckAt: age > GIVE_UP_AFTER ? null : new Date(now.getTime() + RETRY_NOT_FOUND).toISOString(),
      note: 'Jogo não encontrado na fonte. Confira se o evento está como "Time A x Time B" e se a liga é coberta.' } };
  }
  const f = match.fixture;
  const fixtureInfo = { ...base, fixtureId: f.id, kickoff: f.kickoff, swapped: match.swapped,
    fixture: `${f.home} x ${f.away}${f.competition ? ' · ' + f.competition : ''}` };
  const withKickoff = bet.tipKickoff ? {} : { tipKickoff: brKickoff(new Date(f.kickoff)) };
  if (f.status === 'postponed' || f.status === 'cancelled') {
    return { ...withKickoff, autoCheck: { ...fixtureInfo, terms: betTerms({ ...bet, ...withKickoff }), state: 'postponed', nextCheckAt: null,
      note: f.status === 'postponed' ? 'Jogo adiado. Confira a regra da casa para anulação.' : 'Jogo cancelado ou abandonado. Confira a regra da casa.' } };
  }
  const due = new Date(new Date(f.kickoff).getTime() + FIRST_CHECK_AFTER);
  if (f.status !== 'finished' || !f.ft) {
    const at = due > now ? due : new Date(now.getTime() + RETRY_LIVE);
    return { ...withKickoff, autoCheck: { ...fixtureInfo, terms: betTerms({ ...bet, ...withKickoff }), state: 'scheduled', nextCheckAt: at.toISOString() } };
  }
  const score = betScore(f, match.swapped)!;
  const result = settleFromScore(bet, score);
  const updatedTerms = betTerms({ ...bet, ...withKickoff });
  if (!result.ok) {
    return { ...withKickoff, autoCheck: { ...fixtureInfo, terms: updatedTerms, state: 'manual', nextCheckAt: null, score: scoreText(score), note: result.reason } };
  }
  return {
    ...withKickoff,
    status: result.status, realizedProfit: result.realizedProfit, outcomeScenario: null, bankrollTracked: false, houseReturns: null,
    autoCheck: { ...fixtureInfo, terms: updatedTerms, state: 'settled', nextCheckAt: null, score: scoreText(score), legs: result.legs, settledAt: now.toISOString() },
  };
}

export function autoCheckText(bet: Bet): string | null {
  const c = bet.autoCheck;
  if (!c || (bet.status === 'pending' && c.terms !== betTerms(bet))) return null;
  const at = (iso?: string | null) => iso ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '';
  switch (c.state) {
    case 'settled': return `Conferida sozinha: ${c.score ?? ''}${c.fixture ? ' · ' + c.fixture : ''}`;
    case 'scheduled': return `Jogo ${at(c.kickoff)} · confere sozinha a partir de ${at(c.nextCheckAt)}`;
    case 'waiting': return 'Aguardando a conferência automática';
    case 'not_found': return c.note ?? 'Jogo não encontrado na fonte.';
    case 'postponed': return c.note ?? 'Jogo adiado.';
    case 'manual': return `Conferir à mão${c.score ? ' (placar ' + c.score + ')' : ''}: ${c.note ?? ''}`;
  }
}
