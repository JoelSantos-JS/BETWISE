import { NextRequest } from 'next/server';
import { adminDb } from '@/lib/server/admin';
import { checkAll } from '@/lib/server/check-all';
import { pendingDiag } from '@/lib/server/pending-diag';

// Chamada pelo agendador (GitHub Actions) a cada poucos minutos, com Authorization: Bearer CRON_SECRET.
export const maxDuration = 60;
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return Response.json({ error: 'CRON_SECRET não configurado.' }, { status: 503 });
  if (req.headers.get('authorization') !== `Bearer ${secret}`) return Response.json({ error: 'Não autorizado.' }, { status: 401 });
  const db = adminDb();
  if (!db) return Response.json({ error: 'FIREBASE_SERVICE_ACCOUNT não configurado.' }, { status: 503 });
  if (req.nextUrl.searchParams.get('diag') === '1') return Response.json(await pendingDiag(db, new Date()));
  const started = Date.now();
  const report = await checkAll(db, new Date(), started + 45_000);
  return Response.json({ ...report, ms: Date.now() - started });
}
