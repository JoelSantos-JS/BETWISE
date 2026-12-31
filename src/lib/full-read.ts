import type { FirebaseApp } from 'firebase/app';
import type { CollectionReference, DocumentData } from 'firebase/firestore';

const loadLite = () => Promise.all([import('firebase/firestore/lite'), import('./firebase-lite')]);
// Baixa o código junto com a página, enquanto o login é restaurado, para a primeira leitura não esperar por ele.
if (typeof window !== 'undefined') loadLite().catch(() => {});

type Row = { id: string; data: DocumentData };
/** Um intervalo do campo, ou uma lista de valores. Date vira Timestamp na consulta. */
export type Filter = { field: string; from: unknown; before: unknown } | { field: string; in: unknown[] };

/**
 * Lê listas grandes pela versão leve do Firestore: as mesmas consultas e leituras no servidor, sem a escuta e o
 * cache interno do pacote completo, que pesam muito no celular com milhares de apostas.
 * Sem filtro, lê a coleção inteira. As datas voltam como Date, igual ao que fica guardado no aparelho.
 */
export async function readRows(ref: CollectionReference<DocumentData>, filters?: Filter[]): Promise<Row[]> {
  const [{ Timestamp, collection, getDocs, query, where }, { liteDb }] = await loadLite();
  const plain = (x: unknown): unknown => x instanceof Timestamp ? x.toDate()
    : Array.isArray(x) ? x.map(plain)
    : x && typeof x === 'object' && Object.getPrototypeOf(x) === Object.prototype
      ? Object.fromEntries(Object.entries(x as Record<string, unknown>).map(([k, v]) => [k, plain(v)]))
      : x;
  const target = collection(liteDb(ref.firestore.app as FirebaseApp), ref.path);
  const snapshots = await Promise.all(filters
    ? filters.map(f => getDocs('in' in f ? query(target, where(f.field, 'in', f.in)) : query(target, where(f.field, '>=', f.from), where(f.field, '<', f.before))))
    : [getDocs(target)]);
  return snapshots.flatMap(s => s.docs.map(d => ({ id: d.id, data: plain(d.data()) as DocumentData })));
}
