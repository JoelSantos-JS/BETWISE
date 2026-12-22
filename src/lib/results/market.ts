// Lê o texto livre do mercado ("Vitória Time A", "Over 2.5", "AH -0.25 Time B")
// e devolve uma forma que dá para conferir com o placar. Quando o texto não é
// claro o bastante, devolve null: a aposta fica para conferência manual.

import { parsePlayerMarket, type PlayerMarket } from './player-market';

export type TeamRef = 'team1' | 'team2';
export type Period = 'ft' | 'ht' | '2h' | 'q1' | 'q2' | 'q3' | 'q4';
export type Market =
  | { kind: '1x2'; pick: TeamRef | 'draw'; period: Period }
  | { kind: 'dc'; picks: (TeamRef | 'draw')[]; period: Period }
  | { kind: 'ah'; pick: TeamRef; line: number; period: Period }
  /** Handicap europeu (3 vias): line soma no placar do time 1; o resultado ajustado decide (vitória, empate ou derrota). */
  | { kind: 'eh'; pick: TeamRef | 'draw'; line: number; period: Period }
  /** Handicap de escanteios/cartões/chutes no jogo todo (linha asiática). */
  | { kind: 'statAh'; stat: StatKey; pick: TeamRef; line: number; period: 'ft' }
  /** Para se classificar (mata-mata): vale prorrogação, pênaltis e o agregado da ida e volta. */
  | { kind: 'qualify'; pick: TeamRef; period: 'ft' }
  | { kind: 'total'; dir: 'over' | 'under'; line: number; team: TeamRef | null; period: Period }
  | { kind: 'btts'; yes: boolean; period: Period }
  | { kind: 'score'; team1: number; team2: number; period: Period }
  /** Total de escanteios, cartões, faltas ou chutes do jogo (ou de um time), em 90 minutos. */
  | { kind: 'stat'; stat: StatKey; dir: 'over' | 'under'; line: number; team: TeamRef | null; period: Period }
  /** Aposta de jogador (gols, chutes, cartões...), contada na escalação da ESPN. */
  | PlayerMarket
  /** Corrida de escanteios: quem chega primeiro a N no período (pela ordem dos lances da ESPN). */
  | { kind: 'race'; n: number; pick: TeamRef | 'none'; period: Period }
  /** Time que marca primeiro ou por último (none = sem gols). */
  | { kind: 'goalOrder'; which: 'first' | 'last'; pick: TeamRef | 'none'; period: Period }
  /** Primeiro ou último marcador (gol contra não conta). */
  | { kind: 'scorerOrder'; which: 'first' | 'last'; player: string; initial: string | null; period: 'ft' };

export type StatKey = 'corners' | 'cards' | 'fouls' | 'shots' | 'shotsOnTarget';
export const STAT_LABEL: Record<StatKey, { one: string; many: string }> = {
  corners: { one: 'escanteio', many: 'escanteios' }, cards: { one: 'cartão', many: 'cartões' }, fouls: { one: 'falta', many: 'faltas' },
  shots: { one: 'chute', many: 'chutes' }, shotsOnTarget: { one: 'chute no gol', many: 'chutes no gol' },
};

export type ParsedMarket = { market: Market; lay: boolean };

export const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/(\d),(\d)/g, '$1.$2').replace(/\s+/g, ' ').trim();

const NAME_NOISE = new Set(['fc', 'cf', 'sc', 'ec', 'ac', 'afc', 'cd', 'ca', 'club', 'clube', 'de', 'do', 'da', 'del', 'la', 'the',
  'futebol', 'football', 'calcio', 'sad', 'sport', 'esporte', 'cr', 'se', 'sa', 'ud', 'rc', 'rcd', 'fk', 'sk', 'bk', 'if', 'vfb', 'vfl', 'tsg', 'ssc', 'as', 'us', 'ss']);

export function nameTokens(name: string) {
  return plain(name).replace(/[^a-z0-9 ]/g, ' ').split(' ').filter(t => t && !NAME_NOISE.has(t));
}

/** "Flamengo vs Palmeiras", "Flamengo x Palmeiras", "Flamengo - Palmeiras". */
export function splitEvent(event: string): [string, string] | null {
  const text = event.replace(/\s+/g, ' ').trim();
  const parts = text.split(/\s+(?:vs\.?|v\.?|x|×|versus|contra)\s+|\s+[-–—]\s+/i);
  if (parts.length !== 2) return null;
  const [a, b] = parts.map(p => p.trim());
  return a && b ? [a, b] : null;
}

