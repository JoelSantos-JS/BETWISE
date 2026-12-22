import type { Bet, SubBet } from '../types';
import { recordedLayAmounts, needsLayConfirmation } from '../recorded-lay';
import { cents } from '../bankroll';
import { parseMarket, plain, STAT_LABEL, type Market, type Period, type StatKey, type TeamRef } from './market';
import { settlePlayer, findPlayer, playerScore, cornersComplete, type Lineups, type Timeline } from './player-market';

export type Goals = { home: number; away: number };
export type FinalScore = { ft: Goals; ht: Goals | null };
/** Placar do ponto de vista da aposta: team1/team2 como o evento foi escrito. */
export type BetScore = { ft: [number, number]; ht: [number, number] | null; stats?: { team1: TeamStats; team2: TeamStats } | null; extraTime?: boolean;
  /** Escalação com a estatística de cada jogador (ESPN), para as apostas de jogador. */
  players?: Lineups | null;
  /** Lances em ordem (escanteios e gols) do ponto de vista da aposta. */
  timeline?: Timeline<TeamRef> | null;
  /** Placar de cada um dos 4 quartos (basquete/NFL), sem a prorrogação. */
  quarters?: [number, number][] | null;
  /** Mata-mata (ESPN): ida ou volta, e quem passou de fase (null quando a fonte não diz). */
  knockout?: { leg: 1 | 2 | null; advanced: TeamRef | null } | null };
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
  if (period.startsWith('q')) return score.quarters?.[Number(period[1]) - 1] ?? null;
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

const inPeriod = (p: number, period: Period) => period === 'ft' ? p === 1 || p === 2 : period === 'ht' ? p === 1 : p === 2;
const SIDES: [TeamRef, TeamRef] = ['team1', 'team2'];

/** Escanteios por tempo e corrida de escanteios: só com a ordem dos lances completa (ou, na corrida, quando os totais já decidem). */
function cornerOutcome(market: Extract<Market, { kind: 'race' | 'stat' }>, score: BetScore): Outcome | null {
  const tl = score.timeline && cornersComplete(score.timeline, SIDES) ? score.timeline : null;
  if (market.kind === 'stat') {
    if (!tl) return null;
    const list = tl.corners.filter(c => inPeriod(c.period, market.period) && (!market.team || c.team === market.team));
    return asian(l => market.dir === 'over' ? list.length - l : l - list.length, market.line);
  }
  if (tl) {
    const count = { team1: 0, team2: 0 };
    let winner: TeamRef | 'none' = 'none';
    for (const c of tl.corners.filter(x => inPeriod(x.period, market.period))) {
      if (++count[c.team] >= market.n) { winner = c.team; break; }
    }
    return full(winner === market.pick);
  }
  // Sem a ordem: os totais do jogo decidem quando só um time (ou nenhum) chegou a N.
  if (market.period !== 'ft' || score.extraTime || !score.stats) return null;
  const a = score.stats.team1.corners, b = score.stats.team2.corners;
  if (a == null || b == null || (a >= market.n && b >= market.n)) return null;
  return full((a >= market.n ? 'team1' : b >= market.n ? 'team2' : 'none') === market.pick);
}

/** Primeiro/último marcador. Gol contra não conta; jogador que não entrou devolve a aposta. */
function scorerOutcome(market: Extract<Market, { kind: 'scorerOrder' }>, score: BetScore): Outcome | null {
  const tl = score.timeline, lineups = score.players;
  if (!tl || !lineups) return null;
  const goals = tl.goals.filter(g => g.period <= 2);
  if (goals.length !== score.ft[0] + score.ft[1]) return null;
  const found = findPlayer({ kind: 'player', player: market.player, initial: market.initial, teamHint: null, stat: 'goals', dir: 'over', line: 0.5, period: 'ft' }, lineups);
  if ('error' in found) return null;
  if (!found.player.played) return { win: 0, push: 1, lose: 0 };
  const real = goals.filter(g => !g.own);
  const g = market.which === 'first' ? real[0] : real[real.length - 1];
  if (!g) return full(false);
  if (!g.scorer) return null;
  const me = found.player;
  return full(g.scorer === me.name || playerScore({ player: me.name, initial: null }, { name: g.scorer }) >= 0.99);
}

