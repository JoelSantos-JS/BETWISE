// Leitura de print, texto e fala num lugar só, para a caixa de cima, a fila e o formulário.
// Primeiro lê o aparelho da pessoa, de graça. A IA (com a chave dela) só entra quando falta algo ou algo ficou em dúvida,
// e só completa: o que o aparelho leu com certeza não é trocado sem aviso.
import { fromAi, fromSlip, vagueMarket, type AiBet } from './entry-draft';
import { readEntries, type ReadEntry, type ReadLeg } from './entry-text';
import { fold } from './entry-numbers';
import { sameEvent } from './slip-text';

export type AiKey = { apiKey: string; model: string };
export type PrintReading = { entries: ReadEntry[]; ai: 'fora' | 'ajudou' | 'falhou'; /** Cota ou chave recusada: não adianta insistir nos próximos prints. */ stopAi: boolean };

/** O que falta ou ficou em dúvida numa leitura. Vazio = lida inteira. */
export function unsureOf(e: ReadEntry): string[] {
  const out: string[] = [], many = e.legs.length > 1;
  // Só um time ("Flamengo vence"): quem completa é a lista de jogos do dia, sem IA.
  if ((!e.event && !e.team) || e.doubts?.includes('jogo')) out.push('jogo');
  e.legs.forEach((l, i) => {
    const of = many ? ` da perna ${i + 1}` : '';
    if (!l.betType || vagueMarket(l.betType) || l.doubts?.includes('mercado')) out.push(`mercado${of}`);
    if (l.odds === null) out.push(`odd${of}`);
    if (l.stake === null) out.push(`valor${of}`);
    // Casa conhecida que não está no cadastro foi lida: a IA não tem o que completar.
    if ((!l.bookmaker && !l.unknownHouse) || l.doubts?.includes('casa')) out.push(`casa${of}`);
  });
  return out;
}

