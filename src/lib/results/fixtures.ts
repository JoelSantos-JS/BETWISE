import { nameTokens, plain, splitEvent, type TeamRef } from './market';
import type { BetScore, SportKind, TeamStats } from './settle';
import type { Lineups, Timeline } from './player-market';
import { clockText as countdownText, secondsLeft } from './game-clock';

export type ProviderId = 'espn' | 'football-data' | 'api-football' | 'serpapi';
/** Fontes com chave que trazem todos os jogos de um dia. */
export type DailyProviderId = 'football-data' | 'api-football';
/** Fontes consultadas por dia (a ESPN não pede chave). */
export type FeedId = 'espn' | DailyProviderId;
export type FixtureStatus = 'scheduled' | 'live' | 'finished' | 'postponed' | 'cancelled';
/** Jogo normalizado, igual para qualquer fonte. kickoff em ISO (UTC). */
export type Fixture = {
  id: string; provider: ProviderId; kickoff: string; competition: string;
  home: string; away: string; homeNames: string[]; awayNames: string[];
  status: FixtureStatus; ft: { home: number; away: number } | null; ht: { home: number; away: number } | null;
  /** false quando a fonte deu só o dia (o horário em kickoff é estimado). */
  timeKnown?: boolean;
  /** Estatística ao vivo/final (ESPN): escanteios, cartões, faltas e chutes de cada time. */
  stats?: { home: TeamStats; away: TeamStats } | null;
  /** Minuto ou tempo de jogo para mostrar: "1ºT 45'+5'", "Intervalo", "3º Q 5:12". */
  clock?: string | null;
  /** O jogo teve prorrogação (estatísticas da fonte incluem ela). */
  extraTime?: boolean;
  /** Placar de cada um dos 4 quartos (basquete/NFL, ESPN), sem a prorrogação. */
  quarters?: { home: number; away: number }[] | null;
  /** Mata-mata (ESPN, futebol): ida ou volta, e quem passou de fase, contando prorrogação, pênaltis e agregado. */
  knockout?: { leg: 1 | 2 | null; advanced: 'home' | 'away' | null } | null;
  /** Placar com a prorrogação (futebol), quando teve. */
  aet?: { home: number; away: number } | null;
  logos?: { home: string | null; away: string | null } | null;
  /** Id de cada time na ESPN (para buscar os jogos anteriores na avaliação da aposta). */
  teamIds?: { home: string; away: string } | null;
  /** Placar parcial enquanto o jogo está rolando. */
  live?: { home: number; away: number } | null;
  /** Escalação com números de cada jogador (ESPN), buscada só para apostas de jogador. */
  players?: Lineups | null;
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
  'paris sg': 'paris saint germain', 'om': 'marseille', 'olympique de marseille': 'marseille', 'ol': 'lyon', 'olympique lyonnais': 'lyon',
  'bvb': 'borussia dortmund', 'rb leipzig': 'leipzig', 'rbl': 'leipzig', 'b04': 'bayer leverkusen', 'atm': 'atletico madrid', 'atleti': 'atletico madrid', 'rma': 'real madrid',
  'qpr': 'queens park rangers', 'wba': 'west bromwich albion', 'west brom': 'west bromwich albion', 'sheff utd': 'sheffield united', 'sheff wed': 'sheffield wednesday',
  'nottm forest': 'nottingham forest', 'notts forest': 'nottingham forest', 'forest': 'nottingham forest', 'boro': 'middlesbrough', 'palace': 'crystal palace',
  'man utd.': 'manchester united', 'mufc': 'manchester united', 'mcfc': 'manchester city', 'lfc': 'liverpool', 'cfc': 'chelsea', 'thfc': 'tottenham hotspur',
  'inter de milao': 'internazionale', 'inter milan': 'internazionale', 'sevilha': 'sevilla', 'atletico de bilbao': 'athletic club', 'athletic bilbao': 'athletic club', 'bilbao': 'athletic club',
  'real sociedad b': 'real sociedad ii', 'sporting lisboa': 'sporting cp', 'sporting de lisboa': 'sporting cp', 'fla': 'flamengo', 'flu': 'fluminense', 'cam': 'atletico mineiro', 'cap': 'athletico paranaense',
  'spfc': 'sao paulo', 'sep': 'palmeiras', 'scp': 'sporting cp', 'cor': 'corinthians', 'timao': 'corinthians', 'verdao': 'palmeiras', 'mengao': 'flamengo',
};

