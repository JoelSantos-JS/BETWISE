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
      <SettledBanners />
      <a href="#dashboard-content" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground">
        Pular para o conteúdo
      </a>
      <header className="border-b bg-background lg:sticky lg:top-0 lg:z-20 lg:bg-background/95 lg:backdrop-blur">
        <div className="mx-auto flex w-full max-w-[1500px] flex-wrap items-center justify-between gap-x-5 gap-y-2 px-4 py-3 sm:px-7 lg:flex-nowrap">
          <Link href="/dashboard" aria-label="BetWise: visão geral" className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Brand />
          </Link>
          <MainNav aria-label="Navegação principal" className="order-last w-full border-t pt-2 lg:order-none lg:w-auto lg:border-0 lg:pt-0" />
          <UserNav />
        </div>
      </header>
      <main id="dashboard-content" tabIndex={-1} className="mx-auto w-full max-w-[1500px] min-w-0 px-4 py-5 focus:outline-none sm:px-7 sm:py-8">
        {children}
      </main>
    </>
  );
}
