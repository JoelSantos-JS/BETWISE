import { NextRequest } from 'next/server';
import { fromApiFootball, fromEspn, fromFootballData, fromSerpApi, type DailyProviderId, type Fixture } from '@/lib/results/fixtures';

// Busca os jogos de um dia (horário de Brasília) na fonte escolhida.
// A chave vem das configurações do usuário ou do ambiente do servidor.

export const maxDuration = 30;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const cache = new Map<string, { at: number; fixtures: Fixture[] }>();
const TTL = 5 * 60_000;

const utcDay = (d: Date) => d.toISOString().slice(0, 10);
function brWindow(day: string) {
  const start = new Date(day + 'T00:00:00-03:00');
  return { start, end: new Date(start.getTime() + 24 * 3_600_000) };
}

async function footballData(day: string, token: string) {
  const { start, end } = brWindow(day);
  const url = new URL('https://api.football-data.org/v4/matches');
  url.searchParams.set('dateFrom', utcDay(start));
  url.searchParams.set('dateTo', utcDay(new Date(end.getTime() + 24 * 3_600_000)));
  const res = await fetch(url, { headers: { 'X-Auth-Token': token }, cache: 'no-store' });
  if (!res.ok) throw new HttpError(res.status);
  const body = await res.json();
  return (Array.isArray(body?.matches) ? body.matches : []).map(fromFootballData);
}

async function apiFootball(day: string, key: string) {
  const url = new URL('https://v3.football.api-sports.io/fixtures');
  url.searchParams.set('date', day);
  url.searchParams.set('timezone', 'America/Sao_Paulo');
  const res = await fetch(url, { headers: { 'x-apisports-key': key }, cache: 'no-store' });
  if (!res.ok) throw new HttpError(res.status);
  const body = await res.json();
  const errors = body?.errors && typeof body.errors === 'object' ? Object.values(body.errors) : [];
  if (errors.length) throw new HttpError(String(errors[0]).toLowerCase().includes('limit') ? 429 : 403, String(errors[0]));
  return (Array.isArray(body?.response) ? body.response : []).map(fromApiFootball);
}

class HttpError extends Error {
  constructor(readonly status: number, message?: string) { super(message ?? `HTTP ${status}`); }
}

