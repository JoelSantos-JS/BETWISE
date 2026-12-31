// Lê o texto de uma aposta de jogador já registrada ("Kevin Durant mais de 17,5 pontos",
// "Durant - Over 17.5 Points", "S. Barnes 20+ pontos") e separa jogador, mercado, lado e linha.
// Quando o texto não é claro, devolve null e a aposta segue como antes.
import { plain } from '../results/market';
import { parsePlayerMarket } from '../results/player-market';
import type { PropDir, PropMarket } from './model';

export type ParsedProp = { player: string; initial: string | null; market: PropMarket; dir: PropDir; line: number; teamAbbr?: string | null };
/** Igual, mas o mercado pode faltar no texto ("Buddy Hield (CHI) mais 1,5"). */
export type PropParts = Omit<ParsedProp, 'market'> & { market: PropMarket | null };

const THREES = /\b(cestas? de (3|tres)|bolas? de (3|tres)|arremessos? de (3|tres)( pontos)?|lances? de (3|tres)|(3|tres) pontos (convertidos|marcados)?|triplos?|3pts?|3-pt|3 pt|threes?|three pointers?|3 pointers?|3-pointers?)\b/;
const PTS = /\b(pontos|points|pts|ponto)\b/;
const REB = /\b(rebotes?|rebounds?|reb)\b/;
const AST = /\b(assistencias?|assists?|ast)\b/;
const STL = /\b(roubos?( de bola)?|roubadas?( de bola)?|steals?|stl)\b/;
const BLK = /\b(tocos?|bloqueios?|blocks?|blk)\b/;
const TOV = /\b(turnovers?|perdas? de bola|bolas? perdidas?|erros?)\b/;

const TRIPLE_DOUBLE = /\b(triplo[ -]?duplo|triple[ -]?double)\b/;
const DOUBLE_DOUBLE = /\b(duplo[ -]?duplo|double[ -]?double)\b/;

function marketOf(t: string): PropMarket | null {
  if (TRIPLE_DOUBLE.test(t)) return 'td';
  if (DOUBLE_DOUBLE.test(t)) return 'dd';
  if (/\b(pra|p ?\+ ?r ?\+ ?a|pts ?\+ ?reb ?\+ ?ast)\b/.test(t)) return 'pra';
  if (/\b(p ?\+ ?r|pts ?\+ ?reb)\b/.test(t)) return 'pr';
  if (/\b(p ?\+ ?a|pts ?\+ ?ast)\b/.test(t)) return 'pa';
  if (/\b(r ?\+ ?a|reb ?\+ ?ast)\b/.test(t)) return 'ra';
  if (THREES.test(t)) return 'threes';
  const p = PTS.test(t), r = REB.test(t), a = AST.test(t);
  if (p && r && a) return 'pra';
  if (p && r) return 'pr';
  if (p && a) return 'pa';
  if (r && a) return 'ra';
  if (p) return 'points';
  if (r) return 'rebounds';
  if (a) return 'assists';
  if (STL.test(t)) return 'steals';
  if (BLK.test(t)) return 'blocks';
  if (TOV.test(t)) return 'turnovers';
  return null;
}

const NUM = '(\\d+(?:\\.\\d+)?)';
function sideOf(t: string): { dir: PropDir; line: number } | null {
  // "Para fazer um duplo-duplo": sim é mais de 1,5 categorias com 10+ (2,5 no triplo); "não"/"sem" é menos.
  const doubles = TRIPLE_DOUBLE.test(t) ? 2.5 : DOUBLE_DOUBLE.test(t) ? 1.5 : null;
  if (doubles !== null) return { dir: /\b(nao|no|sem|not|without)\b/.test(t) ? 'under' : 'over', line: doubles };
  let m = new RegExp(`\\b(mais de|mais|acima de|acima|over|o|maior que|\\+ de)\\s*[:\\-]?\\s*${NUM}`).exec(t);
  if (m) return { dir: 'over', line: Number(m[2]) };
  m = new RegExp(`\\b(menos de|menos|abaixo de|abaixo|under|u|menor que)\\s*[:\\-]?\\s*${NUM}`).exec(t);
  if (m) return { dir: 'under', line: Number(m[2]) };
  // "20+ pontos", "pelo menos 20", "20 ou mais": precisa de 20, igual a mais de 19,5.
  m = new RegExp(`(?:^|\\s)${NUM}\\s*\\+(?!\\s*\\d)`).exec(t) ?? new RegExp(`\\b(?:pelo menos|no minimo|at least)\\s*${NUM}`).exec(t) ?? new RegExp(`${NUM}\\s*(?:ou mais|or more)\\b`).exec(t);
  if (m && Number.isInteger(Number(m[1]))) return { dir: 'over', line: Number(m[1]) - 0.5 };
  m = new RegExp(`(?:^|\\s)\\+\\s*${NUM}\\b`).exec(t);
  if (m) return { dir: 'over', line: Number(m[1]) };
  return null;
}

