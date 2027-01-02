// Jogos recentes, desfalques e jogadores importantes dos dois times de um jogo de futebol ou da NBA, na ESPN (sem chave),
// para a avaliação antes de salvar. Acha o jogo no scoreboard do dia, pega o calendário de cada time,
// a lista de desfalques da liga e o summary de cada jogo (estatística, placar do intervalo, escalação e box score).
// Não é uma API oficial: pode mudar sem aviso. O parse é puro e testado; a rede fica nas funções async.

import { espnDay } from './espn-feed';
import { espnLeagueOf, matchFixture, type Fixture } from './fixtures';
import { fromEspnRosters, type PlayerLine } from './player-market';
import type { TeamStats } from './settle';
import { FORM_GAMES, type GameForm, type TeamGame } from '../bets/evaluate';
import { nbaSquad, soccerSquad, type InjuryRow, type NbaLine } from '../bets/squad';
import { plain } from './market';

const SITE = 'https://site.api.espn.com/apis/site/v2/sports';

const int = (v: unknown): number | null => {
  const raw = v && typeof v === 'object' ? (v as any).value ?? (v as any).displayValue : v;
  const x = typeof raw === 'number' ? raw : typeof raw === 'string' && /^\d+(\.0+)?$/.test(raw.trim()) ? Number(raw) : NaN;
  return Number.isFinite(x) && x >= 0 ? Math.round(x) : null;
};
const idOf = (c: any) => String(c?.team?.id ?? c?.id ?? '');

/** Um jogo do calendário do time, encerrado. */
export type ScheduleGame = { eventId: string; date: string; home: boolean; opponent: string; gf: number; ga: number; opponentId?: string; league?: string | null; friendly?: boolean };

/** Jogos encerrados do calendário do time antes de `before`, do mais novo para o mais antigo. */
export function fromEspnSchedule(body: any, teamId: string, before: Date): ScheduleGame[] {
  const out: ScheduleGame[] = [];
  for (const ev of Array.isArray(body?.events) ? body.events : []) {
    const c = ev?.competitions?.[0];
    const teams = Array.isArray(c?.competitors) ? c.competitors : [];
    const me = teams.find((t: any) => idOf(t) === teamId), them = teams.find((t: any) => idOf(t) !== teamId);
    const type = c?.status?.type ?? ev?.status?.type ?? {};
    const done = type.completed === true || type.state === 'post';
    const date = String(c?.date ?? ev?.date ?? '');
    if (!me || !them || !done || !date || new Date(date).getTime() >= before.getTime()) continue;
    const gf = int(me.score), ga = int(them.score);
    if (gf === null || ga === null) continue;
    // Pré-temporada da NBA não conta.
    if (String(ev?.seasonType?.type ?? ev?.seasonType?.id ?? '') === '1' && /pre/i.test(String(ev?.seasonType?.name ?? ''))) continue;
    const slug = typeof ev?.league?.slug === 'string' && /^[a-z0-9._-]{2,60}$/i.test(ev.league.slug) ? ev.league.slug as string : null;
    out.push({ eventId: String(ev.id ?? c?.id ?? ''), ...(slug ? { league: slug } : {}), ...(/friendl|amistos/i.test(`${slug ?? ''} ${ev?.league?.name ?? ''} ${ev?.season?.displayName ?? ''} ${ev?.seasonType?.name ?? ''}`) ? { friendly: true } : {}),
      opponentId: idOf(them), date: new Date(date).toISOString(), home: me.homeAway === 'home',
      opponent: String(them.team?.displayName ?? them.team?.name ?? ''), gf, ga });
  }
  const seen = new Set<string>();
  return out.filter(g => g.eventId && !seen.has(g.eventId) && !!seen.add(g.eventId)).sort((a, b) => b.date.localeCompare(a.date));
}

/** Estatística, placar do intervalo e jogadores de um time num jogo (summary da ESPN). */
export type GameDetail = { stats: { for: TeamStats; against: TeamStats } | null; ht: { gf: number; ga: number } | null; players: PlayerLine[] | null };