// ESPN: os scoreboards públicos (sem chave) trazem placar, minuto e estatística de cada jogo.
// Não é uma API oficial: pode mudar sem aviso. Por isso o app guarda a última resposta e cai para as outras fontes.
const ESPN_SOCCER_LEAGUES: string[] = [
  'bra.1', 'bra.2', 'bra.copa_do_brazil', 'conmebol.libertadores', 'conmebol.sudamericana',
  'eng.1', 'eng.2', 'eng.fa', 'eng.league_cup', 'esp.1', 'esp.2', 'esp.copa_del_rey', 'ita.1', 'ita.2', 'ita.coppa_italia',
  'ger.1', 'ger.2', 'ger.dfb_pokal', 'fra.1', 'fra.2', 'fra.coupe_de_france', 'por.1', 'ned.1', 'bel.1', 'tur.1', 'sco.1', 'gre.1', 'aut.1', 'sui.1',
  'den.1', 'nor.1', 'swe.1', 'arg.1', 'mex.1', 'usa.1', 'sau.1', 'jpn.1', 'chn.1', 'col.1', 'chi.1', 'uru.1', 'par.1', 'ecu.1', 'per.1',
  'uefa.champions', 'uefa.europa', 'uefa.europa.conf', 'uefa.nations', 'fifa.world', 'fifa.worldq.conmebol', 'fifa.friendly', 'fifa.cwc',
];
const ESPN_TTL_LIVE = 45_000, ESPN_TTL = 10 * 60_000;
const espnCache = new Map<string, { at: number; fixtures: Fixture[]; live: boolean }>();
const etDay = (d: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/New_York' }).format(d).replaceAll('-', '');

async function espnLeague(sport: 'football' | 'basketball', league: string, date: string) {
  const key = `${sport}:${league}:${date}`;
  const hit = espnCache.get(key);
  if (hit && Date.now() - hit.at < (hit.live ? ESPN_TTL_LIVE : ESPN_TTL)) return hit.fixtures;
  const path = sport === 'basketball' ? 'basketball/nba' : `soccer/${league}`;
  const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${path}/scoreboard?dates=${date}&limit=300`,
    { cache: 'no-store', headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
  if (res.status === 400 || res.status === 404) { espnCache.set(key, { at: Date.now(), fixtures: [], live: false }); return []; }
  if (!res.ok) throw new HttpError(res.status);
  const fixtures = fromEspn(await res.json(), sport, league);
  const live = fixtures.some(f => f.status === 'live' || (f.status === 'scheduled' && Math.abs(new Date(f.kickoff).getTime() - Date.now()) < 3 * 3_600_000));
  espnCache.set(key, { at: Date.now(), fixtures, live });
  if (espnCache.size > 600) espnCache.delete(espnCache.keys().next().value!);
  return fixtures;
}

/** Jogos de um dia de Brasília (ou só das ligas pedidas, para o placar ao vivo). */
async function espn(body: any) {
  const day = String(body?.day ?? '');
  if (!DAY.test(day)) return Response.json({ error: 'Data inválida.' }, { status: 400 });
  const sport = body?.sport === 'basketball' ? 'basketball' : 'football';
  const asked = Array.isArray(body?.leagues) ? body.leagues.filter((l: unknown) => typeof l === 'string' && ESPN_SOCCER_LEAGUES.includes(l)) : [];
  const leagues = sport === 'basketball' ? ['nba'] : asked.length ? asked : ESPN_SOCCER_LEAGUES;
  const { start, end } = brWindow(day);
  // As datas da ESPN seguem o horário de Nova York: o dia de Brasília pode cair em duas.
  const dates = [...new Set([etDay(start), etDay(new Date(end.getTime() - 1))])];
  const jobs: [string, string][] = (leagues as string[]).flatMap(l => dates.map(d => [l, d] as [string, string]));
  const out: Fixture[] = [];
  let failed = 0;
  for (let i = 0; i < jobs.length; i += 12) {
    const part = await Promise.allSettled(jobs.slice(i, i + 12).map(([l, d]) => espnLeague(sport, l, d)));
    for (const r of part) r.status === 'fulfilled' ? out.push(...r.value) : failed++;
  }
  if (failed === jobs.length) return Response.json({ error: 'Não consegui consultar a ESPN agora.' }, { status: 502 });
  const seen = new Set<string>();
  const fixtures = out.filter(f => {
    const t = new Date(f.kickoff).getTime();
    return t >= start.getTime() && t < end.getTime() && !seen.has(f.id) && !!seen.add(f.id);
  });
  return Response.json({ fixtures, partial: failed > 0 });
}

// SerpApi: uma busca no Google por aposta. O plano grátis tem 250 buscas por mês.
async function serpApi(body: any) {
  const token = (typeof body?.token === 'string' && body.token.trim()) || process.env.SERPAPI_KEY || '';
  if (!token || token.length > 200) return Response.json({ error: 'Configure a chave da SerpApi em Configurações.' }, { status: 400 });
  try {
    if (body?.test === true) {
      // A consulta da conta é grátis e não gasta busca.
      const res = await fetch(`https://serpapi.com/account.json?api_key=${encodeURIComponent(token)}`, { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.error) throw new HttpError(res.status === 200 ? 401 : res.status);
      return Response.json({ searchesLeft: typeof data.total_searches_left === 'number' ? data.total_searches_left : data.plan_searches_left ?? null,
        usedThisMonth: data.this_month_usage ?? null, perMonth: data.searches_per_month ?? null });
    }
    const query = typeof body?.query === 'string' ? body.query.trim().slice(0, 120) : '';
    const sport = body?.sport === 'basketball' ? 'basketball' : 'football';
    if (query.length < 3) return Response.json({ error: 'Evento inválido.' }, { status: 400 });
    const key = `serp:${sport}:${query.toLowerCase()}:${token.slice(-6)}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < TTL) return Response.json({ fixtures: hit.fixtures });
    const url = new URL('https://serpapi.com/search.json');
    url.searchParams.set('engine', 'google');
    url.searchParams.set('q', query);
    url.searchParams.set('hl', 'en');
    url.searchParams.set('gl', 'br');
    url.searchParams.set('location', 'Brazil'); // horários no fuso do Brasil
    url.searchParams.set('api_key', token);
    const res = await fetch(url, { cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || (data?.error && !/hasn't returned any results/i.test(String(data.error)))) {
      const text = String(data?.error ?? '').toLowerCase();
      throw new HttpError(/run out|limit|quota/.test(text) || res.status === 429 ? 429 : res.status === 401 || /invalid api key/.test(text) ? 401 : 502);
    }
    const fixtures = fromSerpApi(data, sport, new Date());
    cache.set(key, { at: Date.now(), fixtures });
    return Response.json({ fixtures });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 502;
    const error = status === 401 || status === 403 ? 'A SerpApi recusou a chave. Confira a chave em Configurações.'
      : status === 429 ? 'Acabaram as buscas da SerpApi deste mês.' : 'Não consegui consultar a SerpApi agora.';
    return Response.json({ error }, { status: status === 429 ? 429 : 502 });
  }
}

export async function POST(req: NextRequest) {
  let body: any;
  try { body = await req.json(); } catch { return Response.json({ error: 'Pedido inválido.' }, { status: 400 }); }
  if (body?.provider === 'serpapi') return serpApi(body);
  if (body?.provider === 'espn') return espn(body);
  const provider: DailyProviderId = body?.provider === 'api-football' ? 'api-football' : 'football-data';
  const day = String(body?.day ?? '');
  if (!DAY.test(day) || !Number.isFinite(new Date(day + 'T00:00:00-03:00').getTime())) {
    return Response.json({ error: 'Data inválida.' }, { status: 400 });
  }
  const token = (typeof body?.token === 'string' && body.token.trim()) ||
    (provider === 'api-football' ? process.env.API_FOOTBALL_KEY : process.env.FOOTBALL_DATA_TOKEN) || '';
  if (!token || token.length > 200) {
    return Response.json({ error: 'Configure a chave da fonte de resultados em Configurações.' }, { status: 400 });
  }
  const key = `${provider}:${day}:${token.slice(-6)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return Response.json({ fixtures: hit.fixtures });
  try {
    const rows = provider === 'api-football' ? await apiFootball(day, token) : await footballData(day, token);
    const { start, end } = brWindow(day);
    const fixtures = (rows.filter(Boolean) as Fixture[]).filter(f => {
      const t = new Date(f.kickoff).getTime();
      return t >= start.getTime() && t < end.getTime();
    });
    cache.set(key, { at: Date.now(), fixtures });
    if (cache.size > 200) cache.delete(cache.keys().next().value!);
    return Response.json({ fixtures });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 502;
    const error = status === 401 || status === 403 ? 'A fonte recusou a chave. Confira a chave em Configurações.'
      : status === 429 ? 'Limite de consultas da fonte atingido. Tento de novo mais tarde.'
      : 'Não consegui consultar a fonte de resultados agora.';
    return Response.json({ error }, { status: status === 429 ? 429 : 502 });
  }
}
