import type { Bet } from '../types';
import type { LegCheck } from './settle';
import type { DailyProviderId, FeedId, Fixture, ProviderId } from './fixtures';
import { betScore, matchFixture } from './fixtures';
import { hasPaWin, PA_LEAD, settleFromScore, sportKind, type Settlement, type SportKind } from './settle';
import { parseMarket, splitEvent } from './market';
import type { Lineups } from './player-market';
import { canSettleEarly, earlySettlement, EARLY_CONFIRM } from './early';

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
  serpTries?: number | null; // buscas na SerpApi gastas com esta aposta
  missed?: ProviderId[] | null; // fontes que não têm este jogo; passa para a próxima
  firstLeg?: string | null; // aposta de classificação feita no jogo de ida: id da ida; procura a volta
  gameOk?: boolean | null; // a pessoa conferiu que o jogo é esse mesmo
  hitAt?: string | null; // ISO: viu a linha batida ao vivo; fecha se continuar batida alguns minutos depois
};

const MIN = 60_000, HOUR = 60 * MIN;
/** Jogo ou registro mais antigo que isto não entra mais na conferência automática. */
export const OLD_AFTER = 7 * 24 * HOUR;
/** Classificação apostada na ida: procura a volta por até este tempo depois da ida. */
const SECOND_LEG_WITHIN = 30 * 24 * HOUR;
/** Procura a volta nestes dias à frente, só na liga da ida. */
const SECOND_LEG_DAYS = 10;
const SECOND_LEG_RETRY = 12 * HOUR;
const QUALIFY_WAIT = 48 * HOUR, QUALIFY_RETRY = 6 * HOUR;
/** Depois do apito inicial, quando olhar o placar: 90 min + intervalo + acréscimos. */
export const FIRST_CHECK_AFTER = 115 * MIN;
const RETRY_LIVE = 15 * MIN;
/** A ESPN é grátis e sem limite conhecido: olha de novo mais cedo. */
const ESPN_RETRY_LIVE = 5 * MIN;
/** Se a ESPN tinha o jogo e some dele por mais que isto depois do início, passa para a próxima fonte. */
const ESPN_LOST_AFTER = 12 * HOUR;
const RETRY_NOT_FOUND = 3 * HOUR;
/** Folga depois do fim provável do jogo (atraso, prorrogação, pênaltis, chuva). Passou disso sem placar final: olha de 3 em 3 horas. */
export const END_MARGIN = 3 * HOUR;
const GIVE_UP_AFTER = 3 * 24 * HOUR;
/** Fim provável do jogo depois do início: futebol 90 + intervalo + acréscimos; NBA ~2h30. */
export const GAME_LENGTH: Record<SportKind, number> = { football: FIRST_CHECK_AFTER, basketball: 150 * MIN,
  american_football: 195 * MIN, hockey: 160 * MIN, baseball: 185 * MIN };
/** SerpApi grátis tem 250 buscas por mês: no máximo isto por aposta. */
export const SERP_MAX_TRIES = 3;
const SERP_RETRY_LIVE = 40 * MIN;
const SERP_RETRY_MISSING = 3 * HOUR;
/** Sem horário informado, a primeira busca é 2h depois do registro. */
const SERP_NO_KICKOFF_DELAY = 2 * HOUR;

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
  return JSON.stringify([(bet.event ?? '').trim(), bet.tipKickoff ?? '', markets]);
}

export const isFootball = (bet: Pick<Bet, 'sport'>) => sportKind(bet.sport) === 'football';

/** Kickoff informado na aposta (Brasília) ou null. */
export function typedKickoff(bet: Pick<Bet, 'tipKickoff'>) {
  if (!bet.tipKickoff || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(bet.tipKickoff)) return null;
  const d = new Date(bet.tipKickoff + ':00-03:00');
  return Number.isFinite(d.getTime()) ? d : null;
}

export type Plan =
  | { action: 'skip' }
  | { action: 'wait'; at: Date }
  | { action: 'lookup'; days: string[]; provider: FeedId; league?: string | null }
  | { action: 'result'; day: string; provider: FeedId; league?: string | null }
  | { action: 'serp'; query: string; sport: SportKind };

/** Fontes ligadas: espn = placar grátis da ESPN; daily = football-data/API-Football (com chave); serp = SerpApi. */
export type Sources = { espn?: boolean; daily: boolean; serp: boolean; dailyProvider?: DailyProviderId };

