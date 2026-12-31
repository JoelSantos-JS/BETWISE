// Fila de apostas lidas (voz, texto ou prints) antes de salvar: junta os três jeitos de ler num formato só,
// diz o que falta em cada uma, acha o jogo quando só um time foi dito e monta o registro do mesmo jeito que o formulário.
import type { ExtractBetFromImageOutput } from '@/ai/flows/extract-bet-from-image';
import { settleBetProfit } from '../bet-settlement';
import { needsLayConfirmation } from '../recorded-lay';
import { FIRST_CHECK_AFTER } from '../results/auto-check';
import { matchFixture, teamScore, type Fixture } from '../results/fixtures';
import { splitEvent } from '../results/market';
import { calculateSurebet } from '../surebet-calculator';
import type { Bet, Bookmaker } from '../types';
import { bareWin, type ReadEntry, type ReadLeg } from './entry-text';
import { fold } from './entry-numbers';
import { matchHouse } from './known-houses';
import { bareLine } from './market-text';
import { sameEvent, type SlipBet, type SlipReading } from './slip-text';
import { dropRepeatedLegs, ticketKeysOf } from './ticket';

export type DraftLeg = {
  id: string; /** Id da casa no cadastro; vazio = falta escolher. */ house: string; betType: string; odds: string; stake: string;
  isFreebet: boolean; hasPa: boolean; cashbackValue: number | null; cashbackMode: 'percent' | 'fixed' | null; ticketId: string; /** Lidos com dúvida no print; some quando a pessoa mexe no campo. */ doubts?: string[];
};
export type EntryDraft = {
  id: string; type: Bet['type']; sport: string; event: string; team: string | null; kickoff: string; day: string | null;
  status: 'pending' | 'won' | 'lost' | 'void'; isBoostedBet: boolean; earnedFreebetValue: number | null;
  legs: DraftLeg[]; notes: string[]; doubts?: string[]; from: 'fala' | 'texto' | 'print'; said: string;
};

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const SPORTS = ['Futebol', 'Basquete', 'Tênis', 'Vôlei', 'Futebol Americano', 'Hóquei', 'Beisebol', 'MMA', 'E-Sports', 'Outro'];

/** "1.234,56", "1,85" ou "1.85" digitados no campo. */
export function numberOf(raw: string): number | null {
  const s = raw.trim().replace(/^R\$\s*/i, '');
  const plain = /^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s.replace(',', '.');
  return /^\d+(?:\.\d+)?$/.test(plain) ? Number(plain) : null;
}
const shown = (n: number | null | undefined, places = 2) => n === null || n === undefined || !Number.isFinite(n) ? '' : (Number.isInteger(n) && places === 0 ? String(n) : n.toFixed(Math.max(places, Math.min(3, (String(n).split('.')[1] ?? '').length))).replace('.', ','));

export function emptyLeg(): DraftLeg {
  return { id: uid(), house: '', betType: '', odds: '', stake: '', isFreebet: false, hasPa: false, cashbackValue: null, cashbackMode: null, ticketId: '' };
}
const legOf = (l: ReadLeg, houses: Bookmaker[]): DraftLeg => ({
  id: uid(), house: matchHouse(houses, l.bookmaker)?.id || (houses.length === 1 && !l.unknownHouse && !l.bookmaker ? houses[0].id : ''), betType: l.betType ?? '',
  odds: l.odds && l.odds > 1 ? shown(l.odds) : '', stake: l.stake ? shown(l.stake) : '', isFreebet: l.isFreebet, hasPa: l.hasPa,
  cashbackValue: l.cashbackValue, cashbackMode: l.cashbackMode, ticketId: l.ticketId ?? '', ...(l.doubts?.length ? { doubts: l.doubts } : {}),
});

/** A casa do print existe, mas não está no cadastro: diz qual é, para a pessoa cadastrar ou escolher outra. */
const strange = (e: ReadEntry, houses: Bookmaker[], from: EntryDraft['from']) => from !== 'print' ? [] : [...new Set(e.legs.flatMap(l => {
  const name = l.unknownHouse ?? (l.bookmaker && !matchHouse(houses, l.bookmaker) ? l.bookmaker : null);
  return name ? [`No print a casa é ${name}, que não está no seu cadastro.`] : [];
}))];