/** Apelidos da NBA. Valem junto com os do futebol ("Wolves" é Wolverhampton e também Timberwolves). */
const NBA_ALIASES: Record<string, string> = {
  'wolves': 'timberwolves', 'twolves': 'timberwolves', 'mavs': 'mavericks', 'cavs': 'cavaliers', 'sixers': 'philadelphia 76ers', '76ers': 'philadelphia 76ers',
  'blazers': 'trail blazers', 'grizz': 'grizzlies', 'pels': 'pelicans', 'nola': 'pelicans', 'okc': 'thunder', 'dubs': 'warriors',
  'knicks': 'new york knicks', 'ny knicks': 'new york knicks', 'clips': 'clippers', 'la clippers': 'clippers', 'la lakers': 'lakers',
};

const teamKey = (name: string) => plain(name).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

export function canonicalTeam(name: string) {
  const key = teamKey(name);
  return ALIASES[key] ?? key;
}

function similarity(a: string, b: string) {
  const nba = NBA_ALIASES[teamKey(a)];
  const base = similarityOf(canonicalTeam(a), canonicalTeam(b));
  return nba ? Math.max(base, similarityOf(nba, canonicalTeam(b))) : base;
}

/** "PSG" é Paris Saint-Germain: sigla de 2 a 4 letras com as iniciais (ou as letras em ordem, começando pela inicial) do nome. */
function acronymOf(short: string, long: string) {
  const s = short.replace(/[^a-z]/g, '');
  if (s.length < 2 || s.length > 4 || /\s/.test(short.trim())) return false;
  const words = plain(long).replace(/[^a-z0-9 ]/g, ' ').split(' ').filter(Boolean);
  if (words.length < 2) return false;
  if (words.map(w => w[0]).join('') === s || words.filter(w => !['de', 'do', 'da', 'del', 'la', 'the', 'of'].includes(w)).map(w => w[0]).join('') === s) return true;
  // Sigla de 3 letras em ordem dentro do nome (MCI = Manchester CIty), começando pela inicial e passando por mais de uma palavra.
  if (s.length !== 3 || words[0][0] !== s[0] || words.some(w => w.startsWith(s))) return false;
  let i = 0;
  const used = new Set<number>();
  words.forEach((w, k) => { for (const ch of w) if (ch === s[i]) { i++; used.add(k); } });
  return i === s.length && used.size >= 2;
}

/** Sigla solta de 2 a 4 letras que começa como o nome e tem as letras em ordem nele ("MAL" em Málaga, "SEV" em Sevilla). Só vale junto com o outro time certo. */
function looseAbbr(short: string, names: string[]) {
  const s = teamKey(short).replace(/\s/g, '');
  if (!/^[a-z]{2,4}$/.test(s) || /\s/.test(teamKey(short))) return false;
  return names.some(n => {
    const flat = teamKey(n).split(' ').filter(w => !['fc', 'cf', 'sc', 'ac', 'cd', 'ca', 'ce', 'ud', 'rc', 'club', 'clube', 'real'].includes(w)).join('');
    if (flat[0] !== s[0]) return false;
    let i = 0;
    for (const ch of flat) if (ch === s[i]) i++;
    return i === s.length;
  });
}

function similarityOf(a: string, b: string) {
  const x = nameTokens(a), y = nameTokens(b);
  if (!x.length || !y.length) return acronymOf(teamKey(a), b) ? 0.95 : 0;
  if (x.join(' ') === y.join(' ')) return 1;
  // Só a sigla da aposta conta: a sigla da ESPN ("BRA") nunca casa com as iniciais de um nome longo da aposta.
  if (x.length === 1 && acronymOf(x[0], b)) return 0.95;
  const near = (p: string, q: string) => p === q || (Math.min(p.length, q.length) >= 4 && (p.startsWith(q) || q.startsWith(p)));
  const hitX = x.filter(t => y.some(u => near(t, u))).length / x.length;
  const hitY = y.filter(t => x.some(u => near(t, u))).length / y.length;
  // Um nome contido no outro ("Bragantino" em "Red Bull Bragantino") vale quase tanto quanto igual.
  return Math.max(Math.min(hitX, hitY), 0.85 * Math.max(hitX, hitY));
}