/** "Flamengo x Palmeiras" → "Flamengo vs Palmeiras", o jeito que o Google entende melhor. */
export function serpQuery(event: string) {
  const teams = splitEvent(event);
  return teams ? `${teams[0]} vs ${teams[1]}` : null;
}

/** O que fazer com uma aposta pendente agora. Não toca em nada; só decide. */
export function planCheck(bet: Bet, now: Date, sources: Sources = { daily: true, serp: false }): Plan {
  const sport = sportKind(bet.sport);
  // Prop de jogador: quem confere é o painel de props, pelo box score.
  if (bet.status !== 'pending' || !sport || bet.prop) return { action: 'skip' };
  const check = bet.autoCheck && bet.autoCheck.terms === betTerms(bet) ? bet.autoCheck : null;
  const next = check?.nextCheckAt ? new Date(check.nextCheckAt) : null;
  if (check && (check.state === 'manual' || check.state === 'settled')) return { action: 'skip' };
  if (check?.state === 'postponed' && !next) return { action: 'skip' };
  // Aposta de mais de uma semana (jogo ou registro): sobra de importação antiga, não é jogo de agora. Fica para o usuário.
  const ref = check?.kickoff ? new Date(check.kickoff) : typedKickoff(bet) ?? new Date(bet.date);
  if (Number.isFinite(ref.getTime()) && now.getTime() - ref.getTime() > (check?.firstLeg ? SECOND_LEG_WITHIN : OLD_AFTER)) return { action: 'skip' };
  // Ordem: ESPN (grátis, cobre muitas ligas e a NBA), depois football-data, por último a SerpApi (250 buscas por mês).
  const feeds: FeedId[] = [];
  if (sources.espn) feeds.push('espn');
  if (sport === 'football' && sources.daily) feeds.push(sources.dailyProvider ?? 'football-data');
  const missed = new Set<ProviderId>(check?.missed ?? []);
  if (check?.state === 'not_found' && check.provider && check.provider !== 'serpapi' && !next) missed.add(check.provider);
  const feed = feeds.find(f => !missed.has(f)) ?? null;
  // Se a fonte com chave não achou o jogo, a SerpApi tenta sem esperar o fim das novas tentativas dela.
  const dailyMissed = check?.state === 'not_found' && check.provider !== 'serpapi' && check.provider !== 'espn';
  const useSerp = sources.serp && (!feed || check?.provider === 'serpapi' || dailyMissed);
  if (useSerp) {
    const query = serpQuery(bet.event);
    const tries = check?.provider === 'serpapi' ? check.serpTries ?? 0 : 0;
    if (!query || tries >= SERP_MAX_TRIES) return { action: 'skip' };
    if (check?.provider === 'serpapi' && next && next > now) return { action: 'wait', at: next };
    const kickoff = check?.kickoff ? new Date(check.kickoff) : typedKickoff(bet);
    const due = kickoff ? new Date(kickoff.getTime() + GAME_LENGTH[sport]) : new Date(new Date(bet.date).getTime() + SERP_NO_KICKOFF_DELAY);
    if (due > now) return { action: 'wait', at: due };
    return { action: 'serp', query, sport };
  }
  if (!feed) return { action: 'skip' };
  const own = check?.provider === feed ? check : null;
  if (own && !next && own.state === 'not_found') return { action: 'skip' };
  // Jogo rolando com aposta que pode fechar antes ("mais de" que já bateu): olha a cada poucos minutos, não só no fim.
  const startAt = own?.fixtureId && own.kickoff ? Date.parse(own.kickoff) : NaN;
  const early = feed === 'espn' && startAt <= now.getTime() && now.getTime() < startAt + GAME_LENGTH[sport] && canSettleEarly(bet);
  if (own && next && next > now && !(early && next.getTime() > now.getTime() + ESPN_RETRY_LIVE + MIN)) return { action: 'wait', at: next };
  // Classificação apostada na ida: procura a volta nos próximos dias, só na liga da ida.
  if (own?.firstLeg && !own.fixtureId) {
    const start = brDay(now);
    return { action: 'lookup', days: Array.from({ length: SECOND_LEG_DAYS }, (_, i) => shiftBrDay(start, i)), provider: feed,
      league: own.firstLeg.startsWith('espn:') ? own.firstLeg.split(':')[1] : null };
  }
  if (own?.fixtureId && own.kickoff) {
    const kickoff = new Date(own.kickoff);
    const due = new Date(kickoff.getTime() + (feed === 'espn' ? GAME_LENGTH[sport] - 15 * MIN : FIRST_CHECK_AFTER));
    if (due > now && !early) return { action: 'wait', at: due };
    return { action: 'result', day: brDay(kickoff), provider: feed, league: own.fixtureId.startsWith('espn:') ? own.fixtureId.split(':')[1] : null };
  }
  const kickoff = typedKickoff(bet);
  const made = new Date(bet.date);
  // Data de registro inválida e sem horário: não dá para saber o dia (e não pode derrubar a rodada das outras).
  if (!kickoff && !Number.isFinite(made.getTime())) return { action: 'skip' };
  // Com horário informado, só procura o jogo quando ele começa.
  if (kickoff && kickoff > now) return { action: 'wait', at: kickoff };
  const day = brDay(kickoff ?? made);
  // Sem horário informado, o jogo pode ser no dia do registro ou no seguinte.
  return { action: 'lookup', days: kickoff ? [day] : [day, shiftBrDay(day, 1)], provider: feed };
}

