'use client';
// Leitura de "todas as apostas" sem reler a coleção inteira a cada visita (cota de leituras do Firestore).
// Guarda a última leitura completa no aparelho (IndexedDB) e só busca no servidor os últimos dias,
// onde ficam as apostas novas e as que a conferência fechou. Uma leitura completa por dia, ou depois de editar/excluir.
import { addDays, startOfDay } from 'date-fns';
import { type CollectionReference, type DocumentData, Timestamp } from 'firebase/firestore';
import { readDatedRows } from './history-queries';

const FULL_EVERY = 12 * 60 * 60_000;
const RECENT_DAYS = 10;
type Saved<T> = { at: number; rows: T[] };

const dirtyKey = (uid: string) => `betwise:all-rows-dirty:${uid}`;
/** Uma aposta antiga mudou ou saiu: a próxima leitura é completa. */
export function markAllRowsDirty(uid: string) {
  try { localStorage.setItem(dirtyKey(uid), '1'); } catch { /* sem armazenamento: lê tudo do servidor de qualquer jeito */ }
}

function open(): Promise<IDBDatabase | null> {
  return new Promise(resolve => {
    try {
      const req = indexedDB.open('betwise-cache', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('rows');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}
// O que ainda não foi gravado no aparelho: vale antes do que está lá.
const pending = new Map<string, Saved<unknown>>();
async function load<T>(key: string): Promise<Saved<T> | null> {
  const waiting = pending.get(key);
  if (waiting) return waiting as Saved<T>;
  const db = await open();
  if (!db) return null;
  return new Promise(resolve => {
    try {
      const req = db.transaction('rows').objectStore('rows').get(key);
      req.onsuccess = () => resolve((req.result as Saved<T>) ?? null);
      req.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}
async function write(key: string, value: Saved<unknown>) {
  const db = await open();
  try { db?.transaction('rows', 'readwrite').objectStore('rows').put(value, key); } catch { /* fica sem cache */ }
  if (pending.get(key) === value) pending.delete(key);
}
/** Gravar milhares de apostas trava o celular por um instante: espera a tela desenhar primeiro. */
function save<T>(key: string, value: Saved<T>) {
  pending.set(key, value);
  const go = () => void write(key, value);
  if (typeof requestIdleCallback === 'function') requestIdleCallback(go, { timeout: 2000 }); else setTimeout(go, 200);
}

// Timestamp vira Date: o IndexedDB guarda Date, mas perde os métodos do Timestamp.
const plain = (x: unknown): unknown => x instanceof Timestamp ? x.toDate()
  : x instanceof Date || x === null || typeof x !== 'object' ? x
  : Array.isArray(x) ? x.map(plain)
  : Object.getPrototypeOf(x) !== Object.prototype ? x
  : Object.fromEntries(Object.entries(x as Record<string, unknown>).map(([k, v]) => [k, plain(v)]));

export async function readAllRows<T extends { id: string; date: Date }>(uid: string, name: string, ref: CollectionReference<DocumentData>, now = new Date()): Promise<T[]> {
  const key = `${uid}:${name}`;
  let dirty = false;
  try { dirty = localStorage.getItem(dirtyKey(uid)) === '1'; } catch { dirty = true; }
  const saved = dirty ? null : await load<T>(key);
  if (saved && now.getTime() - saved.at < FULL_EVERY && Array.isArray(saved.rows)) {
    const start = startOfDay(addDays(now, -RECENT_DAYS)), end = addDays(startOfDay(now), 60);
    const fresh = await readDatedRows<T>(ref, { start, end });
    const recent = (d: Date) => d instanceof Date && d >= start && d < end;
    const ids = new Set(fresh.map(r => r.id));
    const byDate = (a: T, b: T) => b.date.getTime() - a.date.getTime();
    const old = saved.rows.filter(r => !ids.has(r.id) && !recent(r.date));
    // As guardadas já estão no formato do IndexedDB; só as novas precisam de conversão.
    save(key, { at: saved.at, rows: [...old, ...plain(fresh) as T[]].sort(byDate) });
    return [...old, ...fresh].sort(byDate);
  }
  const rows = await readDatedRows<T>(ref);
  save(key, { at: now.getTime(), rows: plain(rows) as T[] });
  if (dirty) { try { localStorage.removeItem(dirtyKey(uid)); } catch { /* nada */ } }
  return rows;
}

/** A última leitura completa guardada no aparelho, sem ir ao servidor (null se não houver ou estiver velha). */
export async function cachedAllRows<T extends { id: string; date: Date }>(uid: string, name: string, now = new Date()): Promise<T[] | null> {
  try { if (localStorage.getItem(dirtyKey(uid)) === '1') return null; } catch { return null; }
  const saved = await load<T>(`${uid}:${name}`);
  return saved && Array.isArray(saved.rows) && now.getTime() - saved.at < FULL_EVERY ? saved.rows : null;
}