const STAT_WORDS = /escanteio|\bcantos?\b|corner|cart(ao|oes)|\bcards?\b|booking|chute|finaliza|remate|\bshots?\b|falta|\bfouls?\b/;
const UNSUPPORTED = /impediment|posse|tentativa|desarme|\bpasses?\b|\btiros?\b|jogador|artilheiro|anytime|marcar a qualquer|primeiro a marcar|ultimo a marcar|first goalscorer|player|assist|defesa|tiro de meta|lateral|penalt|expuls|minuto|intervalo\/final|ht\/ft|intervalo-final|metodo|qualifica|classifica|campeao|vencedor da (liga|copa|competicao)|to qualify|odd(s)? par|impar|\brange\b|faixa|multipl|combinad|criar aposta|bet builder|rebote|rebound|triplo|tres pontos|3 pontos|corrida|race to|double double|duplo duplo/;

const QUARTER = /(?:^|\b)(?:([1-4])(?:º|o|st|nd|rd|th)? ?(?:quarto|quarter|q)|q([1-4])|(primeiro|segundo|terceiro|quarto) quarto)(?=\b|$)/;
const ORDINAL: Record<string, string> = { primeiro: '1', segundo: '2', terceiro: '3', quarto: '4' };

function periodOf(t: string): Period {
  const q = QUARTER.exec(t);
  if (q) return `q${q[1] ?? q[2] ?? ORDINAL[q[3]]}` as Period;
  if (/(^|\b)(2t|2o tempo|2º tempo|segundo tempo|2nd half|second half|2h)(\b|$)/.test(t)) return '2h';
  if (/(^|\b)(1t|ht|1o tempo|1º tempo|primeiro tempo|1st half|first half|1h|intervalo)(\b|$)/.test(t)) return 'ht';
  return 'ft';
}

function stripPeriod(t: string) {
  return t.replace(new RegExp(QUARTER.source, 'g'), ' ').replace(/\b(1t|2t|ht|1h|2h|1o tempo|2o tempo|1º tempo|2º tempo|primeiro tempo|segundo tempo|1st half|2nd half|first half|second half|intervalo|tempo regulamentar|90 ?min(utos)?|ft|incl(ui|uindo)? (a )?prorrogacao|com prorrogacao|incl(uding)? ot|prorrogacao)\b/g, ' ');
}

/** Quão parecido um trecho do mercado é com o nome do time (0..1). */
export function nameScore(text: string, team: string) {
  const want = nameTokens(team);
  if (!want.length) return 0;
  const words = new Set(nameTokens(text));
  const hits = want.filter(w => words.has(w) || [...words].some(x => x.length >= 4 && (x.startsWith(w) || w.startsWith(x)))).length;
  return hits / want.length;
}

function sideFromText(t: string, team1: string, team2: string): TeamRef | 'draw' | null {
  if (/\b(empate|draw|x)\b/.test(t) && !/empate anula|draw no bet|anula/.test(t) && nameScore(t, team1) < 0.5 && nameScore(t, team2) < 0.5) return 'draw';
  const s1 = nameScore(t, team1), s2 = nameScore(t, team2);
  if (s1 >= 0.5 && s1 > s2) return 'team1';
  if (s2 >= 0.5 && s2 > s1) return 'team2';
  // Só o apelido ("Chiefs" de "Kansas City Chiefs"): vale quando bate com um time e não com o outro.
  if (s1 > 0 && s2 === 0 && strongHit(t, team1)) return 'team1';
  if (s2 > 0 && s1 === 0 && strongHit(t, team2)) return 'team2';
  if (/\b(casa|mandante|home|time 1|equipe 1)\b/.test(t) || /(^|[^\d.+-])1($|[^\d.x])/.test(t)) return 'team1';
  if (/\b(fora|visitante|away|time 2|equipe 2)\b/.test(t) || /(^|[^\d.+-])2($|[^\d.x])/.test(t)) return 'team2';
  return null;
}

const NUM = '([+-]?\\d+(?:\\.\\d+)?)';

