// Fechar antes do fim: linha de "mais de" (gols, escanteios, chutes, defesas...) que já passou não volta mais,
// e a corrida aos N escanteios fica decidida quando alguém chega a N. Só fecha quando a aposta já sai green;
// o resto (menos de, handicap, resultado, faixa de gols, classificação) espera o fim do jogo.
import type { Bet } from '../types';
import type { Fixture } from './fixtures';
import { betScore } from './fixtures';
import { parseMarket, type Market, type TeamRef } from './market';
import { settleFromScore, statCount, type BetScore } from './settle';
import { cornersComplete, findPlayer, playerStat } from './player-market';

/** Viu batido: confirma depois disto (um gol anulado pelo VAR some do placar nesse meio-tempo). */
export const EARLY_CONFIRM = 3 * 60_000;

type Leg = { text: string; lay: boolean };
const legsOf = (bet: Pick<Bet, 'type' | 'betType' | 'subBets'>): Leg[] => bet.type === 'single'
  ? [{ text: bet.betType ?? '', lay: false }]
  : (bet.subBets ?? []).map(l => ({ text: l.betType ?? '', lay: Boolean(l.lay) }));

/** Mercado que, batido ou estourado, não muda mais até o fim. */
const lockable = (m: Market) => m.kind === 'race' || m.kind === 'player' || (m.kind === 'btts' && m.period === 'ft') || ((m.kind === 'total' || m.kind === 'stat') && m.period === 'ft');
/** Perna que ganha quando a linha bate: back no "mais de", no "ambas marcam" ou num time na corrida; ou Lay no "menos de" e no "ambas não". */
const hits = (m: Market, lay: boolean) => m.kind === 'race' ? !lay && m.pick !== 'none'
  : m.kind === 'btts' ? m.yes !== lay : 'dir' in m && (m.dir === 'over') !== lay;

/** Todas as pernas são desse tipo e pelo menos uma ganha quando bate: vale acompanhar ao vivo para fechar antes. */
export function canSettleEarly(bet: Pick<Bet, 'type' | 'betType' | 'subBets' | 'event'>) {
  const legs = legsOf(bet);
  if (!legs.length) return false;
  let any = false;
  for (const leg of legs) {
    const p = parseMarket(leg.text, bet.event);
    if (!p || !lockable(p.market)) return false;
    if (hits(p.market, leg.lay || p.lay)) any = true;
  }
  return any;
}

/** Linha asiática .25/.75: só fica decidida quando passa a maior das duas. */
const top = (line: number) => (line * 4) % 2 === 0 ? line : line + 0.25;
const past = (count: number | null | undefined, line: number) => count != null && count > top(line);
const SIDES: [TeamRef, TeamRef] = ['team1', 'team2'];
const inPeriod = (p: number, period: string) => period === 'ft' ? p === 1 || p === 2 : period === 'ht' ? p === 1 : p === 2;

/** A perna já não muda mais com o jogo como está. */
function legLocked(m: Market, s: BetScore): boolean {
  if (m.kind === 'total') return m.period === 'ft' && past(m.team === null ? s.ft[0] + s.ft[1] : m.team === 'team1' ? s.ft[0] : s.ft[1], m.line);
  if (m.kind === 'btts') return m.period === 'ft' && s.ft[0] > 0 && s.ft[1] > 0;
  if (m.kind === 'stat') return m.period === 'ft' && !!s.stats && past(statCount(m, s.stats), m.line);
  if (m.kind === 'player') {
    if (!s.players) return false;
    const found = findPlayer(m, s.players);
    return !('error' in found) && found.player.played && past(playerStat(found.player, m.stat), m.line);
  }
  if (m.kind === 'race') {
    const tl = s.timeline;
    if (tl && cornersComplete(tl, SIDES)) {
      const count: Record<TeamRef, number> = { team1: 0, team2: 0 };
      return tl.corners.filter(c => inPeriod(c.period, m.period)).some(c => ++count[c.team] >= m.n);
    }
    // Sem a ordem dos lances: só um time chegou a N no jogo todo, então ele chegou primeiro.
    const a = s.stats?.team1.corners, b = s.stats?.team2.corners;
    return m.period === 'ft' && a != null && b != null && (a >= m.n) !== (b >= m.n);
  }
  return false;
}

/** Placar e números do jogo rolando, do ponto de vista da aposta. Prorrogação não vale (o mercado é dos 90 minutos). */
export function liveScore(f: Fixture, swapped: boolean): BetScore | null {
  if (f.status !== 'live' || !f.live || f.extraTime) return null;
  return betScore({ ...f, ft: f.live, ht: null }, swapped);
}

/** A aposta já bateu e sai green com o jogo como está: o fechamento e o placar usado. null quando ainda não dá. */
export function earlySettlement(bet: Bet, f: Fixture, swapped: boolean) {
  if (!canSettleEarly(bet)) return null;
  const score = liveScore(f, swapped);
  if (!score) return null;
  for (const leg of legsOf(bet)) {
    const p = parseMarket(leg.text, bet.event);
    if (!p || !legLocked(p.market, score)) return null;
  }
  const result = settleFromScore(bet, score);
  return result.ok && result.status === 'won' ? { result, score } : null;
}