export function toDraft(e: ReadEntry, houses: Bookmaker[], from: EntryDraft['from'], now = new Date()): EntryDraft {
  // No print, a hora mais à vista costuma ser a do bilhete, não a do jogo: horário de jogo que já acabou não entra sozinho.
  const past = from === 'print' && e.status === 'pending' && !!e.kickoff && Date.parse(e.kickoff + ':00-03:00') + FIRST_CHECK_AFTER < now.getTime();
  const legs = e.legs.map(l => legOf(l, houses));
  // Cash out precisa do valor recebido e surebet fechada precisa da perna que pagou: entram pendentes, para finalizar depois.
  const settled = e.status === 'cashed_out' || (legs.length > 1 && e.status !== 'pending');
  return {
    id: uid(), type: e.type, sport: SPORTS.includes(e.sport ?? '') ? e.sport! : 'Futebol', event: e.event ?? '', team: e.team, kickoff: past ? '' : e.kickoff ?? '', day: e.day,
    status: settled || e.status === 'cashed_out' ? 'pending' : e.status as EntryDraft['status'], isBoostedBet: e.isBoostedBet && legs.length === 1, earnedFreebetValue: e.earnedFreebetValue,
    legs, from, said: e.said, ...(e.doubts?.length ? { doubts: e.doubts } : {}), notes: [...e.notes, ...strange(e, houses, from), ...(past ? ['O horário lido no print já passou. Informe o horário do jogo.'] : []), ...(settled ? ['O bilhete já aparece encerrado. Entra como pendente; finalize em Minhas apostas.'] : [])],
  };
}

const slipLeg = (b: SlipBet): ReadLeg => ({ bookmaker: b.bookmaker, betType: b.betType, odds: b.odds, stake: b.stake, isFreebet: b.isFreebet, hasPa: b.hasPa, cashbackValue: null, cashbackMode: null, ticketId: b.ticketId,
  doubts: b.doubts.filter(d => d !== 'jogo'), unknownHouse: b.unknownHouse });
const slipEmpty = (b: SlipBet) => !b.event && !b.betType && b.stake === null && b.odds === null;

/** O que o leitor do aparelho achou no print: a aposta (ou as pernas da surebet) e as outras do mesmo print. */
export function fromSlip(r: SlipReading): ReadEntry[] {
  const entry = (bets: SlipBet[], type: Bet['type']): ReadEntry => ({
    type, sport: bets.find(b => b.sport)?.sport ?? null, event: bets.find(b => b.event)?.event ?? null, team: null, kickoff: null, day: null,
    status: bets.length === 1 ? bets[0].status : 'pending', isBoostedBet: bets[0].isBoostedBet, earnedFreebetValue: null, legs: bets.map(slipLeg), said: '',
    doubts: bets.find(b => b.event)?.doubts.includes('jogo') ? ['jogo'] : [],
    notes: bets.length === 1 && bets[0].isFreebet ? ['Freebet em aposta simples: o app conta o valor como dinheiro seu.'] : [],
  });
  return [...(r.bets.every(slipEmpty) ? [] : [entry(r.bets, r.type)]), ...r.others.filter(b => !slipEmpty(b)).map(b => entry([b], 'single'))];
}

/** O modelo às vezes devolve a palavra "null" como texto. */
const word = (v: unknown) => { const s = typeof v === 'string' ? v.trim() : ''; return !s || /^(?:null|undefined|n\/a|--?)$/i.test(s) ? null : s; };
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;