/** Tira do texto os números do nome dos times ("1. FC Heidenheim 1846", "Flamengo U20", "Schalke 04"), para não virarem a linha. */
function withoutTeamNumbers(t: string, team1: string, team2: string) {
  const nums = new Set([...nameTokens(team1), ...nameTokens(team2)].filter(w => /\d/.test(w)));
  if (!nums.size) return t;
  return t.split(' ').map(w => !/^[+-]/.test(w) && nums.has(w.replace(/[^a-z0-9]/g, '')) ? ' ' : w).join(' ').replace(/\s+/g, ' ');
}

const QUALIFY = /\b(?:para (?:se )?classificar|se classifica(?:r)?|classifica(?:cao|r|do|da)?|qualifica(?:r|cao|do|da)?|to qualify|qualif(?:y|ies|ied|ying)|para avancar|avanca(?:r)?|passa(?:r)? de fase|segue na copa|to advance|advances?|clasifica(?:r|cion|do)?|pasa de ronda)\b/g;

/** "Flamengo para se classificar", "Classificação: PSG", "To qualify - Liverpool", "Palmeiras avança". */
function parseQualify(t: string, team1: string, team2: string): Market | null {
  if (!new RegExp(QUALIFY.source).test(t) || /campeao|titulo|vencedor da (liga|copa|competicao)|outright|\bwinner\b|grupo|tabela|ranking/.test(t)) return null;
  const rest = t.replace(QUALIFY, ' ').replace(/\blay\b|\(contra\)|\bcontra\b|\bback\b|\(a favor\)|\bsim\b|\byes\b|\bo time\b|\bvai\b|\bpara\b|\bmercado\b|[-:|()]/g, ' ').replace(/\s+/g, ' ').trim();
  const side = sideFromText(rest, team1, team2);
  return side && side !== 'draw' ? { kind: 'qualify', pick: side, period: 'ft' } : null;
}

/** Uma palavra inteira do nome (4+ letras) aparece no texto. */
function strongHit(t: string, team: string) {
  const words = new Set(nameTokens(t));
  return nameTokens(team).some(w => w.length >= 4 && words.has(w));
}

const HCP = /handicap|\bhcp\b|\bhdp\b|\bah\b|\bha\b|\beh\b|asiatico|asian|europeu|european|spread|run ?line|puck ?line|linha de pontos/;
const HCP_WORDS = /handicap|\bhcp\b|\bhdp\b|\bah\b|\bha\b|\beh\b|asiatico|asian|europeu|european|3 ?vias|3-way|spread|run ?line|puck ?line|linha de pontos|ponto|pontos|resultado/g;

/** Linha dividida "-0.5/-1" = -0.75. Devolve null quando não dá para saber o sinal ("0/0.5"). */
function joinSplitLine(t: string): string | null {
  const m = /([+-]?\d+(?:\.\d+)?)\s*\/\s*([+-]?\d+(?:\.\d+)?)/.exec(t);
  if (!m) return t;
  const a = Number(m[1]);
  let b = Number(m[2]);
  if (!/^[+-]/.test(m[2])) {
    if (a === 0) return null;
    b = Math.sign(a) * Math.abs(b);
  }
  if (Math.abs(a - b) !== 0.5) return null;
  const v = (a + b) / 2;
  return t.replace(m[0], ` ${v > 0 ? '+' : ''}${v} `);
}

/** Handicap europeu: "Handicap europeu Flamengo -1", "Empate (Flamengo -1)", "Palmeiras +1 (3 vias)", "Handicap 0:1 Flamengo". */
function parseEuro(t: string, period: Period, team1: string, team2: string): Market | null {
  let rest = withoutTeamNumbers(t.replace(HCP_WORDS, ' '), team1, team2);
  let line: number | null = null;
  let onTeam1 = false;
  const colon = /(?:^|[\s(])(\d)\s*:\s*(\d)(?=[\s)]|$)/.exec(rest);
  if (colon) { line = Number(colon[1]) - Number(colon[2]); onTeam1 = true; rest = rest.replace(colon[0], ' '); }
  else {
    const m = new RegExp(`(?:^|[\\s(])${NUM}(?=[\\s)]|$)`).exec(rest);
    if (!m) return null;
    line = Number(m[1]);
    rest = rest.replace(m[0], ' ');
  }
  if ((line * 2) % 1 !== 0 || Math.abs(line) > 10) return null;
  rest = rest.replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim();
  const draw = /\b(empate|draw)\b/.test(rest) || /^x$/.test(rest);
  const named = sideFromText(rest.replace(/\b(empate|draw)\b/g, ' '), team1, team2);
  const team = named === 'draw' ? null : named;
  if (draw) {
    // Na linha do empate, o handicap é do time citado; sem time, do mandante.
    if (!Number.isInteger(line)) return null;
    return { kind: 'eh', pick: 'draw', line: onTeam1 || team !== 'team2' ? line : -line, period };
  }
  if (!team) return null;
  // Linha quebrada (-1.5) não tem empate: é igual ao asiático.
  if (!Number.isInteger(line)) return onTeam1 ? null : { kind: 'ah', pick: team, line, period };
  return { kind: 'eh', pick: team, line: onTeam1 || team === 'team1' ? line : -line, period };
}

