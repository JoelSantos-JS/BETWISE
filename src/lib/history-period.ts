import { addDays, addMonths, differenceInCalendarDays, format, startOfDay, startOfMonth, startOfWeek } from 'date-fns';

export type Period = { start: Date; end: Date }; // end is exclusive
export type HistoryFilters = {
  dateFilter: string; selectedMonth: string; customDateStart: string; customDateEnd: string;
  filterStatus: string; dayFilter: number[]; profitFilter: string; minProfit: string; maxProfit: string;
};

export const defaultHistoryFilters = (): HistoryFilters => ({
  dateFilter: 'month', selectedMonth: '', customDateStart: '', customDateEnd: '',
  filterStatus: 'all', dayFilter: [], profitFilter: 'all', minProfit: '', maxProfit: '',
});

export function localDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00`);
  return Number.isFinite(date.getTime()) && format(date, 'yyyy-MM-dd') === value ? date : null;
}

export function historyPeriod(filters: Pick<HistoryFilters, 'dateFilter' | 'selectedMonth' | 'customDateStart' | 'customDateEnd'>, now = new Date()): Period | null {
  switch (filters.dateFilter) {
    case 'today': {
      const start = startOfDay(now);
      return { start, end: addDays(start, 1) };
    }
    case 'week': {
      const start = startOfWeek(now);
      return { start, end: addDays(start, 7) };
    }
    case 'custom': {
      const start = localDate(filters.customDateStart);
      const lastDay = localDate(filters.customDateEnd);
      if (!start || !lastDay) return null;
      const duration = differenceInCalendarDays(lastDay, start) + 1;
      return duration >= 1 && duration <= 93 ? { start, end: addDays(lastDay, 1) } : null;
    }
    default: {
      const current = startOfMonth(now);
      const start = filters.dateFilter === 'previous_month' ? addMonths(current, -1)
        : filters.dateFilter === 'specific_month' ? localDate(`${filters.selectedMonth}-01`) ?? current
        : current;
      return { start, end: addMonths(start, 1) };
    }
  }
}

export function inPeriod(date: Date, period: Period) {
  return date >= period.start && date < period.end;
}

export function readHistoryFilters(value: string | null): HistoryFilters {
  const result = defaultHistoryFilters();
  try {
    const row = JSON.parse(value ?? 'null');
    if (!row || typeof row !== 'object') return result;
    for (const field of ['selectedMonth', 'customDateStart', 'customDateEnd', 'minProfit', 'maxProfit'] as const) {
      if (typeof row[field] === 'string' && row[field].length <= 32) result[field] = row[field];
    }
    if (['today', 'week', 'month', 'previous_month', 'specific_month', 'custom'].includes(row.dateFilter)) result.dateFilter = row.dateFilter;
    if (['all', 'pending', 'won', 'lost', 'other'].includes(row.filterStatus)) result.filterStatus = row.filterStatus;
    if (['all', 'positive', 'negative', 'range'].includes(row.profitFilter)) result.profitFilter = row.profitFilter;
    if (Array.isArray(row.dayFilter)) result.dayFilter = [...new Set<number>(row.dayFilter.filter((d: number) => Number.isInteger(d) && d >= 0 && d <= 6))];
  } catch { /* Storage may be corrupt; use defaults. */ }
  return result;
}
