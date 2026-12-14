import type { Bet } from '../types';
import type { Fixture } from './fixtures';
import { parseMarket, splitEvent, STAT_LABEL, type Market } from './market';
import { statCount, type TeamStats } from './settle';
import { findPlayer, playerStat, SOCCER_STAT_LABEL } from './player-market';

export type LiveProgress = {
  /** "15 de 23 faltas" */
  text: string;
  /** "falta 8", "bateu", "estourou", "sobram 3" */
  hint: string;
  /** 0..1 para a barra */
  ratio: number;
  /** a aposta já está garantida (green) ou já perdida (red) pela linha */
  state: 'open' | 'hit' | 'broken';
};

/** Primeira perna com linha que dá para acompanhar ao vivo (estatística ou total). */
function trackable(bet: Bet): Market | null {
  const texts = bet.type === 'single' ? [bet.betType ?? ''] : (bet.subBets ?? []).map(l => l.betType ?? '');
  for (const t of texts) {
    const m = parseMarket(t, bet.event)?.market;
    if (m && (m.kind === 'stat' || m.kind === 'total' || m.kind === 'player') && m.period === 'ft') return m;
  }
  return null;
}

/** Progresso da linha da aposta com o placar e a estatística atuais. */
export function liveProgress(bet: Bet, f: Fixture | null, swapped: boolean): LiveProgress | null {
  if (!f || (f.status !== 'live' && f.status !== 'finished')) return null;
  const m = trackable(bet);
  if (!m || m.kind === 'stat' && !f.stats) return null;
  let count: number | null = null;
  let label: { one: string; many: string };
  let who = '';
  if (m.kind === 'player') {
    if (!f.players) return null;
    const found = findPlayer(m, f.players);
    if ('error' in found) return { text: m.player, hint: 'sem escalação', ratio: 0, state: 'open' };
    const p = found.player;
    if (!p.played) return { text: `${p.name}: ainda não entrou`, hint: f.status === 'finished' ? 'não jogou' : 'no banco', ratio: 0, state: 'open' };
    count = playerStat(p, m.stat);
    label = SOCCER_STAT_LABEL[m.stat];
    who = ` · ${p.short || p.name}`;
  } else if (m.kind === 'stat') {
    const pair: { team1: TeamStats; team2: TeamStats } = swapped ? { team1: f.stats!.away, team2: f.stats!.home } : { team1: f.stats!.home, team2: f.stats!.away };
    count = statCount(m, pair);
    label = STAT_LABEL[m.stat];
  } else if (m.kind === 'total') {
    const s = f.status === 'finished' ? f.ft : f.live;
    if (s) { const [a, b] = swapped ? [s.away, s.home] : [s.home, s.away]; count = m.team === 'team1' ? a : m.team === 'team2' ? b : a + b; }
    label = /basquete|basket|nba/i.test(bet.sport ?? '') ? { one: 'ponto', many: 'pontos' } : { one: 'gol', many: 'gols' };
  } else return null;
  if (count === null) return null;
  const word = (n: number) => n === 1 ? label.one : label.many;
  const teams = splitEvent(bet.event);
  if (m.kind !== 'player' && m.team && teams) who = ` (${m.team === 'team1' ? teams[0] : teams[1]})`;
  if (m.dir === 'over') {
    const target = Math.floor(m.line) + 1;
    const left = target - count;
    return { text: `${count} de ${target} ${word(target)}${who}`, hint: left <= 0 ? 'bateu' : `falta ${left}`,
      ratio: Math.min(1, count / target), state: left <= 0 ? 'hit' : 'open' };
  }
  const limit = Math.ceil(m.line) - 1;
  const room = limit - count;
  return { text: `${count} ${word(count)}, limite ${limit}${who}`, hint: room < 0 ? 'estourou' : `sobram ${room}`,
    ratio: Math.min(1, limit > 0 ? count / limit : count > 0 ? 1 : 0), state: room < 0 ? 'broken' : 'open' };
}
