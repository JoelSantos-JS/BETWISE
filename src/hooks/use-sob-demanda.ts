'use client';
import { useMemo, type DependencyList } from 'react';

/** Como o useMemo, mas a conta só roda quando alguém pede o valor, e uma vez só por mudança. */
export function useSobDemanda<T>(conta: () => T, deps: DependencyList): () => T {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => {
    let feito: { valor: T } | null = null;
    return () => (feito ??= { valor: conta() }).valor;
  }, deps);
}
