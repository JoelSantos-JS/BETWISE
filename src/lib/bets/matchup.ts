// Quem deve ganhar: comparação dos dois times de um jogo de futebol ou da NBA.
// Usa a mesma conta da avaliação da aposta, então a chance daqui e o veredito nunca se contradizem.

import { FORM_GAMES, soccerResult, VALUE_EV, type EvalData, type GameForm, type TeamForm } from './evaluate';
import { nbaExpected, nbaWinChance } from './nba-game';
import type { Squad } from './squad';

export type MatchTeam = { name: string; home: boolean | null; record: string; scored: string; sideRecord: string | null; fouls: string | null; squad: Squad | null };
export type MatchSide = { key: 'team1' | 'draw' | 'team2'; label: string; chance: number; fair: number; value: number };
export type Matchup = {
  headline: string;
  /** null quando faltam jogos para estimar. */
  sides: MatchSide[] | null;
  teams: [MatchTeam, MatchTeam];
  reasons: string[];
  headToHead: string | null;
  notes: string[];
};

const f1 = (n: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(n);
const pct = (x: number) => `${Math.round(x * 100)}%`;
const avg = (xs: number[]) => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;

function record(games: { gf: number; ga: number }[], draws: boolean) {
  const w = games.filter(g => g.gf > g.ga).length, d = games.filter(g => g.gf === g.ga).length;
  return [`${w}V`, ...(draws ? [`${d}E`] : []), `${games.length - w - d}D`].join(' ');
}

function teamView(t: TeamForm, home: boolean | null, squad: Squad | null, soccer: boolean): MatchTeam {
  const games = t.games.slice(0, FORM_GAMES);
  const side = home === null ? [] : games.filter(g => g.home === home);
  const fouls = games.map(g => g.stats?.for.fouls).filter((v): v is number => typeof v === 'number');
  const gf = avg(games.map(g => g.gf)), ga = avg(games.map(g => g.ga));
  return {
    name: t.name, home, squad, record: games.length ? record(games, soccer) : 'sem jogos na ESPN',
    scored: gf === null || ga === null ? '' : `${f1(gf)} a favor e ${f1(ga)} contra`,
    sideRecord: side.length ? record(side, soccer) : null,
    fouls: fouls.length ? f1(avg(fouls)!) : null,
  };
}

/** A comparação do jogo, com os dados que vieram. null quando a busca não trouxe os times. */
export function buildMatchup(data: EvalData): Matchup | null {
  const src: { sport: 'football' | 'basketball'; form: GameForm } | null = data.kind === 'soccer' ? { sport: 'football', form: data.form }
    : data.kind === 'nbaGame' ? { sport: 'basketball', form: data.form } : data.compare ?? null;
  if (!src) return null;
  const { form } = src, soccer = src.sport === 'football';
  const n1 = form.team1.name, n2 = form.team2.name;
  const home1 = form.team1Home ?? null;
  const teams: Matchup['teams'] = [
    teamView(form.team1, home1, form.squads?.team1 ?? null, soccer),
    teamView(form.team2, home1 === null ? null : !home1, form.squads?.team2 ?? null, soccer),
  ];
  const reasons: string[] = [];
  let chances: [number, number, number] | null = null;
  if (soccer) chances = soccerResult(form);
  else {
    const e = nbaExpected(form);
    if (e) {
      const p = Math.min(0.97, Math.max(0.03, nbaWinChance(e)));
      chances = [p, 0, 1 - p];
      reasons.push(`Placar esperado: ${n1} ${Math.round(e.points[0])} x ${Math.round(e.points[1])} ${n2}.`);
    }
  }
  const sides = chances && ([['team1', n1, chances[0]], ...(soccer ? [['draw', 'Empate', chances[1]]] : []), ['team2', n2, chances[2]]] as [MatchSide['key'], string, number][])
    .map(([key, label, chance]): MatchSide => ({ key, label, chance, fair: 1 / chance, value: (1 + VALUE_EV) / chance }));
  if (home1 !== null) reasons.push(`${home1 ? n1 : n2} joga em casa.`);
  for (const t of teams) {
    if (t.squad?.counted.length) reasons.push(`Pesou na conta: ${t.name} com desfalque ou dúvida de ${t.squad.counted.slice(0, 4).join(', ')}.`);
  }
  let headline = 'Faltam jogos para dizer quem deve ganhar.';
  if (chances) {
    const gap = Math.abs(chances[0] - chances[2]), best = chances[0] >= chances[2] ? 0 : 2, name = best ? n2 : n1;
    headline = gap < 0.06 ? `Jogo parelho: ${n1} ${pct(chances[0])}, ${n2} ${pct(chances[2])}.`
      : `${name} é ${gap < 0.2 ? 'um pouco mais provável' : 'o favorito'}, com ${pct(chances[best])} de chance de vitória.`;
  }
  const h = form.headToHead ?? [];
  const headToHead = !h.length ? null
    : `Últimos ${h.length > 1 ? `${h.length} jogos` : 'jogo'} entre eles: ${h.map(g => `${n1} ${g.gf} x ${g.ga} ${n2}`).join('; ')}.`.replace('Últimos jogo', 'Último jogo');
  return { headline, sides, teams, reasons, headToHead, notes: form.notes ?? [] };
}
