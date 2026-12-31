// Entrada falada ou digitada: "Flamengo x Palmeiras, mais de 2,5 gols, odd 1,85, 50 reais na Betano" vira aposta preenchida.
// Aceita várias de uma vez, surebet com as pernas e tip colada do Telegram/WhatsApp. Roda no aparelho, sem chave.
// Regra da casa: o que não dá para confirmar fica vazio, nunca chutado.
import { nameScore, splitEvent } from '../results/market';
import { fold, spokenNumbers } from './entry-numbers';
import { KNOWN_HOUSES } from './known-houses';
import { NBA as NBA_TEAM, NBA_THEN } from './nba-names';

export type ReadLeg = {
  bookmaker: string | null; betType: string | null; odds: number | null; stake: number | null;
  isFreebet: boolean; hasPa: boolean; cashbackValue: number | null; cashbackMode: 'percent' | 'fixed' | null; ticketId: string | null;
  /** Só do print: o que foi lido com dúvida, e a casa impressa que não está no cadastro. */
  doubts?: string[]; unknownHouse?: string | null;
};
export type ReadEntry = {
  type: 'single' | 'surebet' | 'pa_surebet'; sport: string | null; event: string | null;
  /** Só um time foi dito ("Flamengo vence"): serve para procurar o jogo. */
  team: string | null;
  /** Horário de Brasília, YYYY-MM-DDTHH:mm. */
  kickoff: string | null; day: string | null;
  status: 'pending' | 'won' | 'lost' | 'cashed_out' | 'void'; isBoostedBet: boolean; earnedFreebetValue: number | null;
  legs: ReadLeg[]; notes: string[]; doubts?: string[];
  /** Trecho que virou esta aposta. */
  said: string;
};

const MARKET = new RegExp('(?<![\\p{L}\\d])(?:' + [
  '(?:mais|menos|acima|abaixo)(?: de| do que)?\\s*[+-]?\\d+(?:[.,]\\d+)?', '(?:over|under)(?:\\s*\\d+(?:[.,]\\d+)?)?', '[+-]\\s?\\d+(?:[.,]\\d+)?', '\\d+(?:[.,]\\d+)?\\+',
  'vitoria(?!\\s+(?:x|vs|versus|contra|vence|ganha|ba|sc|de guimaraes|mais|menos|ou|e|[+-]?\\d)(?![\\p{L}]))', '(?:vencedor|vence|vencer|ganha|ganhar)', 'para (?:vencer|ganhar|marcar|se classificar|classificar|dar assistencia)', 'ambas(?: as equipes| os times)?(?: marcam)?', 'ambos(?: marcam)?', 'btts',
  'empate(?: anula(?: a aposta)?)?', 'dupla chance', 'chance dupla', 'dupla hipotese', 'handicap(?: asiatico| europeu)?', 'ah', 'dnb', 'ml', 'moneyline', '1x2', '1x', 'x2',
  'escanteios?', 'cantos?', 'cartao', 'cartoes', 'gols?', 'chutes?(?: ao gol| no gol)?', 'finalizacoes', 'faltas?', 'impedimentos?', 'desarmes?', 'pontos?', 'rebotes?', 'assistencias?',
  'resultado(?: final| exato| correto)?', 'placar(?: exato| correto)?', 'classifica(?:r|cao)?', 'avanca', '(?:no |do )?(?:primeiro|segundo|[12][ºo°]?) tempo', 'intervalo', 'total(?: de)?', 'marca(?:r|m)?', 'marcador',
  'sets?', 'games?', 'corrida(?: aos)?', 'jogador', 'sim', 'nao', 'lay',
].join('|') + ')(?![\\p{L}\\d])', 'giu');
const markets = (s: string) => [...fold(s).matchAll(MARKET)].map(m => ({ at: m.index!, end: m.index! + m[0].length, text: m[0] }));

