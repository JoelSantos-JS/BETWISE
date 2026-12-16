import { fromEspn, type Fixture } from './fixtures';
import type { SportKind } from './settle';
import { fromEspnRosters, fromEspnTimeline, type Lineups } from './player-market';

// ESPN: os scoreboards públicos (sem chave) trazem placar, minuto e estatística de cada jogo.
// Não é uma API oficial: pode mudar sem aviso. Por isso o app guarda a última resposta e cai para as outras fontes.
// Usado pela rota /api/resultados e pela conferência do servidor (avisos no celular).
export const ESPN_SOCCER_LEAGUES: string[] = [
  'bra.1', 'bra.2', 'bra.copa_do_brazil', 'conmebol.libertadores', 'conmebol.sudamericana',
  'eng.1', 'eng.2', 'eng.fa', 'eng.league_cup', 'esp.1', 'esp.2', 'esp.copa_del_rey', 'ita.1', 'ita.2', 'ita.coppa_italia',
  'ger.1', 'ger.2', 'ger.dfb_pokal', 'fra.1', 'fra.2', 'fra.coupe_de_france', 'por.1', 'ned.1', 'bel.1', 'tur.1', 'sco.1', 'gre.1', 'aut.1', 'sui.1',
  'den.1', 'nor.1', 'swe.1', 'arg.1', 'mex.1', 'usa.1', 'sau.1', 'jpn.1', 'chn.1', 'col.1', 'chi.1', 'uru.1', 'par.1', 'ecu.1', 'per.1',
  'uefa.champions', 'uefa.europa', 'uefa.europa.conf', 'uefa.nations', 'fifa.world', 'fifa.worldq.conmebol', 'fifa.friendly', 'fifa.cwc',
  // "Todos" da ESPN: pega os campeonatos fora da lista (Intercontinental, ligas africanas e asiáticas, copas menores).
  // Por último: o mesmo jogo achado numa liga da lista fica com o id dela.
  'all',
];
/** Ligas dos esportes americanos na ESPN: slug (vai no id do jogo) e caminho do scoreboard. */
export const ESPN_US_LEAGUES: Record<Exclude<SportKind, 'football'>, { league: string; path: string; query?: string }[]> = {
  basketball: [{ league: 'nba', path: 'basketball/nba' }],
  american_football: [{ league: 'nfl', path: 'football/nfl' }, { league: 'college-football', path: 'football/college-football', query: '&groups=80' }],
  hockey: [{ league: 'nhl', path: 'hockey/nhl' }],
  baseball: [{ league: 'mlb', path: 'baseball/mlb' }],
};
const US_PATH = new Map(Object.values(ESPN_US_LEAGUES).flat().map(x => [x.league, x]));
/** Esporte de um id de jogo da ESPN pela liga ("espn:nfl:..." → futebol americano). */
export const espnSportOfLeague = (league: string): SportKind =>
  (Object.entries(ESPN_US_LEAGUES).find(([, ls]) => ls.some(l => l.league === league))?.[0] as SportKind | undefined) ?? 'football';
