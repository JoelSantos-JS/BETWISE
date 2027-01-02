// Dados de jogador da NBA nos endpoints públicos da ESPN (sem chave). Não é API oficial: pode mudar sem aviso.
import type { BoxPlayer, BoxScore, GameLine, InjuryStatus } from './model';

export type NbaPlayer = { id: string; name: string; jersey: string | null; position: string | null; headshot: string | null; teamId: string; teamAbbr: string; teamName: string };
export type NextGame = { eventId: string; date: string; home: boolean; opponentName: string; opponentAbbr: string; state: 'pre' | 'in' | 'post' };
export type PlayerInsight = { games: GameLine[]; status: InjuryStatus; next: NextGame | null; season: string | null };

const num = (v: unknown) => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : undefined; };
const made = (v: unknown) => { const m = /^(\d+)-\d+$/.exec(String(v ?? '')); return m ? Number(m[1]) : undefined; };

export function fromSearch(body: any): NbaPlayer[] {
  const items: any[] = Array.isArray(body?.items) ? body.items : [];
  return items.filter(x => x?.league === 'nba' && x?.type === 'player' && x?.id).map(x => {
    const team = (Array.isArray(x.teamRelationships) ? x.teamRelationships : []).find((t: any) => t?.core?.id)?.core ?? {};
    return {
      id: String(x.id), name: String(x.displayName ?? ''), jersey: x.jersey != null ? String(x.jersey) : null,
      position: x.position?.abbreviation ?? null, headshot: x.headshot?.href ?? null,
      teamId: team.id ? String(team.id) : '', teamAbbr: String(team.abbreviation ?? ''), teamName: String(team.displayName ?? ''),
    };
  }).filter(p => p.name && p.teamId);
}

export type NbaTeam = { id: string; abbr: string; name: string };

export function fromTeams(body: any): NbaTeam[] {
  const teams: any[] = body?.sports?.[0]?.leagues?.[0]?.teams ?? [];
  return teams.map(x => x?.team).filter((t: any) => t?.id).map((t: any) => ({ id: String(t.id), abbr: String(t.abbreviation ?? ''), name: String(t.displayName ?? '') }));
}

/** Elenco do time. A ESPN manda a lista solta ou em grupos ({ items }). */
export function fromRoster(body: any, team: NbaTeam): NbaPlayer[] {
  const raw: any[] = Array.isArray(body?.athletes) ? body.athletes : [];
  const athletes = raw.flatMap(a => Array.isArray(a?.items) ? a.items : [a]);
  return athletes.filter(a => a?.id && (a.displayName || a.fullName)).map(a => ({
    id: String(a.id), name: String(a.displayName ?? a.fullName), jersey: a.jersey != null ? String(a.jersey) : null,
    position: a.position?.abbreviation ?? null, headshot: a.headshot?.href ?? null, teamId: team.id, teamAbbr: team.abbr, teamName: team.name,
  }));
}

/** Jogos de temporada regular e playoffs, do mais novo para o mais antigo. Pré-temporada fica de fora. */
export function fromGamelog(body: any, season: 'current' | 'previous' = 'current'): GameLine[] {
  const names: string[] = Array.isArray(body?.names) ? body.names : [];
  const at = (k: string) => names.indexOf(k);
  const idx = { min: at('minutes'), pts: at('points'), reb: at('totalRebounds'), ast: at('assists'), stl: at('steals'), blk: at('blocks'), to: at('turnovers'), threes: at('threePointFieldGoalsMade-threePointFieldGoalsAttempted') };
  const meta = body?.events && typeof body.events === 'object' ? body.events : {};
  const out: GameLine[] = [];
  const seen = new Set<string>();
  for (const st of Array.isArray(body?.seasonTypes) ? body.seasonTypes : []) {
    if (/pre/i.test(String(st?.displayName ?? ''))) continue;
    for (const cat of Array.isArray(st?.categories) ? st.categories : []) {
      if (cat?.type !== 'event') continue;
      for (const ev of Array.isArray(cat?.events) ? cat.events : []) {
        const id = String(ev?.eventId ?? ''), m = meta[id], s: unknown[] = Array.isArray(ev?.stats) ? ev.stats : [];
        if (!id || !m || seen.has(id)) continue;
        seen.add(id);
        const get = (i: number) => (i >= 0 ? num(s[i]) : undefined);
        out.push({
          eventId: id, date: String(m.gameDate ?? ''), home: m.atVs !== '@', opponent: String(m.opponent?.abbreviation ?? ''), opponentName: m.opponent?.displayName,
          min: get(idx.min), pts: get(idx.pts), reb: get(idx.reb), ast: get(idx.ast), stl: get(idx.stl), blk: get(idx.blk), to: get(idx.to),
          threes: idx.threes >= 0 ? made(s[idx.threes]) : undefined, season,
        });
      }
    }
  }
  return out.filter(g => g.date).sort((a, b) => b.date.localeCompare(a.date));
}

export const gamelogSeason = (body: any): number | null => {
  const f = (Array.isArray(body?.filters) ? body.filters : []).find((x: any) => x?.name === 'season');
  const n = Number(f?.value);
  return Number.isInteger(n) ? n : null;
};

export function rosterStatus(body: any, athleteId: string): InjuryStatus {
  const a = (Array.isArray(body?.athletes) ? body.athletes : []).find((x: any) => String(x?.id) === athleteId);
  const inj = Array.isArray(a?.injuries) ? a.injuries[0] : null;
  return inj?.status ? { status: String(inj.status), date: inj.date ?? null } : null;
}

