import { fetchRates } from '@/lib/fx';

// Cotação atual de US$ e € em R$, guardada por 10 minutos.
export const revalidate = 600;

export async function GET() {
  const rates = await fetchRates();
  if (!rates) return Response.json({ error: 'Não consegui buscar a cotação agora.' }, { status: 503 });
  return Response.json(rates, { headers: { 'cache-control': 's-maxage=600, stale-while-revalidate=3600' } });
}
