import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { toValidDate } from '@/lib/utils';

export type TicketDuplicate = { id: string; event: string; date: Date | null };

/** Aposta já registrada com algum destes bilhetes ("casa:ID"). Lê no máximo 5 documentos. */
export async function findTicketDuplicate(uid: string, keys: string[], excludeId?: string | null): Promise<TicketDuplicate | null> {
  if (!keys.length) return null;
  const snap = await getDocs(query(collection(db, 'users', uid, 'bets'), where('ticketKeys', 'array-contains-any', keys.slice(0, 30)), limit(5)));
  const hit = snap.docs.find(d => d.id !== excludeId);
  if (!hit) return null;
  const data = hit.data() as { event?: string; date?: unknown };
  return { id: hit.id, event: String(data.event ?? ''), date: toValidDate(data.date) };
}