/** Tempo em que vale procurar de novo na ESPN um jogo que ela não achou (sem horário: desde o registro). */
const ESPN_RETRY_WINDOW = 48 * HOUR;

/**
 * A ESPN não achou o jogo antes (ou outra fonte ficou com ele): enquanto o jogo pode ser agora, procura de novo pelo nome.
 * Uma liga que não respondeu na hora não pode deixar a aposta parada para sempre. Devolve os dias, ou null.
 * Só grava se achar (quem chama não grava a falta de novo).
 */
export function espnRetryDays(bet: Bet, now: Date, sources: Sources): string[] | null {
  const sport = sportKind(bet.sport);
  if (!sources.espn || bet.status !== 'pending' || !sport || bet.prop) return null;
  const check = bet.autoCheck && bet.autoCheck.terms === betTerms(bet) ? bet.autoCheck : null;
  if (!check || check.provider === 'espn' && check.fixtureId) return null;
  if (check.state === 'manual' || check.state === 'settled' || check.state === 'postponed') return null;
  const missed = check.missed?.includes('espn') || (check.state === 'not_found' && check.provider === 'espn');
  if (!missed) return null;
  const kickoff = typedKickoff(bet) ?? (check.kickoff ? new Date(check.kickoff) : null);
  if (!kickoff && !Number.isFinite(new Date(bet.date).getTime())) return null;
  const since = now.getTime() - (kickoff ?? new Date(bet.date)).getTime();
  // Com horário: só entre o início e o fim provável mais a folga. Sem horário: até 48 h do registro.
  if (kickoff && (since < 0 || since > GAME_LENGTH[sport] + END_MARGIN)) return null;
  if (!(since < ESPN_RETRY_WINDOW)) return null;
  const day = brDay(kickoff ?? new Date(bet.date));
  return kickoff ? [day] : [day, shiftBrDay(day, 1)];
}

export type CheckUpdate = { autoCheck: AutoCheck; tipKickoff?: string } & Partial<Pick<Bet, 'status' | 'realizedProfit' | 'outcomeScenario' | 'bankrollTracked' | 'houseReturns'>>;

const FINAL: AutoCheckState[] = ['settled', 'manual', 'postponed'];
/** Marca para o aviso no celular quando a conferência chega a um fim (resultado, conferir à mão ou adiado). */
export function markPush<T extends CheckUpdate>(previous: AutoCheck | null | undefined, update: T): T & { pushPending?: boolean } {
  const reached = FINAL.includes(update.autoCheck.state) && !(previous && FINAL.includes(previous.state) && previous.state === update.autoCheck.state);
  return reached ? { ...update, pushPending: true } : update;
}

const scoreText = (s: NonNullable<ReturnType<typeof betScore>>) =>
  `${s.ft[0]} x ${s.ft[1]}` + (s.ht ? ` (1º tempo ${s.ht[0]} x ${s.ht[1]})` : '');

