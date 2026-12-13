import { NextRequest } from 'next/server';
import { fromApiFootball, fromFootballData, type Fixture, type ProviderId } from '@/lib/results/fixtures';

// Busca os jogos de um dia (horário de Brasília) na fonte escolhida.
// A chave vem das configurações do usuário ou do ambiente do servidor.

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

export async function POST(req: NextRequest) {
  let body: any;
  try { body = await req.json(); } catch { return Response.json({ error: 'Pedido inválido.' }, { status: 400 }); }
  const provider: ProviderId = body?.provider === 'api-football' ? 'api-football' : 'football-data';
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