const ESPN_TTL_LIVE = 45_000, ESPN_TTL = 10 * 60_000;
const espnCache = new Map<string, { at: number; fixtures: Fixture[]; live: boolean }>();
const etDay = (d: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/New_York' }).format(d).replaceAll('-', '');
const DAY = /^\d{4}-\d{2}-\d{2}$/;

async function espnLeague(sport: SportKind, league: string, date: string) {
  const key = `${sport}:${league}:${date}`;
  const hit = espnCache.get(key);
  if (hit && Date.now() - hit.at < (hit.live ? ESPN_TTL_LIVE : ESPN_TTL)) return hit.fixtures;
  const us = sport === 'football' ? null : US_PATH.get(league);
  const path = us ? us.path : `soccer/${league}`;
  const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${path}/scoreboard?dates=${date}&limit=300${us?.query ?? ''}`,
    { cache: 'no-store', headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
  if (res.status === 400 || res.status === 404) { espnCache.set(key, { at: Date.now(), fixtures: [], live: false }); return []; }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const fixtures = fromEspn(await res.json(), sport, league);
  const live = fixtures.some(f => f.status === 'live' || (f.status === 'scheduled' && Math.abs(new Date(f.kickoff).getTime() - Date.now()) < 3 * 3_600_000));
  espnCache.set(key, { at: Date.now(), fixtures, live });
  if (espnCache.size > 600) espnCache.delete(espnCache.keys().next().value!);
  return fixtures;
}

/** Jogos de um dia de Brasília. null quando nenhuma liga respondeu. */
export async function espnDay(day: string, sport: SportKind, asked?: unknown[]): Promise<{ fixtures: Fixture[]; partial: boolean } | null> {
  if (!DAY.test(day)) return null;
  const all = sport === 'football' ? ESPN_SOCCER_LEAGUES : ESPN_US_LEAGUES[sport].map(l => l.league);
  const wanted = (asked ?? []).filter((l): l is string => typeof l === 'string' && all.includes(l));
  const leagues = wanted.length ? wanted : all;
  const start = new Date(day + 'T00:00:00-03:00'), end = new Date(start.getTime() + 24 * 3_600_000);
  // As datas da ESPN seguem o horário de Nova York: o dia de Brasília pode cair em duas.
  const dates = [...new Set([etDay(start), etDay(new Date(end.getTime() - 1))])];
  const jobs: [string, string][] = leagues.flatMap(l => dates.map(d => [l, d] as [string, string]));
  const out: Fixture[] = [];
  let failed = 0;
  for (let i = 0; i < jobs.length; i += 12) {
    const part = await Promise.allSettled(jobs.slice(i, i + 12).map(([l, d]) => espnLeague(sport, l, d)));
    for (const r of part) r.status === 'fulfilled' ? out.push(...r.value) : failed++;
  }
  if (failed === jobs.length) return null;
  // Mesmo jogo da ESPN em duas listas (a liga e "todos"): fica um só, o da liga.
  const seen = new Set<string>();
  const eventOf = (f: Fixture) => f.id.split(':').at(-1)!;
  const fixtures = out.sort((a, b) => Number(a.id.startsWith('espn:all:')) - Number(b.id.startsWith('espn:all:'))).filter(f => {
    const t = new Date(f.kickoff).getTime();
    return t >= start.getTime() && t < end.getTime() && !seen.has(eventOf(f)) && !!seen.add(eventOf(f));
  });
  return { fixtures, partial: failed > 0 };
}

const playersCache = new Map<string, { at: number; lineups: Lineups | null; final: boolean }>();

/**
 * Escalação de um jogo de futebol com os números de cada jogador (summary da ESPN).
 * final = o jogo já acabou (guarda por mais tempo). null quando a ESPN ainda não tem a escalação.
 * Lança erro quando a ESPN não responde.
 */
export async function espnPlayers(league: string, eventId: string, final = false): Promise<Lineups | null> {
  if (!ESPN_SOCCER_LEAGUES.includes(league) || !/^\d{3,12}$/.test(eventId)) return null;
  const key = `${league}:${eventId}`;
  const hit = playersCache.get(key);
  if (hit && Date.now() - hit.at < (hit.final && hit.lineups ? 6 * 3_600_000 : ESPN_TTL_LIVE)) return hit.lineups;
  const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${league}/summary?event=${eventId}`,
    { cache: 'no-store', headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
  if (res.status === 400 || res.status === 404) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = await res.json();
  const rosters = fromEspnRosters(body), timeline = fromEspnTimeline(body);
  const lineups: Lineups | null = rosters ? { ...rosters, timeline } : timeline ? { home: [], away: [], timeline } : null;
  playersCache.set(key, { at: Date.now(), lineups, final });
  if (playersCache.size > 300) playersCache.delete(playersCache.keys().next().value!);
  return lineups;
}
