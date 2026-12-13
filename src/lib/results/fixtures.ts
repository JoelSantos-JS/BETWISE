import { nameTokens, plain, splitEvent } from './market';
import type { BetScore } from './settle';

export type ProviderId = 'football-data' | 'api-football';
export type FixtureStatus = 'scheduled' | 'live' | 'finished' | 'postponed' | 'cancelled';
/** Jogo normalizado, igual para qualquer fonte. kickoff em ISO (UTC). */
export type Fixture = {
  id: string; provider: ProviderId; kickoff: string; competition: string;
  home: string; away: string; homeNames: string[]; awayNames: string[];
  status: FixtureStatus; ft: { home: number; away: number } | null; ht: { home: number; away: number } | null;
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