export function parseMarket(raw: string, event: string): ParsedMarket | null {
  const teams = splitEvent(event);
  if (!teams) return null;
  const [team1, team2] = teams;
  let t = plain(raw).replace(/×/g, 'x');
  if (!t) return null;
  // "1x2" é só o nome do mercado (resultado do jogo); no placar exato é o placar.
  if (!/(placar|resultado) (exato|correto)|correct score|exact score/.test(t)) t = t.replace(/(^|[\s(\-:])1\s*x\s*2(?=$|[\s)\-:,])/g, '$1 ').replace(/\s+/g, ' ').trim();
  // Corrida de escanteios e ordem dos gols antes do jogador: "Primeiro time a marcar Palmeiras" não é aposta de jogador.
  const derived = parseDerived(t, team1, team2);
  if (derived) return { market: derived, lay: /\blay\b|\(contra\)|\bcontra\b/.test(t) };
  const player = parsePlayerMarket(raw, event);
  if (player) return { market: player, lay: false };
  const qualify = parseQualify(t, team1, team2);
  if (qualify) return { market: qualify, lay: /\blay\b|\(contra\)|\bcontra\b/.test(t) };
  if (UNSUPPORTED.test(t)) return null;
  const lay = /\blay\b|\(contra\)|\bcontra\b/.test(t);
  t = t.replace(/\blay\b|\(contra\)|\bcontra\b|\bback\b|\(a favor\)/g, ' ').replace(/\s+/g, ' ').trim();
  const period = periodOf(t);
  t = stripPeriod(t).replace(/\s+/g, ' ').trim();
  // "Mais 3,5" sem o "de" é o total do jogo; com o nome de um time pode ser handicap, então não mexe.
  if (nameScore(t, team1) < 0.5 && nameScore(t, team2) < 0.5) t = t.replace(/\b(mais|menos) (?=\d)/g, '$1 de ');
  // Por quarto (basquete/NFL) só o placar daquele quarto: vencedor, handicap e total.
  const out = (market: Market): ParsedMarket | null =>
    period.startsWith('q') && !['1x2', 'dc', 'ah', 'eh', 'total'].includes(market.kind) ? null : { market, lay };

  if (STAT_WORDS.test(t)) {
    if (HCP.test(t)) {
      const sh = parseStatHandicap(t, period, team1, team2);
      return sh ? out(sh) : null;
    }
    const stat = parseStat(t, period, team1, team2);
    return stat ? out(stat) : null;
  }

  // Ambas marcam
  if (/ambas|ambos marcam|btts|both teams/.test(t)) {
    const no = /\b(nao|no)\b/.test(t);
    return out({ kind: 'btts', yes: !no, period });
  }

  // Placar exato 2-1 / 2x1
  const exact = /(placar|resultado) (exato|correto)|correct score|exact score/.test(t) ? /(\d+)\s*[-x:]\s*(\d+)/.exec(t) : null;
  if (exact) return out({ kind: 'score', team1: Number(exact[1]), team2: Number(exact[2]), period });

  // Dupla chance: 1X, X2, 12
  const dcCode = /(?:dupla chance|double chance|chance dupla|^|\s)(1x|x2|12|2x|x1)(?:\s|$)/.exec(t);
  if (dcCode || /dupla chance|double chance|chance dupla/.test(t)) {
    const code = dcCode?.[1];
    if (code === '1x' || code === 'x1') return out({ kind: 'dc', picks: ['team1', 'draw'], period });
    if (code === 'x2' || code === '2x') return out({ kind: 'dc', picks: ['draw', 'team2'], period });
    if (code === '12') return out({ kind: 'dc', picks: ['team1', 'team2'], period });
    const rest = t.replace(/dupla chance|double chance|chance dupla/, ' ');
    const s1 = nameScore(rest, team1) >= 0.5, s2 = nameScore(rest, team2) >= 0.5, draw = /empate|draw/.test(rest);
    const picks = [s1 && 'team1', draw && 'draw', s2 && 'team2'].filter(Boolean) as (TeamRef | 'draw')[];
    return picks.length === 2 ? out({ kind: 'dc', picks, period }) : null;
  }

  // Totais de gols (inclui linhas asiáticas e total de um time)
  const overRe = new RegExp(`(?:\\bover|mais de|acima de|\\bo(?=\\s*\\d+\\.\\d))\\s*${NUM}`);
  const underRe = new RegExp(`(?:\\bunder|menos de|abaixo de|\\bu(?=\\s*\\d+\\.\\d))\\s*${NUM}`);
  const golsRe = new RegExp(`(\\+|-)\\s*(\\d+(?:\\.\\d+)?)\\s*(?:gols?|pontos?|pts)`);
  // "Handicap Lakers -5.5 pontos" é handicap, não total.
  let gs = HCP.test(t) ? null : golsRe.exec(t);
  // "Lakers -5.5 pontos": linha pequena com sinal e time é handicap (total de pontos de um time passa de 15).
  if (gs && /pontos?|pts/.test(gs[0]) && Number(gs[2]) < 15 && sideFromText(t.replace(gs[0], ' '), team1, team2) && !/total/.test(t)) gs = null;
  const ov = overRe.exec(t), un = underRe.exec(t);
  if (ov || un || gs) {
    const dir: 'over' | 'under' = ov ? 'over' : un ? 'under' : gs![1] === '+' ? 'over' : 'under';
    const line = Math.abs(Number(ov?.[1] ?? un?.[1] ?? gs![2]));
    if (!Number.isFinite(line) || line * 4 % 1 !== 0) return null;
    const s1 = nameScore(t, team1), s2 = nameScore(t, team2);
    const team = s1 >= 0.5 && s1 > s2 ? 'team1' : s2 >= 0.5 && s2 > s1 ? 'team2' : teamNumber(t.replace((ov ?? un ?? gs)![0], ' '));
    return out({ kind: 'total', dir, line, team, period });
  }

  // Empate anula (DNB) = handicap 0
  if (/empate anula|draw no bet|\bdnb\b|\bea\b/.test(t)) {
    const side = sideFromText(t.replace(/empate anula( a aposta)?|draw no bet|\bdnb\b|\bea\b/, ' '), team1, team2);
    return side && side !== 'draw' ? out({ kind: 'ah', pick: side, line: 0, period }) : null;
  }

  // Handicap asiático: "AH -0.25 Time A", "Time A (+1.5)", "Handicap Asiático Time B -1"
  const ahRe = new RegExp(`(?:^|[\\s(])${NUM}(?:[\\s)]|$)`);
  // Europeu: dito no texto, ou empate com handicap (no asiático não existe empate).
  const isEuro = /europeu|european|3 ?vias|3-way|\beh\b/.test(t)
    || (/\b(empate|draw)\b/.test(t) && (HCP.test(t) || /[+-]\s*\d/.test(t)))
    || (HCP.test(t) && /(?:^|[\s(])\d\s*:\s*\d(?=[\s)]|$)/.test(t));
  if (isEuro) {
    const eh = parseEuro(t, period, team1, team2);
    return eh ? out(eh) : null;
  }
  const split = /\d\s*\/\s*[+-]?\d/.test(t) ? joinSplitLine(t) : t;
  if (split === null) return null;
  t = split.replace(/\s+/g, ' ').trim();
  if ((/handicap|\bah\b|\bha\b|\bhdp\b|asiatico|asian/.test(t) || /[+-]\s*\d/.test(t))) {
    const m = ahRe.exec(withoutTeamNumbers(t.replace(/handicap|asiatico|asian|\bah\b|\bha\b|\bhdp\b/g, ' '), team1, team2));
    if (!m) return null;
    const line = Number(m[1]);
    if (!Number.isFinite(line) || (line * 4) % 1 !== 0 || Math.abs(line) > 10) return null;
    const side = sideFromText(t.replace(m[0], ' ').replace(/handicap|asiatico|asian|\bah\b|\bha\b|\bhdp\b/g, ' '), team1, team2);
    return side && side !== 'draw' ? out({ kind: 'ah', pick: side, line, period }) : null;
  }

  // Resultado final: "Vitória Time A", "Empate", "1", "X", "2", "Time A"
  const cleaned = t.replace(/vitoria( do| da| de)?|vence(dor)?|ganha|resultado( final)?|match odds|1x2|moneyline|ml|para vencer|to win/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^(x|empate|draw)$/.test(cleaned)) return out({ kind: '1x2', pick: 'draw', period });
  if (/^1$/.test(cleaned)) return out({ kind: '1x2', pick: 'team1', period });
  if (/^2$/.test(cleaned)) return out({ kind: '1x2', pick: 'team2', period });
  // "Flamengo ou empate" é dupla chance, não vitória do Flamengo. Empate junto com um time sem "ou" fica para conferir à mão.
  const has1 = nameScore(cleaned, team1) >= 0.5, has2 = nameScore(cleaned, team2) >= 0.5, hasDraw = /\b(empate|draw)\b/.test(cleaned);
  if (/\b(ou|or)\b/.test(cleaned)) {
    const picks = [has1 && 'team1', hasDraw && 'draw', has2 && 'team2'].filter(Boolean) as (TeamRef | 'draw')[];
    if (picks.length === 2) return out({ kind: 'dc', picks, period });
  }
  if (hasDraw && has1 !== has2) return null;
  // Sobrou uma linha ("Flamengo mais 1,5"): não é só a vitória do time.
  if (/\b(mais|menos) (de )?\d|\d\.\d/.test(cleaned)) return null;
  const side = sideFromText(cleaned, team1, team2);
  if (side && (side === 'draw' || nameScore(cleaned, side === 'team1' ? team1 : team2) >= 0.5 || /casa|fora|mandante|visitante|home|away/.test(cleaned)))
    return out({ kind: '1x2', pick: side, period });
  return null;
}