/** A aposta tem perna de jogador (gols, chutes, cartões do jogador): precisa da escalação da ESPN. */
export function needsPlayers(bet: Pick<Bet, 'type' | 'betType' | 'subBets' | 'event'>) {
  const texts = bet.type === 'single' ? [bet.betType ?? ''] : (bet.subBets ?? []).map(l => l.betType ?? '');
  // Jogador, corrida de escanteios, ordem dos gols e escanteios por tempo vêm do summary da ESPN (escalação + lances).
  return texts.some(t => {
    const m = parseMarket(t, bet.event)?.market;
    return !!m && (m.kind === 'player' || m.kind === 'race' || m.kind === 'goalOrder' || m.kind === 'scorerOrder' || (m.kind === 'stat' && m.period !== 'ft'));
  });
}

/** Com horário informado, o jogo tem de começar perto dele (cobre horário trocado de casa e atraso, não o jogo da véspera). */
const KICKOFF_SLACK = 6 * HOUR;

/**
 * O jogo pode ser o desta aposta, pelo horário. Com horário informado, começa perto dele.
 * Sem horário, não pode ter acabado antes de a aposta ser registrada: o mesmo time joga de novo dias depois.
 * (Data escolhida no calendário fica à meia-noite: vale o dia inteiro.)
 */
export function gameFits(bet: Pick<Bet, 'tipKickoff' | 'date' | 'sport'>, kickoffIso: string) {
  const at = Date.parse(kickoffIso), typed = typedKickoff(bet);
  if (!Number.isFinite(at)) return false;
  if (typed) return Math.abs(at - typed.getTime()) <= KICKOFF_SLACK;
  const made = new Date(bet.date).getTime();
  return !Number.isFinite(made) || at + GAME_LENGTH[sportKind(bet.sport) ?? 'football'] >= made;
}

/** Achou os times, mas em outro horário: diz qual jogo foi recusado, para a pessoa informar o horário. */
function refusedNote(bet: Bet, fixtures: Fixture[]): string | null {
  const out = fixtures.filter(f => !gameFits(bet, f.kickoff) && matchFixture(bet.event, [f])).sort((a, b) => b.kickoff.localeCompare(a.kickoff))[0];
  if (!out) return null;
  const game = `${out.home} x ${out.away}, ${brKickoff(new Date(out.kickoff)).replace(/^\d{4}-(\d\d)-(\d\d)T/, '$2/$1 às ')}`;
  return typedKickoff(bet) ? `Só achei ${game}, longe do horário informado. Confira o horário do jogo.`
    : `Só achei ${game}, que já tinha acabado quando você registrou. Informe o horário do seu jogo.`;
}

/** O jogo da aposta numa lista: o já achado antes (pelo id) ou o que bate com o evento. */
export function fixtureFor(bet: Bet, fixtures: Fixture[], provider: ProviderId): { fixture: Fixture; swapped: boolean } | null {
  const prior = bet.autoCheck && bet.autoCheck.terms === betTerms(bet) ? bet.autoCheck : null;
  const known = prior?.fixtureId ? fixtures.find(f => f.id === prior.fixtureId && f.provider === provider) : undefined;
  if (known) return { fixture: known, swapped: Boolean(prior?.swapped) };
  // Procurando o jogo de volta: qualquer jogo dos dois times depois da ida.
  if (prior?.firstLeg && !prior.fixtureId) {
    const after = prior.kickoff ? Date.parse(prior.kickoff) : 0;
    return matchFixture(bet.event, fixtures.filter(f => f.id !== prior.firstLeg && Date.parse(f.kickoff) > after + 12 * HOUR));
  }
  return matchFixture(bet.event, fixtures.filter(f => gameFits(bet, f.kickoff)), typedKickoff(bet) ?? undefined);
}

/** Id do jogo na ESPN ("espn:eng.1:401879209" → liga e evento). */
export const espnEventOf = (id?: string | null) => {
  const m = /^espn:([^:]+):(\d+)$/.exec(id ?? '');
  return m ? { league: m[1], event: m[2] } : null;
};

/**
 * Aposta de jogador (ou P.A. com 2 gols ou mais de cada lado, que depende da ordem dos gols) com o jogo já encerrado na ESPN (ou rolando, quando ela pode fechar antes):
 * junta a escalação com os números de cada jogador.
 * Devolve a lista como veio quando não precisa; null quando a busca da escalação falhou (tenta de novo depois).
 */