export function nextGame(body: any, teamId: string): NextGame | null {
  const ev = Array.isArray(body?.team?.nextEvent) ? body.team.nextEvent[0] : null;
  const comp = ev?.competitions?.[0];
  const cs: any[] = Array.isArray(comp?.competitors) ? comp.competitors : [];
  const me = cs.find(c => String(c?.team?.id ?? c?.id) === teamId), other = cs.find(c => c !== me);
  if (!ev?.id || !me || !other) return null;
  const state = comp?.status?.type?.state;
  return { eventId: String(ev.id), date: String(ev.date ?? comp.date), home: me.homeAway === 'home', opponentName: String(other.team?.displayName ?? ''), opponentAbbr: String(other.team?.abbreviation ?? ''),
    state: state === 'in' || state === 'post' ? state : 'pre' };
}

export function fromSummary(body: any, eventId: string): BoxScore | null {
  const comp = body?.header?.competitions?.[0];
  const type = comp?.status?.type ?? {};
  if (!comp) return null;
  const cs: any[] = Array.isArray(comp.competitors) ? comp.competitors : [];
  const side = (h: 'home' | 'away') => { const c = cs.find(x => x?.homeAway === h); return { abbr: String(c?.team?.abbreviation ?? ''), score: num(c?.score) ?? null }; };
  const players: Record<string, BoxPlayer> = {};
  for (const team of Array.isArray(body?.boxscore?.players) ? body.boxscore.players : []) {
    for (const group of Array.isArray(team?.statistics) ? team.statistics : []) {
      const keys: string[] = Array.isArray(group?.keys) ? group.keys : [];
      const k = (name: string) => keys.indexOf(name);
      const idx = { min: k('minutes'), pts: k('points'), reb: k('rebounds'), ast: k('assists'), stl: k('steals'), blk: k('blocks'), to: k('turnovers'), threes: k('threePointFieldGoalsMade-threePointFieldGoalsAttempted') };
      for (const a of Array.isArray(group?.athletes) ? group.athletes : []) {
        const id = a?.athlete?.id ? String(a.athlete.id) : '';
        if (!id) continue;
        const s: unknown[] = Array.isArray(a.stats) ? a.stats : [];
        const get = (i: number) => (i >= 0 ? num(s[i]) : undefined);
        players[id] = a.didNotPlay || !s.length ? { dnp: true } : {
          min: get(idx.min) ?? 0, pts: get(idx.pts) ?? 0, reb: get(idx.reb) ?? 0, ast: get(idx.ast) ?? 0, stl: get(idx.stl) ?? 0, blk: get(idx.blk) ?? 0, to: get(idx.to) ?? 0,
          threes: idx.threes >= 0 ? made(s[idx.threes]) ?? 0 : 0,
        };
      }
    }
  }
  const name = String(type.name ?? '');
  const state = type.state === 'in' || type.state === 'post' ? type.state : 'pre';
  return {
    eventId, state, completed: Boolean(type.completed), postponed: /POSTPONED|CANCELED|CANCELLED|SUSPENDED/.test(name),
    detail: String(type.shortDetail ?? type.detail ?? ''), period: Number(comp.status?.period ?? 0) || 0, clock: String(comp.status?.displayClock ?? ''),
    home: side('home'), away: side('away'), players,
  };
}

// ----- Rede (servidor) -----

const get = async (url: string, revalidate: number) => {
  const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000), next: { revalidate } } as RequestInit);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
};
const NBA = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';
const WEB = 'https://site.web.api.espn.com/apis/common/v3';

export async function searchPlayers(q: string) {
  return fromSearch(await get(`${WEB}/search?query=${encodeURIComponent(q)}&limit=25&type=player`, 3600));
}

export async function nbaTeams() {
  return fromTeams(await get(`${NBA}/teams`, 86400));
}

export async function teamRoster(team: NbaTeam) {
  return fromRoster(await get(`${NBA}/teams/${encodeURIComponent(team.id)}/roster`, 3600), team);
}

/** min = quantos jogos buscar antes de parar na temporada atual. */
export async function playerInsight(athleteId: string, teamId: string, min = 10): Promise<PlayerInsight> {
  const [log, roster, team] = await Promise.allSettled([
    get(`${WEB}/sports/basketball/nba/athletes/${athleteId}/gamelog`, 1800),
    get(`${NBA}/teams/${teamId}/roster`, 900),
    get(`${NBA}/teams/${teamId}`, 900),
  ]);
  if (log.status === 'rejected') throw log.reason;
  let games = fromGamelog(log.value, 'current');
  const season = gamelogSeason(log.value);
  // Começo de temporada: completa com o fim da passada, que pesa menos na projeção.
  if (games.length < min && season) {
    try { games = [...games, ...fromGamelog(await get(`${WEB}/sports/basketball/nba/athletes/${athleteId}/gamelog?season=${season - 1}`, 86400), 'previous').slice(0, Math.max(15, min) - games.length)]; } catch { /* segue só com a atual */ }
  }
  return {
    games,
    status: roster.status === 'fulfilled' ? rosterStatus(roster.value, athleteId) : null,
    next: team.status === 'fulfilled' ? nextGame(team.value, teamId) : null,
    season: season ? `${season - 1}-${String(season).slice(2)}` : null,
  };
}

export async function boxScore(eventId: string, live = true) {
  return fromSummary(await get(`${NBA}/summary?event=${encodeURIComponent(eventId)}`, live ? 20 : 300), eventId);
}