const STAT_FILLER = new Set(['total', 'totais', 'de', 'do', 'da', 'dos', 'das', 'no', 'na', 'nos', 'nas', 'o', 'a', 'ao', 'aos', 'os', 'as', 'em', 'e',
  'jogo', 'partida', 'match', 'game', 'the', 'of', 'in', 'para', 'mais', 'menos', 'over', 'under', 'acima', 'abaixo', 'asiatico', 'asiaticos',
  'asian', 'linha', 'line', 'time', 'equipe', 'mandante', 'visitante', 'casa', 'fora', 'home', 'away', 'gol', 'alvo', 'target', 'on', 'goal',
  'certos', 'total', 'tot', 'ou']);

/**
 * Totais de estatística: "Mais de 9.5 escanteios", "Flamengo over 4.5 cartões", "Escanteios +9.5", "Under 23.5 faltas".
 * Só o total do jogo ou de um time, nos 90 minutos. Se sobrar qualquer palavra que não entendo (um jogador, por exemplo), devolve null.
 */
// "Total Chutes 2", "Escanteios 1", "Gols 2", "time 2": o número logo depois do mercado é o time (1 = casa, 2 = fora).
const TEAM_NUMBER = /\b(?:time|equipe|team)\s*([12])(?![\d.])|\b(?:escanteios?|cantos?|corners?|cart(?:ao|oes)|cards?|chutes?(?: (?:no|ao|a|em) (?:gol|alvo))?|chutes? certos|finalizac(?:ao|oes)|remates?|shots?(?: on (?:target|goal))?|faltas?|fouls?|gols?|goals?)\s+([12])(?![\d.x])/;
function teamNumber(rest: string): TeamRef | null {
  const m = TEAM_NUMBER.exec(rest);
  const n = m?.[1] ?? m?.[2];
  return n === '1' ? 'team1' : n === '2' ? 'team2' : null;
}