export async function withLineups(bet: Bet, fixtures: Fixture[], provider: ProviderId,
  get: (league: string, event: string, final: boolean) => Promise<Lineups | null>): Promise<Fixture[] | null> {
  const players = needsPlayers(bet);
  if (provider !== 'espn' || !(players || hasPaWin(bet))) return fixtures;
  const m = fixtureFor(bet, fixtures, provider);
  if (!players && !(m?.fixture.ft && Math.min(m.fixture.ft.home, m.fixture.ft.away) >= PA_LEAD)) return fixtures;
  const id = espnEventOf(m?.fixture.id);
  const final = m?.fixture.status === 'finished';
  if (!m || !id || !(final || (m.fixture.status === 'live' && canSettleEarly(bet)))) return fixtures;
  try {
    const lineups = await get(id.league, id.event, final);
    return fixtures.map(f => f === m.fixture ? { ...f, players: lineups } : f);
  } catch { return null; }
}

/** Resultado de uma busca de jogos: devolve o que gravar na aposta. */
export function applyFixtures(bet: Bet, fixtures: Fixture[], now: Date, provider: ProviderId): CheckUpdate {
  const terms = betTerms(bet);
  const prior = bet.autoCheck && bet.autoCheck.terms === terms ? bet.autoCheck : null;
  const kickoff = typedKickoff(bet) ?? undefined;
  const match = fixtureFor(bet, fixtures, provider);
  const sport = sportKind(bet.sport) ?? 'football';
  const base = { terms, provider, note: null, missed: prior?.missed ?? null } satisfies Partial<AutoCheck>;
  // A gravação junta com o que já estava lá: sem isto, sobrava o jogo achado antes de a pessoa corrigir a aposta.
  const noGame = { fixtureId: null, kickoff: null, fixture: null, hitAt: null } satisfies Partial<AutoCheck>;
  const refused = match ? null : refusedNote(bet, fixtures);
  if (!match && prior?.firstLeg && !prior.fixtureId) {
    const since = prior.kickoff ? now.getTime() - Date.parse(prior.kickoff) : 0;
    return { autoCheck: since > SECOND_LEG_WITHIN
      ? { ...prior, state: 'manual', nextCheckAt: null, note: 'Não achei o jogo de volta na ESPN. Confira a classificação à mão.' }
      : { ...prior, nextCheckAt: new Date(now.getTime() + SECOND_LEG_RETRY).toISOString() } };
  }
  if (!match && provider === 'espn') {
    const since = prior?.kickoff ? now.getTime() - new Date(prior.kickoff).getTime() : 0;
    // Já tinha o jogo: pode ter sido só uma liga que não respondeu agora.
    if (prior?.provider === 'espn' && prior.fixtureId && since < ESPN_LOST_AFTER)
      return { autoCheck: { ...prior, ...base, nextCheckAt: new Date(now.getTime() + RETRY_LIVE).toISOString() } };
    // A ESPN não cobre este jogo: passa para a próxima fonte.
    return { autoCheck: { ...base, ...noGame, state: refused ? 'not_found' : 'waiting', note: refused, nextCheckAt: null, missed: [...new Set([...(prior?.missed ?? []), 'espn' as const])] } };
  }
  if (!match) {
    const age = now.getTime() - (kickoff ?? new Date(bet.date)).getTime();
    return { autoCheck: { ...base, ...noGame, state: 'not_found', nextCheckAt: age > GIVE_UP_AFTER ? null : new Date(now.getTime() + RETRY_NOT_FOUND).toISOString(),
      note: refused ?? 'Jogo não encontrado na fonte. Confira se o evento está como "Time A x Time B" e se a liga é coberta.' } };
  }
  const f = match.fixture;
  // A fonte que achou o jogo sai da lista das que não tinham (a ESPN pode achar numa segunda busca).
  const stillMissed = (prior?.missed ?? []).filter(p => p !== provider);
  const fixtureInfo = { ...base, missed: stillMissed.length ? stillMissed : null, fixtureId: f.id, kickoff: f.kickoff, swapped: match.swapped,
    fixture: `${f.home} x ${f.away}${f.competition ? ' · ' + f.competition : ''}` };
  const withKickoff = bet.tipKickoff ? {} : { tipKickoff: brKickoff(new Date(f.kickoff)) };
  if (f.status === 'postponed' || f.status === 'cancelled') {
    return { ...withKickoff, autoCheck: { ...fixtureInfo, terms: betTerms({ ...bet, ...withKickoff }), state: 'postponed', nextCheckAt: null,
      note: f.status === 'postponed' ? 'Jogo adiado. Confira a regra da casa para anulação.' : 'Jogo cancelado ou abandonado. Confira a regra da casa.' } };
  }
  const due = new Date(new Date(f.kickoff).getTime() + (provider === 'espn' ? GAME_LENGTH[sport] - 15 * MIN : FIRST_CHECK_AFTER));
  if (f.status !== 'finished' || (!f.ft && !f.extraTime)) {
    const info = { ...fixtureInfo, terms: betTerms({ ...bet, ...withKickoff }) };
    const early = provider === 'espn' && canSettleEarly(bet);
    // Já bateu ao vivo: fecha quando continua batido alguns minutos depois (VAR), sem esperar o fim.
    const hit = early ? earlySettlement(bet, f, match.swapped) : null;
    if (hit) {
      const seen = prior?.hitAt && prior.fixtureId === f.id ? Date.parse(prior.hitAt) : NaN;
      if (Number.isFinite(seen) && now.getTime() - seen >= EARLY_CONFIRM) return closedEarly(bet, hit, f, info, withKickoff, now, prior!.hitAt!);
      return { ...withKickoff, autoCheck: { ...info, state: 'scheduled', hitAt: Number.isFinite(seen) ? prior!.hitAt! : now.toISOString(),
        nextCheckAt: new Date(now.getTime() + EARLY_CONFIRM).toISOString() } };
    }
    const over = now.getTime() > new Date(f.kickoff).getTime() + GAME_LENGTH[sport] + END_MARGIN;
    let at = due > now ? due : new Date(now.getTime() + (over ? RETRY_NOT_FOUND : provider === 'espn' ? ESPN_RETRY_LIVE : RETRY_LIVE));
    // Dentro do tempo provável do jogo, olha a cada poucos minutos (a ESPN é grátis); depois segue o ritmo de sempre.
    if (early && now.getTime() < new Date(f.kickoff).getTime() + GAME_LENGTH[sport]) {
      const soon = new Date(Math.max(now.getTime(), new Date(f.kickoff).getTime()) + ESPN_RETRY_LIVE);
      if (soon < at) at = soon;
    }
    return { ...withKickoff, autoCheck: { ...info, state: 'scheduled', hitAt: null, nextCheckAt: at.toISOString() } };
  }
  return finish(bet, f, match.swapped, fixtureInfo, withKickoff, now);
}

