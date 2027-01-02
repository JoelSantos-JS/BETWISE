import type { NextRequest } from 'next/server';
import { adminDb, callerUid } from '@/lib/server/admin';
import { cadastrarCelular, colecoes, lerCelular, ligarGolden, situacao, tirarCelular, TTL_GOLDEN } from '@/lib/server/golden';
import { enviarPush, type Inscricao } from '@/lib/server/push';

// Cada pessoa só vê e muda os próprios celulares.
export const dynamic = 'force-dynamic';
const falha = (erro: string, status: number) => Response.json({ erro }, { status, headers: { 'Cache-Control': 'no-store' } });

async function responder(req: NextRequest, mudar: boolean) {
  const db = adminDb();
  if (!db) return falha('Os avisos no celular ainda não foram configurados no servidor.', 503);
  const uid = await callerUid(req);
  if (!uid) return falha('Entre de novo para mudar o aviso.', 401);
  try {
    let enviados: number | undefined;
    if (mudar) {
      const corpo = (await req.json().catch(() => null)) as Record<string, unknown> | null;
      if (corpo?.acao === 'cadastrar') {
        const celular = lerCelular(corpo.celular);
        if (!celular) return falha('Este aparelho não pode receber o aviso.', 400);
        await cadastrarCelular(db, uid, celular);
      } else if (corpo?.acao === 'tirar' && typeof corpo.id === 'string') await tirarCelular(db, uid, corpo.id);
      else if (corpo?.acao === 'ligar' || corpo?.acao === 'desligar') await ligarGolden(db, uid, corpo.acao === 'ligar');
      else if (corpo?.acao === 'testar') {
        const d = (await db.collection(colecoes().avisos).doc(uid).get()).data() as { celulares?: Record<string, Inscricao> } | undefined;
        const r = await Promise.all(Object.entries(d?.celulares ?? {}).map(async ([id, s]) => {
          const x = await enviarPush(db, s, { title: 'TESTE · Golden 1,75 · BetWise', body: 'É assim que a Golden de 1,50 a 2,00 chega. Esta não existe.', tag: 'golden-teste', url: '/dashboard/odds' }, TTL_GOLDEN);
          if (x === 'sumiu') await tirarCelular(db, uid, id);
          return x;
        }));
        enviados = r.filter((x) => x === 'ok').length;
      } else return falha('Pedido inválido.', 400);
    }
    return Response.json({ ...(await situacao(db, uid)), enviados }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return falha('Não consegui falar com o servidor agora.', 502);
  }
}

export const GET = (req: NextRequest) => responder(req, false);
export const POST = (req: NextRequest) => responder(req, true);