export type AiBet = Partial<Omit<ExtractBetFromImageOutput, 'subBets'>> & { subBets?: Partial<ExtractBetFromImageOutput['subBets'][number]>[]; kickoff?: string | null };
export function fromAi(list: AiBet[]): ReadEntry[] {
  return list.flatMap((b): ReadEntry[] => {
    const subs = b.type && b.type !== 'single' ? dropRepeatedLegs((b.subBets ?? []) as { bookmaker?: string | null; ticketId?: string | null }[]) as NonNullable<AiBet['subBets']> : [];
    const leg = (l: NonNullable<AiBet['subBets']>[number]): ReadLeg => ({ bookmaker: word(l.bookmaker), betType: word(l.betType), odds: num(l.odds), stake: num(l.stake), isFreebet: l.isFreebet === true, hasPa: l.hasPa === true,
      cashbackValue: num(l.cashbackValue), cashbackMode: l.cashbackMode ?? null, ticketId: word(l.ticketId) });
    const legs = subs.length > 1 ? subs.map(leg) : [leg({ ...(subs[0] ?? {}), ...Object.fromEntries(Object.entries({ bookmaker: b.bookmaker, betType: b.betType, odds: b.odds, stake: b.stake, ticketId: b.ticketId }).filter(([, v]) => v !== null && v !== undefined)) })];
    const event = word(b.event), kickoff = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.exec(b.kickoff ?? '')?.[0] ?? null;
    if (!event && !legs.some(l => l.betType || l.odds || l.stake)) return [];
    const teams = event ? splitEvent(event) : null;
    return [{
      type: legs.length > 2 ? 'pa_surebet' : legs.length === 2 ? (b.type === 'pa_surebet' ? 'pa_surebet' : 'surebet') : 'single', sport: word(b.sport),
      event: teams ? event : null, team: teams ? null : event, kickoff, day: null, status: b.status ?? 'pending', isBoostedBet: b.isBoostedBet === true, earnedFreebetValue: num(b.earnedFreebetValue), legs, notes: [], said: '',
    }];
  });
}

// ---------- O que falta ----------

/** Mercado sem dizer de quê ("Mais de 2,5") ou de quem ("Vitória"): na conferência viraria outra aposta. */
export const vagueMarket = (m: string) => bareLine(m) ? 'line' as const : bareWin(m) ? 'side' as const : null;

export function missingOf(d: EntryDraft, houses: Bookmaker[]): string[] {
  const out: string[] = [], many = d.legs.length > 1;
  if (d.event.trim().length < 3) out.push('evento');
  d.legs.forEach((l, i) => {
    const of = many ? ` da perna ${i + 1}` : '', vague = vagueMarket(l.betType);
    if (l.betType.trim().length < (many ? 1 : 3)) out.push(`mercado${of}`);
    else if (vague) out.push(vague === 'line' ? `de que é o mercado${of} (gols, cartões…)` : `em quem é a aposta${of}`);
    if (!((numberOf(l.odds) ?? 0) > 1)) out.push(`odd${of}`);
    if (!((numberOf(l.stake) ?? 0) >= 0.01)) out.push(`valor${of}`);
    if (!houses.some(h => h.id === l.house)) out.push(`casa${of}`);
  });
  return out;
}
/** Campos preenchidos que o leitor não garantiu. */
export const doubtsOf = (d: EntryDraft): string[] => [...(d.doubts ?? []), ...d.legs.flatMap((l, i) => (l.doubts ?? []).map(x => d.legs.length > 1 ? `${x} da perna ${i + 1}` : x))];

/** Lay precisa da responsabilidade ou da stake confirmada: só no formulário completo. */
export const needsForm = (d: EntryDraft) => d.legs.some(l => needsLayConfirmation({ betType: l.betType }));

/** Mesma aposta duas vezes na fila (print repetido): devolve os ids das repetidas. */
export function repeatedIds(drafts: EntryDraft[], houses: Bookmaker[]): Set<string> {
  const seen = new Set<string>(), out = new Set<string>();
  const name = (id: string) => houses.find(h => h.id === id)?.name ?? '';
  for (const d of drafts) {
    const tickets = d.legs.flatMap(l => ticketKeysOf({ type: 'single', bookmaker: name(l.house), ticketId: l.ticketId }));
    // IDs diferentes são bilhetes diferentes, mesmo com o resto igual.
    const terms = d.legs.map(l => [fold(l.betType), numberOf(l.odds), numberOf(l.stake), l.house].join('|')).join('/');
    const keys = tickets.length ? tickets : d.event && d.legs.every(l => l.betType && l.odds && l.stake) ? [`${fold(d.event)}#${terms}`] : [];
    if (keys.some(k => seen.has(k))) out.add(d.id);
    keys.forEach(k => seen.add(k));
  }
  return out;
}

