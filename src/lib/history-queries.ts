import { addDays, eachDayOfInterval, format } from 'date-fns';
import { type CollectionReference, type DocumentData, getDocs, query, Timestamp, where } from 'firebase/firestore';
import { inPeriod, localDate, type Period } from './history-period';

export function parseStoredDate(raw: unknown): Date | null {
  if (raw instanceof Timestamp) return raw.toDate();
  const text = typeof raw === 'string' ? raw.trim() : '';
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  if (br) return localDate(`${br[3]}-${br[2]}-${br[1]}`);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return localDate(text);
  const date = raw instanceof Date ? raw
    : typeof raw === 'number' || text ? new Date((typeof raw === 'number' ? raw : text) as string | number)
    : raw && typeof raw === 'object' && 'seconds' in raw && typeof raw.seconds === 'number' ? new Date(raw.seconds * 1000)
    : null;
  return date && Number.isFinite(date.getTime()) ? date : null;
}

// Current writes use Timestamp. Indexed legacy formats can be read without a
// collection scan or an in-place migration of the user's documents.
export async function readDatedRows<T>(ref: CollectionReference<DocumentData>, period?: Period): Promise<T[]> {
  const { start, end } = period ?? {};
  const queries = [];
  if (start && end) {
    const range = (field: string, first: unknown, last: unknown) =>
      query(ref, where(field, '>=', first), where(field, '<', last));
    queries.push(
      range('date', Timestamp.fromDate(start), Timestamp.fromDate(end)),
      range('date', start.getTime(), end.getTime()),
      range('date.seconds', start.getTime() / 1000, end.getTime() / 1000),
      // ISO strings can encode a different timezone. Trim results to the
      // exact local date range after using adjacent days as query bounds.
      range('date', format(addDays(start, -1), 'yyyy-MM-dd'), format(addDays(end, 1), 'yyyy-MM-dd')),
    );
    const dates = eachDayOfInterval({ start, end: addDays(end, -1) }).map(date => format(date, 'dd/MM/yyyy'));
    for (let i = 0; i < dates.length; i += 30) {
      queries.push(query(ref, where('date', 'in', dates.slice(i, i + 30))));
    }
  } else {
    queries.push(ref); // Only full dashboard metrics or an explicit export.
  }
  const snapshots = await Promise.all(queries.map(request => getDocs(request)));
  const rows = new Map<string, { id: string; date: Date }>();
  for (const snapshot of snapshots) {
    for (const item of snapshot.docs) {
      const data = item.data();
      const date = parseStoredDate(data.date);
      if (period && (!date || !inPeriod(date, period))) continue;
      rows.set(item.id, { ...data, id: item.id, date: date ?? new Date(0) });
    }
  }
  return [...rows.values()].sort((a, b) => b.date.getTime() - a.date.getTime()) as T[];
}
