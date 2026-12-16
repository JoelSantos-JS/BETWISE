import type { Bet, SubBet } from '@/lib/types';

/** ID do bilhete como a casa mostra ("ID: 9F2K-118 004"): só letras e números, em maiúsculas. */
export function normalizeTicketId(raw: string | null | undefined): string | null {
  const id = String(raw ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
    .replace(/^(ID|COD(IGO)?|BILHETE|TICKET|APOSTA|BET|REF)\b[\s:#.-]*/, '').replace(/[^A-Z0-9]/g, '');
  // Curto demais vira coincidência; só letras costuma ser palavra lida errado.
  return id.length >= 5 && id.length <= 40 && /\d/.test(id) ? id : null;
}

const houseKey = (name: string | null | undefined) =>
  String(name ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

type TicketBet = Pick<Bet, 'type' | 'bookmaker' | 'ticketId'> & { subBets?: Pick<SubBet, 'bookmaker' | 'ticketId'>[] | null };

/** Chaves "casa:ID" de cada bilhete da aposta (uma por perna numa surebet), sem repetir. */
export function ticketKeysOf(bet: TicketBet): string[] {
  const pairs = bet.type === 'single'
    ? [[bet.bookmaker, bet.ticketId] as const]
    : (bet.subBets ?? []).map(l => [l.bookmaker, l.ticketId] as const);
  const keys = pairs.flatMap(([house, raw]) => {
    const id = normalizeTicketId(raw);
    return id ? [`${houseKey(house)}:${id}`] : [];
  });
  return [...new Set(keys)];
}

/** A IA às vezes lê a mesma perna duas vezes: o mesmo ID de bilhete na mesma casa fica uma vez só. */
export function dropRepeatedLegs<T extends { bookmaker?: string | null; ticketId?: string | null }>(legs: T[]): T[] {
  const seen = new Set<string>();
  return legs.filter(l => {
    const id = normalizeTicketId(l.ticketId);
    if (!id) return true;
    const key = `${houseKey(l.bookmaker)}:${id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
