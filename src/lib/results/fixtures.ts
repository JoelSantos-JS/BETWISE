import { nameTokens, plain, splitEvent } from './market';
import type { BetScore } from './settle';

export type ProviderId = 'football-data' | 'api-football' | 'serpapi';
/** Fontes que trazem todos os jogos de um dia. */
export type DailyProviderId = Exclude<ProviderId, 'serpapi'>;
export type FixtureStatus = 'scheduled' | 'live' | 'finished' | 'postponed' | 'cancelled';
/** Jogo normalizado, igual para qualquer fonte. kickoff em ISO (UTC). */
export type Fixture = {
  id: string; provider: ProviderId; kickoff: string; competition: string;
  home: string; away: string; homeNames: string[]; awayNames: string[];
  status: FixtureStatus; ft: { home: number; away: number } | null; ht: { home: number; away: number } | null;
  /** false quando a fonte deu só o dia (o horário em kickoff é estimado). */
  timeKnown?: boolean;
};

const ALIASES: Record<string, string> = {
  'man utd': 'manchester united', 'man united': 'manchester united', 'man city': 'manchester city', 'spurs': 'tottenham hotspur',
  'psg': 'paris saint germain', 'inter': 'internazionale', 'inter milao': 'internazionale', 'milan': 'ac milan', 'milao': 'ac milan',
  'bayern': 'bayern munchen', 'bayern de munique': 'bayern munchen', 'atletico de madrid': 'atletico madrid', 'atl madrid': 'atletico madrid',
  'atletico mg': 'atletico mineiro', 'galo': 'atletico mineiro', 'athletico pr': 'athletico paranaense', 'athletico': 'athletico paranaense',
  'bragantino': 'red bull bragantino', 'rb bragantino': 'red bull bragantino', 'vasco': 'vasco da gama', 'sao paulo fc': 'sao paulo',
  'wolves': 'wolverhampton wanderers', 'newcastle': 'newcastle united', 'leverkusen': 'bayer leverkusen', 'dortmund': 'borussia dortmund',
  'gladbach': 'borussia monchengladbach', 'juve': 'juventus', 'napoles': 'napoli', 'roma': 'as roma', 'sporting': 'sporting cp',
  'benfica': 'sl benfica', 'porto': 'fc porto', 'ajax': 'afc ajax', 'psv': 'psv eindhoven', 'barca': 'barcelona', 'betis': 'real betis',
};

export function canonicalTeam(name: string) {
  const key = plain(name).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  return ALIASES[key] ?? key;
}

function similarity(a: string, b: string) {
  const x = nameTokens(canonicalTeam(a)), y = nameTokens(canonicalTeam(b));
  if (!x.length || !y.length) return 0;
  if (x.join(' ') === y.join(' ')) return 1;
  const near = (p: string, q: string) => p === q || (Math.min(p.length, q.length) >= 4 && (p.startsWith(q) || q.startsWith(p)));
  const hitX = x.filter(t => y.some(u => near(t, u))).length / x.length;
  const hitY = y.filter(t => x.some(u => near(t, u))).length / y.length;
  // Um nome contido no outro ("Bragantino" em "Red Bull Bragantino") vale quase tanto quanto igual.
  return Math.max(Math.min(hitX, hitY), 0.85 * Math.max(hitX, hitY));
}

export function teamScore(betName: string, names: string[]) {
  return Math.max(0, ...names.map(n => similarity(betName, n)));
}

export type FixtureMatch = { fixture: Fixture; swapped: boolean; score: number };

/**
 * Acha o jogo do evento da aposta. Aceita o mandante e o visitante trocados.
 * Devolve null se nenhum jogo bate ou se dois jogos ficam parecidos demais.
 */
export function matchFixture(event: string, fixtures: Fixture[], near?: Date): FixtureMatch | null {
  const teams = splitEvent(event);
  if (!teams) return null;
  const [t1, t2] = teams;
  const scored = fixtures.map(f => {
    const direct = Math.min(teamScore(t1, f.homeNames), teamScore(t2, f.awayNames));
    const swapped = Math.min(teamScore(t1, f.awayNames), teamScore(t2, f.homeNames));
    const hours = near ? Math.abs(new Date(f.kickoff).getTime() - near.getTime()) / 3_600_000 : 0;
    return { fixture: f, swapped: swapped > direct, score: Math.max(direct, swapped) - Math.min(0.2, hours / 240) };
  }).filter(x => x.score >= 0.6).sort((a, b) => b.score - a.score);
  if (!scored.length) return null;
  if (scored[1] && scored[0].score - scored[1].score < 0.15) return null;
  return scored[0];
}

export function betScore(f: Fixture, swapped: boolean): BetScore | null {
  if (!f.ft) return null;
  const pair = (g: { home: number; away: number }): [number, number] => swapped ? [g.away, g.home] : [g.home, g.away];
  return { ft: pair(f.ft), ht: f.ht ? pair(f.ht) : null };
}

// ---- Normalização das fontes (servidor) ----

