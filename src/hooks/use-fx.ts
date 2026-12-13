'use client';
import { useEffect, useState } from 'react';
import type { FxRates } from '@/lib/fx';

let cache: { at: number; rates: FxRates } | null = null;

/** Busca a cotação só quando `enabled` (moeda estrangeira escolhida). */
export function useFxRates(enabled: boolean) {
  const [rates, setRates] = useState<FxRates | null>(cache?.rates ?? null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    if (cache && Date.now() - cache.at < 10 * 60_000) { setRates(cache.rates); return; }
    let alive = true;
    setLoading(true); setError(false);
    fetch('/api/cotacao').then(r => r.ok ? r.json() : Promise.reject(new Error(String(r.status))))
      .then((j: FxRates) => { if (!alive) return; cache = { at: Date.now(), rates: j }; setRates(j); })
      .catch(() => { if (alive) setError(true); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [enabled]);
  return { rates, error, loading };
}

/** Cotação sob demanda (mesmo cache do hook). */
export async function getFxRates(): Promise<FxRates | null> {
  if (cache && Date.now() - cache.at < 10 * 60_000) return cache.rates;
  try {
    const r = await fetch('/api/cotacao');
    if (!r.ok) return null;
    const j = await r.json() as FxRates;
    cache = { at: Date.now(), rates: j };
    return j;
  } catch { return null; }
}