const LEAGUE = /^(?:(?:campeonato|liga|serie|copa|camp\.?)\b.*|brasileir\S*(?: serie [abcd]| [abcd])?|premier league|champions(?: league)?|europa league|libertadores|sul-?americana|la ?liga|bundesliga|ligue 1|nba|nfl|nhl|mlb|estadual|paulistao|carioca)$/;
const LEAGUE_HEAD = /^(?:campeonato \S+|brasileirao(?: serie [abcd])?|serie [abcd]|premier league|champions(?: league)?|europa league|libertadores|sul-?americana|la ?liga|bundesliga|copa do brasil|copa do rei|nba)\s*[:,|-]?\s+(?=\S)/;
/** Títulos de tip e palavras de comando que não fazem parte da aposta. */
const NOISE = /^(?:(?:tips?|dicas?|entradas?|apostas?|palpites?|bilhetes?|simples|multiplas?|pre-?(?:live|jogo)|ao vivo|live|dia|noite|gratis|gratuita|vip|free|confirmad[ao]|segura|boa sorte|bora|partiu|green|link|jogo|jogos|evento|mercado|selecao|liga|data|horario|hora|odd|odds|stake|valor|casa|na|no|em|com|de|do|da|e|a|o|as|os|por|pra|para|uma?|minhas?|hoje|registrar?|registra|lanca|lancar|anota|anotar|quero|coloca|colocar|fiz|tambem|depois|ai|cada|unidades?|confianca|cotacao)(?:\s+|$))+$/;
const LEAD = /^(?:\s|[-–—•·.,:;|>()]+(?=\s|\p{L})|(?:e|tambem|depois|aposta|entrada|registra|registrar|lanca|lancar|anota|anotar|quero|fiz|uma|coloca|bota|simples|tip|palpite|selecao|mercado|evento|partida|jogo|confronto|entre|no|na|nos|nas|num|numa|em|do|da|dos|das|pro|pra|para o|para a|com|de|que|o|a|os|as)(?![\p{L}\d]))+/iu;
const TRAIL = /(?:\s|[-–—•·,:;|<(]+$|(?<![\p{L}\d])(?:e|tambem|no jogo|na partida|no confronto|jogo|partida|no|na|nos|nas|em|do|da|dos|das|pro|pra|com|de|por|a|o|que|valor|stake|aposta|entrada|cotacao|odd|casa|horario|data|apostei|coloquei|botei|joguei|retorno|cada))$/iu;

const head = (s: string) => { const m = LEAD.exec(fold(s)); return m ? s.slice(m[0].length) : s; };
function trim(s: string): string {
  let t = head(s.replace(/\s+/g, ' ').trim());
  for (let m = TRAIL.exec(fold(t)); m && t; m = TRAIL.exec(fold(t))) t = t.slice(0, m.index).trimEnd();
  return t.replace(/\.$/, '').trim();
}
const letters = (s: string) => (s.match(/\p{L}/gu) ?? []).length;
const SMALL = new Set(['de', 'do', 'da', 'dos', 'das', 'e', 'del', 'la', 'di']);
/** Tudo em minúsculas (digitado no celular): nome de time ganha maiúscula. */
const nice = (s: string) => s === s.toLowerCase() ? s.split(' ').map((w, i) => i && SMALL.has(w) ? w : w.replace(/^\p{L}/u, c => c.toUpperCase())).join(' ') : s;
const upper = (s: string) => s.replace(/^\p{L}/u, c => c.toUpperCase());

// ---------- Texto livre: jogo e mercado ----------

type Free = { event: string | null; market: string | null; team: string | null; /** Nome do time 2 que pode ter um jogador junto. */ doubt?: string };
const SEP = /\s(?:x|vs\.?|versus|×|xis)\s|\scontra(?:\s(?:o|a|os|as))?\s/gi;
const CUT = /[,:;|()\n–—]|\s-\s|\.\s/;
const words = (s: string) => fold(s).split(/[^a-z0-9]+/).filter(w => w.length >= 3);

/** Só falta dizer quem ganha ("Vitória"). */
export const bareWin = (market: string) => /^(?:vitoria|vence|vencer|vencedor|ganha|ganhar|para vencer|para ganhar|ml|moneyline|resultado(?: final)?|handicap(?: asiatico| europeu)?|dupla chance|total(?: de)?)$/.test(fold(market).trim());

function free(raw: string): Free {
  let text = raw.replace(/[^\S\n]+/g, ' ').trim();
  const entre = /(?:^|\s)entre\s+(.+?)\s+e\s+/i.exec(text);
  if (entre && !new RegExp(SEP.source, 'i').test(text)) text = text.replace(entre[0], ` ${entre[1]} x `).trim();

  const seps = [...text.matchAll(SEP)].filter(m => letters(text.slice(0, m.index)) >= 2 && letters(text.slice(m.index! + m[0].length)) >= 2);
  const sep = seps[0];
  if (!sep) {
    // "Flamengo - Palmeiras" sozinho na linha, sem nome de mercado.
    const dash = /^([^\n]{2,}?)\s[-–—]\s([^\n]{2,}?)$/.exec(text.split('\n')[0]);
    if (dash && !markets(dash[1]).length && !markets(dash[2]).length && !LEAGUE.test(fold(trim(dash[1]))) && letters(dash[1]) > 2 && letters(dash[2]) > 2 && !/\d/.test(dash[0]))
      return joined(trim(dash[1]), trim(dash[2]), text.split('\n').slice(1).join('\n'));
    // "Flamengo vence o Palmeiras"
    const beat = /^(.{2,}?)\s(?:vence|ganha|bate|derrota|(?:para|pra) (?:vencer|ganhar|bater))\s(?:(?:o|a|os|as|do|da|dos|das|de)\s)?(\p{L}[^,\n]*)$/iu.exec(trim(text));
    if (beat && !markets(beat[1]).length && !markets(beat[2]).length && !/^(?:por|e|no|na|com|sem|hoje|amanha|primeiro|segundo|jogo|partida)(?:\s|$)/.test(fold(beat[2])))
      return { event: `${nice(trim(beat[1]))} x ${nice(trim(beat[2]))}`, market: `Vitória ${nice(trim(beat[1]))}`, team: null };
    // "mais de 2,5 gols no jogo do Flamengo": o total é do jogo, não do Flamengo.
    const game = /^(.+?)\s(?:n[oa]\s)?(?:jogo|partida)\sd[oa]s?\s(.+)$/i.exec(trim(text));
    if (game && markets(game[1]).length && !markets(game[2]).length) return { event: null, market: upper(trim(game[1])), team: nice(trim(game[2])) };
    const market = trim(text.replace(/\n+/g, ' - '));
    return { event: null, market: market ? upper(market) : null, team: teamIn(market) };
  }

  const left = text.slice(0, sep.index), right = text.slice(sep.index! + sep[0].length);
  // Time 1: o que sobra depois do último pedaço de mercado (ou da última pontuação).
  const lastCut = [...left.matchAll(new RegExp(CUT.source, 'g'))].pop();
  const zone = lastCut ? lastCut.index! + lastCut[0].length : 0;
  const mk = markets(text).filter(m => m.at >= zone && m.end <= sep.index), last = mk[mk.length - 1];
  let from = last ? last.end : zone, before = left.slice(0, from), team1 = trim(left.slice(from));
  if (last && letters(team1) < 2) {
    // "Flamengo vence contra o Palmeiras", "Flamengo -1 x Palmeiras": o time vem antes do mercado.
    from = zone; team1 = trim(left.slice(zone, mk[0].at)); before = left;
  }
  const league = LEAGUE_HEAD.exec(fold(team1));
  if (league) team1 = team1.slice(league[0].length).trim();

  // Time 2: até o mercado, a pontuação ou a repetição de um dos times.
  // "Bahia x Vitória": ali é o time, não o mercado.
  const first = markets(right).find(m => !(m.text === 'vitoria' && !right.slice(0, m.at).trim() && !/^\s+d[oa]s?\s/i.test(right.slice(m.end))));
  const stops = [new RegExp(CUT.source).exec(right)?.index, first?.at];
  const own = new Set([...words(team1), ...words(right).slice(0, 1)]);
  let at = 0;
  right.split(/(\s+)/).forEach((w, i) => { if (i > 0 && own.has(fold(w).replace(/[^a-z0-9]/g, ''))) stops.push(at); at += w.length; });
  const stop = Math.min(right.length, ...stops.filter((x): x is number => x !== undefined && x >= 0));
  const team2 = trim(right.slice(0, stop));
  if (letters(team1) < 2 || letters(team2) < 2) { const market = trim(text); return { event: null, market: market || null, team: null }; }
  // "Palmeiras Pedro mais de 1,5 chutes": sem pausa não dá para saber onde acaba o time.
  const glued = first && stop === first.at && /\S\s+\S/.test(team2) && /(?:chute|finaliza|marca|cart(?:ao|oes)|assist|ponto|rebote|desarme|falta)/.test(fold(right.slice(stop)));
  const got = joined(team1, team2, [before, right.slice(stop)].map(trim).filter(Boolean).join(' '), /(?:vitoria|vencedor)\s*$/.test(fold(before)) && (/^\s+d[oa]s?\s/i.test(left.slice(from)) || /contra/i.test(sep[0])));
  return glued ? { ...got, doubt: team2 } : got;
}

function joined(team1: string, team2: string, rest: string, mine = false): Free {
  const a = nice(team1), b = nice(team2);
  let market = trim(rest.split('\n').map(trim).filter(l => l && !NOISE.test(fold(l)) && !LEAGUE.test(fold(l))).join(' - '));
  if (NOISE.test(fold(market)) || LEAGUE.test(fold(market))) market = '';
  // "vitória do Flamengo x Palmeiras": o "do" fala do primeiro time.
  if (mine && bareWin(market)) market = `${market} ${a}`;
  return { event: `${a} x ${b}`, market: market ? upper(market) : null, team: null };
}

/** O nome que sobra quando se tira o mercado: um time (ou jogador) dito sem o adversário. */
function teamIn(market: string): string | null {
  let rest = market;
  for (const m of markets(market).reverse()) rest = `${rest.slice(0, m.at)} ${rest.slice(m.end)}`;
  const name = trim(rest.replace(/[\d.,()+-]+/g, ' '));
  return letters(name) >= 3 && !NOISE.test(fold(name)) ? nice(name) : null;
}

// ---------- Odd, valor, casa e horário ----------

type Mark = { at: number; end: number } & (
  | { kind: 'odd'; value: number | null; note?: string } | { kind: 'stake'; value: number | null; each: boolean; note?: string }
  | { kind: 'house'; name: string; known: boolean; all: boolean } | { kind: 'time'; day: string | null; time: string | null }
  | { kind: 'result'; status: 'won' | 'lost' } | { kind: 'freebet' } | { kind: 'pa' } | { kind: 'skip' });

const AMOUNT = '\\d{1,3}(?:\\.\\d{3})+(?:,\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?';
const amount = (raw: string, thousand?: string) => {
  const n = Number(/^\d{1,3}(?:\.\d{3})+/.test(raw) ? raw.replace(/\./g, '').replace(',', '.') : raw.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n * (thousand ? 1000 : 1) : null;
};
const EACH = '(\\s*(?:em cada|cada|em todas|em todos|em tudo|pra cada|para cada)(?: uma?)?(?![\\p{L}]))?';
const brDay = (d: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(d);
const shift = (day: string, n: number) => new Date(Date.parse(day + 'T12:00:00Z') + n * 86_400_000).toISOString().slice(0, 10);

function marksOf(text: string, houses: string[], now: Date): Mark[] {
  const p = fold(text), out: Mark[] = [];
  const add = (m: Mark) => { if (m.end > m.at && !out.some(o => m.at < o.end && o.at < m.end)) out.push(m); };
  const each = (re: string, make: (m: RegExpMatchArray) => Mark | null) => { for (const m of p.matchAll(new RegExp(re, 'gu'))) { const x = make(m); if (x) add(x); } };
  const span = (m: RegExpMatchArray) => ({ at: m.index!, end: m.index! + m[0].length });

  // Casa primeiro: "bet365" e "1xbet" têm número no nome.
  const key = (s: string) => fold(s).replace(/[^a-z0-9]/g, '');
  const list = [...houses.map(name => ({ name, known: true })), ...KNOWN_HOUSES.filter(k => !houses.some(h => key(h) === key(k))).map(name => ({ name, known: false }))]
    .filter(h => key(h.name).length >= 3).sort((a, b) => key(b.name).length - key(a.name).length);
  for (const h of list) {
    const body = [...key(h.name)].map(c => c.replace(/[^a-z0-9]/g, '')).join('[\\s.-]?');
    each(`(?:(tudo|todas|todos)\\s+)?(?:(?:casa|na|no|pela|pelo|em)\\s*:?\\s+)?(?<![a-z0-9])${body}(?![a-z0-9])(?:\\s+(tudo|todas|todos)(?![a-z]))?`, m => {
      // "stake 50" é o valor; "na Stake" é a casa.
      if (key(h.name) === 'stake' && /^\s*(?:de|:|=)?\s*(?:r\$)?\s*\d/.test(p.slice(m.index! + m[0].length))) return null;
      return { ...span(m), kind: 'house', name: h.name, known: h.known, all: Boolean(m[1] || m[2]) };
    });
  }
  // Retorno e lucro do bilhete não são o valor apostado.
  each(`(?:retornos?|lucros?|ganhos?|premio|pagamento|devolve|para ganhar|pra ganhar)(?: potencia(?:l|is)| possive(?:l|is)| total| de| estimado|:)*\\s*(?:r\\$\\s*)?(?:${AMOUNT})(?:\\s*reais)?`, m => ({ ...span(m), kind: 'skip' }));
  each('(?:(?<![\\p{L}])(?:odds?|ode|odi|odio|old|cotacao|cota|coeficiente|arroba|pagando)(?![\\p{L}])\\s*(?:total|final|minima)?\\s*(?:de|a|em|e|=|:|@|-)*\\s*@?\\s*|@\\s*)(\\d{1,3}(?:[.,]\\d{1,3})?|\\?)(?![\\d]|\\s*(?:reais|contos?|pilas?)(?![\\p{L}]))', m => {
    if (m[1] === '?') return { ...span(m), kind: 'odd', value: null };
    const n = Number(m[1].replace(',', '.'));
    // "185" é como o ditado escreve "um oitenta e cinco".
    if (/^\d{3}$/.test(m[1]) && n > 100) return { ...span(m), kind: 'odd', value: n / 100, note: `Entendi a odd ${m[1]} como ${(n / 100).toFixed(2).replace('.', ',')}. Confira.` };
    return { ...span(m), kind: 'odd', value: n > 1 ? n : null };
  });
  each('(?<![\\d.,+-])(\\d{1,3}[.,]\\d{2})\\s+de\\s+(?:odd|cotacao)(?![\\p{L}])', m => ({ ...span(m), kind: 'odd', value: Number(m[1].replace(',', '.')) }));
  const SAY = '(?:(?<![\\p{L}])(?:stake|valor(?: apostado| da aposta)?|aposta|entrada|apostei|apostando|coloquei|botei|joguei|investi|investindo|importancia)(?![\\p{L}])\\s*(?:de|:|=|-)*\\s*)';
  each(`${SAY}?(?<![\\d.,])(\\d+(?:[.,]\\d+)?)\\s*(?:u|un|unidades?|%)(?![\\p{L}\\d])(?:\\s*(?:de|da) (?:stake|banca))?`, m => ({ ...span(m), kind: 'stake', value: null, each: false, note: `O valor veio em unidades (${m[1].replace('.', ',')}). Coloque em reais.` }));
  each(`${SAY}?r\\$\\s*(${AMOUNT})(\\s*mil(?![\\p{L}]))?${EACH}`, m => ({ ...span(m), kind: 'stake', value: amount(m[1], m[2]), each: Boolean(m[3]) }));
  each(`${SAY}?(?<![\\d.,])(${AMOUNT})(\\s*mil)?\\s*(?:reais|contos?|pilas?|mangos?|r\\$)(?![\\p{L}])${EACH}`, m => ({ ...span(m), kind: 'stake', value: amount(m[1], m[2]), each: Boolean(m[3]) }));
  each(`${SAY}(${AMOUNT})(\\s*mil(?![\\p{L}]))?(?![\\d%]|[.,]\\d|\\s*(?:gols?|escanteios?|cartoes|pontos?))${EACH}`, m => ({ ...span(m), kind: 'stake', value: amount(m[1], m[2]), each: Boolean(m[3]) }));

  // Horário e dia do jogo.
  const today = brDay(now);
  each('(?<![\\p{L}\\d])(?:(hoje|amanha)(?:\\s+(?:a noite|a tarde|de manha))?\\s*,?\\s*)?(?:(?:as|a partir das)\\s+(\\d{1,2})(?:\\s*(?:h|horas?|:)\\s*(?:e\\s+)?(\\d{2})?)?(?:min)?|(\\d{1,2})(?:h|:)(\\d{2})|(\\d{2})h)(?![\\p{L}\\d])', m => {
    const h = Number(m[2] ?? m[4] ?? m[6]), min = Number(m[3] ?? m[5] ?? 0);
    if (h > 23 || min > 59) return null;
    return { ...span(m), kind: 'time', day: m[1] === 'amanha' ? shift(today, 1) : m[1] ? today : null, time: `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}` };
  });
  each('(?<![\\p{L}\\d.,/+-])(?:dia\\s+)?(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d{2}))?(?![\\d/])', m => {
    const d = Number(m[1]), mo = Number(m[2]), y = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : Number(today.slice(0, 4));
    if (d < 1 || d > 31 || mo < 1 || mo > 12) return null;
    let day = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    // Virada do ano: "02/01" dito em dezembro é do ano que vem.
    if (!m[3] && Date.parse(today) - Date.parse(day) > 200 * 86_400_000) day = `${y + 1}${day.slice(4)}`;
    return { ...span(m), kind: 'time', day, time: null };
  });
  each('(?<![\\p{L}])(hoje|amanha)(?:\\s+(?:a noite|a tarde|de manha))?(?![\\p{L}])', m => ({ ...span(m), kind: 'time', day: m[1] === 'amanha' ? shift(today, 1) : today, time: null }));

  each('(?<![\\p{L}])(?:ja\\s+)?(?:deu|foi|bateu(?: o)?)\\s+(green|red)(?![\\p{L}])|(?<![\\p{L}])ja bateu(?![\\p{L}])', m => ({ ...span(m), kind: 'result', status: m[1] === 'red' ? 'lost' : 'won' }));
  each('(?<![\\p{L}])(?:(?:com|de|usando|em)\\s+)?(?:a\\s+)?(?:free ?bet|aposta gratis)(?![\\p{L}])', m => ({ ...span(m), kind: 'freebet' }));
  each('(?<![\\p{L}])(?:com\\s+)?(?:pagamento antecipado|p\\.a\\.|pa)(?![\\p{L}])', m => ({ ...span(m), kind: 'pa' }));
  // Odd sem a palavra "odd": número com duas casas, sozinho (nunca a linha do "mais de" nem do handicap).
  each('(?<![\\d.,+-])(\\d{1,2}[.,]\\d{2})(?![\\d]|[.,]\\d|\\s*(?:gols?|escanteios?|cantos|cartoes|pontos?|chutes?)(?![\\p{L}]))', m => {
    if (/(?:mais|menos|acima|abaixo)(?: de)?\s*$|(?:over|under|handicap|asiatico|ah)\s*$/.test(p.slice(0, m.index))) return null;
    const n = Number(m[1].replace(',', '.'));
    return n > 1 ? { ...span(m), kind: 'odd', value: n } : null;
  });
  return out.sort((a, b) => a.at - b.at);
}

// ---------- Separar as apostas ----------

const HARD = '\u0001', SEMI = '\u0002';
type Draft = {
  event: string | null; market: string | null; team: string | null; odd: number | null; oddSet: boolean; stake: number | null; stakeSet: boolean;
  house: string | null; houseKnown: boolean; houseFirst: boolean; day: string | null; time: string | null; status: ReadEntry['status'];
  freebet: boolean; pa: boolean; notes: string[]; said: string[];
};
const blank = (): Draft => ({ event: null, market: null, team: null, odd: null, oddSet: false, stake: null, stakeSet: false, house: null, houseKnown: true, houseFirst: false,
  day: null, time: null, status: 'pending', freebet: false, pa: false, notes: [], said: [] });
const empty = (d: Draft) => !d.event && !d.market && !d.oddSet && !d.stakeSet;

const SURE = /(?<![\p{L}])(?:p\.?\s?a\.?\s+)?(?:sure ?-?bets?|chure ?bets?|surebete?|arbitragem|duplo green)(?![\p{L}])/iu;
const PA_SURE = /(?<![\p{L}])(?:p\.?\s?a\.?\s+sure ?-?bet|duplo green|pagamento antecipado)(?![\p{L}])/iu;

function clean(raw: string): string {
  return raw.normalize('NFC').replace(/\r/g, '').replace(/https?:\/\/\S+|www\.\S+/gi, ' ')
    .replace(/[\u20e3\ufe0f\u200d\u200b]/g, '').replace(/[\p{Extended_Pictographic}\u{1f1e6}-\u{1f1ff}\u{1f3fb}-\u{1f3ff}]/gu, ' ').replace(/[*_~`"“”]+/g, ' ')
    .replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n')
    // "1) Flamengo...", "2. Santos..." no começo da linha.
    .replace(/(^|\n)\d{1,2}(?:\)|\.|\s?[-–])\s+(?=\p{L})/gu, `$1`);
}

type Item = Mark | { kind: 'text'; at: number; end: number; free: Free; text: string };

export function readEntries(raw: string, houses: string[] = [], now = new Date()): ReadEntry[] {
  const text = spokenNumbers(clean(raw.slice(0, 6000)))
    .replace(/\s*(?:^|[,.\n]|\s)(?:e\s+)?(?:a\s+)?(?:pr[óo]xima|outra|segunda|terceira|quarta|quinta|primeira|nova)\s+(?:aposta|entrada|tip|surebet)(?![\p{L}])(?:\s+(?:[ée]|foi)(?=\s))?[\s:,]*/giu, m => /surebet/i.test(m) ? ` ${HARD} surebet ` : ` ${HARD} `)
    // "aposta 1 Flamengo x..., aposta 2 Santos x...": é a contagem, não o valor.
    .replace(/(?<![\p{L}])(?:aposta|entrada|tip|jogo)\s+(?:n[ºo°]?\.?\s*)?(?:[1-9]|um|dois|tr[êe]s|quatro|cinco|seis)\s*[:.)–-]?\s+(?=\p{L})(?!(?:reais|real|contos?|pilas?|mangos?|mil|no|na|nos|nas|em|u|e|un|unidades?|x|com|odd)(?![\p{L}]))/giu, ` ${HARD} `)
    .replace(/;/g, SEMI);
  const all: Draft[] = [], out: ReadEntry[] = [];
  let allStake: number | null = null, allHouse: { name: string; known: boolean } | null = null;
  const groups: { sure: boolean; pa: boolean; drafts: Draft[] }[] = [];

  for (const hard of text.split(HARD)) {
    // Cada linha que começa com "surebet" abre um grupo novo.
    for (const block of hard.split(/\n(?=\s*(?:p\.?a\.? )?(?:sure ?bet|duplo green|arbitragem))/i)) {
      if (!block.trim()) continue;
      const sure = SURE.test(block), pa = PA_SURE.test(block);
      const drafts: Draft[] = [];
      let cur = blank();
      const next = () => { if (!empty(cur)) { drafts.push(cur); cur = blank(); } };
      const complements = (f: Free) => (!cur.market && !!f.market && !f.event) || (!cur.event && !!cur.market && !!f.event && !f.market);
      const starts = (f: Free) => !complements(f) && ((!!cur.event || !!cur.market) && (cur.oddSet || cur.stakeSet || (!!cur.event && !!f.event)));

      for (const [n, part] of block.replace(new RegExp(SURE.source, 'giu'), ' ').split(/([\n\u0002])/).entries()) {
        if (n % 2) { if (part === SEMI && (cur.oddSet || (cur.market && cur.stakeSet))) next(); continue; }
        const line = part;
        if (!line.trim()) continue;
        const marks = marksOf(line, houses, now), items: Item[] = [];
        let at = 0;
        const push = (end: number) => {
          const t = line.slice(at, end), said = trim(t);
          if (letters(said) < 1 && !/\d/.test(said)) return;
          const bare = fold(t).replace(/[^\p{L}\d]+/gu, ' ').trim();
          if ([fold(said), bare].some(x => NOISE.test(x) || LEAGUE.test(x))) return;
          const f = free(t);
          if (f.event || f.market) items.push({ kind: 'text', at, end, free: f, text: t });
        };
        for (const m of marks) { push(m.at); items.push(m); at = m.end; }
        push(line.length);
        // Linha nova com outro jogo ou mercado, e a aposta de cima já tem odd: é outra aposta (a casa e o horário da linha vão junto).
        const lead = items.find((i): i is Extract<Item, { kind: 'text' }> => i.kind === 'text');
        if (n > 0 && lead && cur.oddSet && starts(lead.free)) next();

        for (const it of items) {
          if (it.kind === 'text') {
            const f = it.free;
            if (starts(f)) next();
            // "Pacers x Heat Haliburton": depois do apelido do time da NBA vem o jogador.
            const pair = f.doubt && f.event ? splitEvent(f.event) : null, nba = pair && NBA_TEAM.test(fold(pair[0])) ? NBA_THEN.exec(pair[1]) : null;
            if (nba && f.market) { f.event = `${pair![0]} x ${nba[1]}`; f.market = `${nba[2]} ${f.market.replace(/^\p{Lu}(?=\p{Ll})/u, c => c.toLowerCase())}`; f.doubt = undefined; }
            if (f.event) cur.event = f.event;
            if (f.market) cur.market = cur.market ? `${cur.market} - ${f.market}` : f.market;
            cur.team ??= f.team;
            if (f.doubt) cur.notes.push(`Confira o jogo: "${f.doubt}" é só o nome do time?`);
          } else if (it.kind === 'odd') {
            if (cur.oddSet) next();
            cur.odd = it.value; cur.oddSet = true; if (it.note) cur.notes.push(it.note);
          } else if (it.kind === 'stake') {
            if (it.each) allStake = it.value;
            if (cur.stakeSet) { if (it.each) continue; next(); }
            cur.stake = it.value; cur.stakeSet = true; if (it.note) cur.notes.push(it.note);
          } else if (it.kind === 'house') {
            if (it.all) { allHouse = { name: it.name, known: it.known }; continue; }
            if (cur.house && !empty(cur)) next();
            cur.houseFirst = empty(cur);
            cur.house = it.name; cur.houseKnown = it.known;
          } else if (it.kind === 'time') {
            cur.day = it.day ?? cur.day; cur.time = it.time ?? cur.time;
          } else if (it.kind === 'result') cur.status = it.status;
          else if (it.kind === 'freebet') cur.freebet = true;
          else if (it.kind === 'pa') cur.pa = true;
          cur.said.push(line.slice(it.at, it.end).trim());
        }
      }
      next();
      // Uma casa só, dita no começo, vale para as apostas seguintes do mesmo trecho.
      if (!sure && drafts[0]?.houseFirst && !drafts.slice(1).some(d => d.house)) for (const d of drafts) { d.house ??= drafts[0].house; d.houseKnown = drafts[0].houseKnown; }
      // Outro mercado do mesmo jogo, sem repetir os times.
      for (let i = 1; i < drafts.length; i++) {
        const d = drafts[i], last = drafts[i - 1].event;
        if (d.event || !last) continue;
        const teams = splitEvent(last);
        if (sure || !d.team || teams?.some(t => nameScore(d.team!, t) >= 0.5)) { d.event = last; d.day ??= drafts[i - 1].day; d.time ??= drafts[i - 1].time; }
      }
      if (sure) for (const d of drafts) d.event ??= drafts.find(x => x.event)?.event ?? null;
      if (drafts.length) groups.push({ sure, pa, drafts });
      all.push(...drafts);
    }
  }

  for (const d of all) {
    if (allStake !== null && !d.stakeSet) d.stake = allStake;
    if (allHouse && !d.house) { d.house = allHouse.name; d.houseKnown = allHouse.known; }
  }
  const today = brDay(now);
  const leg = (d: Draft): ReadLeg => ({ bookmaker: d.house, betType: d.market, odds: d.odd, stake: d.stake, isFreebet: d.freebet, hasPa: d.pa, cashbackValue: null, cashbackMode: null, ticketId: null });
  const notes = (ds: Draft[]) => [...new Set(ds.flatMap(d => [...d.notes, ...(d.house && !d.houseKnown ? [`${d.house} não está no seu cadastro de casas.`] : [])]))];
  const base = (ds: Draft[]) => {
    const d = ds.find(x => x.time) ?? ds.find(x => x.day) ?? ds[0], said = ds.map(x => x.said.join(' ').replace(/^[\s,;.:-]+|[\s,;:-]+$/g, '')).join(' / ');
    return { sport: sportOf(ds.map(x => `${x.event} ${x.market} ${x.team}`).join(' ')), event: ds.find(x => x.event)?.event ?? null, team: ds.find(x => x.event)?.event ? null : ds.find(x => x.team)?.team ?? null,
      kickoff: d.time ? `${d.day ?? today}T${d.time}` : null, day: d.day, isBoostedBet: false, earnedFreebetValue: null, said };
  };
  for (const g of groups) {
    // Conversa solta, sem jogo, mercado, odd nem valor, não é aposta.
    g.drafts = g.drafts.filter(d => d.event || d.oddSet || d.stakeSet || (d.market && markets(d.market).length));
    if (g.sure && g.drafts.length > 1) {
      out.push({ ...base(g.drafts), type: g.pa || g.drafts.length > 2 || g.drafts.some(d => d.pa) ? 'pa_surebet' : 'surebet', status: 'pending', legs: g.drafts.map(leg), notes: notes(g.drafts) });
      continue;
    }
    for (const d of g.drafts) out.push({ ...base([d]), type: 'single', status: d.status, legs: [leg(d)],
      notes: [...notes([d]), ...(g.sure ? ['Você falou surebet, mas só achei uma perna.'] : []), ...(d.freebet ? ['Freebet em aposta simples: o app conta o valor como dinheiro seu.'] : [])] });
  }
  return out;
}

const NBA = /(?<![a-z])(?:nba|basquete|rebotes?|lakers|celtics|warriors|nuggets|bucks|knicks|heat|bulls|mavericks|mavs|suns|clippers|76ers|sixers|raptors|nets|hawks|hornets|pistons|pacers|cavaliers|cavs|magic|wizards|thunder|timberwolves|wolves|trail blazers|blazers|jazz|kings|pelicans|spurs|rockets|grizzlies)(?![a-z])/g;
function sportOf(text: string): string | null {
  const t = fold(text), teams = new Set(t.match(NBA) ?? []);
  // "Wolves", "Spurs" e "Kings" também são times de futebol: apelido sozinho desses não decide.
  for (const w of ['wolves', 'spurs', 'heat', 'magic', 'kings', 'jazz', 'suns', 'nets']) if (teams.size === 1) teams.delete(w);
  if (teams.size || /(?<![a-z])pontos(?![a-z])/.test(t)) return 'Basquete';
  if (/(?<![a-z])(?:tenis|games?|sets?)(?![a-z])/.test(t)) return 'Tênis';
  return 'Futebol';
}