export function teamScore(betName: string, names: string[]) {
  return Math.max(0, ...names.map(n => similarity(betName, n)));
}

/** Palavras que muitos times têm: só elas em comum não dizem que é o mesmo time ("Real" Madrid e "Real" Sociedad). */
const SHARED_WORDS = new Set(('real city united utd town rovers county wanderers athletic atletico athletico sporting deportivo deportiva nacional racing union uniao '
  + 'universidad independiente dinamo dynamo lokomotiv cska san santa los angeles new york manchester madrid milan milano sheffield bristol red bull al state central north south east west').split(' '));
/** Time feminino, de base ou reserva: não é o time principal. */
const SQUAD_WORDS = /^(?:women|woman|w|fem|feminino|feminina|femenino|femenina|sub|u\d{2}|ii|b)$/;

/** O nome da aposta é claramente de outro time, embora pareça ("Los Angeles Lakers" e "Los Angeles Clippers"). */
export function otherTeam(betName: string, names: string[]) {
  const shown = names[0];
  if (!shown || teamScore(betName, names) >= 0.95) return false;
  const x = nameTokens(canonicalTeam(betName)), y = nameTokens(canonicalTeam(shown));
  const squad = (t: string[]) => t.some(w => SQUAD_WORDS.test(w));
  if (x.some(w => y.includes(w)) && squad(x) !== squad(y)) return true;
  // "Botafogo" sem estado é o do Rio.
  if (x.join(' ') === 'botafogo' && /^botafogo (?:sp|pb|ribeirao|paraiba)/.test(y.join(' '))) return true;
  const near = (p: string, q: string) => p === q || (Math.min(p.length, q.length) >= 4 && (p.startsWith(q) || q.startsWith(p)));
  const common = x.filter(t => y.some(u => near(t, u)));
  if (!common.length || !common.every(t => SHARED_WORDS.has(t))) return false;
  return x.some(t => !y.some(u => near(t, u))) && y.some(t => !x.some(u => near(t, u)));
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
    // Um dos times é outro: o jogo não serve nessa ordem, por mais que os nomes se pareçam.
    const okDirect = !otherTeam(t1, f.homeNames) && !otherTeam(t2, f.awayNames), okSwapped = !otherTeam(t1, f.awayNames) && !otherTeam(t2, f.homeNames);
    const direct = okDirect ? Math.min(teamScore(t1, f.homeNames), teamScore(t2, f.awayNames)) : 0;
    const swapped = okSwapped ? Math.min(teamScore(t1, f.awayNames), teamScore(t2, f.homeNames)) : 0;
    const hours = near ? Math.abs(new Date(f.kickoff).getTime() - near.getTime()) / 3_600_000 : 0;
    const penalty = Math.min(0.2, hours / 240);
    // Um time igual e o outro só parecido ("Real Sociedad B" no ESPN como "Sanse"): guarda para a reserva abaixo.
    // Um time certo e o outro parecido, ou escrito como sigla com as letras em ordem no nome ("MAL" = Málaga).
    const pair = (a: number, b: number, ta: string, tb: string, na: string[], nb: string[]) =>
      (a >= 0.95 && (b >= 0.4 || looseAbbr(tb, nb))) || (b >= 0.95 && (a >= 0.4 || looseAbbr(ta, na)));
    const d1 = teamScore(t1, f.homeNames), d2 = teamScore(t2, f.awayNames), s1 = teamScore(t1, f.awayNames), s2 = teamScore(t2, f.homeNames);
    const strong = okDirect && pair(d1, d2, t1, t2, f.homeNames, f.awayNames) ? { swapped: false } : okSwapped && pair(s1, s2, t1, t2, f.awayNames, f.homeNames) ? { swapped: true } : null;
    return { fixture: f, swapped: swapped > direct, score: Math.max(direct, swapped) - penalty, strong, penalty };
  });
  const good = scored.filter(x => x.score >= 0.6).sort((a, b) => b.score - a.score).map(({ fixture, swapped, score }) => ({ fixture, swapped, score }));
  if (!good.length) {
    // Reserva: um só jogo no dia com um time certo e o outro parecido. Dois candidatos assim, nenhum vale.
    const strong = scored.filter(x => x.strong && x.penalty < 0.1);
    return strong.length === 1 ? { fixture: strong[0].fixture, swapped: strong[0].strong!.swapped, score: 0.6 } : null;
  }
  return pick(good);
}