// ---------- Juntar pernas ----------

export const legsType = (legs: DraftLeg[], current: Bet['type'] = 'surebet'): Bet['type'] =>
  legs.length < 2 ? 'single' : legs.length > 2 || current === 'pa_surebet' || legs.some(l => l.hasPa) ? 'pa_surebet' : 'surebet';

/** Prints soltos do mesmo jogo, cada um numa casa: podem ser as pernas de uma surebet. Com o lucro garantido, quando dá para calcular. */
export function surebetGroups(drafts: EntryDraft[]): { ids: string[]; event: string; profit: number | null }[] {
  const left = drafts.filter(d => d.legs.length === 1 && d.status === 'pending' && d.event), out: { ids: string[]; event: string; profit: number | null }[] = [];
  while (left.length) {
    const first = left.shift()!, group = [first];
    for (let i = 0; i < left.length;) if (fold(left[i].event) === fold(first.event) || sameEvent(left[i].event, first.event)) group.push(...left.splice(i, 1)); else i++;
    if (group.length < 2 || group.length > 4) continue;
    // Surebet é em casas diferentes: duas apostas na mesma casa são só duas apostas do mesmo jogo.
    const at = group.map(d => d.legs[0].house).filter(Boolean);
    if (new Set(at).size !== at.length) continue;
    // Mesma escolha nas duas não cobre nada.
    if (new Set(group.map(d => fold(d.legs[0].betType))).size !== group.length) continue;
    const legs = group.map(d => ({ betType: d.legs[0].betType, odds: numberOf(d.legs[0].odds) ?? 0, stake: numberOf(d.legs[0].stake) ?? 0, isFreebet: d.legs[0].isFreebet }));
    out.push({ ids: group.map(d => d.id), event: first.event, profit: legs.every(l => l.odds > 1 && l.stake > 0) ? calculateSurebet(legs).guaranteedProfit : null });
  }
  return out;
}

export function joinDrafts(drafts: EntryDraft[], ids: string[]): EntryDraft[] {
  const picked = drafts.filter(d => ids.includes(d.id));
  if (picked.length < 2) return drafts;
  const legs = picked.flatMap(d => d.legs), first = picked[0];
  const joined: EntryDraft = { ...first, type: legsType(legs), legs, isBoostedBet: false, status: 'pending', kickoff: picked.find(d => d.kickoff)?.kickoff ?? '',
    earnedFreebetValue: picked.reduce((n, d) => n + (d.earnedFreebetValue ?? 0), 0) || null, notes: [...new Set(picked.flatMap(d => d.notes))].filter(n => !/^Freebet em aposta simples/.test(n)), said: picked.map(d => d.said).filter(Boolean).join(' / ') };
  return drafts.flatMap(d => d.id === first.id ? [joined] : ids.includes(d.id) ? [] : [d]);
}
export function splitDraft(d: EntryDraft): EntryDraft[] {
  return d.legs.length < 2 ? [d] : d.legs.map((l, i) => ({ ...d, id: uid(), type: 'single' as const, legs: [l], earnedFreebetValue: i ? null : d.earnedFreebetValue }));
}

// ---------- Achar o jogo ----------

const brTime = (iso: string) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso)).replace(' ', 'T');
export const wantsGame = (d: EntryDraft) => d.status === 'pending' && ['Futebol', 'Basquete'].includes(d.sport) && !d.kickoff && Boolean(splitEvent(d.event) || (!d.event && d.team));

