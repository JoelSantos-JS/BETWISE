// Números falados viram algarismos: "odd um e oitenta e cinco" -> "odd 1,85", "mais de dois e meio" -> "mais de 2,5",
// "cento e cinquenta reais" -> "150 reais". Só troca onde o contexto diz que é número da aposta: nome de time fica como está.

/** Sem acento e em minúsculas, com o MESMO tamanho do texto (as posições continuam valendo). */
export const fold = (s: string) => s.replace(/[\u00c0-\u024f]/g, c => c.normalize('NFD')[0]).toLowerCase();

const UNITS: Record<string, number> = {
  zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12,
  treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19,
};
const TENS: Record<string, number> = { vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90 };
const HUNDREDS: Record<string, number> = {
  cem: 100, cento: 100, duzentos: 200, trezentos: 300, quatrocentos: 400, quinhentos: 500, seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900,
};

type Token = { raw: string; w: string; tail: string };
type Num = { value: number; used: number };

/** Número inteiro a partir da palavra i ("mil e quinhentos", "cento e vinte e cinco", "150"). */
function whole(t: Token[], i: number): Num | null {
  if (/^\d+$/.test(t[i]?.w ?? '')) return { value: Number(t[i].w), used: 1 };
  let total = 0, room = Infinity, at = i, seen = false;
  for (;;) {
    // Vírgula depois da palavra fecha o número.
    if (seen && t[at - 1].tail) break;
    const step = seen && t[at]?.w === 'e' ? 1 : 0;
    const w = t[at + step]?.w ?? '';
    if (w === 'mil' && total < 1000 && !step) { total = (total || 1) * 1000; room = 1000; at += 1; seen = true; continue; }
    const v = HUNDREDS[w] ?? TENS[w] ?? UNITS[w];
    if (v === undefined || v >= room || (v === 0 && seen)) break;
    total += v;
    room = v >= 100 ? 100 : v >= 20 ? 10 : 0;
    at += step + 1;
    seen = true;
  }
  return seen ? { value: total, used: at - i } : null;
}

const HALF = /^mei[oa]$/;
const POINT = /^(?:ponto|virgula)$/;
const MONEY_WORD = /^(?:reais|real|contos?|pilas?|mangos?)$/;
const comma = (n: number, dec: string) => `${n},${dec}`;

/** Odd falada: "um oitenta e cinco", "1 e 85", "dois ponto dez", "um e meio". "?" quando não dá para saber (dois e cinco = 2,05 ou 2,5). */
function spokenOdd(t: Token[], i: number): { text: string; used: number } | null {
  const int = whole(t, i);
  if (!int) return null;
  const end = i + int.used;
  if (t[end - 1].tail) return { text: String(int.value), used: int.used };
  const link = t[end]?.w ?? '', linked = link === 'e' || POINT.test(link);
  const from = end + (linked ? 1 : 0);
  if (linked && HALF.test(t[from]?.w ?? '')) return { text: comma(int.value, '5'), used: from + 1 - i };
  const zero = t[from]?.w === 'zero' && whole(t, from + 1);
  if (zero && zero.value < 10) return { text: comma(int.value, `0${zero.value}`), used: from + 1 + zero.used - i };
  const dec = whole(t, from), next = dec ? t[from + dec.used]?.w ?? '' : '';
  // "odd 2 50 reais": o 50 é o valor.
  if (!dec || dec.value > 99 || MONEY_WORD.test(next) || int.value > 99) return { text: String(int.value), used: int.used };
  const used = from + dec.used - i;
  if (dec.value >= 10 && (linked || int.value < 10)) return { text: comma(int.value, String(dec.value)), used };
  if (POINT.test(link)) return { text: comma(int.value, String(dec.value)), used };
  if (link === 'e') return { text: '?', used };
  return { text: String(int.value), used: int.used };
}

