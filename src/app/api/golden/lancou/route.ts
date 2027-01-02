import type { NextRequest } from 'next/server';
import { adminDb } from '@/lib/server/admin';
import { celularesLigados, lerOfertas, mandarGolden, senhaCerta, TTL_GOLDEN } from '@/lib/server/golden';
import { enviarPush } from '@/lib/server/push';

// Chamada pelo servidor de odds quando surge uma Golden, com a mesma senha que o site usa para ler as odds.
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function POST(req: NextRequest) {
  const senha = process.env.ODDS_API_TOKEN;
  if (!senha) return Response.json({ erro: 'nao_configurado' }, { status: 503 });
  if (!senhaCerta(req.headers.get('authorization'), senha)) return Response.json({ erro: 'nao_autorizado' }, { status: 401 });
  const db = adminDb();
  if (!db) return Response.json({ erro: 'nao_configurado' }, { status: 503 });
  const bruto = await req.text();
  if (bruto.length > 100_000) return Response.json({ erro: 'grande_demais' }, { status: 413 });
  let corpo: unknown;
  try { corpo = JSON.parse(bruto); } catch { return Response.json({ erro: 'pedido_invalido' }, { status: 400 }); }
  try {
    if ((corpo as { teste?: unknown } | null)?.teste === true) return Response.json({ celulares: (await celularesLigados(db)).length });
    return Response.json(await mandarGolden(db, lerOfertas(corpo), (s, p) => enviarPush(db, s, p, TTL_GOLDEN)));
  } catch {
    return Response.json({ erro: 'fora_do_ar' }, { status: 502 });
  }
}
