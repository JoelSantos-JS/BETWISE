import { NextRequest } from 'next/server';
import { espnDay, espnPlayers } from '@/lib/results/espn-feed';
import { fromApiFootball, fromFootballData, fromSerpApi, type DailyProviderId, type Fixture } from '@/lib/results/fixtures';
import type { SportKind } from '@/lib/results/settle';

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

/** Jogos de um dia de Brasília (ou só das ligas pedidas, para o placar ao vivo). */
async function espn(body: any) {
  // Escalação com os números de cada jogador de um jogo (apostas de jogador).
  if (body?.players && typeof body.players === 'object') {
    const league = String(body.players.league ?? ''), event = String(body.players.event ?? '');
    try { return Response.json({ lineups: await espnPlayers(league, event, body.players.final === true) }); }
    catch { return Response.json({ error: 'Não consegui consultar a ESPN agora.' }, { status: 502 }); }
  }
  const day = String(body?.day ?? '');
  if (!DAY.test(day)) return Response.json({ error: 'Data inválida.' }, { status: 400 });
  const sport = sportParam(body?.sport);
  const leagues = Array.isArray(body?.leagues) ? body.leagues : undefined;
  const result = await espnDay(day, sport, leagues);
  if (!result) return Response.json({ error: 'Não consegui consultar a ESPN agora.' }, { status: 502 });
  return Response.json(result);
}

// SerpApi: uma busca no Google por aposta. O plano grátis tem 250 buscas por mês.
const SPORTS = ['football', 'basketball', 'american_football', 'hockey', 'baseball'] as const;
const sportParam = (x: unknown): SportKind => SPORTS.includes(x as SportKind) ? x as SportKind : 'football';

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
    const sport = sportParam(body?.sport);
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
