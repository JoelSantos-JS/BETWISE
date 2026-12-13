// Cotação do dólar e do euro em reais, de fontes gratuitas e sem chave.
// Primeiro a AwesomeAPI (mercado brasileiro); se falhar, o Frankfurter (BCE).

export type Currency = 'BRL' | 'USD' | 'EUR';
export type FxRates = { USD: number; EUR: number; at: string; source: string };

export const CURRENCIES: { code: Currency; symbol: string; label: string }[] = [
  { code: 'BRL', symbol: 'R$', label: 'Real' },
  { code: 'USD', symbol: 'US$', label: 'Dólar' },
  { code: 'EUR', symbol: '€', label: 'Euro' },
];

export const currencySymbol = (c?: Currency | null) => CURRENCIES.find(x => x.code === c)?.symbol ?? 'R$';

const ok = (n: unknown) => {
  const v = typeof n === 'string' ? Number(n) : n;
  return typeof v === 'number' && Number.isFinite(v) && v > 0.5 && v < 100 ? v : null;
};

export function parseAwesome(json: unknown): FxRates | null {
  const j = json as Record<string, { bid?: string; create_date?: string } | undefined> | null;
  const usd = ok(j?.USDBRL?.bid), eur = ok(j?.EURBRL?.bid);
  if (!usd || !eur) return null;
  return { USD: usd, EUR: eur, at: j?.USDBRL?.create_date ?? new Date().toISOString(), source: 'AwesomeAPI' };
}

export function parseFrankfurter(usdJson: unknown, eurJson: unknown): FxRates | null {
  const u = usdJson as { rates?: { BRL?: number }; date?: string } | null;
  const e = eurJson as { rates?: { BRL?: number } } | null;
  const usd = ok(u?.rates?.BRL), eur = ok(e?.rates?.BRL);
  if (!usd || !eur) return null;
  return { USD: usd, EUR: eur, at: u?.date ?? new Date().toISOString(), source: 'Frankfurter (BCE)' };
}

type Fetcher = (url: string) => Promise<unknown>;

const getJson: Fetcher = async (url) => {
  const r = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(6000), next: { revalidate: 600 } } as RequestInit);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
};

export async function fetchRates(get: Fetcher = getJson): Promise<FxRates | null> {
  try {
    const a = parseAwesome(await get('https://economia.awesomeapi.com.br/json/last/USD-BRL,EUR-BRL'));
    if (a) return a;
  } catch { /* tenta a outra fonte */ }
  try {
    const [u, e] = await Promise.all([
      get('https://api.frankfurter.app/latest?from=USD&to=BRL'),
      get('https://api.frankfurter.app/latest?from=EUR&to=BRL'),
    ]);
    return parseFrankfurter(u, e);
  } catch { return null; }
}

/** Valor em reais, com 2 casas. */
export const toBrl = (amount: number, rate: number) => Math.round(amount * rate * 100) / 100;