/** "Handicap de escanteios Flamengo -2.5", "Cartões handicap Palmeiras +1": jogo todo, linha asiática. */
function parseStatHandicap(t: string, period: Period, team1: string, team2: string): Market | null {
  if (period !== 'ft') return null;
  const stat: StatKey | null = /escanteio|\bcantos?\b|corner/.test(t) ? 'corners'
    : /cart(ao|oes)|\bcards?\b|booking/.test(t) ? 'cards'
    : /(chutes?|finalizac(ao|oes)|remates?) (no|ao|a|em) (gol|alvo)|chutes? certos|shots? on (target|goal)/.test(t) ? 'shotsOnTarget'
    : /chute|finaliza|remate|\bshots?\b/.test(t) ? 'shots'
    : /falta|\bfouls?\b/.test(t) ? 'fouls' : null;
  if (!stat || /europeu|european|3 ?vias|3-way|\bempate\b|\bdraw\b|corrida|\brace\b|\bover\b|\bunder\b|mais de|menos de/.test(t)) return null;
  const joined = joinSplitLine(t);
  if (joined === null) return null;
  const rest = withoutTeamNumbers(joined, team1, team2).replace(HCP_WORDS, ' ').replace(/escanteios?|cantos?|corners?|cart(ao|oes)|cards?|bookings?|chutes?|finalizac(ao|oes)|remates?|shots?|faltas?|fouls?|no gol|ao gol|on target/g, ' ');
  const m = new RegExp(`(?:^|[\\s(])${NUM}(?=[\\s)]|$)`).exec(rest);
  if (!m) return null;
  const line = Number(m[1]);
  if (!Number.isFinite(line) || (line * 4) % 1 !== 0 || Math.abs(line) > 30) return null;
  const side = sideFromText(rest.replace(m[0], ' '), team1, team2);
  return side && side !== 'draw' ? { kind: 'statAh', stat, pick: side, line, period: 'ft' } : null;
}