/** Resultado gravado na aposta. Na surebet, o retorno fica na casa que bateu (houseReturns); o saldo das casas não muda. */
function settledFields(bet: Bet, result: Extract<Settlement, { ok: true }>) {
  return { status: result.status, realizedProfit: result.realizedProfit, bankrollTracked: false, houseReturns: result.returns ?? null,
    outcomeScenario: bet.type === 'pa_surebet' && result.status === 'won' ? 'standard' as const : null };
}

type EarlyHit = NonNullable<ReturnType<typeof earlySettlement>>;

/** Aposta que bateu com o jogo rolando: grava o green como no fim do jogo, com o placar da hora em que fechou. */
function closedEarly(bet: Bet, hit: EarlyHit, f: Fixture, info: Omit<AutoCheck, 'state'>, withKickoff: { tipKickoff?: string }, now: Date, hitAt: string): CheckUpdate {
  const { result } = hit;
  const score = `${hit.score.ft[0]} x ${hit.score.ft[1]}` + (f.clock ? ` (fechada ao vivo, ${f.clock})` : ' (fechada ao vivo)');
  return {
    ...withKickoff,
    ...settledFields(bet, result),
    autoCheck: { ...info, state: 'settled', nextCheckAt: null, score, legs: result.legs, settledAt: now.toISOString(), hitAt },
  };
}

/**
 * Painel ao vivo (app aberto): a aposta já bateu com o jogo que ele está mostrando.
 * `since`: quando o painel viu batida pela primeira vez; fecha depois de EARLY_CONFIRM. null quando não fecha agora.
 */
