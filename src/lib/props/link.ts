// Liga uma aposta de jogador já registrada (texto livre) a um jogador e a um jogo da NBA na ESPN.
// Roda no servidor: na rota /api/nba e na conferência que manda os avisos no celular.
import { espnDay } from '../results/espn-feed';
import { brKickoff, gameFits } from '../results/auto-check';
import { otherTeam, teamScore, type Fixture } from '../results/fixtures';
import { nameScore, nameTokens, plain, splitEvent } from '../results/market';
import { nbaTeams, searchPlayers, teamRoster, type NbaPlayer } from './espn-nba';
import type { PlayerProp, PropMarket } from './model';
import { parsePropParts, type PropParts } from './parse';

export type LinkInput = { text: string; event?: string | null; day: string; odds?: number | null; strict?: boolean; market?: PropMarket | null;
  /** Horário informado e hora do registro da aposta (ISO): sem eles, vale qualquer jogo do time perto do dia. */ kickoff?: string | null; made?: string | null };
export type LinkResult = { ok: true; prop: PlayerProp } | { ok: false; reason: 'mercado' | 'jogador' | 'jogo' | 'fonte'; note: string };

const shift = (day: string, n: number) => new Date(new Date(day + 'T12:00:00-03:00').getTime() + n * 86_400_000).toISOString().slice(0, 10);

/** Tira do nome os pedaços que são do time do jogo ("Lakers LeBron James" → "lebron james"). */
export function cleanName(parsed: Pick<PropParts, 'player'>, event?: string | null) {
  const teams = event ? splitEvent(event) : null;
  if (!teams) return parsed.player;
  const teamWords = new Set(teams.flatMap(t => nameTokens(t)));
  const words = parsed.player.split(' ').filter(w => !teamWords.has(w));
  return words.length ? words.join(' ') : parsed.player;
}

// Siglas das casas que a ESPN escreve diferente.
const ABBR: Record<string, string> = { NOP: 'NO', SAS: 'SA', NYK: 'NY', GSW: 'GS', UTA: 'UTAH', WAS: 'WSH', PHO: 'PHX', BRK: 'BKN', CHO: 'CHA', NOR: 'NO' };
export const sameAbbr = (a: string, b: string) => (ABBR[a.toUpperCase()] ?? a.toUpperCase()) === (ABBR[b.toUpperCase()] ?? b.toUpperCase());

/** Nota de quanto o jogador combina com o nome escrito, a sigla do time e o jogo do evento. */
export function playerScore(p: NbaPlayer, name: string, initial: string | null, event?: string | null, teamAbbr?: string | null) {
  const want = name.split(' ').filter(Boolean), have = plain(p.name).replace(/[^a-z0-9 -]/g, ' ').split(/[\s-]+/).filter(Boolean);
  const hit = want.filter(w => have.some(h => h === w || (w.length >= 4 && (h.startsWith(w) || w.startsWith(h))) || w.split('-').every(x => have.includes(x)))).length / want.length;
  let score = hit;
  if (initial && have[0]?.[0] !== initial) score -= 0.4;
  if (teamAbbr) score += sameAbbr(teamAbbr, p.teamAbbr) ? 0.5 : -0.3;
  const teams = event ? splitEvent(event) : null;
  if (teams && teams.some(t => nameScore(t, p.teamName) >= 0.5 || nameScore(p.teamName, t) >= 0.5 || plain(t).split(' ').includes(plain(p.teamAbbr)))) score += 0.5;
  return score;
}

