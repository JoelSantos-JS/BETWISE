/** Casas conhecidas que podem não estar no cadastro: o nome não vira parte do mercado, e o print avisa qual é. */
export const KNOWN_HOUSES = ['Betano', 'bet365', 'Superbet', 'Sportingbet', 'KTO', 'Novibet', 'Betfair', 'Pixbet', 'EstrelaBet', 'Betnacional', 'Vaidebet',
  'Esportes da Sorte', 'Betsson', 'Parimatch', '1xBet', 'Pinnacle', 'Br4bet', 'BetMGM', 'Rivalo', 'Galera Bet', 'Betway', 'Bet7k', 'Multibet', 'Betesporte', 'Bolsa de Aposta'];

/** Acha no cadastro a casa escrita no print ou devolvida pela IA: nome igual, mesmo nome sem o endereço, ou a única que começa por ele ("Betano" e "Betano Joel"). */
export function matchHouse<T extends { name: string }>(houses: T[], name: string | null | undefined): T | undefined {
  const flat = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const k = flat(name ?? ''), brand = brandKey(name ?? '');
  if (!k) return undefined;
  for (const test of [
    (h: T) => flat(h.name) === k,
    (h: T) => brandKey(h.name) === brand,
    (h: T) => brand.length >= 3 && h.name.trim().split(/[\s(-]+/).some((_, i, all) => i > 0 && flat(all.slice(0, i).join('')) === brand),
  ]) {
    const hits = houses.filter(test);
    if (hits.length) return hits.length === 1 ? hits[0] : undefined;
  }
  return undefined;
}

/** Nome da casa sem o endereço: "Betano.bet.br", "www.betano.com" e "Betano Brasil" são a mesma "betano". */
export function brandKey(name: string): string {
  const t = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  return t.replace(/^(?:https?:\/\/)?(?:www\.)?/, '').replace(/(?:\.(?:bet|com|net|io|app))?(?:\.br)?$/, '').replace(/\s+(?:brasil|brazil|br)$/, '').replace(/[^a-z0-9]/g, '');
}