function pick(scored: FixtureMatch[]): FixtureMatch | null {
  if (scored[1] && scored[0].score - scored[1].score < 0.15) return null;
  return scored[0];
}

/** aetOnly: sem o placar dos 90 (prorrogação sem os minutos dos gols), usa o placar com a prorrogação; só para a classificação. */
export function betScore(f: Fixture, swapped: boolean, aetOnly = false): BetScore | null {
  if (!f.ft && !(aetOnly && f.aet && f.knockout)) return null;
  const pair = (g: { home: number; away: number }): [number, number] => swapped ? [g.away, g.home] : [g.home, g.away];
  const stats = f.stats ? (swapped ? { team1: f.stats.away, team2: f.stats.home } : { team1: f.stats.home, team2: f.stats.away }) : null;
  const tl = f.players?.timeline;
  const side = (t: 'home' | 'away'): TeamRef => (t === 'home') !== swapped ? 'team1' : 'team2';
  const timeline: Timeline<TeamRef> | null = tl ? {
    corners: tl.corners.map(c => ({ ...c, team: side(c.team) })), goals: tl.goals.map(g => ({ ...g, team: side(g.team) })),
    cornerTotals: tl.cornerTotals ? (swapped ? { team1: tl.cornerTotals.away, team2: tl.cornerTotals.home } : { team1: tl.cornerTotals.home, team2: tl.cornerTotals.away }) : null,
  } : null;
  return { ft: pair(f.ft ?? f.aet!), ht: f.ht ? pair(f.ht) : null, stats, extraTime: Boolean(f.extraTime), ...(f.players !== undefined ? { players: f.players } : {}),
    ...(f.quarters ? { quarters: f.quarters.map(pair) } : {}),
    ...(f.knockout ? { knockout: { leg: f.knockout.leg, advanced: f.knockout.advanced ? side(f.knockout.advanced) : null } } : {}),
    ...(timeline ? { timeline } : {}) };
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

function serpFixture(g: any, sport: SportKind, now: Date, competition = ''): Fixture | null {
  const teams = Array.isArray(g?.teams) ? g.teams : [];
  if (teams.length !== 2 || !teams[0]?.name || !teams[1]?.name) return null;
  const when = parseGoogleDate(String(g.date ?? ''), g.time ? String(g.time) : undefined, now);
  if (!when) return null;
  // No futebol "stage" é a fase (ex.: "Final" de copa); no basquete o Google põe "Final" ali quando o jogo acabou.
  const statusText = String(typeof g.status === 'string' ? g.status : sport !== 'football' && typeof g.stage === 'string' ? g.stage : '');
  const status = serpStatus(statusText);
  const [a, b] = teams;
  let ft: Fixture['ft'] = null, ht: Fixture['ht'] = null;
  if (sport !== 'football') {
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
export function fromSerpApi(body: any, sport: SportKind, now: Date): Fixture[] {
  const sr = body?.sports_results;
  if (!sr) return [];
  const list = [sr.game_spotlight ? serpFixture(sr.game_spotlight, sport, now) : null,
    ...(Array.isArray(sr.games) ? sr.games.map((g: any) => serpFixture(g, sport, now, g?.tournament)) : [])];
  const seen = new Set<string>();
  return list.filter((f): f is Fixture => !!f && !seen.has(f.id) && !!seen.add(f.id));
}

// ---- ESPN (placar e estatística ao vivo, sem chave) ----

const espnInt = (v: unknown) => { const x = typeof v === 'number' ? v : typeof v === 'string' && /^\d+$/.test(v.trim()) ? Number(v) : NaN; return Number.isInteger(x) && x >= 0 ? x : null; };
/** "45'+2'" → 45; "90'+4'" → 90. */
const espnMinute = (d: any) => { const m = /^(\d+)/.exec(String(d?.clock?.displayValue ?? '')); return m ? Number(m[1]) : null; };

function espnStat(team: any, name: string) {
  const row = Array.isArray(team?.statistics) ? team.statistics.find((s: any) => s?.name === name) : null;
  return row ? espnInt(String(row.displayValue ?? row.value ?? '').replace(/\.0+$/, '')) : null;
}

function espnStatus(type: any): FixtureStatus {
  const name = String(type?.name ?? '').toUpperCase();
  if (/POSTPONED|DELAYED/.test(name)) return 'postponed';
  if (/CANCEL|ABANDON|FORFEIT/.test(name)) return 'cancelled';
  if (type?.state === 'post' || type?.completed === true) return 'finished';
  if (type?.state === 'in') return 'live';
  return 'scheduled';
}

/** Um jogo do scoreboard da ESPN (futebol ou NBA). league = slug da liga, ex. "esp.1". */
/** Períodos do tempo normal e como mostrar o período ao vivo, nos esportes americanos. */
const US_PERIODS: Record<Exclude<SportKind, 'football'>, { regular: number; label: (p: number) => string; halves: boolean }> = {
  basketball: { regular: 4, label: p => `${p}º Q`, halves: true },
  american_football: { regular: 4, label: p => `${p}º Q`, halves: true },
  hockey: { regular: 3, label: p => `${p}º P`, halves: false },
  baseball: { regular: 9, label: p => `${p}ª entrada`, halves: false },
};

/**
 * Quem passou de fase, pelo que a ESPN marca: "advance" no time; na volta, o vencedor do confronto, o agregado e os pênaltis;
 * em jogo único, o vencedor com prorrogação e pênaltis. Ida e volta sem marca de ida/volta não dá para saber: fica null.
 */
/** Copas nacionais de jogo único (as semifinais de ida e volta vêm com a marca de ida/volta da ESPN). */
const SINGLE_GAME_CUPS = new Set(['esp.copa_del_rey', 'ita.coppa_italia', 'eng.fa', 'eng.league_cup', 'ger.dfb_pokal', 'fra.coupe_de_france']);
/** Mata-mata de ida e volta em que a ESPN não marca ida e volta: no tempo normal não dá para saber quem passou. */
const TWO_LEGS_UNMARKED = new Set(['bra.copa_do_brazil']);
/** Fase de mata-mata pelo nome da fase na ESPN ("second-round", "final", "round-of-16"). Liga e grupos não. */
const KNOCKOUT_ROUND = /round|final|play-?off|knockout|eighth|quarter|semi|qualif|prelim|last-\d|repechage/;
const NOT_KNOCKOUT = /^\d{4}|group|league-(stage|phase)|regular|matchday|^(first|second|third|preliminary|final)-(stage|phase)$/;

/**
 * Quem passou de fase num mata-mata. A marca "advance" da ESPN vem até em jogo de liga (é só o vencedor),
 * então ela só conta quando o jogo é de mata-mata: marca de ida e volta, prorrogação ou pênaltis, ou a fase do jogo.
 */
function espnKnockout(c: any, home: any, away: any, typeName: string, score: { home: number; away: number } | null, league: string, round: string): Fixture['knockout'] {
  const legNo = espnInt(c?.leg?.value);
  const leg = legNo === 1 || legNo === 2 ? legNo : null;
  const series = c?.series && typeof c.series === 'object' ? c.series : null;
  const twoLegs = leg !== null || series?.totalCompetitions === 2;
  const tid = (t: any) => String(t?.team?.id ?? t?.id ?? '');
  const by = (a: number | null, b: number | null): 'home' | 'away' | null => a === null || b === null || a === b ? null : a > b ? 'home' : 'away';
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v : espnInt(v);
  const shootout = by(num(home?.shootoutScore), num(away?.shootoutScore));
  const seriesWinner = () => {
    const w = (Array.isArray(series?.competitors) ? series.competitors : []).find((x: any) => x?.winner === true);
    const wid = w ? String(w.id ?? '') : '';
    return wid && wid === tid(home) ? 'home' : wid && wid === tid(away) ? 'away' : null;
  };
  if (twoLegs) {
    if (leg === 1 || (series && series.completed !== true)) return { leg: leg ?? 1, advanced: null };
    return { leg: 2, advanced: seriesWinner() ?? by(num(home?.aggregateScore), num(away?.aggregateScore)) ?? shootout };
  }
  // Série de melhor de 3 (MLS) e afins: só quando a série acabou.
  if (series) return series.completed === true && seriesWinner() ? { leg: null, advanced: seriesWinner() } : null;
  const decided = /AET|PEN|EXTRA|SHOOTOUT/.test(typeName);
  const flag = home?.advance === true ? 'home' : away?.advance === true ? 'away' : null;
  const winner = home?.winner === true ? 'home' : away?.winner === true ? 'away' : null;
  if (decided) return { leg: null, advanced: shootout ?? flag ?? winner ?? (score ? by(score.home, score.away) : null) };
  const r = round.toLowerCase();
  const knockout = r ? KNOCKOUT_ROUND.test(r) && !NOT_KNOCKOUT.test(r) : SINGLE_GAME_CUPS.has(league);
  if (!knockout || TWO_LEGS_UNMARKED.has(league) || !score || score.home === score.away) return null;
  return { leg: null, advanced: by(score.home, score.away) };
}

export function fromEspnEvent(ev: any, sport: SportKind, league: string, leagueName = ''): Fixture | null {
  const c = ev?.competitions?.[0];
  const teams = Array.isArray(c?.competitors) ? c.competitors : [];
  const home = teams.find((t: any) => t?.homeAway === 'home'), away = teams.find((t: any) => t?.homeAway === 'away');
  if (!ev?.id || !ev.date || !home?.team?.displayName || !away?.team?.displayName) return null;
  const st = c.status ?? ev.status ?? {};
  const type = st.type ?? {};
  const status = espnStatus(type);
  const typeName = String(type.name ?? '').toUpperCase();
  const period = espnInt(st.period) ?? 0;
  const sh = espnInt(home.score), sa = espnInt(away.score);
  const score = sh !== null && sa !== null ? { home: sh, away: sa } : null;
  let ft: Fixture['ft'] = null, ht: Fixture['ht'] = null, stats: Fixture['stats'] = null, extraTime = false, clock: string | null = null;
  let quarters: Fixture['quarters'] = null, knockout: Fixture['knockout'] = null;
  const clockText = String(st.displayClock ?? '');
  if (sport !== 'football') {
    const us = US_PERIODS[sport];
    extraTime = period > us.regular;
    ft = score;
    const q = (t: any, i: number) => Array.isArray(t.linescores) ? espnInt(t.linescores[i]?.value) : null;
    const h = [q(home, 0), q(home, 1), q(away, 0), q(away, 1)];
    if (us.halves && h.every(x => x !== null)) ht = { home: h[0]! + h[1]!, away: h[2]! + h[3]! };
    if (us.regular === 4) {
      const qs = [0, 1, 2, 3].map(i => ({ home: q(home, i), away: q(away, i) }));
      if (qs.every(x => x.home !== null && x.away !== null)) quarters = qs as { home: number; away: number }[];
    }
    const part = period > us.regular ? 'Prorr.' : us.label(period);
    const shown = sport === 'baseball' ? String(type.shortDetail ?? '') || us.label(period)
      : secondsLeft(clockText) === 0 ? `Fim ${period > us.regular ? 'da prorr.' : `do ${part}`}` : `${part} ${countdownText(clockText) || clockText}`.trim();
    clock = /HALFTIME/.test(typeName) ? 'Intervalo' : status === 'live' ? shown : null;
  } else {
    extraTime = /AET|PEN|EXTRA|SHOOTOUT|OVERTIME/.test(typeName) || period > 2;
    const details = Array.isArray(c.details) ? c.details : [];
    const id = (t: any) => String(t?.team?.id ?? t?.id ?? '');
    const goals = details.filter((d: any) => d?.scoringPlay && !d?.shootout);
    const count = (side: any, until: number) => goals.filter((d: any) => String(d?.team?.id ?? '') === id(side) && (espnMinute(d) ?? 999) <= until).length;
    // Os gols listados só valem se fecham com o placar (gol contra pode vir creditado ao outro time).
    const goalsOk = score !== null && count(home, 999) === score.home && count(away, 999) === score.away && goals.every((d: any) => espnMinute(d) !== null);
    // Mercados valem para 90 minutos: com prorrogação, só aceita se os minutos dos gols fecham a conta.
    if (score) ft = !extraTime ? score : goalsOk ? { home: count(home, 90), away: count(away, 90) } : null;
    if (goalsOk) ht = { home: count(home, 45), away: count(away, 45) };
    const cards = details.filter((d: any) => d?.yellowCard || d?.redCard);
    // Sem nenhum cartão listado não dá para saber se a fonte traz cartões: fica sem número.
    const cardsOf = (side: any, red: boolean) => cards.length ? cards.filter((d: any) => String(d?.team?.id ?? '') === id(side) && Boolean(red ? d.redCard : d.yellowCard && !d.redCard)).length : null;
    const teamStats = (side: any): TeamStats => ({
      corners: espnStat(side, 'wonCorners'), fouls: espnStat(side, 'foulsCommitted'), shots: espnStat(side, 'totalShots'),
      shotsOnTarget: espnStat(side, 'shotsOnTarget'), cards: cardsOf(side, false), red: cardsOf(side, true),
    });
    stats = { home: teamStats(home), away: teamStats(away) };
    if (status === 'finished') knockout = espnKnockout(c, home, away, typeName, score, league, String(ev.season?.slug ?? ''));
    clock = /HALFTIME/.test(typeName) ? 'Intervalo' : status === 'live' ? `${period === 1 ? '1ºT' : period === 2 ? '2ºT' : 'Prorr.'} ${clockText}`.trim() : null;
  }
  return {
    id: `espn:${league}:${ev.id}`, provider: 'espn', kickoff: new Date(ev.date).toISOString(), competition: leagueName,
    home: home.team.displayName, away: away.team.displayName,
    homeNames: names(home.team.displayName, home.team.shortDisplayName, home.team.name, home.team.location, home.team.abbreviation),
    awayNames: names(away.team.displayName, away.team.shortDisplayName, away.team.name, away.team.location, away.team.abbreviation),
    status, ft: status === 'finished' ? ft : null, ht: status === 'finished' ? ht : null,
    live: status === 'live' ? score : null, stats, clock, extraTime, ...(status === 'finished' && quarters ? { quarters } : {}),
    ...(knockout ? { knockout } : {}), ...(status === 'finished' && extraTime && sport === 'football' && score ? { aet: score } : {}),
    logos: { home: typeof home.team.logo === 'string' ? home.team.logo : null, away: typeof away.team.logo === 'string' ? away.team.logo : null },
    ...(home.team.id && away.team.id ? { teamIds: { home: String(home.team.id), away: String(away.team.id) } } : {}),
  };
}

/** Scoreboard inteiro de uma liga da ESPN. */
export function fromEspn(body: any, sport: SportKind, league: string): Fixture[] {
  const leagueName = String(body?.leagues?.[0]?.name ?? body?.leagues?.[0]?.abbreviation ?? '');
  return (Array.isArray(body?.events) ? body.events : []).map((ev: any) => fromEspnEvent(ev, sport, league, leagueName)).filter((f: Fixture | null): f is Fixture => !!f);
}

/** Liga ESPN dentro do id do jogo ("espn:esp.1:401882776" → "esp.1"). */
export const espnLeagueOf = (id?: string | null) => id?.startsWith('espn:') ? id.split(':')[1] ?? null : null;
