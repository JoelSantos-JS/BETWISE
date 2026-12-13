import { NextRequest } from 'next/server';
import { adminDb, callerUid } from '@/lib/server/admin';
import { pushToUser, vapidKeys } from '@/lib/server/push';

// GET: chave pública para o navegador se inscrever. POST: manda um aviso de teste para os aparelhos de quem chamou.
export async function GET() {
  const db = adminDb();
  if (!db) return Response.json({ error: 'Os avisos no celular ainda não foram configurados no servidor.' }, { status: 503 });
  try { return Response.json({ publicKey: (await vapidKeys(db)).publicKey }); }
  catch { return Response.json({ error: 'Não consegui preparar os avisos agora.' }, { status: 502 }); }
}

export async function POST(req: NextRequest) {
  const db = adminDb();
  if (!db) return Response.json({ error: 'Os avisos no celular ainda não foram configurados no servidor.' }, { status: 503 });
  const uid = await callerUid(req);
  if (!uid) return Response.json({ error: 'Entre de novo para testar.' }, { status: 401 });
  const sent = await pushToUser(db, uid, { title: 'BetWise · avisos ligados', body: 'Quando um jogo das suas pendentes acabar, o resultado chega aqui.', url: '/dashboard/operacao', tag: 'teste' });
  return Response.json({ sent });
}