export function liveClose(bet: Bet, f: Fixture, swapped: boolean, now: Date, since: number): CheckUpdate | null {
  if (bet.status !== 'pending' || f.provider !== 'espn' || now.getTime() - since < EARLY_CONFIRM) return null;
  const hit = earlySettlement(bet, f, swapped);
  if (!hit) return null;
  const prior = bet.autoCheck && bet.autoCheck.terms === betTerms(bet) ? bet.autoCheck : null;
  const withKickoff = bet.tipKickoff ? {} : { tipKickoff: brKickoff(new Date(f.kickoff)) };
  const info: Omit<AutoCheck, 'state'> = { ...(prior ?? {}), terms: betTerms({ ...bet, ...withKickoff }), provider: 'espn', note: null,
    fixtureId: f.id, kickoff: f.kickoff, swapped, fixture: `${f.home} x ${f.away}${f.competition ? ' · ' + f.competition : ''}`,
    missed: (prior?.missed ?? []).filter(p => p !== 'espn') };
  if (!info.missed!.length) info.missed = null;
  return closedEarly(bet, hit, f, info, withKickoff, now, new Date(since).toISOString());
}

function finish(bet: Bet, f: Fixture, swapped: boolean, fixtureInfo: Omit<AutoCheck, 'state'>, withKickoff: { tipKickoff?: string }, now: Date): CheckUpdate {
  const updatedTerms = betTerms({ ...bet, ...withKickoff });
  const legs = bet.type === 'single' ? [bet.betType ?? ''] : (bet.subBets ?? []).map(l => l.betType ?? '');
  const kinds = legs.map(t => parseMarket(t, bet.event)?.market.kind);
  // Só classificação: não precisa do placar dos 90 minutos.
  const score = betScore(f, swapped, kinds.length > 0 && kinds.every(k => k === 'qualify'));
  if (!score) {
    return { ...withKickoff, autoCheck: { ...fixtureInfo, terms: updatedTerms, state: 'manual', nextCheckAt: null,
      note: 'O jogo foi para a prorrogação e a fonte não separou o placar dos 90 minutos.' } };
  }
  // Classificação apostada no jogo de ida: espera a volta, que decide.
  if (score.knockout?.leg === 1 && fixtureInfo.provider === 'espn' && kinds.includes('qualify')) {
    return { ...withKickoff, autoCheck: { ...fixtureInfo, terms: updatedTerms, state: 'scheduled', fixtureId: null, firstLeg: f.id, score: scoreText(score),
      nextCheckAt: new Date(now.getTime() + SECOND_LEG_RETRY).toISOString(), note: 'Jogo de ida. A classificação sai no jogo de volta.' } };
  }
  const result = settleFromScore(bet, score);
  // A ESPN marca quem passou de fase depois do jogo: espera até 2 dias antes de deixar para o usuário.
  if (!result.ok && kinds.includes('qualify') && !score.knockout?.advanced && fixtureInfo.provider === 'espn' && sportKind(bet.sport) === 'football' && now.getTime() - new Date(f.kickoff).getTime() < QUALIFY_WAIT) {
    return { ...withKickoff, autoCheck: { ...fixtureInfo, terms: updatedTerms, state: 'scheduled', score: scoreText(score),
      nextCheckAt: new Date(now.getTime() + QUALIFY_RETRY).toISOString(), note: 'Esperando a ESPN marcar quem se classificou.' } };
  }
  if (!result.ok) {
    return { ...withKickoff, autoCheck: { ...fixtureInfo, terms: updatedTerms, state: 'manual', nextCheckAt: null, score: scoreText(score), note: result.reason } };
  }
  return {
    ...withKickoff,
    ...settledFields(bet, result),
    autoCheck: { ...fixtureInfo, terms: updatedTerms, state: 'settled', nextCheckAt: null, score: scoreText(score), legs: result.legs, settledAt: now.toISOString() },
  };
}

const dayGap = (a: string, b: string) => Math.round(Math.abs(Date.parse(a + 'T12:00:00Z') - Date.parse(b + 'T12:00:00Z')) / (24 * HOUR));

