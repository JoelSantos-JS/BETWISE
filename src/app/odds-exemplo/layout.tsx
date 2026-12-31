import type { ReactNode } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { AbasExemplo } from '@/components/odds/abas-exemplo';

export const metadata: Metadata = { title: 'Odds de exemplo · BetWise', robots: { index: false, follow: false } };

/** As mesmas telas da área Odds, com odds salvas: sem login, sem as apostas e sem a VPS. Só fora da produção. */
export default function OddsExemploLayout({ children }: { children: ReactNode }) {
  if (process.env.VERCEL_ENV === 'production') notFound();
  return (
    <div className="mx-auto min-h-dvh w-full min-w-0 max-w-[1300px] px-4 pb-14 pt-4 sm:px-7">
      <AbasExemplo />
      <main className="area-odds min-w-0">{children}</main>
    </div>
  );
}
