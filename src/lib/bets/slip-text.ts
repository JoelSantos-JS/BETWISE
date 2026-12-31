// Leitura do comprovante sem IA: recebe as palavras que o leitor de texto achou na imagem (com a posição de cada uma)
// e monta os campos da aposta. Regra da casa: o que não dá para confirmar fica vazio, nunca chutado.
import { brandKey, KNOWN_HOUSES } from './known-houses';
import { NBA } from './nba-names';
import { normalizeTicketId } from './ticket';

export type SlipWord = { text: string; conf: number; x0: number; y0: number; x1: number; y1: number; /** Nome da casa lido por aproximação. */ guess?: boolean };
type Cell = { text: string; x0: number; x1: number; conf: number; guess?: boolean };
type Row = { cells: Cell[]; y0: number; y1: number };

/** Campo preenchido que merece uma segunda olhada (ou a leitura com IA, quando há chave). */
export type SlipDoubt = 'jogo' | 'mercado' | 'casa';
export type SlipBet = {
  event: string | null; betType: string | null; bookmaker: string | null; stake: number | null; odds: number | null;
  ticketId: string | null; status: 'pending' | 'won' | 'lost' | 'cashed_out' | 'void';
  oddsPrinted: boolean; /** Valor, odd e retorno fecharam a conta. */ checked: boolean; isBoostedBet: boolean; isFreebet: boolean; hasPa: boolean; sport: string | null; multiple: boolean;
  doubts: SlipDoubt[]; /** O print mostra uma casa conhecida que não está no cadastro. */ unknownHouse: string | null;
};
export type SlipReading = { type: 'single' | 'surebet' | 'pa_surebet'; bets: SlipBet[]; otherBets: number; /** As outras apostas do mesmo print, de outros jogos. */ others: SlipBet[]; missing: string[] };

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const letters = (s: string) => (s.match(/\p{L}/gu) ?? []).length;

const MARKET = /resultado|\b1 ?x ?2\b|total de|total asi|\bgols?\b|\bgoals?\b|escanteio|\bcantos?\b|corner|\bcartao|\bcartoes|\bcards?\b|chute|finaliza|remate|\bshots?\b|handicap|multi ?-?gols|ambas|ambos|chance dupla|dupla chance|dupla hipotese|empate anula|empate nao tem|intervalo|vencedor|\bmarcar\b|marcador|defesas|\bfaltas?\b|impedimento|desarme|\bpontos\b|rebote|assistencia|mais\/menos|over\/under|classifica|qualifica|moneyline|placar (exato|correto)|para vencer|\bsets?\b|\bgames\b|corrida aos|cestas? de (?:3|tres)|roubos?|roubadas|tocos|bloqueios|turnover|duplo.?duplo|triplo.?duplo/;
const LINE = /^(?:(?:mais|menos|acima|abaixo)(?: de| do que)?|over|under)\s*\(?[+-]?\d+(?:[.,]\d+)?\)?$|^\d{1,2}\+$|^\d{1,2} ou mais$|^[+-]\d+(?:[.,]\d+)?$/;
const PICK = /^(?:sim|nao|empate|x|[12]|1x|x2|12|x1)$/;
const STAKE = /^(?:(?:valor|total|montante|quantia)(?: total)?(?: d[ae] aposta| apostad[oa]| da entrada)?|aposta(?: total| feita)?|valor apostado|stake|investi(?:do|mento)(?: total)?|entrada|importancia|total apostado|total investido)$/;
const RETURN = /^(?:(?:retornos?|ganhos?|premios?|pagamentos?)(?: total| potencia(?:l|is)| possive(?:l|is)| obtido| estimado| previsto| maximo| liquido)*|possive(?:l|is) (?:ganhos?|retornos?|premios?)|potencia(?:l|is) (?:ganhos?|retornos?)|valor de retorno|payout|a receber|voce (?:ganha|recebe))$/;
const ODDS = /^(?:odds?(?: totais| total| final| finais)?|total (?:de |das )?odds?|cota(?:cao|coes)?(?: total| totais| final)?|coeficiente(?: total)?)$/;
const TICKET = /^(?:id|(?:n[uº°o]?m?e?r?o?\.?|cod(?:igo)?|id|ref(?:erencia)?|recibo)\.?(?: d[aoe])?(?: (?:aposta|bilhete|cupom|boletim|bet))?|bilhete(?: n[º°o]?\.?)?|bet id|cupom|protocolo)$/;
/** Textos da tela que não fazem parte da aposta. */
const NOISE = /cash ?out|encerrar|saldo|bonus|informac|nao se aplica|compartilh|copiar|fazer aposta|aposte agora|finalizar|deposit|minhas apostas|criar aposta|preco|detalhes|repetir|se um jogador|anulad[ao]s?\.|recalcul|probabilidade|confere sozinha|cenario|turbinad|aumentad|resumo do|regulamento|termos|aposta (?:confirmada|realizada|feita|aceita)|comprovante|sucesso/;
const LEAGUE = /\bcopa\b|\bserie\b|\bliga\b|league|divis[ai]|campeonato|brasileir|\bcup\b|\bgrupo\b|premier|libertadores|sul-americana|eliminatoria|amistoso|^futebol|^basquete|^tenis|^volei|\bnba\b/;
const DATE = /\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|\d{1,2}\.\d{1,2}\.\d{2,4}|\d{1,2}[:h]\d{2}|\b(?:hoje|amanha|esta noite|ontem)\b|\b\d{1,2} (?:de )?(?:jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)/;

// ---------- Linhas e colunas ----------

