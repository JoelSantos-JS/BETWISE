import type { Bet, SubBet } from '../types';
import { recordedLayAmounts, needsLayConfirmation } from '../recorded-lay';
import { cents } from '../bankroll';
import { parseMarket, plain, STAT_LABEL, type Market, type Period, type StatKey, type TeamRef } from './market';
import { settlePlayer, type Lineups } from './player-market';

export type Goals = { home: number; away: number };
export type FinalScore = { ft: Goals; ht: Goals | null };
/** Placar do ponto de vista da aposta: team1/team2 como o evento foi escrito. */
export type BetScore = { ft: [number, number]; ht: [number, number] | null; stats?: { team1: TeamStats; team2: TeamStats } | null; extraTime?: boolean;
  /** Escalação com a estatística de cada jogador (ESPN), para as apostas de jogador. */
  players?: Lineups | null };
/** Estatísticas de um time no jogo. cards = amarelos; red = vermelhos. */
export type TeamStats = Partial<Record<StatKey | 'red', number | null>>;

/** Quanto a estatística do mercado soma no placar dado (null se a fonte não trouxe). */
export function statCount(market: Extract<Market, { kind: 'stat' }>, stats: { team1: TeamStats; team2: TeamStats }) {
  const of = (s: TeamStats) => s[market.stat] ?? null;
  const a = of(stats.team1), b = of(stats.team2);
  if (market.team === 'team1') return a;
  if (market.team === 'team2') return b;
  return a === null || b === null ? null : a + b;
}
/** Fração da stake que ganhou, foi devolvida e perdeu (soma 1). */
export type Outcome = { win: number; push: number; lose: number };
export type OutcomeLabel = 'win' | 'half_win' | 'push' | 'half_loss' | 'loss';

const full = (win: boolean): Outcome => ({ win: win ? 1 : 0, push: 0, lose: win ? 0 : 1 });

function goalsFor(score: BetScore, period: Period): [number, number] | null {
  if (period === 'ft') return score.ft;
  if (!score.ht) return null;
  if (period === 'ht') return score.ht;
  return [score.ft[0] - score.ht[0], score.ft[1] - score.ht[1]];
}

/** Linha asiática: .25 e .75 dividem a stake em duas linhas vizinhas. */
function asian(margin: (line: number) => number, line: number): Outcome {
  const lines = (line * 4) % 2 === 0 ? [line] : [line - 0.25, line + 0.25];
  const part = 1 / lines.length;
  const o: Outcome = { win: 0, push: 0, lose: 0 };
  for (const l of lines) {
    const m = margin(l);
    if (m > 0) o.win += part; else if (m === 0) o.push += part; else o.lose += part;
  }
  return o;
}

export function marketOutcome(market: Market, score: BetScore): Outcome | null {
  if (market.kind === 'stat') {
    const count = score.stats ? statCount(market, score.stats) : null;
    return count === null ? null : asian(l => market.dir === 'over' ? count - l : l - count, market.line);
  }
  const g = goalsFor(score, market.period);
  if (!g) return null;
  const [a, b] = g;
  const mine = (pick: TeamRef) => pick === 'team1' ? [a, b] : [b, a];
  switch (market.kind) {
    case '1x2': return full(market.pick === 'draw' ? a === b : (([x, y]) => x > y)(mine(market.pick)));
    case 'dc': return full(market.picks.some(p => p === 'draw' ? a === b : (([x, y]) => x > y)(mine(p))));
    case 'btts': return full((a > 0 && b > 0) === market.yes);
    case 'score': return full(a === market.team1 && b === market.team2);
    case 'ah': { const [x, y] = mine(market.pick); return asian(l => x - y + l, market.line); }
    case 'player': {
      const r = settlePlayer(market, score.players, Boolean(score.extraTime));
      return r.ok ? { win: r.outcome === 'win' ? 1 : 0, push: r.outcome === 'push' ? 1 : 0, lose: r.outcome === 'loss' ? 1 : 0 } : null;
    }
    case 'total': {
      const goals = market.team === null ? a + b : market.team === 'team1' ? a : b;
      return asian(l => market.dir === 'over' ? goals - l : l - goals, market.line);
    }
  }
}

export function outcomeLabel(o: Outcome): OutcomeLabel {
  if (o.win === 1) return 'win';
  if (o.lose === 1) return 'loss';
  if (o.push === 1) return 'push';
  return o.win > 0 ? 'half_win' : 'half_loss';
}

export const outcomeText: Record<OutcomeLabel, string> = {
  win: 'Green', half_win: 'Meio green', push: 'Devolvida', half_loss: 'Meio red', loss: 'Red',
};

type LegTerms = Pick<SubBet, 'stake' | 'odds' | 'isFreebet' | 'lay' | 'hasPa' | 'betType'>;

/** Dinheiro que volta para a casa nesta perna, dado o desfecho da seleção. */
export function legReturn(leg: LegTerms, o: Outcome): number | null {
  const odds = Number(leg.odds);
  if (!Number.isFinite(odds) || odds <= 1) return null;
  if (leg.lay) {
    const amounts = recordedLayAmounts(odds, leg.lay);
    if (!amounts) return null;
    // No Lay, você ganha quando a seleção perde.
    return amounts.liabilityBrl * (o.push + o.lose) + amounts.stakeBrl * o.lose;
  }
  const stake = Number(leg.stake);
  if (!Number.isFinite(stake) || stake <= 0) return null;
  if (leg.isFreebet) return stake * o.win * (odds - 1);
  return stake * (o.win * odds + o.push);
}

export type LegCheck = { label: string; outcome: OutcomeLabel };
export type Settlement =
  | { ok: true; status: Bet['status']; realizedProfit: number | null; legs: LegCheck[] }
  | { ok: false; reason: string };