// Distância de edição curta (nomes de jogador): "dybantssa" x "dybantsa" = 1.
function editDistance(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

/** Nome escrito com uma ou duas letras trocadas: cada palavra tem de bater com uma palavra do nome da ESPN. */
export function looseNameHit(written: string, espnName: string) {
  const want = written.split(' ').filter(Boolean), have = plain(espnName).replace(/[^a-z0-9 -]/g, ' ').split(/[\s-]+/).filter(Boolean);
  if (!want.length || want.join('').length < 5) return false;
  return want.every(w => have.some(h => h === w || (w.length >= 4 && editDistance(w, h) <= (w.length >= 8 ? 2 : 1))));
}

/** Busca da ESPN não achou: procura no elenco do time (sigla da casa ou times do evento), tolerando erro de grafia. */
async function rosterFallback(name: string, teamAbbr: string | null | undefined, event: string | null | undefined): Promise<NbaPlayer[]> {
  const teams = await nbaTeams().catch(() => []);
  const sides = event ? splitEvent(event) ?? [] : [];
  const wanted = teams.filter(t => (teamAbbr && sameAbbr(teamAbbr, t.abbr)) || sides.some(s => nameScore(s, t.name) >= 0.5 || nameScore(t.name, s) >= 0.5));
  // Com a sigla, só o time dela; sem sigla, os dois do evento.
  const pick = teamAbbr && wanted.some(t => sameAbbr(teamAbbr, t.abbr)) ? wanted.filter(t => sameAbbr(teamAbbr, t.abbr)) : wanted.slice(0, 2);
  const rosters = await Promise.all(pick.map(t => teamRoster(t).catch(() => [] as NbaPlayer[])));
  const hits = rosters.flat().filter(p => looseNameHit(name, p.name));
  return hits.length === 1 ? hits : [];
}

const playsIn = (f: Fixture, teamName: string) => [f.home, ...f.homeNames].some(n => plain(n) === plain(teamName)) ? 'home'
  : [f.away, ...f.awayNames].some(n => plain(n) === plain(teamName)) ? 'away' : null;

/** O evento diz contra quem é: o jogo tem de ser contra esse adversário. Evento sem os dois times não filtra. */
function rightOpponent(f: Fixture, teamName: string, event?: string | null) {
  const teams = event ? splitEvent(event) : null;
  if (!teams) return true;
  const home = playsIn(f, teamName) === 'home', mine = home ? [f.home, ...f.homeNames] : [f.away, ...f.awayNames], other = home ? [f.away, ...f.awayNames] : [f.home, ...f.homeNames];
  const is = (t: string, names: string[]) => names.some(n => sameAbbr(t, n)) || (teamScore(t, names) >= 0.6 && !otherTeam(t, names));
  const rival = is(teams[0], mine) ? teams[1] : is(teams[1], mine) ? teams[0] : null;
  return rival === null || is(rival, other);
}

/** Acha jogador e jogo. day é o dia de Brasília do jogo (ou do registro, quando não há horário). */
export async function linkPropBet(input: LinkInput): Promise<LinkResult> {
  const parts = parsePropParts(input.text);
  const market = parts?.market ?? input.market ?? null;
  if (!parts) return { ok: false, reason: 'mercado', note: 'Não reconheci jogador e linha no texto.' };
  if (!market) return { ok: false, reason: 'mercado', note: 'O texto não diz o mercado: escolha abaixo.' };
  const parsed = { ...parts, market };
  const name = cleanName(parsed, input.event);
  let players: NbaPlayer[];
  try { players = await searchPlayers(name); } catch { return { ok: false, reason: 'fonte', note: 'A ESPN não respondeu agora.' }; }
  if (!players.length && name.includes(' ')) {
    try { players = await searchPlayers(name.split(' ').at(-1)!); } catch { /* fica sem */ }
  }
  let ranked = players.map(p => ({ p, s: playerScore(p, name, parsed.initial, input.event, parsed.teamAbbr) })).filter(x => x.s >= (input.strict ? 1.1 : 0.6)).sort((a, b) => b.s - a.s);
  if (!ranked.length && (parsed.teamAbbr || input.event)) {
    // Um único jogador do elenco com o nome quase igual: vale como se tivesse batido o nome e o time.
    const loose = await rosterFallback(name, parsed.teamAbbr, input.event);
    ranked = loose.map(p => ({ p, s: 2 }));
  }
  if (!ranked.length) return { ok: false, reason: 'jogador', note: `Não achei "${name}" na NBA.` };
  // Dois jogadores empatados e nenhum time no jogo para desempatar: melhor não chutar.
  if (ranked.length > 1 && ranked[0].s === ranked[1].s && ranked[0].s < 1.5) return { ok: false, reason: 'jogador', note: `Mais de um jogador combina com "${name}".` };
  const player = ranked[0].p;
  const typed = input.kickoff ? new Date(input.kickoff) : null;
  const terms = typed || input.made ? { sport: 'Basquete', date: new Date(input.made ?? NaN), tipKickoff: typed ? brKickoff(typed) : null } : null;
  let refused: Fixture | null = null;
  for (const day of [input.day, shift(input.day, 1), shift(input.day, -1)]) {
    const feed = await espnDay(day, 'basketball').catch(() => null);
    if (!feed) continue;
    // O time joga dia sim, dia não: não vale o jogo que acabou antes do registro, nem contra outro adversário.
    const games = feed.fixtures.filter(x => playsIn(x, player.teamName));
    const f = games.filter(x => (!terms || gameFits(terms, x.kickoff)) && rightOpponent(x, player.teamName, input.event)).sort((a, b) => a.kickoff.localeCompare(b.kickoff))[0];
    if (!f) { refused ??= games[0] ?? null; continue; }
    const home = playsIn(f, player.teamName) === 'home';
    return {
      ok: true,
      prop: {
        league: 'nba', athleteId: player.id, athleteName: player.name, headshot: player.headshot, jersey: player.jersey,
        teamId: player.teamId, teamAbbr: player.teamAbbr, teamName: player.teamName,
        opponentName: home ? f.away : f.home, opponentAbbr: null, home, eventId: f.id.split(':').at(-1)!, gameDate: f.kickoff,
        market: parsed.market, dir: parsed.dir, line: parsed.line, odds: input.odds ?? null,
      },
    };
  }
  if (refused) return { ok: false, reason: 'jogo', note: `Só achei ${refused.home} x ${refused.away}, ${brKickoff(new Date(refused.kickoff)).replace(/^\d{4}-(\d\d)-(\d\d)T/, '$2/$1 às ')}, que não parece ser o jogo desta aposta. Informe o horário do seu jogo.` };
  return { ok: false, reason: 'jogo', note: `Não achei jogo do ${player.teamName} perto de ${input.day.split('-').reverse().join('/')}.` };
}
