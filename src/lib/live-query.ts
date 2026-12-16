'use client';
// onSnapshot que volta sozinho. Quando o Firestore recusa (cota do dia, rede, permissão), a escuta morre
// para sempre e a aba aberta fica parada até alguém recarregar. Aqui ela tenta de novo e, quando a aba volta a ficar visível, na hora.
import { onSnapshot, type DocumentData, type Query, type QuerySnapshot } from 'firebase/firestore';

export function liveQuery(q: Query<DocumentData>, next: (snap: QuerySnapshot<DocumentData>) => void, failed?: (error: unknown) => void): () => void {
  return resubscribing<QuerySnapshot<DocumentData>>((ok, bad) => onSnapshot(q, ok, bad), next, failed);
}

type Subscribe<T> = (next: (value: T) => void, failed: (error: unknown) => void) => () => void;
/** Escuta que se inscreve de novo depois de um erro: 30 s, depois o dobro até 10 min, ou já quando a aba volta. */
export function resubscribing<T>(subscribe: Subscribe<T>, next: (value: T) => void, failed?: (error: unknown) => void): () => void {
  let stop: (() => void) | null = null, timer = 0, wait = 30_000, closed = false;
  const start = () => {
    if (closed) return;
    window.clearTimeout(timer);
    stop?.();
    stop = subscribe(value => { wait = 30_000; next(value); }, error => {
      stop = null;
      failed?.(error);
      if (closed) return;
      timer = window.setTimeout(start, wait);
      wait = Math.min(wait * 2, 10 * 60_000);
    });
  };
  const visible = () => { if (document.visibilityState === 'visible' && !stop) start(); };
  document.addEventListener('visibilitychange', visible);
  start();
  return () => {
    closed = true;
    window.clearTimeout(timer);
    stop?.();
    document.removeEventListener('visibilitychange', visible);
  };
}
