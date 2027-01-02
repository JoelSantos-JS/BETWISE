import type { NextRequest } from 'next/server';
import { responderExemplo } from '../../../../../odds-servidor/exemplo/fonte';

// Odds salvas, para experimentar as telas sem login, sem VPS e sem pedido às casas. Não existe na produção.
export const dynamic = 'force-dynamic';
const ROTAS = ['estado', 'superodds', 'surebets', 'sugestoes', 'jogos', 'jogo'];

export async function GET(req: NextRequest, { params }: { params: Promise<{ rota: string }> }) {
  const { rota } = await params;
  const cabecalho = { 'Cache-Control': 'no-store' };
  if (process.env.VERCEL_ENV === 'production' || !ROTAS.includes(rota)) {
    return Response.json({ erro: 'nao_encontrado' }, { status: 404, headers: cabecalho });
  }
  const r = responderExemplo(`/api/v1/${rota}`, req.nextUrl.searchParams);
  return Response.json(r.status === 404 ? { erro: 'nao_encontrado' } : r.corpo, { status: r.status, headers: cabecalho });
}