const bare = (s: string) => fold(s).replace(/[^a-z0-9]/g, '');
/** Uma ou duas letras trocadas pelo leitor de imagem ("Penaro!l" e "Peñarol"). */
function nearName(a: string, b: string) {
  const [x, y] = [bare(a), bare(b)];
  if (Math.min(x.length, y.length) < 4) return false;
  let row = Array.from({ length: y.length + 1 }, (_, i) => i);
  for (let i = 0; i < x.length; i++) { const prev = row; row = [i + 1]; for (let j = 0; j < y.length; j++) row.push(Math.min(row[j] + 1, prev[j + 1] + 1, prev[j] + (x[i] !== y[j] ? 1 : 0))); }
  return row[y.length] <= (Math.max(x.length, y.length) >= 8 ? 2 : 1);
}
/** Nenhum jogo bateu pelo nome: aceita um só em que os dois times batem com letras trocadas. */
function misread(teams: readonly string[], open: Fixture[]) {
  const same = (t: string, names: string[]) => names.some(n => nearName(t, n)) || teamScore(t, names) >= 0.95;
  const hits = open.flatMap(f => same(teams[0], f.homeNames) && same(teams[1], f.awayNames) ? [{ fixture: f, swapped: false }] : same(teams[0], f.awayNames) && same(teams[1], f.homeNames) ? [{ fixture: f, swapped: true }] : []);
  return hits.length === 1 ? hits[0] : null;
}

/**
 * Completa com os jogos do dia: "Flamengo vence" vira "Flamengo x Palmeiras" com o horário.
 * Só com um time, exige um jogo só que bata bem; com dois candidatos parecidos, não mexe.
 */
export function withGame(d: EntryDraft, fixtures: Fixture[], now = new Date()): EntryDraft {
  const open = fixtures.filter(f => f.status === 'scheduled' || f.status === 'live');
  const at = (f: Fixture) => f.timeKnown === false ? '' : brTime(f.kickoff);
  const teams = splitEvent(d.event);
  if (teams) {
    const hit = matchFixture(d.event, open, now) ?? (d.from === 'print' ? misread(teams, open) : null);
    if (!hit) return d;
    if (d.from === 'print') {
      // O jogo existe: o nome lido errado ("Penaro!l") fica como está na ESPN e a dúvida acaba.
      const real = hit.swapped ? [hit.fixture.away, hit.fixture.home] : [hit.fixture.home, hit.fixture.away];
      const fixed = teams.map((t, i) => fold(t) !== fold(real[i]) && nearName(t, real[i]) ? real[i] : t), changed = fixed.filter((t, i) => t !== teams[i]);
      return { ...d, kickoff: at(hit.fixture), doubts: undefined, ...(changed.length ? { event: fixed.join(' x '), notes: [...d.notes, `Arrumei o nome pelo jogo da ESPN: ${changed.join(' e ')}.`] } : {}) };
    }
    const names = hit.swapped ? hit.fixture.homeNames : hit.fixture.awayNames, second = hit.swapped ? hit.fixture.home : hit.fixture.away;
    const doubt = d.notes.findIndex(n => n.startsWith('Confira o jogo:'));
    if (doubt >= 0) {
      // "Palmeiras Pedro": o time é a parte que bate inteira; o resto é o jogador.
      const words = teams[1].split(' ');
      for (let n = words.length; n > 0; n--) {
        if (teamScore(words.slice(0, n).join(' '), names) < 0.95 && !names.some(x => fold(x) === fold(words.slice(0, n).join(' ')))) continue;
        const player = words.slice(n).join(' ');
        return { ...d, kickoff: at(hit.fixture), event: `${teams[0]} x ${words.slice(0, n).join(' ')}`,
          notes: [...d.notes.filter((_, i) => i !== doubt), ...(player ? [`Entendi ${player} como o jogador e ${second} como o time.`] : [])],
          legs: player ? d.legs.map((l, i) => i ? l : { ...l, betType: `${player} ${l.betType.replace(/^\p{L}/u, c => c.toLowerCase())}` }) : d.legs };
      }
    }
    return { ...d, kickoff: at(hit.fixture) };
  }
  if (d.event || !d.team) return d;
  const scored = open.map(f => ({ f, score: Math.max(teamScore(d.team!, f.homeNames), teamScore(d.team!, f.awayNames)) })).filter(x => x.score >= 0.84).sort((a, b) => b.score - a.score);
  const best = scored.filter(x => x.score > (scored[0]?.score ?? 0) - 0.1);
  if (best.length !== 1) return d;
  const { f } = best[0];
  return { ...d, event: `${f.home} x ${f.away}`, kickoff: at(f), notes: [...d.notes, `Achei o jogo: ${f.home} x ${f.away}${f.competition ? ` (${f.competition})` : ''}.`] };
}