/** Linha falada: "dois e meio", "dois vírgula setenta e cinco", "meio". */
function spokenLine(t: Token[], i: number): { text: string; used: number } | null {
  if (HALF.test(t[i]?.w ?? '')) return { text: '0,5', used: 1 };
  const int = whole(t, i);
  if (!int) return null;
  const end = i + int.used, link = t[end]?.w ?? '';
  if (t[end - 1].tail) return { text: String(int.value), used: int.used };
  if (link === 'e' && HALF.test(t[end + 1]?.w ?? '')) return { text: comma(int.value, '5'), used: int.used + 2 };
  if (POINT.test(link)) {
    if (HALF.test(t[end + 1]?.w ?? '')) return { text: comma(int.value, '5'), used: int.used + 2 };
    const dec = whole(t, end + 1);
    if (dec && dec.value < 100) return { text: comma(int.value, String(dec.value)), used: int.used + 1 + dec.used };
  }
  // "um gol e meio" = 1,5 gol
  if (/^(?:gols?|escanteios?|cantos?|cartao|cartoes|chutes?|pontos?|sets?|games?)$/.test(link) && t[end + 1]?.w === 'e' && HALF.test(t[end + 2]?.w ?? ''))
    return { text: `${comma(int.value, '5')} ${t[end].raw}`, used: int.used + 3 };
  return { text: String(int.value), used: int.used };
}

export const ODD_WORD = /^(?:odds?|ode|odi|odio|old|cotacao|cota|coeficiente|arroba|pagando)$/;
const LINE_HEAD = /^(?:over|under|handicap|positivo|negativo)$/;

export function spokenNumbers(text: string): string {
  return text.split('\n').map(line => {
    const t: Token[] = line.split(/\s+/).filter(Boolean).map(raw => {
      const m = /^(.*?)([,;:.!?]*)$/.exec(raw)!;
      return { raw: m[1], w: fold(m[1]), tail: m[2] };
    });
    const out: string[] = [];
    const put = (text: string, used: number, i: number) => { out.push(text + t[i + used - 1].tail); return i + used; };
    for (let i = 0; i < t.length;) {
      const prev = t[i - 1]?.w ?? '', before = t[i - 2]?.w ?? '';
      const afterOdd = ODD_WORD.test(prev) || (/^(?:de|a|em|e|total|final)$/.test(prev) && ODD_WORD.test(before));
      const afterLine = LINE_HEAD.test(prev) || (prev === 'de' && /^(?:mais|menos|acima|abaixo)$/.test(before)) || (/^(?:mais|menos|acima|abaixo)$/.test(prev) && !t[i - 1].tail);
      const read = afterOdd ? spokenOdd(t, i) : afterLine ? spokenLine(t, i) : null;
      if (read) { i = put(read.text, read.used, i); continue; }
      const n = whole(t, i);
      if (n) {
        const last = t[i + n.used - 1], next = t[i + n.used]?.w ?? '';
        if (!last.tail && MONEY_WORD.test(next)) { i = put(String(n.value), n.used, i); continue; }
        // "2 e meio", "1 ponto 85" fora de contexto, já com o algarismo: também é número quebrado.
        if (/^\d+$/.test(t[i].w) && !last.tail) {
          const link = next, after = t[i + 2]?.w ?? '';
          if (link === 'e' && HALF.test(after)) { i = put(comma(n.value, '5'), 3, i); continue; }
          if (POINT.test(link) && /^\d{1,2}$/.test(after)) { i = put(comma(n.value, after), 3, i); continue; }
        }
      }
      i = put(t[i].raw, 1, i);
    }
    return out.join(' ');
  }).join('\n').replace(/(\d+) (reais|real) e (\d{1,2}) centavos?/gi, (_, a, b, c) => `${a},${String(c).padStart(2, '0')} ${b}`);
}

/**
 * Junta os trechos que o navegador devolve enquanto a pessoa fala. O Chrome do Android às vezes repete a frase
 * inteira a cada trecho ("flamengo", "flamengo vence", "flamengo vence odd"): fica só a versão mais completa.
 */
export function joinSpeech(parts: string[]): string {
  const out: string[] = [];
  for (const raw of parts) {
    const part = raw.replace(/\s+/g, ' ').trim();
    if (!part) continue;
    const last = out[out.length - 1];
    if (last && fold(part).startsWith(fold(last)) && /^(?:\s|$)/.test(part.slice(last.length))) out[out.length - 1] = part;
    else out.push(part);
  }
  return out.join(' ');
}
