import { NextRequest } from 'next/server';
import { adminDb } from '@/lib/server/admin';
import { checkAll } from '@/lib/server/check-all';
import { pendingDiag } from '@/lib/server/pending-diag';
import { dayDiag } from '@/lib/server/day-diag';
import { duplicateDiag } from '@/lib/server/duplicate-diag';

// Chamada pelo agendador (GitHub Actions) a cada poucos minutos, com Authorization: Bearer CRON_SECRET.
export const maxDuration = 60;
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return Response.json({ error: 'CRON_SECRET não configurado.' }, { status: 503 });
  if (req.headers.get('authorization') !== `Bearer ${secret}`) return Response.json({ error: 'Não autorizado.' }, { status: 401 });
  const db = adminDb();
  if (!db) return Response.json({ error: 'FIREBASE_SERVICE_ACCOUNT não configurado.' }, { status: 503 });
  if (req.nextUrl.searchParams.get('probe') === '1') {
    // Uma leitura só, com prazo curto: mostra o código do erro do Firestore (ex.: cota diária esgotada).
    const t0 = Date.now();
    const result = await Promise.race([
      db.collection('users').limit(1).get().then(s => ({ ok: true, docs: s.size })),
      new Promise(r => setTimeout(() => r({ ok: false, error: 'demorou mais de 20 s' }), 20_000)),
    ]).catch((e: { code?: unknown; message?: unknown }) => ({ ok: false, code: e?.code ?? null, error: String(e?.message ?? e).slice(0, 200) }));
    return Response.json({ ...(result as object), ms: Date.now() - t0 });
  }
  if (req.nextUrl.searchParams.get('diag') === '1') return Response.json(await pendingDiag(db, new Date()));
  const repetidas = req.nextUrl.searchParams.get('repetidas');
  if (repetidas && /^\d{4}-\d\d-\d\d$/.test(repetidas)) return Response.json(await duplicateDiag(db, repetidas));
  const dia = req.nextUrl.searchParams.get('dia');
  if (dia && /^\d{4}-\d\d-\d\d$/.test(dia)) return Response.json(await dayDiag(db, dia, new Date(), req.nextUrl.searchParams.get('full') === '1'));
  const started = Date.now();
  const report = await checkAll(db, new Date(), started + 45_000);
  return Response.json({ ...report, ms: Date.now() - started });
}
