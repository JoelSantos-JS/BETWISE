// Liga uma aposta de jogador já registrada (texto livre) a um jogador e a um jogo da NBA na ESPN.
// Roda no servidor: na rota /api/nba e na conferência que manda os avisos no celular.
import { espnDay } from '../results/espn-feed';
import type { Fixture } from '../results/fixtures';
import { nameScore, nameTokens, plain, splitEvent } from '../results/market';
import { searchPlayers, type NbaPlayer } from './espn-nba';
import type { PlayerProp, PropMarket } from './model';
import { parsePropParts, type PropParts } from './parse';

export type LinkInput = { text: string; event?: string | null; day: string; odds?: number | null; strict?: boolean; market?: PropMarket | null };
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

const playsIn = (f: Fixture, teamName: string) => [f.home, ...f.homeNames].some(n => plain(n) === plain(teamName)) ? 'home'
  : [f.away, ...f.awayNames].some(n => plain(n) === plain(teamName)) ? 'away' : null;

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
  const ranked = players.map(p => ({ p, s: playerScore(p, name, parsed.initial, input.event, parsed.teamAbbr) })).filter(x => x.s >= (input.strict ? 1.1 : 0.6)).sort((a, b) => b.s - a.s);
  if (!ranked.length) return { ok: false, reason: 'jogador', note: `Não achei "${name}" na NBA.` };
  // Dois jogadores empatados e nenhum time no jogo para desempatar: melhor não chutar.
  if (ranked.length > 1 && ranked[0].s === ranked[1].s && ranked[0].s < 1.5) return { ok: false, reason: 'jogador', note: `Mais de um jogador combina com "${name}".` };
  const player = ranked[0].p;
  for (const day of [input.day, shift(input.day, 1), shift(input.day, -1)]) {
    const feed = await espnDay(day, 'basketball').catch(() => null);
    if (!feed) continue;
    const f = feed.fixtures.find(x => playsIn(x, player.teamName));
    if (!f) continue;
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
  return { ok: false, reason: 'jogo', note: `Não achei jogo do ${player.teamName} perto de ${input.day.split('-').reverse().join('/')}.` };
}