const n = (v: unknown) => typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null;
const goals = (g: any) => g && n(g.home) !== null && n(g.away) !== null ? { home: g.home as number, away: g.away as number } : null;
const names = (...v: unknown[]) => [...new Set(v.filter((x): x is string => typeof x === 'string' && !!x.trim()))];

export function fromFootballData(m: any): Fixture | null {
  if (!m?.id || !m.utcDate || !m.homeTeam?.name || !m.awayTeam?.name) return null;
  const s = String(m.status);
  const status: FixtureStatus = s === 'FINISHED' ? 'finished' : s === 'POSTPONED' ? 'postponed'
    : s === 'CANCELLED' ? 'cancelled' : ['IN_PLAY', 'PAUSED', 'SUSPENDED'].includes(s) ? 'live' : 'scheduled';
  // Mercados valem para 90 minutos: com prorrogação, a fonte separa o tempo normal.
  const ft = goals(m.score?.regularTime) ?? (m.score?.duration && m.score.duration !== 'REGULAR' ? null : goals(m.score?.fullTime));
  return {
    id: String(m.id), provider: 'football-data', kickoff: new Date(m.utcDate).toISOString(), competition: String(m.competition?.name ?? ''),
    home: m.homeTeam.name, away: m.awayTeam.name,
    homeNames: names(m.homeTeam.name, m.homeTeam.shortName), awayNames: names(m.awayTeam.name, m.awayTeam.shortName),
    status, ft: status === 'finished' ? ft : null, ht: goals(m.score?.halfTime),
  };
}

export function fromApiFootball(r: any): Fixture | null {
  const f = r?.fixture;
  if (!f?.id || !f.date || !r.teams?.home?.name || !r.teams?.away?.name) return null;
  const s = String(f.status?.short ?? '');
  const status: FixtureStatus = ['FT', 'AET', 'PEN'].includes(s) ? 'finished' : s === 'PST' ? 'postponed'
    : ['CANC', 'ABD', 'AWD', 'WO'].includes(s) ? 'cancelled' : ['1H', 'HT', '2H', 'ET', 'BT', 'P', 'SUSP', 'INT', 'LIVE'].includes(s) ? 'live' : 'scheduled';
  return {
    id: String(f.id), provider: 'api-football', kickoff: new Date(f.date).toISOString(),
    competition: [r.league?.country, r.league?.name].filter(Boolean).join(' · '),
    home: r.teams.home.name, away: r.teams.away.name, homeNames: names(r.teams.home.name), awayNames: names(r.teams.away.name),
    status, ft: status === 'finished' ? goals(r.score?.fulltime) : null, ht: goals(r.score?.halftime),
  };
}

// ---- SerpApi (resultado esportivo da busca do Google) ----

const MONTHS: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

/**
 * Datas do Google em inglês: "Dec 9, 22, 1:00 PM", "May 25", "Mon, 11/25", "Yesterday", "today, 7:00 AM", "Tomorrow".
 * O horário é lido como horário de Brasília (busca com gl=br). Devolve null se não entender.
 */
export function parseGoogleDate(date: string, time: string | undefined, now: Date): { at: Date; timeKnown: boolean } | null {
  const text = `${date ?? ''} ${time ?? ''}`.toLowerCase().replace(/\s+/g, ' ').trim();
  if (!text) return null;
  const br = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(now).split('-').map(Number);
  let y = br[0], m = br[1] - 1, d = br[2];
  const shift = (days: number) => { const x = new Date(Date.UTC(y, m, d + days)); y = x.getUTCFullYear(); m = x.getUTCMonth(); d = x.getUTCDate(); };
  let found = false;
  if (/\btoday\b/.test(text)) found = true;
  else if (/\byesterday\b/.test(text)) { shift(-1); found = true; }
  else if (/\btomorrow\b/.test(text)) { shift(1); found = true; }
  else {
    const named = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (\d{1,2})(?:, (\d{2,4})\b(?!:))?/.exec(text);
    const slash = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(text);
    const pick = named ? { mo: MONTHS[named[1]], da: Number(named[2]), yr: named[3] } : slash ? { mo: Number(slash[1]) - 1, da: Number(slash[2]), yr: slash[3] } : null;
    if (!pick || pick.mo < 0 || pick.mo > 11 || pick.da < 1 || pick.da > 31) return null;
    if (pick.yr) y = pick.yr.length === 2 ? 2000 + Number(pick.yr) : Number(pick.yr);
    else {
      // Sem ano: o mais perto de hoje.
      const today = Date.UTC(y, m, d);
      const options = [y - 1, y, y + 1].map(yy => Date.UTC(yy, pick.mo, pick.da));
      y = new Date(options.reduce((a, b) => Math.abs(b - today) < Math.abs(a - today) ? b : a)).getUTCFullYear();
    }
    m = pick.mo; d = pick.da; found = true;
  }
  if (!found) return null;
  const clock = /\b(\d{1,2}):(\d{2}) ?(am|pm)?\b/.exec(text);
  let hh = 12, mm = 0;
  if (clock) {
    const h = Number(clock[1]);
    hh = clock[3] ? h % 12 + (clock[3] === 'pm' ? 12 : 0) : h;
    mm = Number(clock[2]);
  }
  const at = new Date(Date.UTC(y, m, d, hh + 3, mm));
  return Number.isFinite(at.getTime()) ? { at, timeKnown: Boolean(clock) } : null;
}

