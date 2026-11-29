import type { ReactNode } from 'react';
import { BarChart3, ListChecks, Wallet } from 'lucide-react';
import { Brand } from './brand';

const features = [
  { label: 'Registro de apostas', icon: ListChecks },
  { label: 'Controle de banca', icon: Wallet },
  { label: 'Histórico de resultados', icon: BarChart3 },
];

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-dvh px-4 py-8 sm:px-8 lg:mx-auto lg:max-w-7xl lg:grid-cols-[1.1fr_1fr] lg:gap-12 lg:py-12">
      <section className="betwise-hero hidden flex-col justify-between overflow-hidden rounded-3xl border p-10 lg:flex xl:p-12" aria-label="Sobre o BetWise">
        <Brand />
        <div className="my-12">
          <p className="betwise-eyebrow">Seu diário esportivo</p>
          <p className="mt-4 max-w-[12ch] text-5xl font-semibold leading-[1.04] tracking-[-0.055em] xl:text-6xl">
            Apostas registradas. Resultados claros.
          </p>
          <p className="mt-6 max-w-sm leading-relaxed text-muted-foreground">
            Veja o que ficou em aberto, acompanhe sua banca e consulte o histórico em um só lugar.
          </p>
        </div>
        <ul className="grid gap-3 border-t border-border pt-6">
          {features.map(({ label, icon: Icon }) => (
            <li key={label} className="flex items-center gap-3 text-sm text-foreground/90">
              <Icon aria-hidden="true" className="size-4 text-primary" />
              {label}
            </li>
          ))}
        </ul>
      </section>
      <div className="flex items-center justify-center">
        <div className="w-full max-w-md">
          <div className="mb-7 lg:hidden"><Brand /></div>
          {children}
        </div>
      </div>
    </main>
  );
}