export function marketOutcome(market: Market, score: BetScore): Outcome | null {
  if (market.kind === 'race' || (market.kind === 'stat' && market.stat === 'corners' && market.period !== 'ft')) return cornerOutcome(market, score);
  if (market.kind === 'scorerOrder') return scorerOutcome(market, score);
  if (market.kind === 'qualify') {
    const k = score.knockout;
    return k?.advanced ? full(k.advanced === market.pick) : null;
  }
  if (market.kind === 'statAh') {
    const x = score.stats?.team1[market.stat] ?? null, y = score.stats?.team2[market.stat] ?? null;
    if (x === null || y === null) return null;
    const [me, them] = market.pick === 'team1' ? [x, y] : [y, x];
    return asian(l => me - them + l, market.line);
  }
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
    case 'eh': {
      const d = a + market.line - b;
      return full(market.pick === 'draw' ? d === 0 : market.pick === 'team1' ? d > 0 : d < 0);
    }
    case 'player': {
      const r = settlePlayer(market, score.players, Boolean(score.extraTime));
      return r.ok ? { win: r.outcome === 'win' ? 1 : 0, push: r.outcome === 'push' ? 1 : 0, lose: r.outcome === 'loss' ? 1 : 0 } : null;
    }
    case 'goalOrder': {
      // Sem gol no período, ou só um time marcou: o placar já responde.
      if (a === 0 && b === 0) return full(market.pick === 'none');
      if (a === 0 || b === 0) return full(market.pick === (a > 0 ? 'team1' : 'team2'));
      const goals = score.timeline?.goals.filter(x => inPeriod(x.period, market.period));
      if (!goals || goals.length !== a + b) return null;
      return full((market.which === 'first' ? goals[0] : goals[goals.length - 1]).team === market.pick);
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
  | { ok: true; status: Bet['status']; realizedProfit: number | null; legs: LegCheck[]; /** Surebet: quanto voltou em cada casa, na ordem das pernas. */ returns?: number[] }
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

/** Vantagem que faz a casa pagar antes do fim no futebol. */
export const PA_LEAD = 2;

/** Perna de vitória de um time no jogo todo: a que o pagamento antecipado cobre. */
const winPick = (m: Market): TeamRef | null => m.kind === '1x2' && m.period === 'ft' && m.pick !== 'draw' ? m.pick : null;

/** P.A. Surebet sem nenhuma casa marcada: trata as pernas de vitória como P.A., para não esconder um duplo green. */
const paLeg = (bet: Pick<Bet, 'type' | 'subBets'>, leg: Pick<SubBet, 'hasPa' | 'lay'>, m: Market) => !leg.lay
  && (Boolean(leg.hasPa) || (bet.type === 'pa_surebet' && !bet.subBets?.some(l => l.hasPa) && winPick(m) !== null));

/** Alguma perna de vitória com P.A.: com 2 gols ou mais de cada lado, só a ordem dos gols diz se ele bateu. */
export const hasPaWin = (bet: Pick<Bet, 'type' | 'subBets' | 'event' | 'sport'>) => bet.type !== 'single' && sportKind(bet.sport) === 'football'
  && (bet.subBets ?? []).some(l => { const m = parseMarket(l.betType ?? '', bet.event)?.market; return !!m && winPick(m) !== null && paLeg(bet, l, m); });

/** O time chegou a abrir 2 gols de vantagem nos 90 minutos? null quando não dá para saber. */
export function ledByPa(pick: TeamRef, score: BetScore): boolean | null {
  const total = { team1: score.ft[0], team2: score.ft[1] };
  if (total[pick] < PA_LEAD) return false;
  const goals = score.timeline?.goals.filter(g => g.period <= 2);
  if (!goals || SIDES.some(s => goals.filter(g => g.team === s).length !== total[s])) return null;
  let lead = 0;
  return goals.some(g => (lead += g.team === pick ? 1 : -1) >= PA_LEAD);
}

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
  const returns: number[] = [];
  const winners = new Set<string>(); // seleções diferentes que pagaram; a mesma em duas casas conta uma vez
  for (const leg of legs) {
    const parsed = parseMarket(leg.betType ?? '', bet.event);
    if (!parsed) return { ok: false, reason: `Não sei conferir o mercado "${leg.betType || '—'}".` };
    if (parsed.market.kind === 'qualify') {
      if (kind !== 'football') return { ok: false, reason: 'Classificação só confiro sozinho no futebol.' };
      if (score.knockout?.leg === 1) return { ok: false, reason: 'Este é o jogo de ida: a classificação sai no jogo de volta.' };
      if (!score.knockout?.advanced) return { ok: false, reason: 'A ESPN não disse quem se classificou (agregado empatado sem pênaltis, ou jogo sem mata-mata).' };
    }
    // Nos esportes americanos o placar da fonte já inclui a prorrogação.
    // Num quarto o empate existe (e o placar do quarto não tem prorrogação); no jogo e no 2º tempo, não.
    const quarter = parsed.market.period.startsWith('q');
    if (usSport && (/tempo regulamentar|regular time|regulation|3 ?vias|3-way|europeu|european|sem prorroga|60 min/.test(plain(leg.betType ?? ''))
      || (!quarter && (parsed.market.kind === 'eh' || (parsed.market.kind === '1x2' && parsed.market.pick === 'draw')))))
      return { ok: false, reason: `Mercado de tempo normal no ${SPORT_NAME[kind!]} ("${leg.betType}"): o placar da fonte inclui a prorrogação.` };
    // Empate na NFL (raro) ou num quarto: cada casa tem a sua regra para o vencedor de 2 vias.
    const periodScore = parsed.market.kind === '1x2' && parsed.market.pick !== 'draw' ? goalsFor(score, parsed.market.period) : null;
    if (usSport && periodScore && periodScore[0] === periodScore[1])
      return { ok: false, reason: quarter ? 'O quarto terminou empatado: confira a regra da casa para o vencedor.' : 'O jogo terminou empatado: confira a regra da casa para o vencedor.' };
    if (parsed.lay !== Boolean(leg.lay)) return { ok: false, reason: `O mercado "${leg.betType}" fala em Lay, mas a perna não está configurada como Lay.` };
    const mk = parsed.market;
    // Futebol: linha alta sem a palavra gol não é total de gols (ex.: "mais de 13,5" de chutes com a palavra fora do que o robô conhece).
    if (kind === 'football' && mk.kind === 'total' && mk.line > (mk.team ? 4.5 : 7.5) && !/\bgo(l|ls|al|als)\b/.test(plain(leg.betType ?? '')))
      return { ok: false, reason: `Linha de ${mk.line} sem dizer o mercado: não parece de gols. Confira se é de chutes, escanteios ou outro.` };
    if ((mk.kind === 'stat' || mk.kind === 'statAh') && mk.period === 'ft') {
      const what = STAT_LABEL[mk.stat].many;
      const missing = mk.kind === 'stat' ? !score.stats || statCount(mk, score.stats) === null
        : (score.stats?.team1[mk.stat] ?? null) === null || (score.stats?.team2[mk.stat] ?? null) === null;
      if (!score.stats || missing) return { ok: false, reason: `A fonte não trouxe os ${what} deste jogo.` };
      if (score.extraTime) return { ok: false, reason: `Teve prorrogação, e a fonte soma os ${what} dela junto.` };
      if (mk.stat === 'cards' && ((score.stats.team1.red ?? 0) + (score.stats.team2.red ?? 0)) > 0)
        return { ok: false, reason: 'Teve cartão vermelho: confira como a casa conta os cartões.' };
    }
    if (mk.kind === 'player') {
      const r = settlePlayer(mk, score.players, Boolean(score.extraTime));
      if (!r.ok) return { ok: false, reason: r.reason };
    }
    const o = marketOutcome(mk, score);
    if (!o) return { ok: false, reason: mk.kind === 'race' ? `A ESPN não trouxe a ordem dos escanteios, e só os totais não decidem a corrida aos ${mk.n}.`
      : mk.kind === 'stat' ? 'A ESPN não trouxe os escanteios de cada tempo deste jogo.'
      : mk.kind === 'goalOrder' ? 'A ESPN não trouxe a ordem dos gols deste jogo.'
      : mk.kind === 'scorerOrder' ? `Não consegui ver na ESPN quem marcou cada gol, ou não achei "${mk.player}" na escalação.`
      : mk.period.startsWith('q') ? 'A fonte não trouxe o placar de cada quarto deste jogo.'
      : 'A fonte não trouxe o placar do 1º tempo.' };
    // P.A.: a casa pode ter pago antes do fim. No futebol, a ordem dos gols diz se o time abriu 2 de vantagem.
    if (o.lose > 0 && paLeg(bet, leg, mk)) {
      const draw = kind === 'football' && mk.kind === '1x2' && mk.pick === 'draw'; // não existe P.A. no empate
      const pick = kind === 'football' ? winPick(mk) : null;
      const led = draw ? false : pick ? ledByPa(pick, score) : null;
      if (led) return { ok: false, reason: `Possível duplo green: "${leg.label}" abriu ${PA_LEAD} gols de vantagem e não venceu. Finalize com os valores certos.` };
      if (led === null) return { ok: false, reason: 'Perna com P.A. que perdeu no placar final: confira se o pagamento antecipado bateu.' };
    }
    const back = leg.lay ? null : Number(leg.stake);
    const ret = legReturn(leg, o);
    if (ret === null) return { ok: false, reason: 'Confira a odd e o valor das pernas.' };
    const cost = leg.lay ? recordedLayAmounts(Number(leg.odds), leg.lay)!.liabilityBrl : leg.isFreebet ? 0 : back!;
    paid += cents(ret); staked += cents(cost);
    // Para a etiqueta de Lay, o lado que vale é o seu: inverte ganho e perda.
    const mine: Outcome = leg.lay ? { win: o.lose, push: o.push, lose: o.win } : o;
    outcomes.push(mine);
    returns.push(cents(ret) / 100);
    if (mine.win > 0) winners.add(JSON.stringify([mk, Boolean(leg.lay)]));
    checks.push({ label: leg.label, outcome: outcomeLabel(mine) });
  }
  if (bet.type !== 'single' && winners.size > 1)
    return { ok: false, reason: 'Duplo green: mais de uma perna pagou. Finalize com os valores certos.' };
  const profit = (paid - staked) / 100;
  const allPush = outcomes.every(o => o.push === 1);
  const anyWin = outcomes.some(o => o.win > 0);
  const status: Bet['status'] = allPush ? 'void' : anyWin ? 'won' : 'lost';
  return { ok: true, status, realizedProfit: status === 'void' ? null : profit, legs: checks, ...(bet.type === 'single' ? {} : { returns }) };
}