function serpStatus(raw: string): FixtureStatus {
  const t = raw.toLowerCase();
  if (/postponed|adiado|ppd/.test(t)) return 'postponed';
  if (/cancel|abandon|suspended/.test(t)) return 'cancelled';
  if (/^(ft|final|full[- ]?time|ended|aet|after extra time|after penalties|pens?|f\/ot|final\/ot)\b/.test(t) || /\bfinal\b/.test(t)) return 'finished';
  if (/live|half|\bq[1-4]\b|quarter|\bot\b|\d+'/.test(t)) return 'live';
  return 'scheduled';
}

const int = (v: unknown) => { const x = typeof v === 'number' ? v : typeof v === 'string' && /^\d+$/.test(v.trim()) ? Number(v) : NaN; return Number.isInteger(x) && x >= 0 ? x : null; };

/** Gols de um time no tempo pedido a partir do goal_summary. null se não fechar com o placar. */
function goalsUntil(team: any, limit: number) {
  if (!Array.isArray(team?.goal_summary)) return null;
  let n = 0;
  for (const p of team.goal_summary) for (const g of Array.isArray(p?.goals) ? p.goals : []) {
    const minute = int(g?.in_game_time?.minute);
    if (minute === null) return null;
    if (minute <= limit) n++;
  }
  return n;
}
const totalGoals = (team: any) => goalsUntil(team, 1_000);

function serpFixture(g: any, sport: 'football' | 'basketball', now: Date, competition = ''): Fixture | null {
  const teams = Array.isArray(g?.teams) ? g.teams : [];
  if (teams.length !== 2 || !teams[0]?.name || !teams[1]?.name) return null;
  const when = parseGoogleDate(String(g.date ?? ''), g.time ? String(g.time) : undefined, now);
  if (!when) return null;
  // No futebol "stage" é a fase (ex.: "Final" de copa); no basquete o Google põe "Final" ali quando o jogo acabou.
  const statusText = String(typeof g.status === 'string' ? g.status : sport === 'basketball' && typeof g.stage === 'string' ? g.stage : '');
  const status = serpStatus(statusText);
  const [a, b] = teams;
  let ft: Fixture['ft'] = null, ht: Fixture['ht'] = null;
  if (sport === 'basketball') {
    const sa = a.score, sb = b.score;
    const ta = int(typeof sa === 'object' ? sa?.total : sa), tb = int(typeof sb === 'object' ? sb?.total : sb);
    if (ta !== null && tb !== null) ft = { home: ta, away: tb };
    const part = (s: any, k: string) => typeof s === 'object' ? int(s?.[k]) : null;
    const h = [part(sa, 'part-1'), part(sa, 'part-2'), part(sb, 'part-1'), part(sb, 'part-2')];
    if (h.every(x => x !== null)) ht = { home: h[0]! + h[1]!, away: h[2]! + h[3]! };
  } else {
    const sa = int(a.score), sb = int(b.score);
    const ta = totalGoals(a), tb = totalGoals(b);
    const summaryOk = ta !== null && tb !== null && ta === sa && tb === sb;
    const extra = /extra|aet|pen/i.test(statusText) || a.penalty_score != null || b.penalty_score != null;
    if (sa !== null && sb !== null) {
      // Mercados valem para 90 minutos: com prorrogação, só aceita se os minutos dos gols fecham a conta.
      if (!extra) ft = { home: sa, away: sb };
      else if (summaryOk) ft = { home: goalsUntil(a, 90)!, away: goalsUntil(b, 90)! };
    }
    if (summaryOk) ht = { home: goalsUntil(a, 45)!, away: goalsUntil(b, 45)! };
  }
  const day = when.at.toISOString().slice(0, 10);
  return {
    id: String(g.kgmid ?? `serp:${a.name}:${b.name}:${day}`), provider: 'serpapi', kickoff: when.at.toISOString(),
    competition: String(g.league ?? g.tournament ?? competition ?? ''), home: a.name, away: b.name,
    homeNames: names(a.name), awayNames: names(b.name), status, ft: status === 'finished' ? ft : null, ht: status === 'finished' ? ht : null,
    timeKnown: when.timeKnown,
  };
}

/** Jogos do bloco sports_results de uma busca do Google (game_spotlight e a lista games). */
export function fromSerpApi(body: any, sport: 'football' | 'basketball', now: Date): Fixture[] {
  const sr = body?.sports_results;
  if (!sr) return [];
  const list = [sr.game_spotlight ? serpFixture(sr.game_spotlight, sport, now) : null,
    ...(Array.isArray(sr.games) ? sr.games.map((g: any) => serpFixture(g, sport, now, g?.tournament)) : [])];
  const seen = new Set<string>();
  return list.filter((f): f is Fixture => !!f && !seen.has(f.id) && !!seen.add(f.id));
}
