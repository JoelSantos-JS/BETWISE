// Apostas repetidas no banco (só contagens e datas: o log do GitHub é público). Chamado com ?repetidas=AAAA-MM-DD.
// Não apaga nada. Repetida = mesmo tipo, evento, dia e as mesmas pernas (casa, mercado, odd, valor e conta).
import type { Firestore } from 'firebase-admin/firestore';
import { storedDate } from '../stored-date';

const norm = (s: unknown) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[^a-z0-9.]/g, '');
const brDay = (d: Date) => new Date(d.getTime() - 3 * 3_600_000).toISOString().slice(0, 10);

type Raw = { type?: string; event?: string; accountName?: string | null; accountCpf?: string | null; date?: unknown; status?: string; bookmaker?: string; betType?: string; odds?: number; stake?: number;
  subBets?: { bookmaker?: string; betType?: string; odds?: number; stake?: number; accountName?: string | null; accountCpf?: string | null }[] | null };

export function duplicateKey(x: Raw): string | null {
  const date = storedDate(x.date);
  if (!Number.isFinite(date.getTime()) || !norm(x.event)) return null;
  const legs = x.type === 'single' || !x.subBets?.length
    ? [[x.bookmaker, x.betType, x.odds, x.stake, x.accountCpf || x.accountName]]
    : x.subBets.map(l => [l.bookmaker, l.betType, l.odds, l.stake, l.accountCpf || l.accountName || x.accountCpf || x.accountName]);
  return [x.type ?? '', norm(x.event), brDay(date), ...legs.map(l => l.map(norm).join('|')).sort()].join('#');
}

export async function duplicateDiag(db: Firestore, since: string) {
  const users = await db.collection('users').listDocuments();
  const out: Record<string, unknown>[] = [];
  let u = 0;
  for (const user of users) {
    u++;
    const col = user.collection('bets');
    const total = (await col.count().get()).data().count;
    const docs = (await col.where('date', '>=', new Date(`${since}T03:00:00Z`)).get()).docs;
    const groups = new Map<string, Raw[]>();
    for (const d of docs) {
      const x = d.data() as Raw, key = duplicateKey(x);
      if (key) groups.set(key, [...(groups.get(key) ?? []), x]);
    }
    const repeated = [...groups.values()].filter(g => g.length > 1);
    const porDia: Record<string, number> = {}, status: Record<string, number> = {};
    for (const g of repeated) {
      const day = brDay(storedDate(g[0].date));
      porDia[day] = (porDia[day] ?? 0) + g.length - 1;
      const kinds = [...new Set(g.map(x => x.status ?? '?'))].sort().join('+');
      status[kinds] = (status[kinds] ?? 0) + 1;
    }
    out.push({ u, total, lidas: docs.length, grupos: repeated.length, sobrando: repeated.reduce((n, g) => n + g.length - 1, 0), porDia, status });
  }
  return out;
}