const money = (n: number) => n.toFixed(2).replace('.', ',');
const list = (words: string[]) => words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} e ${words[words.length - 1]}`;

type Told = { filled: Set<string>; clash: Set<string> };
function fillLeg(own: ReadLeg, ai: ReadLeg, told: Told): ReadLeg {
  const doubts = new Set(own.doubts ?? []), out: ReadLeg = { ...own };
  if (ai.betType && !vagueMarket(ai.betType) && (!own.betType || vagueMarket(own.betType) || doubts.has('mercado'))) {
    if (fold(own.betType ?? '') !== fold(ai.betType)) told.filled.add('mercado');
    out.betType = ai.betType; doubts.delete('mercado');
  }
  for (const [k, name] of [['odds', 'odd'], ['stake', 'valor']] as const) {
    if (ai[k] === null) continue;
    if (own[k] === null) { out[k] = ai[k]; told.filled.add(name); }
    else if (Math.abs(own[k]! - ai[k]!) >= 0.005) told.clash.add(`${name} ${money(ai[k]!)} em vez de ${money(own[k]!)}`);
  }
  if (ai.bookmaker && (!own.bookmaker || doubts.has('casa'))) {
    if (fold(own.bookmaker ?? '') !== fold(ai.bookmaker)) told.filled.add('casa');
    out.bookmaker = ai.bookmaker; out.unknownHouse = null; doubts.delete('casa');
  }
  return { ...out, ticketId: own.ticketId ?? ai.ticketId, isFreebet: own.isFreebet || ai.isFreebet, hasPa: own.hasPa || ai.hasPa,
    cashbackValue: own.cashbackValue ?? ai.cashbackValue, cashbackMode: own.cashbackMode ?? ai.cashbackMode, doubts: [...doubts] };
}

function fill(own: ReadEntry, ai: ReadEntry): ReadEntry {
  const told: Told = { filled: new Set(), clash: new Set() }, doubts = new Set(own.doubts ?? []);
  const out: ReadEntry = { ...own, sport: own.sport ?? ai.sport, kickoff: own.kickoff ?? ai.kickoff, status: own.status !== 'pending' ? own.status : ai.status,
    isBoostedBet: own.isBoostedBet || ai.isBoostedBet, earnedFreebetValue: own.earnedFreebetValue ?? ai.earnedFreebetValue };
  if (ai.event && (!own.event || doubts.has('jogo'))) {
    if (fold(own.event ?? '') !== fold(ai.event)) told.filled.add('jogo');
    out.event = ai.event; out.team = null; doubts.delete('jogo');
  } else if (ai.event && own.event && !sameEvent(own.event, ai.event)) told.clash.add(`jogo ${ai.event}`);
  else if (!own.event && ai.team) out.team = ai.team;
  if (ai.legs.length > own.legs.length) {
    // A IA viu mais pernas: cada perna que o aparelho já tinha fica com os valores dele.
    const mine = [...own.legs];
    out.type = ai.type;
    out.legs = ai.legs.map(l => { const at = mine.findIndex(m => (m.odds !== null && m.odds === l.odds) || (m.stake !== null && m.stake === l.stake)); return at < 0 ? l : fillLeg(mine.splice(at, 1)[0], l, told); });
    told.filled.add('as outras pernas');
  } else {
    const theirs = [...ai.legs];
    out.legs = own.legs.map((l, i) => {
      let at = theirs.findIndex(t => (l.odds !== null && l.odds === t.odds) || (l.stake !== null && own.legs.length > 1 && l.stake === t.stake));
      if (at < 0 && own.legs.length === ai.legs.length) at = Math.min(i, theirs.length - 1);
      return at < 0 ? l : fillLeg(l, theirs.splice(at, 1)[0], told);
    });
  }
  out.doubts = [...doubts];
  if (told.filled.size) out.notes = [...out.notes, `O Gemini completou: ${list([...told.filled])}.`];
  if (told.clash.size) out.notes = [...out.notes, `O Gemini leu ${list([...told.clash])}. Fiquei com a leitura do aparelho; confira.`];
  return out;
}

/** Junta as duas leituras do mesmo print. Só casa apostas que têm algo em comum; as que só a IA viu entram no fim. */
export function mergeReadings(own: ReadEntry[], ai: ReadEntry[]): ReadEntry[] {
  if (!own.length) return ai;
  const left = [...ai];
  const score = (a: ReadEntry, b: ReadEntry) => {
    const [x, y] = [a.legs, b.legs], has = (k: 'odds' | 'stake' | 'ticketId') => x.some(l => l[k] !== null && y.some(m => m[k] === l[k]));
    return (has('ticketId') ? 4 : 0) + (has('odds') ? 3 : 0) + (has('stake') ? 1 : 0) + (sameEvent(a.event, b.event) ? 2 : 0);
  };
  const out = own.map(e => {
    const best = left.map((b, at) => ({ at, s: score(e, b) })).sort((a, b) => b.s - a.s)[0];
    if (!best || (best.s < 2 && !(own.length === 1 && ai.length === 1))) return e;
    return fill(e, left.splice(best.at, 1)[0]);
  });
  return ai.length > own.length ? [...out, ...left] : out;
}

const toDataUrl = (file: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result as string);
  reader.onerror = () => reject(new Error('Falha ao abrir a imagem.'));
  reader.readAsDataURL(file);
});

export async function askGemini(key: AiKey, input: { text?: string; image?: string }, houses: string[], today: string): Promise<ReadEntry[]> {
  const res = await fetch('/api/genkit/extractEntriesFlow', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...input, ...key, bookmakers: houses, today }) });
  if (!res.ok) throw new Error(await res.text());
  return fromAi(((await res.json())?.bets ?? []) as AiBet[]);
}

const TOLD_DOUBT = /^Confira o jogo|só achei uma perna/;
/** Lê o que foi digitado ou falado. Igual ao print: a IA só é chamada se o aparelho não achou a aposta inteira. */
export async function readTyped(said: string, houses: string[], key: AiKey | null, today: string, onAi?: () => void): Promise<Omit<PrintReading, 'stopAi'>> {
  const own = readEntries(said, houses);
  if (!key || (own.length && !own.some(e => unsureOf(e).length || e.notes.some(n => TOLD_DOUBT.test(n))))) return { entries: own, ai: 'fora' };
  onAi?.();
  try {
    const ai = await askGemini(key, { text: said }, houses, today);
    return ai.length ? { entries: ai.map(e => ({ ...e, said: ai.length === 1 ? said : '' })), ai: 'ajudou' } : { entries: own, ai: 'fora' };
  } catch (e) { console.error('Gemini não leu o texto', e); return { entries: own, ai: 'falhou' }; }
}

/** Lê um print. `onAi` avisa quando a IA entra. Lança erro só se nem o leitor do aparelho abriu e não há IA que responda. */
export async function readPrint(file: Blob, houses: string[], key: AiKey | null, today: string, onAi?: () => void): Promise<PrintReading> {
  let own: ReadEntry[] = [], broken: unknown = null;
  try {
    const { readSlipImage } = await import('./slip-ocr');
    own = fromSlip(await readSlipImage(file, houses));
  } catch (e) { console.error('Leitura do print no aparelho falhou', e); broken = e; }
  if (key && (!own.length || own.some(e => unsureOf(e).length))) {
    onAi?.();
    try {
      const ai = await askGemini(key, { image: await toDataUrl(file) }, houses, today);
      return { entries: mergeReadings(own, ai), ai: ai.length ? 'ajudou' : 'fora', stopAi: false };
    } catch (e) {
      console.error('Gemini não leu o print', e);
      if (broken) throw broken;
      return { entries: own, ai: 'falhou', stopAi: /cota|quota|429|api.?key|chave|permission|401|403/i.test(e instanceof Error ? e.message : '') };
    }
  }
  if (broken) throw broken;
  return { entries: own, ai: 'fora', stopAi: false };
}