export function fromEspnGameSummary(body: any, teamId: string): GameDetail {
  const box: any[] = Array.isArray(body?.boxscore?.teams) ? body.boxscore.teams : [];
  const head: any[] = Array.isArray(body?.header?.competitions?.[0]?.competitors) ? body.header.competitions[0].competitors : [];
  const meHead = head.find(c => idOf(c) === teamId), themHead = head.find(c => idOf(c) !== teamId);
  const stat = (t: any, name: string) => {
    const row = Array.isArray(t?.statistics) ? t.statistics.find((s: any) => s?.name === name) : null;
    return row ? int(String(row.displayValue ?? row.value ?? '').replace(/\.0+$/, '')) : null;
  };
  // Cartões: do box score; sem ele, dos lances-chave (amarelo e vermelho por time).
  const events: any[] = Array.isArray(body?.keyEvents) ? body.keyEvents : [];
  const cardEvents = events.filter(e => /yellow|red/i.test(String(e?.type?.type ?? e?.type?.text ?? '')));
  const cardsFrom = (id: string, red: boolean) => cardEvents.length ? cardEvents.filter(e => String(e?.team?.id ?? '') === id
    && (red ? /red/i.test(String(e?.type?.type ?? e?.type?.text)) : /yellow/i.test(String(e?.type?.type ?? e?.type?.text)) && !/red/i.test(String(e?.type?.type ?? e?.type?.text)))).length : null;
  const teamStats = (t: any): TeamStats => {
    const id = idOf(t);
    return {
      corners: stat(t, 'wonCorners'), fouls: stat(t, 'foulsCommitted'), shots: stat(t, 'totalShots'), shotsOnTarget: stat(t, 'shotsOnTarget'),
      cards: stat(t, 'yellowCards') ?? cardsFrom(id, false), red: stat(t, 'redCards') ?? cardsFrom(id, true),
    };
  };
  const meBox = box.find(t => idOf(t) === teamId), themBox = box.find(t => idOf(t) !== teamId);
  const stats = meBox && themBox ? { for: teamStats(meBox), against: teamStats(themBox) } : null;
  const first = (c: any) => Array.isArray(c?.linescores) && c.linescores.length >= 2 ? int(c.linescores[0]) : null;
  const hf = first(meHead), ha = first(themHead);
  const ht = hf !== null && ha !== null ? { gf: hf, ga: ha } : null;
  let players: PlayerLine[] | null = null;
  const lineups = fromEspnRosters(body);
  if (lineups) {
    const side = meHead?.homeAway === 'away' ? 'away' : meHead?.homeAway === 'home' ? 'home' : null;
    players = side ? lineups[side] : null;
  }
  return { stats, ht, players };
}

/** Últimos jogos para a conta: sem amistoso quando sobram jogos valendo. */
export function recentGames(list: ScheduleGame[], max = FORM_GAMES): ScheduleGame[] {
  const seen = new Set<string>();
  const all = list.filter(g => !seen.has(g.eventId) && !!seen.add(g.eventId)).sort((a, b) => b.date.localeCompare(a.date));
  const real = all.filter(g => !g.friendly);
  return (real.length >= 5 ? real : all).slice(0, max);
}

/** Lista de desfalques da liga: os do time, [] quando a lista veio e o time não tem nenhum, null quando a liga não traz a lista. */
export function fromEspnInjuries(body: any, teamId: string, teamName: string): InjuryRow[] | null {
  const teams: any[] = Array.isArray(body?.injuries) ? body.injuries : [];
  if (!teams.length) return null;
  const team = teams.find(t => String(t?.id ?? t?.team?.id ?? '') === teamId) ?? teams.find(t => plain(String(t?.displayName ?? t?.team?.displayName ?? '')) === plain(teamName));
  const rows: InjuryRow[] = [];
  for (const x of Array.isArray(team?.injuries) ? team.injuries : []) {
    const a = x?.athlete, name = String(a?.displayName ?? a?.fullName ?? '');
    if (!name) continue;
    // O id do jogador costuma vir só no link do perfil (".../id/4873201/asa-newell").
    const link = (Array.isArray(a?.links) ? a.links : []).map((l: any) => /\/id\/(\d+)/.exec(String(l?.href ?? ''))?.[1]).find(Boolean);
    rows.push({ id: a?.id ? String(a.id) : link ?? null, name, status: String(x?.status ?? x?.type?.description ?? x?.type?.name ?? ''), returnDate: x?.details?.returnDate ?? null });
  }
  return rows;
}

