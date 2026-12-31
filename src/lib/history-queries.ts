import { addDays, eachDayOfInterval, format } from 'date-fns';
import { type CollectionReference, type DocumentData, getDocs, query, Timestamp, where } from 'firebase/firestore';
import { type Filter, readRows } from './full-read';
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
  const filters = period && periodFilters(period);
  // O caminho leve; se ele falhar (rede, permissão), segue pelo pacote completo, que trata o erro como sempre.
  const found = await readRows(ref, filters).catch(() => null) ?? await readWithFullSdk(ref, filters);
  const rows = new Map<string, { id: string; date: Date }>();
  for (const { id, data } of found) {
    const date = parseStoredDate(data.date);
    if (period && (!date || !inPeriod(date, period))) continue;
    rows.set(id, { ...data, id, date: date ?? new Date(0) });
  }
  return [...rows.values()].sort((a, b) => b.date.getTime() - a.date.getTime()) as T[];
}

function periodFilters({ start, end }: Period): Filter[] {
  const dates = eachDayOfInterval({ start, end: addDays(end, -1) }).map(date => format(date, 'dd/MM/yyyy'));
  const filters: Filter[] = [
    { field: 'date', from: start, before: end },
    { field: 'date', from: start.getTime(), before: end.getTime() },
    { field: 'date.seconds', from: start.getTime() / 1000, before: end.getTime() / 1000 },
    // ISO strings can encode a different timezone. Trim results to the
    // exact local date range after using adjacent days as query bounds.
    { field: 'date', from: format(addDays(start, -1), 'yyyy-MM-dd'), before: format(addDays(end, 1), 'yyyy-MM-dd') },
  ];
  for (let i = 0; i < dates.length; i += 30) filters.push({ field: 'date', in: dates.slice(i, i + 30) });
  return filters;
}

async function readWithFullSdk(ref: CollectionReference<DocumentData>, filters?: Filter[]) {
  const queries = filters
    ? filters.map(f => 'in' in f ? query(ref, where(f.field, 'in', f.in)) : query(ref, where(f.field, '>=', f.from), where(f.field, '<', f.before)))
    : [ref]; // Only full dashboard metrics or an explicit export.
  const snapshots = await Promise.all(queries.map(request => getDocs(request)));
  return snapshots.flatMap(s => s.docs.map(d => ({ id: d.id, data: d.data() })));
}