function parseStat(t: string, period: Period, team1: string, team2: string): Market | null {
  // Escanteios por tempo saem da ordem dos lances da ESPN; o resto só no jogo todo.
  if (period !== 'ft' && !/escanteio|\bcantos?\b|corner/.test(t)) return null;
  const stat: StatKey | null = /escanteio|\bcantos?\b|corner/.test(t) ? 'corners'
    : /cart(ao|oes)|\bcards?\b|booking/.test(t) ? 'cards'
    : /(chutes?|finalizac(ao|oes)|remates?) (no|ao|a|em) (gol|alvo)|chutes? certos|shots? on (target|goal)/.test(t) ? 'shotsOnTarget'
    : /chute|finaliza|remate|\bshots?\b/.test(t) ? 'shots'
    : /falta|\bfouls?\b/.test(t) ? 'fouls' : null;
  if (!stat || /ponto|points|handicap|\bah\b|exato|corrida|primeiro|ultimo|\bpar\b/.test(t)) return null;
  const ov = new RegExp(`(?:\\bover|mais de|acima de|\\bo(?=\\s*\\d+\\.\\d))\\s*${NUM}`).exec(t);
  const un = new RegExp(`(?:\\bunder|menos de|abaixo de|\\bu(?=\\s*\\d+\\.\\d))\\s*${NUM}`).exec(t);
  const sign = ov || un ? null : /(?:^|\s)([+-])\s*(\d+(?:\.\d+)?)(?:\s|$)/.exec(t);
  if (!ov && !un && !sign) return null;
  const dir: 'over' | 'under' = ov ? 'over' : un ? 'under' : sign![1] === '+' ? 'over' : 'under';
  const line = Math.abs(Number(ov?.[1] ?? un?.[1] ?? sign![2]));
  if (!Number.isFinite(line) || line * 4 % 1 !== 0 || line > 60) return null;
  let rest = t.replace((ov ?? un ?? sign)![0], ' ');
  const s1 = nameScore(rest, team1), s2 = nameScore(rest, team2);
  let team: TeamRef | null = s1 >= 0.5 && s1 > s2 ? 'team1' : s2 >= 0.5 && s2 > s1 ? 'team2' : null;
  if (!team && /\b(casa|mandante|home)\b/.test(rest)) team = 'team1';
  if (!team && /\b(fora|visitante|away)\b/.test(rest)) team = 'team2';
  if (!team) team = teamNumber(rest);
  // "+9.5" de um time pode ser handicap: só aceito o sinal no total do jogo.
  if (sign && team) return null;
  rest = rest.replace(/escanteios?|cantos?|corners?|cart(ao|oes)|cards?|bookings?|chutes?|finalizac(ao|oes)|remates?|shots?|faltas?|fouls?|cometidas?/g, ' ');
  const teamWords = [...nameTokens(team1), ...nameTokens(team2)];
  const left = nameTokens(rest).filter(w => !STAT_FILLER.has(w) && !/^\d+(\.\d+)?$/.test(w)
    && !teamWords.some(x => x === w || (Math.min(x.length, w.length) >= 4 && (x.startsWith(w) || w.startsWith(x)))));
  if (left.length) return null;
  return { kind: 'stat', stat, dir, line, team, period };
}

