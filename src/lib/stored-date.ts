// Data de uma aposta como está gravada. Apostas antigas (importadas) têm a data em outros formatos:
// { seconds }, "dd/MM/aaaa", "aaaa-MM-dd", texto ISO ou número. Sem nada a ler, a data sai inválida.
import { localDate } from './history-period';

export function storedDate(raw: unknown): Date {
  if (raw instanceof Date) return raw;
  if (raw && typeof (raw as { toDate?: unknown }).toDate === 'function') return (raw as { toDate: () => Date }).toDate();
  if (raw && typeof raw === 'object') {
    const s = (raw as { seconds?: unknown; _seconds?: unknown }).seconds ?? (raw as { _seconds?: unknown })._seconds;
    return typeof s === 'number' ? new Date(s * 1000) : new Date(NaN);
  }
  if (typeof raw === 'string') {
    const text = raw.trim();
    const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
    if (br) return localDate(`${br[3]}-${br[2]}-${br[1]}`) ?? new Date(NaN);
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return localDate(text) ?? new Date(NaN);
    return new Date(text);
  }
  return typeof raw === 'number' ? new Date(raw) : new Date(NaN);
}