const toNum = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
/** Jogadores e faltas de um time num jogo da NBA (summary da ESPN). */
export function fromNbaGameSummary(body: any, teamId: string): { players: NbaLine[] | null; stats: { for: TeamStats; against: TeamStats } | null } {
  const players: NbaLine[] = [];
  const team = (Array.isArray(body?.boxscore?.players) ? body.boxscore.players : []).find((t: any) => idOf(t) === teamId);
  for (const group of Array.isArray(team?.statistics) ? team.statistics : []) {
    const keys: string[] = Array.isArray(group?.keys) ? group.keys : [];
    const at = (k: string) => keys.indexOf(k);
    for (const a of Array.isArray(group?.athletes) ? group.athletes : []) {
      const st: unknown[] = Array.isArray(a?.stats) ? a.stats : [];
      if (!a?.athlete?.id || a.didNotPlay || !st.length) continue;
      const v = (k: string) => at(k) >= 0 ? toNum(st[at(k)]) : 0;
      players.push({ id: String(a.athlete.id), name: String(a.athlete.displayName ?? ''), min: v('minutes'), pts: v('points'), reb: v('rebounds'), ast: v('assists') });
    }
  }
  const box: any[] = Array.isArray(body?.boxscore?.teams) ? body.boxscore.teams : [];
  const fouls = (t: any) => { const row = (Array.isArray(t?.statistics) ? t.statistics : []).find((x: any) => x?.name === 'fouls'); return row ? int(row.displayValue ?? row.value) : null; };
  const me = box.find(t => idOf(t) === teamId), them = box.find(t => idOf(t) !== teamId);
  return { players: players.length ? players : null, stats: me && them ? { for: { fouls: fouls(me) }, against: { fouls: fouls(them) } } : null };
}

/** Confrontos anteriores entre os dois times (summary do jogo, futebol), do ponto de vista do time 1. */
export function fromHeadToHead(body: any, id1: string, id2: string): { date: string; gf: number; ga: number }[] {
  const out = new Map<string, { date: string; gf: number; ga: number }>();
  for (const t of Array.isArray(body?.headToHeadGames) ? body.headToHeadGames : []) for (const ev of Array.isArray(t?.events) ? t.events : []) {
    const h = String(ev?.homeTeamId ?? ''), a = String(ev?.awayTeamId ?? ''), hs = int(ev?.homeTeamScore), as = int(ev?.awayTeamScore), date = String(ev?.gameDate ?? '');
    if (hs === null || as === null || !Number.isFinite(Date.parse(date)) || !((h === id1 && a === id2) || (h === id2 && a === id1))) continue;
    out.set(String(ev.id ?? date), { date: new Date(date).toISOString(), ...(h === id1 ? { gf: hs, ga: as } : { gf: as, ga: hs }) });
  }
  return [...out.values()];
}

// ---- Rede (servidor) ----

