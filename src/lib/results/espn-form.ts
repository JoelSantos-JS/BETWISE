// Jogos recentes dos dois times de uma aposta de futebol, na ESPN (sem chave), para a avaliação antes de salvar.
// Acha o jogo no scoreboard do dia, pega o calendário de cada time na liga do jogo e,
// quando o mercado pede, o summary de cada jogo (estatística, placar do intervalo e escalação).
// Não é uma API oficial: pode mudar sem aviso. O parse é puro e testado; a rede fica nas funções async.

import { espnDay } from './espn-feed';
import { espnLeagueOf, matchFixture, type Fixture } from './fixtures';
import { fromEspnRosters, type PlayerLine } from './player-market';
import type { TeamStats } from './settle';
import { FORM_GAMES, type SoccerForm, type TeamGame } from '../bets/evaluate';

const SITE = 'https://site.api.espn.com/apis/site/v2/sports/soccer';

const int = (v: unknown): number | null => {
  const raw = v && typeof v === 'object' ? (v as any).value ?? (v as any).displayValue : v;
  const x = typeof raw === 'number' ? raw : typeof raw === 'string' && /^\d+(\.0+)?$/.test(raw.trim()) ? Number(raw) : NaN;
  return Number.isFinite(x) && x >= 0 ? Math.round(x) : null;
};
const idOf = (c: any) => String(c?.team?.id ?? c?.id ?? '');

/** Um jogo do calendário do time, encerrado. */
export type ScheduleGame = { eventId: string; date: string; home: boolean; opponent: string; gf: number; ga: number };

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
    out.push({ eventId: String(ev.id ?? c?.id ?? ''), date: new Date(date).toISOString(), home: me.homeAway === 'home',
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

// ---- Rede (servidor) ----

const cache = new Map<string, { at: number; body: unknown }>();
const TTL = 30 * 60_000;
async function get(url: string) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < TTL) return hit.body as any;
  const res = await fetch(url, { cache: 'no-store', headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = await res.json();
  cache.set(url, { at: Date.now(), body });
  if (cache.size > 400) cache.delete(cache.keys().next().value!);
  return body;
}

async function schedule(league: string, teamId: string, before: Date): Promise<ScheduleGame[]> {
  const url = `${SITE}/${league}/teams/${encodeURIComponent(teamId)}/schedule`;
  const body = await get(url);
  let games = fromEspnSchedule(body, teamId, before);
  // Começo de temporada: completa com a passada.
  const year = Number(body?.requestedSeason?.year ?? body?.season?.year);
  if (games.length < FORM_GAMES && Number.isInteger(year)) {
    try { games = [...games, ...fromEspnSchedule(await get(`${url}?season=${year - 1}`), teamId, before)]; } catch { /* segue com a atual */ }
  }
  return games.slice(0, FORM_GAMES);
}

async function detail(league: string, eventId: string, teamId: string): Promise<GameDetail | null> {
  if (!/^\d{3,12}$/.test(eventId)) return null;
  try { return fromEspnGameSummary(await get(`${SITE}/${league}/summary?event=${eventId}`), teamId); } catch { return null; }
}

export type FormNeeds = { stats: boolean; players: boolean; ht: boolean };

/** Acha o jogo da aposta num dos dias (de Brasília) e devolve os jogos recentes dos dois times. */
export async function soccerForm(event: string, days: string[], needs: FormNeeds, near?: Date): Promise<SoccerForm | { error: string }> {
  let found: { fixture: Fixture; swapped: boolean } | null = null;
  let answered = false;
  for (const day of days) {
    const feed = await espnDay(day, 'football').catch(() => null);
    if (!feed) continue;
    answered = true;
    found = matchFixture(event, feed.fixtures, near);
    if (found) break;
  }
  if (!found) return { error: answered ? 'Não achei esse jogo na ESPN. Confira o nome dos times e o horário do jogo.' : 'Não consegui consultar a ESPN agora.' };
  const { fixture: f, swapped } = found;
  const league = espnLeagueOf(f.id);
  if (!league || !f.teamIds) return { error: 'A ESPN não trouxe os times desse jogo.' };
  const notes: string[] = [];
  if (league === 'all') notes.push('Campeonato fora da lista principal da ESPN: os jogos anteriores podem vir incompletos.');
  const ids = swapped ? [f.teamIds.away, f.teamIds.home] : [f.teamIds.home, f.teamIds.away];
  const names = swapped ? [f.away, f.home] : [f.home, f.away];
  const before = new Date(f.kickoff);
  const lists = await Promise.all(ids.map(id => schedule(league, id, before).catch(() => null)));
  if (lists.every(l => l === null)) return { error: 'Não consegui buscar os jogos anteriores na ESPN agora.' };
  const want = needs.stats || needs.players || needs.ht;
  const teams = await Promise.all(lists.map(async (games, i) => {
    const list = games ?? [];
    const details = want ? await Promise.all(list.map(g => detail(league, g.eventId, ids[i]))) : [];
    return list.map((g, k): TeamGame => {
      const d = details[k];
      return { date: g.date, opponent: g.opponent, home: g.home, gf: g.gf, ga: g.ga,
        ...(d ? { stats: d.stats, ht: d.ht, ...(needs.players ? { players: d.players } : {}) } : {}) };
    });
  }));
  if (want && teams.flat().length && teams.flat().every(g => g.stats === undefined)) notes.push('Não consegui abrir os detalhes dos jogos anteriores na ESPN.');
  return { team1: { name: names[0], games: teams[0] }, team2: { name: names[1], games: teams[1] }, competition: f.competition || null, kickoff: f.kickoff, notes, team1Home: !swapped };
}