// "Reb.-Ast", "Pts.-Reb.": a abreviação pode vir com ponto.
const MARKET_JOIN = /\b(pts|reb|ast|pra|stl|blk|pontos|rebotes|assistencias|points|rebounds|assists)\.?\s*[-/+&]\s*(?=[a-z])/g;

const NOISE = new Set(['mais', 'menos', 'de', 'do', 'da', 'dos', 'das', 'acima', 'abaixo', 'over', 'under', 'o', 'u', 'e', 'and', 'ou', 'or',
  'total', 'totais', 'jogador', 'jogadores', 'player', 'players', 'prop', 'props', 'linha', 'nba', 'basquete', 'pelo', 'menos', 'minimo', 'no', 'at', 'least',
  'pontos', 'ponto', 'points', 'pts', 'rebotes', 'rebote', 'rebounds', 'rebound', 'reb', 'assistencias', 'assistencia', 'assists', 'assist', 'ast',
  'cestas', 'cesta', 'bolas', 'bola', 'arremessos', 'arremesso', 'lances', 'lance', 'tres', 'triplos', 'triplo', 'threes', 'three', 'pointers', 'pointer', 'pt', 'convertidos', 'marcados',
  'roubos', 'roubo', 'roubadas', 'roubada', 'steals', 'steal', 'stl', 'tocos', 'toco', 'bloqueios', 'bloqueio', 'blocks', 'block', 'blk',
  'turnovers', 'turnover', 'perdas', 'perda', 'perdidas', 'perdida', 'erros', 'erro', 'pra', 'p', 'r', 'a', 'maior', 'menor', 'que', 'more', 'mercado',
  'aposta', 'simples', 'single', 'live', 'ao', 'vivo', 'jogo', 'partida', 'incluindo', 'prorrogacao', 'ot', 'sim', 'yes',
  'para', 'fazer', 'um', 'uma', 'duplo', 'duplos', 'double', 'doubles', 'triple', 'to', 'record', 'nao', 'no', 'sem', 'not',
  'conseguidos', 'conseguidas', 'conseguido', 'conseguida', 'convertidas', 'convertido', 'convertida', 'marcadas', 'marcado', 'marcada', 'feitos', 'feitas',
  'acertados', 'acertadas', 'acertos', 'made', 'makes', 'scored', 'tentativas', 'attempts', 'tempo', 'regulamentar', 'including', 'overtime']);

/** Separa jogador, mercado, lado e linha. null quando falta qualquer um. */
export function parsePropText(raw: string | null | undefined): ParsedProp | null {
  const p = parsePropParts(raw);
  return p && p.market ? { ...p, market: p.market } : null;
}

/**
 * Formato das casas: "Tyrese Haliburton (IND) mais 4,5 Assistências", "Jeremiah Fears (NOP) mais 3,5 - Assistências (incluindo Prorrogação)".
 * A sigla entre parênteses ajuda a achar o jogador; o resto entre parênteses sai do nome.
 */
export function parsePropParts(raw: string | null | undefined): PropParts | null {
  if (!raw) return null;
  const abbr = /\(\s*([A-Za-z]{2,4})\s*\)/.exec(raw)?.[1]?.toUpperCase() ?? null;
  const t = plain(raw);
  const market = marketOf(t), side = sideOf(t);
  if (!side || !(side.line >= 0) || side.line > 200) return null;
  // "Pts-Reb", "Pts/Ast", "Reb+Ast": separa as siglas para não virarem parte do nome.
  // "Duplo-duplo" com traço é o mercado, não um sobrenome.
  const words = t.replace(/\b(?:duplo|triplo|double|triple)-(?:duplo|double)\b/g, ' ').replace(MARKET_JOIN, '$1 ').replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9.'\- ]/g, ' ').replace(/\b\d+(?:\.\d+)?\b/g, ' ').split(/\s+/).map(w => w.replace(/^[.'-]+|[.'-]+$/g, '')).filter(Boolean);
  // "3pt", "2pts": começa com número, é o mercado e não parte do nome.
  const keep = words.filter(w => !NOISE.has(w) && /[a-z]/.test(w) && !/^\d/.test(w));
  // "K. Durant": a inicial ajuda a escolher entre jogadores de mesmo sobrenome.
  const initial = keep.length > 1 && keep[0].length === 1 ? keep[0] : null;
  const name = keep.filter(w => w.length > 1);
  if (!name.length || name.join('').length < 3 || name.length > 4) return null;
  return { player: name.join(' '), initial, market, dir: side.dir, line: side.line, teamAbbr: abbr };
}