function rowsOf(words: SlipWord[]): Row[] {
  const ok = words.filter(w => w.text.trim() && (w.conf >= 30 || /\d/.test(w.text)));
  const byMid = [...ok].sort((a, b) => (a.y0 + a.y1) - (b.y0 + b.y1));
  const tall = ok.map(w => w.y1 - w.y0).sort((a, b) => a - b)[ok.length >> 1] ?? 0;
  // Traços e pontos são baixinhos: entram depois, na linha por onde passam.
  const tiny = (w: SlipWord) => w.y1 - w.y0 < tall * 0.45;
  const groups: SlipWord[][] = [];
  for (const w of [...byMid.filter(w => !tiny(w)), ...byMid.filter(tiny)]) {
    const mid = (w.y0 + w.y1) / 2;
    if (tiny(w)) {
      groups.find(g => mid > Math.min(...g.map(v => v.y0)) && mid < Math.max(...g.map(v => v.y1)))?.push(w);
      continue;
    }
    const g = groups.slice(-3).find(g => {
      const y0 = Math.min(...g.map(v => v.y0)), y1 = Math.max(...g.map(v => v.y1));
      const gm = (y0 + y1) / 2;
      return mid > y0 && mid < y1 && gm > w.y0 && gm < w.y1;
    });
    if (g) g.push(w); else groups.push([w]);
  }
  return groups.map(g => {
    g.sort((a, b) => a.x0 - b.x0);
    const hs = g.filter(w => !tiny(w)).map(w => w.y1 - w.y0).sort((a, b) => a - b), h = hs[hs.length >> 1];
    const cells: Cell[] = [];
    let run: SlipWord[] = [];
    const close = () => {
      if (!run.length) return;
      const text = tidy(run.map(w => w.text).join(' '));
      if (text) cells.push({ text, x0: run[0].x0, x1: run[run.length - 1].x1, conf: Math.min(...run.map(w => w.conf)), ...(run.some(w => w.guess) ? { guess: true } : {}) });
      run = [];
    };
    for (const w of g) {
      if (run.length && w.x0 - run[run.length - 1].x1 > h * 1.1) close();
      run.push(w);
    }
    close();
    return { cells, y0: Math.min(...g.map(w => w.y0)), y1: Math.max(...g.map(w => w.y1)) };
  }).filter(r => r.cells.length).sort((a, b) => a.y0 - b.y0);
}