const cache = new Map<string, { at: number; body: unknown }>();
const TTL = 30 * 60_000;
// A ESPN nega tudo por um tempo quando recebe pedidos demais: insistir só aumenta a espera
const DENIED_PAUSE = 60_000;
let deniedUntil = 0;
async function get(url: string, ttl = TTL, keep = true) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < ttl) return hit.body as any;
  if (Date.now() < deniedUntil) throw new Error('ESPN negou os pedidos há pouco');
  const res = await fetch(url, { cache: 'no-store', headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
  if (res.status === 403 || res.status === 429) deniedUntil = Date.now() + DENIED_PAUSE;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = await res.json();
  if (!keep) return body;
  cache.set(url, { at: Date.now(), body });
  if (cache.size > 400) cache.delete(cache.keys().next().value!);
  return body;
}

export type FormSport = 'football' | 'basketball';

/** Jogos encerrados do time: a temporada atual e, quando pedido ou quando faltam jogos, a passada. null se nada respondeu. */
async function schedule(sport: FormSport, league: string, teamId: string, before: Date, past: boolean, max: number): Promise<ScheduleGame[] | null> {
  const base = (l: string) => `${SITE}/${sport === 'football' ? `soccer/${l}` : 'basketball/nba'}/teams/${encodeURIComponent(teamId)}/schedule`;
  // Futebol: "all" traz todas as competições; a liga do jogo entra junto para o caso de faltar algum.
  const urls = sport === 'football' ? [...new Set(['all', league])].map(base) : [`${base(league)}?seasontype=2`, base(league)];
  const bodies = await Promise.all(urls.map(u => get(u).catch(() => null)));
  if (bodies.every(b => b === null)) return null;
  let games = bodies.flatMap(b => b ? fromEspnSchedule(b, teamId, before) : []);
  const last = bodies.find((b, i) => b && (sport !== 'football' || i === urls.length - 1)) ?? bodies.find(Boolean);
  const year = Number(last?.requestedSeason?.year ?? last?.season?.year);
  if ((past || recentGames(games, max).length < max) && Number.isInteger(year)) {
    const url = sport === 'football' ? `${base(league)}?season=${year - 1}` : `${base(league)}?season=${year - 1}&seasontype=2`;
    try { games = [...games, ...fromEspnSchedule(await get(url), teamId, before)]; } catch { /* segue com a atual */ }
  }
  return games;
}

async function summary(sport: FormSport, leagues: string[], eventId: string, ttl = TTL, keep = true): Promise<any | null> {
  if (!/^\d{3,12}$/.test(eventId)) return null;
  for (const l of [...new Set(leagues)]) {
    try { return await get(`${SITE}/${sport === 'football' ? `soccer/${l}` : 'basketball/nba'}/summary?event=${eventId}`, ttl, keep); } catch { /* tenta a próxima liga */ }
  }
  return null;
}

/** O que a conta usa de um jogo mais antigo que os 10 últimos. */
export type OldDetail = Pick<GameDetail, 'stats' | 'ht'>;

/** Abre um jogo antigo de futebol. Falha quando a ESPN não responde, para quem guarda o resultado não guardar o vazio. */
export async function oldDetail(leagues: string[], eventId: string, teamId: string): Promise<OldDetail> {
  const body = await summary('football', leagues, eventId, 0, false);
  if (!body) throw new Error('sem resposta da ESPN');
  const { stats, ht } = fromEspnGameSummary(body, teamId);
  return { stats, ht };
}

const OLD_AT_ONCE = 6;
/**
 * Os jogos do 11º em diante, poucos por vez. Os que passam de 20 são sobra: só abre se faltou escanteio em algum dos 20.
 * O calendário já dá o placar final; aqui vêm o escanteio e o placar do intervalo.
 */
export async function oldDetails(games: ScheduleGame[], recent: (GameDetail | null)[], open: (g: ScheduleGame) => Promise<OldDetail>): Promise<(GameDetail | null)[]> {
  const out: (GameDetail | null)[] = games.map(() => null);
  const load = async (from: number, to: number) => {
    let next = from;
    await Promise.all(Array.from({ length: OLD_AT_ONCE }, async () => {
      while (next < to) { const i = next++; out[i] = await open(games[i]).then(d => ({ ...d, players: null }), () => null); }
    }));
  };
  const main = Math.min(games.length, FORM_GAMES);
  await load(0, main);
  const missing = [...recent, ...out.slice(0, main)].filter(d => d?.stats?.for.corners == null).length;
  await load(main, Math.min(games.length, main + missing));
  return out;
}

/**
 * Acha o jogo da aposta num dos dias (de Brasília) e devolve os últimos jogos, os jogadores importantes e os desfalques dos dois times.
 * players = manda também os números de cada jogador em cada jogo (aposta de jogador do futebol).
 * max = quantos jogos de cada time. Passando de 10, os mais antigos vêm sem jogadores, abertos por `old` (a rota passa a versão que guarda).
 */
export async function gameForm(sport: FormSport, event: string, days: string[], players: boolean, near?: Date, max = FORM_GAMES, old: typeof oldDetail = oldDetail): Promise<GameForm | { error: string }> {
  let found: { fixture: Fixture; swapped: boolean } | null = null;
  let answered = false;
  for (const day of days) {
    const feed = await espnDay(day, sport).catch(() => null);
    if (!feed) continue;
    answered = true;
    found = matchFixture(event, feed.fixtures, near);
    if (found) break;
  }
  if (!found) return { error: answered ? `Não achei esse jogo na ESPN${sport === 'basketball' ? ' (no basquete, só NBA)' : ''}. Confira o nome dos times e o horário do jogo.` : 'Não consegui consultar a ESPN agora.' };
  const { fixture: f, swapped } = found;
  const league = espnLeagueOf(f.id);
  if (!league || !f.teamIds) return { error: 'A ESPN não trouxe os times desse jogo.' };
  const soccer = sport === 'football';
  const notes: string[] = [];
  const ids = swapped ? [f.teamIds.away, f.teamIds.home] : [f.teamIds.home, f.teamIds.away];
  const names = swapped ? [f.away, f.home] : [f.home, f.away];
  const logos = swapped ? [f.logos?.away, f.logos?.home] : [f.logos?.home, f.logos?.away];
  const kickoff = new Date(f.kickoff);
  const eventId = f.id.split(':').at(-1)!;
  const [lists, injuryBody, game] = await Promise.all([
    Promise.all(ids.map((id, i) => schedule(sport, league, id, kickoff, i === 0, max))),
    soccer && league === 'all' ? null : get(`${SITE}/${soccer ? `soccer/${league}` : 'basketball/nba'}/injuries`, 10 * 60_000).catch(() => null),
    summary(sport, [league], eventId, 60_000),
  ]);
  if (lists.every(l => l === null)) return { error: 'Não consegui buscar os jogos anteriores na ESPN agora.' };
  const recent = lists.map(l => recentGames(l ?? [], max));
  const bodies = await Promise.all(recent.map(games => Promise.all(games.slice(0, FORM_GAMES).map(g => summary(sport, [g.league ?? league, league, 'all'], g.eventId)))));
  if (recent.flat().length && bodies.flat().every(b => !b)) notes.push('Não consegui abrir os detalhes dos jogos anteriores na ESPN.');

  const lineups = soccer && game ? fromEspnRosters(game) : null;
  const sideOf = (i: number): 'home' | 'away' => (i === 0) !== swapped ? 'home' : 'away';
  const recentDetails = soccer ? bodies.map((list, i) => list.map(b => b ? fromEspnGameSummary(b, ids[i]) : null)) : [];
  const older = await Promise.all(recentDetails.map((list, i) => oldDetails(recent[i].slice(FORM_GAMES), list, g => old([g.league ?? league, league, 'all'], g.eventId, ids[i]))));
  const built = recent.map((games, i) => {
    const id = ids[i], injuries = injuryBody ? fromEspnInjuries(injuryBody, id, names[i]) : null;
    if (!soccer) {
      const details = bodies[i].map(b => b ? fromNbaGameSummary(b, id) : null);
      const squad = nbaSquad(details.map(d => d?.players ?? null), injuries, kickoff);
      return { squad, games: games.map((g, k): TeamGame => ({ date: g.date, opponent: g.opponent, home: g.home, gf: g.gf, ga: g.ga, ...(details[k] ? { stats: details[k]!.stats } : {}) })) };
    }
    const details = [...recentDetails[i], ...older[i]];
    const squad = soccerSquad(games.slice(0, FORM_GAMES).map((g, k) => ({ players: details[k]?.players ?? null, gf: g.gf })), injuries, lineups ? lineups[sideOf(i)] : null, kickoff);
    return { squad, games: games.map((g, k): TeamGame => {
      const d = details[k];
      return { date: g.date, opponent: g.opponent, home: g.home, gf: g.gf, ga: g.ga, ...(d ? { stats: d.stats, ht: d.ht, ...(players ? { players: d.players } : {}) } : {}) };
    }) };
  });
  // Campo neutro (final, torneio): sem vantagem de mando.
  const neutral = game?.header?.competitions?.[0]?.neutralSite === true;
  if (neutral) notes.push('Campo neutro: nenhum time ganhou vantagem de casa na conta.');
  const day = (d: string) => d.slice(0, 10);
  const direct = [...(lists[0] ?? []).filter(g => g.opponentId === ids[1]).map(({ date, gf, ga }) => ({ date, gf, ga })), ...(game ? fromHeadToHead(game, ids[0], ids[1]) : [])]
    .filter(g => g.date < kickoff.toISOString()).sort((a, b) => b.date.localeCompare(a.date));
  const headToHead = direct.filter((g, i) => direct.findIndex(x => day(x.date) === day(g.date)) === i).slice(0, 5);
  return {
    team1: { name: names[0], games: built[0].games, logo: logos[0] ?? null }, team2: { name: names[1], games: built[1].games, logo: logos[1] ?? null },
    competition: f.competition || null, kickoff: f.kickoff, notes, team1Home: neutral ? null : !swapped,
    squads: { team1: built[0].squad, team2: built[1].squad }, headToHead,
  };
}