export type SportKind = 'football' | 'basketball' | 'american_football' | 'hockey' | 'baseball';
/** Esportes americanos: o placar da ESPN já inclui prorrogação (e shootout no hóquei, entradas extras no beisebol). */
export const US_SPORTS: SportKind[] = ['basketball', 'american_football', 'hockey', 'baseball'];

/** Esportes que a conferência sabe ler: futebol, basquete (NBA), futebol americano (NFL e universitário), hóquei (NHL) e beisebol (MLB). */
export function sportKind(sport?: string | null): SportKind | null {
  const t = plain(sport ?? '');
  if (/americano|american|nfl|ncaaf|college football/.test(t)) return 'american_football';
  if (!t || /futebol|soccer|football/.test(t)) return 'football';
  if (/basquete|basket|nba/.test(t)) return 'basketball';
  if (/hoquei|hockey|nhl/.test(t)) return 'hockey';
  if (/beisebol|baseball|mlb/.test(t)) return 'baseball';
  return null;
}

const SPORT_NAME: Record<SportKind, string> = { football: 'futebol', basketball: 'basquete', american_football: 'futebol americano', hockey: 'hóquei', baseball: 'beisebol' };

export function settleFromScore(bet: Bet, score: BetScore): Settlement {
  const kind = sportKind(bet.sport);
  const usSport = !!kind && US_SPORTS.includes(kind);
  const legs: (LegTerms & { label: string })[] = bet.type === 'single'
    ? [{ stake: bet.stake ?? 0, odds: bet.odds ?? 0, isFreebet: false, lay: null, hasPa: false, betType: bet.betType ?? '', label: bet.betType ?? '' }]
    : (bet.subBets ?? []).map(l => ({ ...l, label: `${l.bookmaker} · ${l.betType}` }));
  if (!legs.length) return { ok: false, reason: 'Sem pernas registradas.' };
  if (legs.some(l => needsLayConfirmation(l))) return { ok: false, reason: 'Há uma perna Lay no formato antigo para confirmar.' };
  let paid = 0, staked = 0;
  const checks: LegCheck[] = [];
  const outcomes: Outcome[] = [];
  for (const leg of legs) {
    const parsed = parseMarket(leg.betType ?? '', bet.event);
    if (!parsed) return { ok: false, reason: `Não sei conferir o mercado "${leg.betType || '—'}".` };
    // Nos esportes americanos o placar da fonte já inclui a prorrogação.
    if (usSport && (/tempo regulamentar|regular time|regulation|3 ?vias|3-way|sem prorroga|60 min/.test(plain(leg.betType ?? ''))
      || (parsed.market.kind === '1x2' && parsed.market.pick === 'draw')))
      return { ok: false, reason: `Mercado de tempo normal no ${SPORT_NAME[kind!]} ("${leg.betType}"): o placar da fonte inclui a prorrogação.` };
    // Empate na NFL (raro): cada casa tem a sua regra para o vencedor.
    if (usSport && parsed.market.kind === '1x2' && score.ft[0] === score.ft[1])
      return { ok: false, reason: 'O jogo terminou empatado: confira a regra da casa para o vencedor.' };
    if (parsed.lay !== Boolean(leg.lay)) return { ok: false, reason: `O mercado "${leg.betType}" fala em Lay, mas a perna não está configurada como Lay.` };
    const mk = parsed.market;
    if (mk.kind === 'stat') {
      const what = STAT_LABEL[mk.stat].many;
      if (!score.stats || statCount(mk, score.stats) === null) return { ok: false, reason: `A fonte não trouxe os ${what} deste jogo.` };
      if (score.extraTime) return { ok: false, reason: `Teve prorrogação, e a fonte soma os ${what} dela junto.` };
      if (mk.stat === 'cards' && ((score.stats.team1.red ?? 0) + (score.stats.team2.red ?? 0)) > 0)
        return { ok: false, reason: 'Teve cartão vermelho: confira como a casa conta os cartões.' };
    }
    if (mk.kind === 'player') {
      const r = settlePlayer(mk, score.players, Boolean(score.extraTime));
      if (!r.ok) return { ok: false, reason: r.reason };
    }
    const o = marketOutcome(mk, score);
    if (!o) return { ok: false, reason: 'A fonte não trouxe o placar do 1º tempo.' };
    // P.A.: a casa pode ter pago antes do fim. Só o placar final não mostra isso.
    if (leg.hasPa && !leg.lay && o.lose > 0) return { ok: false, reason: 'Perna com P.A. que perdeu no placar final: confira se o pagamento antecipado bateu.' };
    const back = leg.lay ? null : Number(leg.stake);
    const ret = legReturn(leg, o);
    if (ret === null) return { ok: false, reason: 'Confira a odd e o valor das pernas.' };
    const cost = leg.lay ? recordedLayAmounts(Number(leg.odds), leg.lay)!.liabilityBrl : leg.isFreebet ? 0 : back!;
    paid += cents(ret); staked += cents(cost);
    // Para a etiqueta de Lay, o lado que vale é o seu: inverte ganho e perda.
    const mine: Outcome = leg.lay ? { win: o.lose, push: o.push, lose: o.win } : o;
    outcomes.push(mine);
    checks.push({ label: leg.label, outcome: outcomeLabel(mine) });
  }
  const profit = (paid - staked) / 100;
  const allPush = outcomes.every(o => o.push === 1);
  const anyWin = outcomes.some(o => o.win > 0);
  const status: Bet['status'] = allPush ? 'void' : anyWin ? 'won' : 'lost';
  return { ok: true, status, realizedProfit: status === 'void' ? null : profit, legs: checks };
}