/** Ícones viram letras soltas ("O Mais de 4.5", "2+ É)"): saem das pontas. */
function tidy(raw: string): string {
  let t = raw.replace(/[|•●○◦©®»«›‹>_~=]+/g, ' ').replace(/[“”"]/g, '').replace(/\s+/g, ' ').trim();
  // Ícone no começo: um caractere solto que não é número nem 1/X/2 da aposta.
  t = t.replace(/^(?:[^\p{L}\d+\-@R(]+\s*)+/u, '').replace(/^\d\)\s+/, '').replace(/\bFina$/, 'Final');
  // Escudo redondo com as iniciais do time ("(PT) Portland", "&, Los"): não é do nome.
  t = t.replace(/^(?:(?:[([/]{0,2}[\p{L}\d]{1,3}[)\]”]|[\p{L}\d]?[&,;:”([/]+)\s+)+(?=\p{Lu}\p{L}{2})/u, '');
  t = t.replace(/^(\p{L}{2,3})\s+(?=\p{Lu}\p{L}{2})/u, (m, a: string) => t.slice(m.length).split(' ').slice(0, a.length).map(w => w[0]).join('').toLowerCase() === a.toLowerCase() ? '' : m);
  t = t.replace(/^\(?[A-Za-zÀ-ú]{1,2}\)?\s+(?=\p{Lu}\p{L}{2})/u, m => /[()]/.test(raw.slice(0, m.length + 2)) ? '' : m);
  t = t.replace(/^(?:[oOõÕQ0&€£*]|[A-Za-zÀ-ú]{1,2}\))\s+(?=\p{L}{2}|\d+[+H])/u, '').replace(/^\S\s+(?=\d{1,2}\+)/, '');
  t = t.replace(/^(\d{1,2}[+H])\s+\S{1,3}$/, '$1').replace(/^(\d{1,2})H$/, '$1+');
  t = t.replace(/(?:\s+(?:[^\p{L}\d]+|[vV&]|[A-ZÀ-Ú]\)|\([A-ZÀ-Ú]\)?))+$/u, '');
  return t.trim();
}

// ---------- Números ----------

const MONEY = /(?:R\s?[$S§]|[AnR]\$|\$)\s?(\d[\d.,]*)|(\d[\d.,]*)\s?(?:R\s?[$S§]|n\$)/;
type Money = { value: number; /** Sem casa decimal lida: pode ter perdido a vírgula. */ bare: boolean };

function moneyValue(raw: string): Money | null {
  const s = raw.replace(/[.,]+$/, '');
  const m = /^(\d{1,3}(?:[.,]\d{3})+|\d+)(?:[.,](\d{1,2}))?$/.exec(s);
  if (!m) return null;
  const value = Number(m[1].replace(/[.,]/g, '') + '.' + (m[2] ?? '0'));
  return Number.isFinite(value) && value < 1e7 ? { value, bare: m[2] === undefined } : null;
}
function moneyIn(text: string, loose = false): Money | null {
  const m = MONEY.exec(text);
  if (m) return moneyValue(m[1] ?? m[2]);
  // Ao lado do rótulo o número vale mesmo se o "R$" foi lido errado.
  const only = loose ? /^\D{0,3}\s?(\d[\d.,]*)\s?\D{0,3}$/.exec(text) : null;
  return only ? moneyValue(only[1]) : null;
}

type Odd = { value: number; /** 3 = rotulada, 2 = célula só com ela, 1 = no fim de um texto. */ rank: number; row: number; sure: boolean; digits: number };
function oddsIn(rows: Row[]): Odd[] {
  const out: Odd[] = [];
  const push = (raw: string, rank: number, row: number) => {
    const dec = /^(\d{1,3})[.,](\d{2,3})$/.exec(raw);
    if (dec) { const v = Number(`${dec[1]}.${dec[2]}`); if (v > 1 && v < 1000) out.push({ value: v, rank, row, sure: true, digits: dec[2].length }); return; }
    // "1,14" lido como "114": só vale se a conta retorno ÷ aposta confirmar.
    if (/^\d{3,4}$/.test(raw)) { const v = Number(raw) / 100; if (v > 1) out.push({ value: v, rank, row, sure: false, digits: 2 }); }
  };
  rows.forEach((r, i) => r.cells.forEach((c, j) => {
    const t = plain(c.text).replace(/^[@x]\s?/, '');
    if (DATE.test(t)) return;
    const labelled = ODDS.test(label(r.cells[j - 1]?.text ?? ''))
      || rows[i - 1]?.cells.some(p => ODDS.test(label(p.text)) && overlap(p, c));
    const own = /^(?:odds?|cotacao|cota)(?: total| totais| final)?\s*[:@]?\s*(\d[\d.,]*)$/.exec(t);
    if (own) return push(own[1], 3, i);
    if (/^\d[\d.,]*$/.test(t)) return push(t, labelled ? 3 : 2, i);
    if (MONEY.test(c.text)) return;
    const at = /(?:@|&)\s?(\d{1,3}[.,]\d{2,3})\b/.exec(c.text);
    if (at) return push(at[1], 2, i);
    const tail = /^(.*\p{L}.*?)\s+(\d{1,3}[.,]\d{2,3})$/u.exec(t);
    if (tail && !/(?:mais|menos|acima|abaixo|over|under|de|handicap|[+-])$/.test(tail[1])) push(tail[2], 1, i);
  }));
  return out;
}

const label = (s: string) => plain(s).replace(/\s*\(?r\s?[$s]\)?$/, '').replace(/^[^a-z0-9]+/, '').replace(/[\s:;.,#-]+$/, '').trim();
const overlap = (a: Cell, b: Cell) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0 || Math.abs(a.x0 - b.x0) < 12;

/** Valor de um rótulo: na mesma célula, na célula ao lado ou logo abaixo. */
function labelled<T>(rows: Row[], name: RegExp, read: (text: string, conf: number) => T | null): T | null {
  for (let i = 0; i < rows.length; i++) for (let j = 0; j < rows[i].cells.length; j++) {
    const c = rows[i].cells[j];
    const split = /^(.*?\p{L}[^\d$]*?)[\s:#-]+((?:R\s?[$S§]\s?)?[\dA-Z][\w.,-]*(?:\s?R\$)?)$/u.exec(c.text);
    if (split && name.test(label(split[1]))) { const v = read(split[2], c.conf); if (v !== null) return v; }
    if (!name.test(label(c.text))) continue;
    const right = rows[i].cells[j + 1];
    if (right) { const v = read(right.text, right.conf); if (v !== null) return v; }
    for (const below of rows.slice(i + 1, i + 6)) {
      if (below.y0 - rows[i].y1 > 3 * (rows[i].y1 - rows[i].y0)) break;
      const hit = below.cells.find(b => overlap(c, b));
      if (hit) { const v = read(hit.text, hit.conf); if (v !== null) return v; break; }
    }
  }
  return null;
}

/** A odd impressa bate com retorno ÷ aposta? A folga é só a do arredondamento dos centavos e da última casa da odd. */
const near = (ratio: number, odd: Odd, stake: number) => Math.abs(ratio - odd.value) <= 0.0101 / stake + (odd.digits >= 3 ? 0.00051 : 0.0051);

/** Aposta, odd e retorno se conferem entre si: retorno = aposta × odd. */
function amounts(rows: Row[], free: boolean): { stake: number | null; odds: number | null; printed: boolean; checked: boolean } {
  let stake = labelled(rows, STAKE, t => moneyIn(t, true));
  const ret = labelled(rows, RETURN, t => moneyIn(t, true));
  const all = rows.flatMap(r => r.cells.filter(c => !NOISE.test(plain(c.text))).flatMap(c => moneyIn(c.text) ?? []));
  if (!stake) {
    // "R$100,00 Simples" no topo do bilhete.
    for (const c of rows.flatMap(r => r.cells)) if (/\b(simples|multipla|dupla|tripla)\b/.test(plain(c.text))) { const m = moneyIn(c.text); if (m) { stake = m; break; } }
  }
  const odds = oddsIn(rows).sort((a, b) => b.rank - a.rank || Number(b.sure) - Number(a.sure));
  const readings = (m: Money) => m.bare && m.value >= 100 ? [m.value, m.value / 100] : [m.value];
  const fits = (s: number, r: number) => odds.find(o => near(r / s, o, s) || near(r / s + 1, o, s));

  const pairs = stake && ret ? [[stake, ret] as const]
    : stake ? all.filter(m => m.value > stake!.value).map(m => [stake!, m] as const)
    : all.flatMap(a => all.filter(b => b.value > a.value).map(b => [a, b] as const));
  for (const [a, b] of pairs) for (const s of readings(a)) for (const r of readings(b)) {
    if (s <= 0 || r <= 0) continue;
    const o = fits(s, r);
    // Sem rótulo nenhum, a coincidência tem que ser com uma odd bem lida.
    if (o && (stake || (o.sure && o.rank >= 2))) return { stake: s, odds: o.value, printed: true, checked: true };
  }

  const s = stake && !(stake.bare && stake.value >= 1000) ? stake.value : null;
  const sure = odds.filter(o => o.sure);
  if (s && ret && ret.value > s && !free) {
    // A odd impressa não fecha com a conta: alguma foi lida errado. Sem odd impressa, a conta responde.
    return { stake: s, odds: odds.length ? null : Math.round((ret.value / s) * 100) / 100, printed: false, checked: false };
  }
  const top = sure.filter(o => o.rank === sure[0]?.rank);
  return { stake: s, odds: new Set(top.map(o => o.value)).size === 1 ? top[0].value : null, printed: true, checked: false };
}

// ---------- Evento, mercado e escolha ----------

const cleanTeam = (s: string) => s.replace(/^\W+/u, '').replace(/^[^\p{L}\d]+|[^\p{L}\d.)]+$/gu, '').trim();
const teamLike = (s: string) => {
  const t = plain(s);
  return letters(s) >= 2 && t.length <= 32 && !MARKET.test(t) && !LINE.test(t) && !PICK.test(t) && !NOISE.test(t) && !DATE.test(t) && !LEAGUE.test(t)
    && !STAKE.test(label(s)) && !RETURN.test(label(s)) && !ODDS.test(label(s)) && !TICKET.test(label(s)) && !MONEY.test(s)
    && !/^(?:simples|multipla|dupla|tripla|unico|pendente|em aberto|aberta|aberto|resolvid[ao]s?|ganha|ganhou|perdida|perdeu|ao vivo|sistema|popular)$/.test(t);
};
type Found = { name: string; teams: [string, string]; rows: number[]; conf: number };

function eventsOf(rows: Row[], houses: string[]): Found[] {
  const out: Found[] = [];
  const add = (a: string, b: string, at: number[], conf: number) => {
    const [t1, t2] = [cleanTeam(a), cleanTeam(b)];
    // "Stephen Curry mais de 4,5" embaixo de um time é a escolha, não o adversário.
    const line = /\b(?:mais|menos|over|under|acima|abaixo)(?: de)?\s*\d|\d[.,]\d|\d\+/;
    if (!teamLike(t1) || !teamLike(t2) || plain(t1) === plain(t2) || line.test(plain(t1)) || line.test(plain(t2))) return;
    const same = out.find(e => plain(e.teams[0]) === plain(t1) && plain(e.teams[1]) === plain(t2));
    if (same) same.rows.push(...at); else out.push({ name: `${t1} x ${t2}`, teams: [t1, t2], rows: at, conf });
  };
  rows.forEach((r, i) => r.cells.forEach(c => {
    const t = c.text.replace(/\s*[-–(]?\s*\d{1,2}[/.]\d{1,2}.*$/, '').replace(/\s+\d{1,2}[:h]\d{2}.*$/, '');
    const m = /^(.+?)\s+(?:v|vs\.?|x|X|×|versus)\s+(.+)$/.exec(t);
    // Nome comprido quebra a linha: "Time A x" / "Time B", ou "Minnesota Timberwolves x Houston" / "Rockets".
    const next = rows[i + 1]?.cells.find(b => overlap(c, b)), under = next && rows[i + 1].y0 - r.y1 < r.y1 - r.y0 ? next.text : '';
    const open = m || !under ? null : /^(.+?)\s+(?:vs?\.?|x|X|×|versus)$/.exec(t);
    if (open) return add(open[1], under, [i, i + 1], Math.min(c.conf, next!.conf));
    if (m && under && under.split(' ').length <= 2 && NBA.test(plain(under)) && !NBA.test(plain(m[2])) && NBA.test(plain(m[1]))) return add(m[1], `${m[2]} ${under}`, [i, i + 1], Math.min(c.conf, next!.conf));
    if (m) add(m[1], m[2], [i], c.conf);
  }));
  if (out.length) return out;
  rows.forEach((r, i) => r.cells.forEach(c => {
    const m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(c.text.replace(/\s+\d{1,2}[/:.]\d{2}.*$/, ''));
    if (m && !/\s[-–—]\s/.test(m[2])) add(m[1], m[2], [i], c.conf);
  }));
  if (out.length) return out;
  // Um time em cada linha, alinhados e colados.
  const house = (s: string) => houses.some(h => key(h) === key(s));
  // Horário, bandeira e placar mal lido ao lado dos times não contam.
  const lean = rows.map((r, at) => ({ ...r, at, cells: r.cells.filter((c, j) => !(j === 0 && r.cells.length > 1 && /^[([]?[\p{L}\d&]{1,3}[)\]”]?[,;:]?$/u.test(c.text) && letters(r.cells[1].text) > 3) && !DATE.test(plain(c.text)) && !(c.conf < 55 && letters(c.text) <= 3)) })).filter(r => r.cells.length);
  for (let i = 0; i + 1 < lean.length; i++) {
    const a = lean[i].cells[0], b = lean[i + 1].cells[0], h = lean[i].y1 - lean[i].y0;
    if (Math.abs(a.x0 - b.x0) > 2.5 * h || lean[i + 1].y0 - lean[i].y1 > 2.2 * h) continue;
    // Placar ou horário ao lado: a linha é de time mesmo. Odd ou dinheiro ao lado: é a escolha.
    const side = (r: Row) => r.cells.slice(1).every(c => /^\d{1,3}$/.test(c.text) || DATE.test(plain(c.text)) || letters(c.text) <= 1);
    if (house(a.text) || house(b.text) || !side(lean[i]) || !side(lean[i + 1])) continue;
    const before = out.length;
    // Bandeira ou ícone lido como uma letra solta antes do nome.
    const bare = (s: string) => s.replace(/^(?:[A-Z\d]|\p{Ll}{1,2})\s+(?=\p{Lu}\p{L}{2})/u, '');
    add(bare(a.text), bare(b.text), [lean[i].at, lean[i + 1].at], 100);
    if (out.length > before) i++;
  }
  // Mais de um par empilhado sem "x": não dá para saber qual é o jogo.
  return out.length === 1 ? out : [];
}

function pickText(raw: string, event: Found | undefined): string {
  const t = plain(raw);
  if (event) {
    if (t === '1') return event.teams[0];
    if (t === '2') return event.teams[1];
    if (t === 'x') return 'Empate';
  }
  return raw;
}
const sameTeam = (a: string, b: string) => { const x = key(a), y = key(b); return x.length >= 3 && y.length >= 3 && (x === y || x.startsWith(y) || y.startsWith(x)); };

function selectionsOf(rows: Row[], events: Found[], houses: string[] = [], doubt: () => void = () => {}): string[] {
  const used = new Set(events.flatMap(e => e.rows));
  type Item = { row: number; text: string; kind: 'market' | 'pick' | 'whole'; x0: number };
  const items: Item[] = [];
  rows.forEach((r, i) => r.cells.forEach(c => {
    // A odd no fim da célula não faz parte da escolha.
    const text = c.text.replace(/\s+@?\s?\d{1,3}[.,]\d{2,3}$/, m => /(?:mais|menos|acima|abaixo)(?: de)?$|over$|under$|[+-]$/i.test(c.text.slice(0, -m.length)) ? m : '').replace(/[\s:–-]+$/, '').trim();
    const t = plain(text);
    // "4+" com um ícone colado vira "44+": dois algarismos lidos com dúvida não valem.
    if (/^\d{2,}\+$/.test(t) && c.conf < 70) return;
    if (!t || t.length > 90 || NOISE.test(t) || MONEY.test(text) || STAKE.test(label(text)) || RETURN.test(label(text)) || ODDS.test(label(text))) return;
    if (LEAGUE.test(t) && !LINE.test(t)) return;
    const team = !MARKET.test(t) && events.some(e => e.teams.some(n => sameTeam(n, text)));
    if (LINE.test(t) || (/^(?:sim|nao|empate|1x|x2|x)$/.test(t)) || (PICK.test(t) && r.cells.length > 1) || (team && !used.has(i))) { items.push({ row: i, text, kind: 'pick', x0: c.x0 }); return; }
    if (used.has(i) || !MARKET.test(t)) return;
    const line = /(?:mais|menos|acima|abaixo) de\s*\d|(?<!\/)(?:mais|menos|acima|abaixo)\s*\d+[.,]\d|\b(?:over|under)\s*\d|(?:^|\s)[+-]\d+(?:[.,]\d+)?(?:\s|$|\))|\b\d{1,2}\+/.test(t);
    const named = /(?:chance dupla|dupla chance|dupla hipotese)\s*[-–:]\s*\S/.test(t) || /[-–:]\s*(?:sim|nao|empate|1|x|2|1x|x2|12)$/.test(t) || events.some(e => e.teams.some(n => new RegExp(`[-–:]\\s*${plain(n).replace(/[^a-z0-9 ]/g, '.')}`).test(t)));
    // Linha sem dizer de quê junto do nome do mercado abaixo ("10:00 - 19:59 Mais de 0.5") também é escolha.
    const bareLine = line && !MARKET.test(t.replace(/(?:mais|menos|acima|abaixo)(?: de)?\s*\d+(?:[.,]\d+)?/g, ''));
    items.push({ row: i, text, kind: bareLine ? 'pick' : line || named ? 'whole' : 'market', x0: c.x0 });
  }));
  // Escolha com outro texto junto e a linha de "mais de" ("10:00 - 19:59 Mais de 0.5").
  rows.forEach((r, i) => r.cells.forEach(c => {
    if (/\S.*\b(?:mais|menos) de \d+(?:[.,]\d+)?$/.test(plain(c.text)) && !items.some(x => x.row === i) && !used.has(i) && !NOISE.test(plain(c.text))) items.push({ row: i, text: c.text, kind: 'pick', x0: c.x0 });
  }));
  // "Multi gols" com a faixa na outra linha ("1-3"). Fora desse mercado, "1-3" é placar.
  const range = items.find(i => i.kind === 'market' && /multi ?-?gols/.test(plain(i.text)));
  if (range) rows.forEach((r, i) => r.cells.forEach(c => {
    if (Math.abs(i - range.row) <= 1 && /^\d{1,2}\s?[-–]\s?\d{1,2}(?: gols)?$/.test(plain(c.text))) items.push({ row: i, text: c.text, kind: 'pick', x0: c.x0 });
  }));
  items.sort((a, b) => a.row - b.row || a.x0 - b.x0);

  const out: string[] = [];
  const taken = new Set<Item>();
  for (const it of items) if (it.kind === 'whole') { out.push(it.text); taken.add(it); }
  const picks = items.filter(i => i.kind === 'pick');
  // O bilhete segue uma ordem só: ou o mercado vem abaixo da escolha, ou acima.
  const score = (dir: 1 | -1) => picks.filter(p => items.some(m => m.kind === 'market' && m.row - p.row === dir)).length;
  const dir = score(1) >= score(-1) ? 1 : -1;
  for (const p of picks) {
    if (taken.has(p)) continue;
    const market = [0, dir, -dir, 2 * dir].map(d => items.find(m => m.kind === 'market' && !taken.has(m) && m.row - p.row === d)).find(Boolean);
    if (!market) continue;
    taken.add(p); taken.add(market);
    out.push(`${market.text} - ${pickText(p.text, events[0])}`);
  }
  // Várias escolhas e sobrou mercado sem par: faltou ler alguma. Melhor vazio do que pela metade.
  if (out.length > 1 && items.some(i => i.kind === 'market' && !taken.has(i))) return [];
  if (out.length) return [...new Set(out)];
  // Mercado com a escolha escrita de um jeito livre (nome de jogador, por exemplo): vale a linha que tem a odd ao lado.
  const market = items.find(i => i.kind === 'market');
  if (!market) return [];
  const side = [market.row - 1, market.row + 1].flatMap(i => {
    const r = rows[i], c = r?.cells[0];
    if (!r || !c || used.has(i)) return [];
    const m = /^(.*\p{L}.*?)\s+@?\d{1,3}[.,]\d{2,3}$/u.exec(c.text);
    const beside = r.cells.slice(1).some(o => /^@?\d{1,3}[.,]\d{2,3}$/.test(o.text));
    const text = m ? m[1] : beside ? c.text : '';
    return text && teamLike(text) ? [text] : [];
  });
  if (side.length === 1) return [`${market.text} - ${side[0]}`];
  if (side.length) return [];
  // A odd está em outro canto. Duas linhas de mercado coladas são uma escolha só ("Joelinton receber cartão" / "Jogador - Cartões").
  const names = items.filter(i => i.kind === 'market');
  const close = (a: number, b: number) => { const [p, q] = [rows[a], rows[b]].sort((x, y) => x.y0 - y.y0); return q.y0 - p.y1 < 1.3 * (p.y1 - p.y0); };
  if (names.length === 2 && names[1].row - names[0].row === 1 && close(names[0].row, names[1].row)) { doubt(); return [`${names[1].text} - ${names[0].text}`]; }
  // Ou o nome do jogador sozinho na linha colada ao mercado.
  if (names.length !== 1) return [];
  const free = [market.row - 1, market.row + 1].flatMap(i => {
    const r = rows[i], text = r?.cells.length === 1 ? r.cells[0].text : '';
    return text && !used.has(i) && letters(text) >= 5 && teamLike(text) && close(i, market.row) && !houses.some(h => key(h) === key(text)) ? [text] : [];
  });
  if (free.length !== 1) return [];
  doubt();
  return [`${market.text} - ${free[0]}`];
}

// ---------- Casa, bilhete e situação ----------

const key = (s: string) => plain(s).replace(/[^a-z0-9]/g, '');

type House = { name: string | null; unknown: string | null; guess: boolean };
/** Casas do cadastro, com o nome inteiro e sem ".bet.br"/"Brasil"; as conhecidas que não estão nele vêm à parte. */
const keysOf = (h: string) => [...new Set([key(h), brandKey(h)])].filter(k => k.length >= 3);
const strangers = (houses: string[]) => { const mine = new Set(houses.flatMap(keysOf)); return KNOWN_HOUSES.filter(k => !keysOf(k).some(x => mine.has(x))); };

function named(text: string, list: string[]): string[] {
  const t = plain(text), parts = t.split(/[^a-z0-9]+/), seen = new Set([key(t)]);
  for (let i = 0; i < parts.length; i++) { let acc = ''; for (let j = i; j < Math.min(i + 3, parts.length); j++) seen.add(acc += parts[j]); }
  return list.filter(h => keysOf(h).some(k => seen.has(k)));
}
function houseOf(rows: Row[], houses: string[]): House {
  // "Stake" é casa e também o rótulo do valor: com algo ao lado, é rótulo.
  const cells = rows.flatMap(r => r.cells.filter(c => r.cells.length === 1 || !STAKE.test(label(c.text))));
  const find = (list: string[]) => {
    const hits = [...new Set(cells.flatMap(c => named(c.text, list)))];
    // "Betano" e "Betano 2" na lista: fica o nome mais longo que apareceu; igual ao impresso ganha do parecido.
    const top = hits.filter(h => !hits.some(o => o !== h && key(o).includes(key(h))));
    const full = top.filter(h => cells.some(c => key(c.text) === key(h)));
    return top.length === 1 ? top[0] : full.length === 1 ? full[0] : null;
  };
  const name = find(houses);
  if (name) return { name, unknown: null, guess: cells.some(c => c.guess && named(c.text, [name]).length) };
  return { name: null, unknown: houses.length ? find(strangers(houses)) : null, guess: false };
}

function distance(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 0; i < a.length; i++) { const prev = row; row = [i + 1]; for (let j = 0; j < b.length; j++) row.push(Math.min(row[j] + 1, prev[j + 1] + 1, prev[j] + (a[i] !== b[j] ? 1 : 0))); }
  return row[b.length];
}
/** Palavras de todo bilhete que passam perto do nome de alguma casa. */
const COMMON = /^(?:apostas?|apostad[oa]|simples|multipla|bilhetes?|retornos?|possivel|potencial|valor|total|minhas|aberto|escanteios|resultado)$/;

/** Onde o nome (ou o logotipo) da casa aparece. O logotipo é lido num passe à parte, sem o reforço de contraste que estraga letra grande colorida. */
export function houseMarks(words: SlipWord[], houses: string[], near = false): SlipWord[] {
  const list = [...houses, ...strangers(houses)], out: SlipWord[] = [];
  for (let i = 0; i < words.length; i++) for (let n = 3; n > 0; n--) {
    const run = words.slice(i, i + n), first = run[0], h = first.y1 - first.y0;
    if (run.length < n || run.some((w, j) => j > 0 && (w.x0 - run[j - 1].x1 > h || w.x0 < run[j - 1].x0 || Math.abs(w.y0 - first.y0) > h * 0.6))) continue;
    const text = run.map(w => w.text).join(' '), k = key(text);
    if (k.length < 3) continue;
    // "7K.bet.br" e "Betano.betbr." (o ponto do endereço se perde na leitura).
    const read = new Set([k, brandKey(text), k.replace(/br$/, ''), k.replace(/(?:bet|com)br$/, '')]);
    let hit = list.filter(o => keysOf(o).some(x => read.has(x))), guess = false;
    // Uma letra trocada num nome comprido ainda é a casa, desde que só uma do cadastro fique perto.
    if (!hit.length && near && n === 1 && k.length >= 6 && !COMMON.test(k)) { hit = houses.filter(o => keysOf(o).some(x => x.length >= 6 && distance(x, k) <= (x.length >= 9 ? 2 : 1))); guess = true; }
    if (hit.length > 1) hit = hit.filter(o => key(o) === k);
    if (hit.length !== 1) continue;
    out.push({ text: hit[0], conf: 90, x0: first.x0, y0: Math.min(...run.map(w => w.y0)), x1: run[n - 1].x1, y1: Math.max(...run.map(w => w.y1)), ...(guess ? { guess } : {}) });
    i += n - 1;
    break;
  }
  return out;
}
/** Põe o nome da casa no lugar do que o leitor entendeu ali. */
export const withMarks = (words: SlipWord[], marks: SlipWord[]) => !marks.length ? words
  : [...words.filter(w => !marks.some(m => Math.min(w.x1, m.x1) - Math.max(w.x0, m.x0) > 0 && Math.min(w.y1, m.y1) - Math.max(w.y0, m.y0) > 0.3 * Math.min(w.y1 - w.y0, m.y1 - m.y0))), ...marks];

function ticketOf(rows: Row[]): string | null {
  return labelled(rows, TICKET, (raw, conf) => {
    const t = raw.replace(/^[#:\s]+/, '').trim();
    // ID lido com dúvida é pior que nenhum: o aviso de aposta repetida depende dele.
    if (conf < 45 || MONEY.test(t) || DATE.test(plain(t)) || /[.,]\d{2}$/.test(t)) return null;
    // I/1 e O/0 no meio de números não dá para separar pela imagem.
    if (/\d[IlO]|[IlO]\d/.test(t)) return null;
    return /^[A-Z0-9][A-Z0-9 -]*$/i.test(t) && normalizeTicketId(t) ? t : null;
  });
}

function statusOf(rows: Row[]): SlipBet['status'] {
  const t = rows.flatMap(r => r.cells.map(c => label(c.text)));
  if (t.some(x => /^(?:cash ?out (?:realizado|feito|efetuado)|(?:aposta )?encerrada|retirad[ao])$/.test(x))) return 'cashed_out';
  if (t.some(x => /^(?:aposta )?(?:anulad[ao]|devolvid[ao]|reembolsad[ao]|cancelad[ao])$/.test(x))) return 'void';
  if (t.some(x => /^(?:aposta )?(?:perdid[ao]|perdeu|perdedora|nao vencedora)$/.test(x))) return 'lost';
  if (t.some(x => /^(?:aposta )?(?:ganh[ao]|ganhou|vencedora|vencida|green)$/.test(x))) return 'won';
  return labelled(rows, /^retorno obtido$/, s => moneyIn(s)?.value || null) ? 'won' : 'pending';
}

/** Os dois times são da NBA: o bilhete de lá quase nunca escreve "basquete". */
const nbaGame = (events: Found[]) => events.length > 0 && events.every(e => e.teams.every(t => NBA.test(plain(t))));

function parseSlip(rows: Row[], houses: string[]): SlipBet {
  const all = rows.flatMap(r => r.cells.map(c => plain(c.text))).join('\n');
  const isFreebet = /free ?bet|aposta gratis|credito de aposta|aposta gratuita/.test(all);
  const events = eventsOf(rows, houses);
  // Página do jogo cheia de odds, e não um bilhete: as escolhas não são da aposta.
  const board = events.length === 1 && new Set(oddsIn(rows).filter(o => o.sure).map(o => o.value)).size >= 3;
  const doubts = new Set<SlipDoubt>();
  const found = selectionsOf(rows, events, houses, () => { doubts.add('mercado'); }), picks = board && found.length > 1 ? [] : found;
  const multiple = events.length > 1 || /\b(?:multipla|dupla|tripla|acumulada)\b(?! chance| hipotese)/.test(all.replace(/chance dupla/g, ''));
  const { stake, odds, printed, checked } = amounts(rows, isFreebet);
  const house = houseOf(rows, houses);
  if (house.guess) doubts.add('casa');
  if (events.length === 1 && (events[0].conf < 82 || /[^\p{L}\d\s.'’()/&-]|\p{L}\d|\d\p{L}{2}/u.test(events[0].name.replace(/\b76ers\b/, '')))) doubts.add('jogo');
  if (!picks.length) doubts.delete('mercado');
  return {
    event: events.length === 1 ? events[0].name : null,
    betType: picks.length ? picks.join(' + ') : null,
    bookmaker: house.name, unknownHouse: house.unknown, doubts: [...doubts], stake, odds, oddsPrinted: printed, checked, ticketId: ticketOf(rows), status: statusOf(rows), multiple, isFreebet,
    isBoostedBet: /turbinad|odds? aumentad|cota aumentada|super ?odd|super ?cotac/.test(all) || /^aumentada$/m.test(all),
    hasPa: /pagamento antecipado(?!.*nao se aplica)/.test(all),
    sport: /\bnba\b|\bnbb\b|basquete|rebotes|\bpontos\b.*\bassist|cestas? de (?:3|tres)/.test(all) || nbaGame(events) ? 'Basquete' : /\btenis\b|total de games|\bsets\b/.test(all) ? 'Tênis'
      : /\bvolei\b/.test(all) ? 'Vôlei' : /futebol(?! americano)|escanteio|cartoes|\bgols?\b/.test(all) ? 'Futebol' : null,
  };
}

/** Bilhete que se sustenta sozinho: valor, odd e o que foi apostado. */
const whole = (b: SlipBet) => b.stake !== null && b.odds !== null && b.oddsPrinted && (b.event !== null || b.betType !== null);

/** Mais de um bilhete na mesma imagem (lado a lado ou empilhados): corta onde os dois pedaços se sustentam. */
function split(words: SlipWord[], houses: string[], cut: { side: boolean }, depth = 0): SlipBet[] {
  const rows = rowsOf(words);
  if (depth < 3 && rows.length >= 4) {
    for (const axis of ['x', 'y'] as const) {
      const a0 = axis === 'x' ? 'x0' : 'y0', a1 = axis === 'x' ? 'x1' : 'y1';
      const sorted = [...words].sort((a, b) => a[a0] - b[a0]);
      const cuts: { at: number; gap: number }[] = [];
      let end = sorted[0]?.[a1] ?? 0;
      for (const w of sorted) { if (w[a0] > end) cuts.push({ at: (w[a0] + end) / 2, gap: w[a0] - end }); end = Math.max(end, w[a1]); }
      for (const c of cuts.sort((a, b) => b.gap - a.gap).slice(0, 14)) {
        const one = words.filter(w => w[a1] <= c.at), two = words.filter(w => w[a0] >= c.at);
        if (one.length < 6 || two.length < 6) continue;
        const p = parseSlip(rowsOf(one), houses), q = parseSlip(rowsOf(two), houses);
        // Mesmo valor e mesma odd dos dois lados é o resumo do próprio bilhete, não outro.
        if (whole(p) && whole(q) && !(p.stake === q.stake && p.odds === q.odds)) { if (axis === 'x') cut.side = true; return [...split(one, houses, cut, depth + 1), ...split(two, houses, cut, depth + 1)]; }
      }
    }
  }
  return [parseSlip(rows, houses)];
}

export const sameEvent = (a: string | null, b: string | null) => {
  if (!a || !b) return false;
  const [x, y] = [a, b].map(s => new Set(plain(s).split(/[^a-z0-9]+/).filter(w => w.length >= 4)));
  const hit = [...x].filter(w => y.has(w)).length;
  return hit > 0 && hit >= Math.min(x.size, y.size) / 2;
};

export function readSlip(words: SlipWord[], houses: string[] = []): SlipReading {
  const cut = { side: false }, found = words.length ? split(words, houses, cut) : [];
  // "Minhas apostas" com o logotipo só no topo: a casa vale para a lista toda. Do mesmo jogo pode ser surebet, com outra casa embaixo.
  const [top, ...rest] = found;
  if (top && rest.length && !cut.side && (top.bookmaker || top.unknownHouse) && rest.every(b => !b.bookmaker && !b.unknownHouse && b.event && !sameEvent(b.event, top.event)))
    for (const b of rest) { b.bookmaker = top.bookmaker; b.unknownHouse = top.unknownHouse; b.doubts = [...new Set<SlipDoubt>([...b.doubts, ...(b.bookmaker ? ['casa' as const] : [])])]; }
  const first = found[0] ?? parseSlip([], houses);
  const legs = [first, ...found.slice(1).filter(b => sameEvent(b.event, first.event))];
  return reading(legs, found.slice(1).filter(b => !legs.includes(b)));
}

function reading(bets: SlipBet[], others: SlipBet[]): SlipReading {
  const surebet = bets.length > 1, missing: string[] = [];
  if (!bets.some(b => b.event)) missing.push('evento');
  bets.forEach((b, i) => {
    const of = surebet ? ` da perna ${i + 1}` : '';
    if (!b.betType) missing.push(`tipo de aposta${of}`);
    if (b.stake === null) missing.push(`valor${of}`);
    if (b.odds === null) missing.push(`odd${of}`);
    if (!b.bookmaker) missing.push(`casa${of}`);
  });
  return { type: !surebet ? 'single' : bets.length >= 3 || bets.some(l => l.hasPa) ? 'pa_surebet' : 'surebet', bets, otherBets: others.length, others, missing };
}

/** Duas leituras da mesma imagem: uma completa a outra, e onde elas discordam num número o campo fica vazio. */
export function agree(a: SlipReading, b: SlipReading): SlipReading {
  if (a.bets.length !== b.bets.length) return a.bets.length > b.bets.length ? a : b;
  const digits = (s: string) => (s.match(/\d+/g) ?? []).join(' ');
  const text = (x: string | null, y: string | null) => !x || !y ? x ?? y : digits(x) === digits(y) ? x : null;
  const both = (x: SlipBet, y: SlipBet): SlipBet => {
    const sum = x.checked ? x : y.checked ? y : null;
    const number = (k: 'stake' | 'odds') => sum && !(x.checked && y.checked && x[k] !== y[k]) ? sum[k] : x[k] === null || y[k] === null ? x[k] ?? y[k] : x[k] === y[k] ? x[k] : null;
    // As duas leituras escreveram diferente: vale uma delas, mas com aviso. Iguais, o aviso só fica se as duas tinham.
    const doubt = (d: SlipDoubt, a: string | null, b: string | null) => a && b ? key(a) !== key(b) || (x.doubts.includes(d) && y.doubts.includes(d)) : (a ? x : y).doubts.includes(d);
    const bookmaker = x.bookmaker ?? y.bookmaker;
    return {
      ...x, unknownHouse: bookmaker ? null : x.unknownHouse ?? y.unknownHouse,
      doubts: [...(doubt('jogo', x.event, y.event) ? ['jogo' as const] : []), ...(doubt('mercado', x.betType, y.betType) ? ['mercado' as const] : []), ...(doubt('casa', x.bookmaker, y.bookmaker) ? ['casa' as const] : [])],
      event: !x.event || !y.event ? x.event ?? y.event : /\d/.test(x.event) && !/\d/.test(y.event) ? y.event : x.event,
      betType: text(x.betType, y.betType), bookmaker, stake: number('stake'), odds: number('odds'),
      ticketId: x.ticketId && y.ticketId && normalizeTicketId(x.ticketId) !== normalizeTicketId(y.ticketId) ? null : x.ticketId ?? y.ticketId,
      status: x.status !== 'pending' ? x.status : y.status, checked: x.checked || y.checked, sport: x.sport ?? y.sport,
      isBoostedBet: x.isBoostedBet || y.isBoostedBet, isFreebet: x.isFreebet || y.isFreebet, hasPa: x.hasPa || y.hasPa, multiple: x.multiple || y.multiple,
    };
  };
  // Outras apostas do print: só confere uma com a outra quando as duas leituras acharam a mesma quantidade.
  const others = a.others.length === b.others.length ? a.others.map((x, i) => both(x, b.others[i])) : a.others.length > b.others.length ? a.others : b.others;
  return reading(a.bets.map((x, i) => both(x, b.bets[i])), others);
}

/** Dois bilhetes lado a lado: onde cortar a imagem para ler cada coluna sozinha (as linhas de um atrapalham as do outro). */
export function columnCut(words: SlipWord[], width: number): number | null {
  const sorted = [...words].filter(w => w.conf >= 30).sort((a, b) => a.x0 - b.x0);
  const cuts: { at: number; gap: number }[] = [];
  let end = sorted[0]?.x1 ?? 0;
  for (const w of sorted) {
    const at = (w.x0 + end) / 2;
    if (w.x0 - end > width * 0.015 && at > width * 0.3 && at < width * 0.7) cuts.push({ at, gap: w.x0 - end });
    end = Math.max(end, w.x1);
  }
  const full = (side: SlipWord[]) => side.some(w => MONEY.test(w.text)) && side.some(w => /^\d{1,3}[.,]\d{2,3}$/.test(w.text)) && side.some(w => STAKE.test(label(w.text)));
  const cut = cuts.sort((a, b) => b.gap - a.gap).find(c => full(sorted.filter(w => w.x1 <= c.at)) && full(sorted.filter(w => w.x0 >= c.at)));
  return cut ? Math.round(cut.at) : null;
}