const NOT_BASKETBALL = /tenis|volei|americano|american|mma|ufc|e-?sports?|beisebol|baseball|hockey|hoquei|handebol|cricket/;
const MARKET_SET: Record<PropMarket, true> = { points: true, rebounds: true, assists: true, threes: true, steals: true, blocks: true, turnovers: true, pra: true, pr: true, pa: true, ra: true, dd: true, td: true };
const BASKETBALL_ONLY: PropMarket[] = ['points', 'rebounds', 'threes', 'blocks', 'pra', 'pr', 'pa', 'ra', 'dd', 'td'];

export type PropCandidate = { text: string; event: string; day: string; odds: number | null; strict: boolean; terms: string; market: PropMarket | null;
  /** Horário informado na aposta (ISO). */ kickoff: string | null; /** Quando a aposta foi registrada (ISO). */ made: string | null };

/** Dia de Brasília (YYYY-MM-DD), igual ao da conferência. */
const brDay = (d: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(d);

/**
 * Aposta simples pendente que parece prop de jogador da NBA e ainda não está ligada.
 * O esporte padrão do cadastro é Futebol, então só fica de fora o que é claramente outro esporte;
 * com Futebol marcado e um mercado que existe nos dois (assistências), exige que o time do jogador esteja no evento.
 */
export function propCandidate(bet: { type?: string; status?: string; sport?: string | null; event?: string | null; betType?: string | null; odds?: number | null; tipKickoff?: string | null; date?: Date | null; prop?: unknown; propMarket?: string | null }): PropCandidate | null {
  if (bet.type !== 'single' || bet.status !== 'pending' || bet.prop || !bet.betType) return null;
  const sport = plain(bet.sport ?? '');
  if (NOT_BASKETBALL.test(sport)) return null;
  const parts = parsePropParts(bet.betType);
  if (!parts) return null;
  const basketball = /basquete|basket|nba/.test(sport);
  // Aposta de jogador do futebol (gols, chutes, cartões...): fica com a conferência do futebol.
  // Assistências existem nos dois: aí a ligação com a NBA decide (só liga se o jogo da NBA bater).
  const soccer = basketball ? null : parsePlayerMarket(bet.betType, bet.event ?? '');
  if (soccer && soccer.stat !== 'assists') return null;
  const picked = bet.propMarket && bet.propMarket in MARKET_SET ? bet.propMarket as PropMarket : null;
  // Sem mercado no texto, só conta como prop quando tem a sigla do time ("(CHI)") ou o esporte é basquete.
  if (!parts.market && !picked && !parts.teamAbbr && !basketball) return null;
  const parsed = { ...parts, market: parts.market ?? picked };
  const day = /^\d{4}-\d{2}-\d{2}/.test(bet.tipKickoff ?? '') ? bet.tipKickoff!.slice(0, 10) : bet.date instanceof Date && !isNaN(bet.date.getTime()) ? brDay(bet.date) : null;
  if (!day) return null;
  const odds = Number(bet.odds);
  const typed = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(bet.tipKickoff ?? '') ? new Date(bet.tipKickoff + ':00-03:00') : null;
  const kickoff = typed && !isNaN(typed.getTime()) ? typed.toISOString() : null;
  return {
    text: bet.betType, event: bet.event ?? '', day, odds: Number.isFinite(odds) && odds > 1 ? odds : null,
    strict: !basketball && !parts.teamAbbr && !picked && !!parsed.market && !BASKETBALL_ONLY.includes(parsed.market),
    // v5: com o horário informado, para procurar de novo quando ele muda. v4: "3pt conseguidos" e nome com grafia diferente (elenco do time); muda os termos para tentar de novo as que falharam antes.
    terms: `${bet.betType}|${bet.event ?? ''}|${day}|${parsed.market ?? ''}|v5${kickoff ? '|' + kickoff : ''}`, market: parsed.market,
    kickoff, made: bet.date instanceof Date && !isNaN(bet.date.getTime()) ? bet.date.toISOString() : null,
  };
}

/** Quando tentar ligar de novo uma aposta que não deu: texto mudou, ou passou o tempo para o jogo aparecer na ESPN. */
export function shouldRetryLink(link: { terms?: string; at?: string; reason?: string } | null | undefined, c: PropCandidate, now: Date) {
  if (!link || link.terms !== c.terms) return true;
  const wait = link.reason === 'fonte' ? 10 * 60_000 : link.reason === 'jogo' ? 3 * 3_600_000 : 24 * 3_600_000;
  return now.getTime() - new Date(link.at ?? 0).getTime() > wait;
}