// ---------- Para o formulário ----------

/** A aposta lida no formato que o formulário completo recebe. */
export type ExtractedBet = Omit<ExtractBetFromImageOutput, 'type' | 'status' | 'market' | 'date' | 'accountName' | 'accountCpf' | 'subBets'> & {
  type: Bet['type']; status: EntryDraft['status']; subBets: (Omit<ExtractBetFromImageOutput['subBets'][number], 'market' | 'accountName' | 'accountCpf'> & { houseId: string })[]; houseId: string;
};
export function toForm(d: EntryDraft, houses: Bookmaker[]): ExtractedBet {
  const name = (id: string) => houses.find(h => h.id === id)?.name ?? null, leg = d.legs[0], one = d.legs.length === 1;
  return {
    type: d.type, sport: d.sport, event: d.event || (d.team ?? ''), betType: one ? leg.betType : null, bookmaker: one ? name(leg.house) : null, houseId: one ? leg.house : '', stake: one ? numberOf(leg.stake) : null,
    odds: one ? numberOf(leg.odds) : null, status: d.status, earnedFreebetValue: d.earnedFreebetValue, isBoostedBet: d.isBoostedBet, ticketId: one ? leg.ticketId : null,
    subBets: one ? [] : d.legs.map(l => ({ bookmaker: name(l.house), houseId: l.house, betType: l.betType, odds: numberOf(l.odds), stake: numberOf(l.stake), isFreebet: l.isFreebet, hasPa: l.hasPa,
      cashbackValue: l.cashbackValue, cashbackMode: l.cashbackMode, ticketId: l.ticketId })),
  };
}

// ---------- Salvar ----------

/** Monta o registro com os mesmos campos que o formulário grava. null se ainda falta algo. */
export function toBet(d: EntryDraft, houses: Bookmaker[], now = new Date()): Omit<Bet, 'id'> | null {
  if (missingOf(d, houses).length || needsForm(d)) return null;
  const house = (id: string) => houses.find(h => h.id === id)!;
  const kickoff = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(d.kickoff) ? d.kickoff.slice(0, 16) : null;
  const base = { sport: d.sport, event: d.event.trim(), date: now, status: d.status, accountName: '', accountCpf: '', notes: '', earnedFreebetValue: d.earnedFreebetValue || null,
    tipKickoff: kickoff, outcomeScenario: null, bankrollTracked: false, houseReturns: null };
  let bet: Omit<Bet, 'id'>;
  if (d.legs.length === 1) {
    const l = d.legs[0];
    bet = { ...base, type: 'single', betType: l.betType.trim(), stake: numberOf(l.stake)!, odds: numberOf(l.odds)!, bookmaker: house(l.house).name, bookmakerId: l.house,
      isBoostedBet: d.isBoostedBet, currency: null, stakeOriginal: null, fxRate: null, ticketId: l.ticketId.trim() || null };
  } else {
    const subBets = d.legs.map(l => ({ id: l.id, bookmaker: house(l.house).name, bookmakerId: l.house, betType: l.betType.trim(), odds: numberOf(l.odds)!, stake: numberOf(l.stake)!,
      isFreebet: l.isFreebet, hasPa: l.hasPa, cashbackValue: l.cashbackValue ?? 0, cashbackMode: l.cashbackMode ?? 'percent' as const, accountName: '', accountCpf: '', ticketId: l.ticketId.trim() || null }));
    const { totalStake, guaranteedProfit, profitPercentage } = calculateSurebet(subBets);
    bet = { ...base, status: 'pending', type: legsType(d.legs, d.type), subBets, totalStake, guaranteedProfit, profitPercentage, isBoostedBet: null, ticketId: null };
  }
  const keys = ticketKeysOf(bet);
  bet.ticketKeys = keys.length ? keys : null;
  bet.realizedProfit = settleBetProfit(bet, bet.status);
  if (bet.status === 'won' && bet.realizedProfit === null) return null;
  return bet;
}
