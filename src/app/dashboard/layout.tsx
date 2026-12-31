import Link from 'next/link';
import { Brand } from '@/components/layout/brand';
import { MainNav } from '@/components/main-nav';
import { UserNav } from '@/components/user-nav';
import { AutoSettleRunner } from '@/components/results/auto-settle-runner';
import { SettledBanners } from '@/components/results/settled-banners';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <AutoSettleRunner />
      <a
        href="#dashboard-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
      >
        Pular para o conteúdo
      </a>

      <div className="min-h-dvh min-w-0 lg:grid lg:grid-cols-[var(--nav-width)_minmax(0,1fr)]">
        <header className="min-w-0 lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:border-r lg:border-sidebar-border lg:bg-sidebar">
          <div className="flex min-h-14 items-center justify-between gap-3 px-4 pt-[env(safe-area-inset-top)] sm:px-6 lg:min-h-20 lg:px-6">
            <Link
              href="/dashboard"
              aria-label="BetWise: visão geral"
              className="inline-flex min-h-10 shrink-0 items-center rounded-lg"
            >
              <Brand />
            </Link>

            <div className="min-w-0 lg:hidden">
              <UserNav />
            </div>
          </div>

          <MainNav
            aria-label="Navegação principal"
            className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto"
          />

          <div className="hidden min-w-0 border-t border-sidebar-border p-4 lg:block">
            <UserNav />
          </div>
        </header>

        <div className="min-w-0">
          <div className="mx-auto w-full min-w-0 max-w-[1500px] px-4 pb-[calc(var(--mobile-nav-height)+env(safe-area-inset-bottom)+2rem)] pt-4 sm:px-7 sm:pt-6 lg:px-8 lg:pb-14 lg:pt-8 xl:px-10 2xl:px-12">
            <SettledBanners />
            <main
              id="dashboard-content"
              tabIndex={-1}
              className="w-full min-w-0 focus:outline-none"
            >
              {children}
            </main>
          </div>
        </div>
      </div>
    </>
  );
}
