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
    <main className="flex min-h-dvh w-full min-w-0 flex-col items-center justify-center bg-background px-5 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(2rem,env(safe-area-inset-top))] sm:px-8">
      <div className="mx-auto w-full min-w-0 max-w-[400px]">
        <div className="mb-9 flex min-h-10 items-center sm:mb-11">
          <Brand />
        </div>

        <div className="min-w-0">
          {children}
        </div>

        <section aria-label="Sobre o BetWise" className="mt-8 min-w-0 border-t pt-4">
          <details className="min-w-0">
            <summary className="min-h-10 w-fit max-w-full cursor-pointer rounded-sm py-2.5 text-sm text-muted-foreground hover:text-foreground">
              Sobre o BetWise
            </summary>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Veja o que ficou em aberto, acompanhe sua banca e consulte o histórico em um só lugar.
            </p>
            <ul className="mt-4 grid min-w-0 gap-3">
              {features.map(({ label, icon: Icon }) => (
                <li key={label} className="flex min-w-0 items-center gap-3 text-sm text-muted-foreground">
                  <Icon aria-hidden="true" className="size-4 shrink-0" />
                  {label}
                </li>
              ))}
            </ul>
          </details>
        </section>
      </div>
    </main>
  );
}
