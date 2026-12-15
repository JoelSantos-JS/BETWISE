// Diagnóstico das pendentes (só contagens: o log do GitHub é público). Chamado com ?diag=1.
import type { Firestore } from 'firebase-admin/firestore';
import { storedDate } from '../stored-date';

const norm = (s: unknown) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');

export async function pendingDiag(db: Firestore, now: Date) {
  const out: Record<string, number> = {};
  const add = (k: string) => { out[k] = (out[k] ?? 0) + 1; };
  const users = await db.collection('users').listDocuments();
  let u = 0;
  for (const user of users) {
    u++;
    const all = await user.collection('bets').get();
    const statuses: Record<string, number> = {};
    for (const d of all.docs) { const s = String(d.data().status); statuses[s] = (statuses[s] ?? 0) + 1; }
    for (const [s, n] of Object.entries(statuses)) out[`u${u}:status_${s}`] = n;
    const closed = all.docs.filter(d => d.data().status !== 'pending');
    for (const d of closed) {
      const x = d.data(), at = x.autoCheck?.settledAt;
      if (!at || now.getTime() - new Date(at).getTime() > 86_400_000) continue;
      const date = storedDate(x.date);
      if (now.getTime() - date.getTime() < 7 * 86_400_000) continue;
      add(`u${u}:robo_fechou_hoje_antiga:${x.type}:${date.toISOString().slice(0, 10)}:${x.status}:${x.autoCheck?.settledAt}`);
    }
    for (const d of all.docs) {
      const x = d.data();
      if (x.status !== 'pending') continue;
      const date = storedDate(x.date);
      const old = now.getTime() - date.getTime() > 3 * 86_400_000;
      if (!old) continue;
      const sameEvent = closed.filter(c => norm(c.data().event) === norm(x.event));
      const sameStake = sameEvent.filter(c => Number(c.data().stake) === Number(x.stake));
      const fields = Object.keys(x).filter(k => !['event', 'betType', 'stake', 'odds', 'bookmaker', 'sport', 'date', 'status', 'type', 'autoCheck', 'id'].includes(k)).sort().join('+') || 'nada';
      add(`u${u}:antiga:${x.type ?? 'semtipo'}:${typeof x.date}:${Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 7) : 'semdata'}`);
      add(`u${u}:antiga:outra_igual_fechada_${sameStake.length ? 'sim' : sameEvent.length ? 'so_evento' : 'nao'}`);
      add(`u${u}:antiga:campos:${fields}`);
      add(`u${u}:antiga:lucro_${x.realizedProfit == null ? 'vazio' : 'preenchido'}`);
    }
  }
  return out;
}
