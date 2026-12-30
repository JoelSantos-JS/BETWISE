'use client';
// Busca no servidor (/api/nba) com cache curto no navegador.
import type { NbaPlayer, PlayerInsight } from '@/lib/props/espn-nba';
import type { BoxScore } from '@/lib/props/model';
import type { LinkResult } from '@/lib/props/link';
import type { PropCandidate } from '@/lib/props/parse';

const insights = new Map<string, { at: number; p: Promise<PlayerInsight> }>();
const INSIGHT_TTL = 15 * 60_000;

async function json<T>(url: string): Promise<T> {
  const res = await fetch(url);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error ?? 'Não consegui consultar a ESPN agora.');
  return body as T;
}

export const searchNba = (q: string) => json<{ players: NbaPlayer[] }>(`/api/nba?q=${encodeURIComponent(q)}`).then(b => b.players);

export function loadInsight(athleteId: string, teamId: string, fresh = false): Promise<PlayerInsight> {
  const key = athleteId + ':' + teamId, hit = insights.get(key);
  if (!fresh && hit && Date.now() - hit.at < INSIGHT_TTL) return hit.p;
  const p = json<PlayerInsight>(`/api/nba?player=${athleteId}&team=${teamId}`);
  insights.set(key, { at: Date.now(), p });
  p.catch(() => insights.delete(key));
  return p;
}

export const linkBet = (c: PropCandidate) => json<LinkResult>(`/api/nba?link=${encodeURIComponent(c.text)}&event=${encodeURIComponent(c.event)}&day=${c.day}${c.odds ? `&odds=${c.odds}` : ''}${c.strict ? '&strict=1' : ''}${c.market ? `&market=${c.market}` : ''}${c.kickoff ? `&kickoff=${encodeURIComponent(c.kickoff)}` : ''}${c.made ? `&made=${encodeURIComponent(c.made)}` : ''}`);

export const loadBox = (eventId: string, final = false) => json<BoxScore>(`/api/nba?box=${eventId}${final ? '&final=1' : ''}`);

const tz = 'America/Sao_Paulo';
export const gameWhen = (iso: string) => {
  const d = new Date(iso);
  const wd = new Intl.DateTimeFormat('pt-BR', { timeZone: tz, weekday: 'short' }).format(d).replace('.', '');
  const dm = new Intl.DateTimeFormat('pt-BR', { timeZone: tz, day: '2-digit', month: '2-digit' }).format(d);
  const hm = new Intl.DateTimeFormat('pt-BR', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(d);
  return `${wd.charAt(0).toUpperCase() + wd.slice(1)} · ${dm} · ${hm}`;
};
export const n1 = (n: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(n);
export const pct = (n: number) => new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(n);
export const parseNum = (s: string) => { const n = Number(s.trim().replace(',', '.')); return s.trim() && Number.isFinite(n) ? n : null; };