// ---- Mercados tirados dos lances do jogo ----

const RACE = /(?:corrida|race)(?: (?:para|aos?|ate|a|to|de|dos?))?\s*(\d+)\s*(?:escanteios?|cantos?|corners?)|primeir[oa] (?:time |equipe )?a (?:fazer |chegar (?:a |aos? )?|atingir |ter |bater |completar )?(\d+)\s*(?:escanteios?|cantos?|corners?)|first to (\d+) corners?/;
const FIRST = /(?:primeir[oa]|1o|1º) (?:time |equipe )?a marcar|marca(?:r)? primeiro|primeiro gol|first (?:team )?to score|to score first|first goal(?!scorer| ?scorer)|primeiro marcador|first (?:goal ?)?scorer/;
const LAST = /ultim[oa] (?:time |equipe )?a marcar|marca(?:r)? por ultimo|ultimo gol|last (?:team )?to score|to score last|last goal(?!scorer| ?scorer)|ultimo marcador|last (?:goal ?)?scorer/;
const DERIVED_NOISE = new Set(['time', 'equipe', 'jogador', 'player', 'marcador', 'marcar', 'gol', 'goal', 'goalscorer', 'scorer', 'mercado', 'aposta', 'simples',
  'escanteio', 'escanteios', 'canto', 'cantos', 'corner', 'corners', 'jogo', 'partida', 'match', 'de', 'do', 'da', 'a', 'o', 'e', 'para', 'por', 'the', 'to', 'sim', 'yes',
  'vencedor', 'resultado', 'normal', 'tempo', 'regulamentar', 'total', 'futebol']);

function pickSide(rest: string, team1: string, team2: string): TeamRef | 'none' | null {
  if (/\b(nenhum|nenhuma|neither|ninguem|sem gols?|no goals?|none)\b/.test(rest)) return 'none';
  const s1 = nameScore(rest, team1), s2 = nameScore(rest, team2);
  if (s1 >= 0.5 && s1 > s2) return 'team1';
  if (s2 >= 0.5 && s2 > s1) return 'team2';
  if (/\b(casa|mandante|home|time 1|equipe 1)\b/.test(rest) || /(^|\s)1(\s|$)/.test(rest)) return 'team1';
  if (/\b(fora|visitante|away|time 2|equipe 2)\b/.test(rest) || /(^|\s)2(\s|$)/.test(rest)) return 'team2';
  return null;
}

/** Corrida de escanteios, time que marca primeiro/último e primeiro/último marcador. null quando não é nenhum deles. */
function parseDerived(t: string, team1: string, team2: string): Market | null {
  const period = periodOf(t);
  const clean = (s: string) => stripPeriod(s.replace(/\blay\b|\(contra\)|\bcontra\b|\bback\b|\(a favor\)/g, ' ')).replace(/[-–—:|/,]/g, ' ').replace(/\s+/g, ' ').trim();
  const race = RACE.exec(t);
  if (race) {
    const n = Number(race[1] ?? race[2] ?? race[3]);
    if (!Number.isInteger(n) || n < 1 || n > 20) return null;
    const pick = pickSide(clean(t.replace(race[0], ' ')), team1, team2);
    return pick ? { kind: 'race', n, pick, period } : null;
  }
  const order = FIRST.exec(t) ? 'first' : LAST.exec(t) ? 'last' : null;
  if (!order) return null;
  const hit = (order === 'first' ? FIRST : LAST).exec(t)!;
  const rest = clean(t.replace(/\([^)]*\)/g, ' ').replace(hit[0], ' '));
  const pick = pickSide(rest, team1, team2);
  if (pick) return { kind: 'goalOrder', which: order, pick, period };
  if (period !== 'ft') return null;
  const teamWords = [...nameTokens(team1), ...nameTokens(team2)];
  const words = rest.split(' ').filter(w => /[a-z]/.test(w) && !DERIVED_NOISE.has(w)
    && !teamWords.some(x => x === w || (Math.min(x.length, w.length) >= 4 && (x.startsWith(w) || w.startsWith(x)))));
  const initial = words.length > 1 && words[0].length === 1 ? words[0] : null;
  const name = words.filter(w => w.length > 1);
  if (!name.length || name.join('').length < 3 || name.length > 4) return null;
  return { kind: 'scorerOrder', which: order, player: name.join(' '), initial, period: 'ft' };
}