/** Resultado de uma busca na SerpApi para uma aposta: o que gravar. Cada chamada conta uma busca gasta. */
export function applySerp(bet: Bet, fixtures: Fixture[], now: Date): CheckUpdate {
  const terms = betTerms(bet);
  const sport = sportKind(bet.sport) ?? 'football';
  const prior = bet.autoCheck && bet.autoCheck.terms === terms ? bet.autoCheck : null;
  const tries = (prior?.provider === 'serpapi' ? prior.serpTries ?? 0 : 0) + 1;
  const last = tries >= SERP_MAX_TRIES;
  const kickoff = typedKickoff(bet) ?? (prior?.kickoff ? new Date(prior.kickoff) : null);
  // Só vale o jogo do dia certo: a busca pode mostrar o confronto anterior entre os dois times.
  const near = kickoff ? { ...bet, tipKickoff: brKickoff(kickoff) } : bet;
  const candidates = fixtures.filter(f => f.timeKnown !== false ? gameFits(near, f.kickoff)
    // A fonte deu só o dia: com horário informado, o mesmo dia; sem horário, do dia seguinte ao registro em diante se o jogo já acabou.
    : kickoff ? dayGap(brDay(new Date(f.kickoff)), brDay(kickoff)) === 0
      : brDay(new Date(f.kickoff)) > brDay(new Date(bet.date)) || (f.status !== 'finished' && brDay(new Date(f.kickoff)) === brDay(new Date(bet.date))));
  const match = matchFixture(bet.event, candidates, kickoff ?? undefined);
  const base = { terms, provider: 'serpapi' as const, serpTries: tries, note: null };
  const retry = (ms: number, note: string): CheckUpdate => last
    ? { autoCheck: { ...prior, ...base, state: 'manual', nextCheckAt: null, note } }
    : { autoCheck: { ...prior, ...base, state: prior?.kickoff ? 'scheduled' : 'not_found', nextCheckAt: new Date(now.getTime() + ms).toISOString(), note: prior?.kickoff ? null : note } };
  if (!match) return retry(SERP_RETRY_MISSING, 'A busca do Google não mostrou este jogo na data certa. Confira o evento como "Time A x Time B".');
  const f = match.fixture;
  const fixtureInfo = { ...base, fixtureId: f.id, kickoff: f.kickoff, swapped: match.swapped,
    fixture: `${f.home} x ${f.away}${f.competition ? ' · ' + f.competition : ''}` };
  const withKickoff = bet.tipKickoff || f.timeKnown === false ? {} : { tipKickoff: brKickoff(new Date(f.kickoff)) };
  const withTerms = { ...fixtureInfo, terms: betTerms({ ...bet, ...withKickoff }) };
  if (f.status === 'postponed' || f.status === 'cancelled') {
    return { ...withKickoff, autoCheck: { ...withTerms, state: 'postponed', nextCheckAt: null,
      note: f.status === 'postponed' ? 'Jogo adiado. Confira a regra da casa para anulação.' : 'Jogo cancelado ou abandonado. Confira a regra da casa.' } };
  }
  if (f.status === 'finished') return finish(bet, f, match.swapped, withTerms, withKickoff, now);
  const end = new Date(new Date(f.kickoff).getTime() + GAME_LENGTH[sport]);
  if (f.status === 'scheduled' && f.timeKnown !== false && end > now) {
    // Descobriu o horário: a próxima busca fica para depois do fim do jogo.
    return { ...withKickoff, autoCheck: { ...withTerms, state: 'scheduled', nextCheckAt: end.toISOString() } };
  }
  if (last) return { ...withKickoff, autoCheck: { ...withTerms, state: 'manual', nextCheckAt: null, note: 'O jogo ainda não tinha terminado nas buscas. Finalize à mão.' } };
  return { ...withKickoff, autoCheck: { ...withTerms, state: 'scheduled', nextCheckAt: new Date(now.getTime() + SERP_RETRY_LIVE).toISOString() } };
}

export function autoCheckText(bet: Bet): string | null {
  const c = bet.autoCheck;
  if (!c || (bet.status === 'pending' && c.terms !== betTerms(bet))) return null;
  const at = (iso?: string | null) => iso ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '';
  switch (c.state) {
    case 'settled': {
      const hit = bet.type === 'single' ? [] : (c.legs ?? []).filter(l => l.outcome === 'win' || l.outcome === 'half_win').map(l => l.label);
      return `Conferida sozinha: ${c.score ?? ''}${c.fixture ? ' · ' + c.fixture : ''}${hit.length ? ' · bateu em ' + hit.join(' e ') : ''}`;
    }
    case 'scheduled': return c.firstLeg && !c.fixtureId ? `Ida: ${c.score ?? ''} · a classificação sai no jogo de volta`
      : `Jogo ${at(c.kickoff)} · confere sozinha a partir de ${at(c.nextCheckAt)}`;
    case 'waiting': return 'Aguardando a conferência automática';
    case 'not_found': return c.note ?? 'Jogo não encontrado na fonte.';
    case 'postponed': return c.note ?? 'Jogo adiado.';
    case 'manual': return `Conferir à mão${c.score ? ' (placar ' + c.score + ')' : ''}: ${c.note ?? ''}`;
  }
}
