"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard,
  ListChecks,
  CalendarDays,
  PlusCircle,
  Calculator,
  Settings2,
  Radio,
  Flame,
  MoreHorizontal,
  ChevronRight,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const apostas = [
  { href: "/dashboard/add-bet", label: "Registrar" },
  { href: "/dashboard/minhas-apostas", label: "Histórico" },
  { href: "/dashboard/minhas-apostas/resultados", label: "Resultados" },
];

const odds = [
  { href: "/dashboard/odds", label: "Super Odds" },
  { href: "/dashboard/odds/surebets", label: "Surebets" },
  { href: "/dashboard/odds/comparador", label: "Comparador" },
  { href: "/dashboard/odds/sugestoes", label: "Sugestões" },
  { href: "/dashboard/odds/casas", label: "Situação das casas", curto: "Casas" },
];

function Subpaginas({
  links,
  pathname,
  rotulo,
}: {
  links: readonly { href: string; label: string; curto?: string }[];
  pathname: string;
  rotulo: string;
}) {
  return (
    <div
      role="group"
      aria-label={rotulo}
      className="flex min-w-0 flex-wrap gap-x-1 border-b px-3 pb-2 sm:px-5 lg:ml-5 lg:mt-1 lg:flex-col lg:gap-0 lg:border-b-0 lg:border-l lg:px-2 lg:pb-0"
    >
      {links.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          prefetch={false}
          aria-current={pathname === link.href ? "page" : undefined}
          className="nav-secundaria text-xs sm:text-sm"
        >
          {link.curto ? (
            <>
              <span className="sm:hidden" aria-hidden="true">{link.curto}</span>
              <span className="max-sm:sr-only">{link.label}</span>
            </>
          ) : link.label}
        </Link>
      ))}
    </div>
  );
}

export function MainNav({
  className,
  ...props
}: React.HTMLAttributes<HTMLElement>) {
  const pathname = usePathname();
  const navRef = useRef<HTMLElement>(null);
  // No celular a barra rola de lado: deixa a página atual à vista.
  useEffect(() => {
    const el = navRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    const nav = navRef.current;
    if (!el || !nav || nav.scrollWidth <= nav.clientWidth) return;
    nav.scrollLeft = Math.max(0, el.offsetLeft - (nav.clientWidth - el.offsetWidth) / 2);
  }, [pathname]);

  const routes = [
    {
      href: `/dashboard`,
      label: "Visão geral",
      icon: LayoutDashboard,
      active: pathname === `/dashboard`,
    },
    {
      href: "/dashboard/operacao",
      label: "Operação",
      icon: CalendarDays,
      active: pathname === "/dashboard/operacao",
    },
    {
      href: "/dashboard/ao-vivo",
      label: "Ao vivo",
      icon: Radio,
      active: pathname === "/dashboard/ao-vivo",
    },
    {
      href: "/dashboard/odds",
      label: "Odds",
      icon: Flame,
      active: pathname.startsWith("/dashboard/odds"),
    },
    {
      href: "/dashboard/add-bet",
      label: "Registrar aposta",
      icon: PlusCircle,
      active: pathname === "/dashboard/add-bet",
    },
    {
      href: "/dashboard/minhas-apostas",
      label: "Minhas apostas",
      icon: ListChecks,
      active: pathname === "/dashboard/minhas-apostas",
    },
    {
      href: `/dashboard/calculadora-surebet`,
      label: "Calculadora",
      icon: Calculator,
      active: pathname === `/dashboard/calculadora-surebet`,
    },
    {
      href: `/dashboard/configuracoes`,
      label: "Configurações",
      icon: Settings2,
      active: pathname === `/dashboard/configuracoes`,
    },
  ];

  return (
    <nav
      ref={navRef}
      className={cn("min-w-0", className)}
      {...props}
    >
      <div className="hidden space-y-6 px-3 pb-6 lg:block">
        <div className="space-y-1">
          {routes.slice(0, 3).map((route) => (
            <Link
              key={route.href}
              href={route.href}
              data-active={route.active}
              aria-current={route.active ? "page" : undefined}
              className="nav-principal"
            >
              <route.icon aria-hidden="true" className="size-[18px] shrink-0" />
              {route.label}
            </Link>
          ))}
        </div>

        <div className="space-y-1 border-t border-sidebar-border pt-5">
          <Link
            href="/dashboard/minhas-apostas"
            data-active={pathname.startsWith("/dashboard/minhas-apostas") || pathname === "/dashboard/add-bet"}
            className="nav-principal"
          >
            <ListChecks aria-hidden="true" className="size-[18px] shrink-0" />
            Apostas
            <ChevronRight
              aria-hidden="true"
              className={cn(
                "ml-auto size-4",
                (pathname.startsWith("/dashboard/minhas-apostas") || pathname === "/dashboard/add-bet") && "rotate-90"
              )}
            />
          </Link>

          {(pathname.startsWith("/dashboard/minhas-apostas") || pathname === "/dashboard/add-bet") && (
            <Subpaginas links={apostas} pathname={pathname} rotulo="Apostas" />
          )}

          <Link
            href="/dashboard/odds"
            prefetch={false}
            data-active={pathname.startsWith("/dashboard/odds")}
            className="nav-principal"
          >
            <Flame aria-hidden="true" className="size-[18px] shrink-0" />
            Odds
            <ChevronRight
              aria-hidden="true"
              className={cn("ml-auto size-4", pathname.startsWith("/dashboard/odds") && "rotate-90")}
            />
          </Link>

          {pathname.startsWith("/dashboard/odds") && (
            <Subpaginas links={odds} pathname={pathname} rotulo="Odds" />
          )}
        </div>

        <div className="space-y-1 border-t border-sidebar-border pt-5">
          {routes.slice(6).map((route) => (
            <Link
              key={route.href}
              href={route.href}
              data-active={route.active}
              aria-current={route.active ? "page" : undefined}
              className="nav-principal"
            >
              <route.icon aria-hidden="true" className="size-[18px] shrink-0" />
              {route.label}
            </Link>
          ))}
        </div>
      </div>

      <div className="lg:hidden">
        {(pathname.startsWith("/dashboard/minhas-apostas") || pathname === "/dashboard/add-bet") && (
          <Subpaginas links={apostas} pathname={pathname} rotulo="Apostas" />
        )}

        {pathname.startsWith("/dashboard/odds") && (
          <Subpaginas links={odds} pathname={pathname} rotulo="Odds" />
        )}

        <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-sidebar pb-[env(safe-area-inset-bottom)]">
          <div className="mx-auto grid min-h-[var(--mobile-nav-height)] max-w-xl grid-cols-5 items-center gap-0.5 px-1">
            <Link
              href="/dashboard"
              className="nav-celular"
              data-active={pathname === "/dashboard"}
              aria-current={pathname === "/dashboard" ? "page" : undefined}
              aria-label="Visão geral"
            >
              <LayoutDashboard aria-hidden="true" className="size-5" />
              Início
            </Link>

            <Link
              href="/dashboard/operacao"
              className="nav-celular"
              data-active={pathname === "/dashboard/operacao"}
              aria-current={pathname === "/dashboard/operacao" ? "page" : undefined}
            >
              <CalendarDays aria-hidden="true" className="size-5" />
              Operação
            </Link>

            <Link
              href="/dashboard/add-bet"
              className="nav-celular text-primary"
              aria-current={pathname === "/dashboard/add-bet" ? "page" : undefined}
              aria-label="Registrar aposta"
            >
              <PlusCircle aria-hidden="true" className="size-6" strokeWidth={2.25} />
              Registrar
            </Link>

            <Link
              href="/dashboard/minhas-apostas"
              className="nav-celular"
              data-active={pathname.startsWith("/dashboard/minhas-apostas")}
              aria-current={pathname === "/dashboard/minhas-apostas" ? "page" : undefined}
              aria-label="Minhas apostas"
            >
              <ListChecks aria-hidden="true" className="size-5" />
              Apostas
            </Link>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  id="nav-mais"
                  type="button"
                  className="nav-celular"
                  data-active={routes.some((route, index) => [2, 3, 6, 7].includes(index) && route.active)}
                  aria-label="Mais opções de navegação"
                >
                  <MoreHorizontal aria-hidden="true" className="size-5" />
                  Mais
                </button>
              </DropdownMenuTrigger>

              <DropdownMenuContent
                aria-labelledby="nav-mais"
                side="top"
                align="end"
                sideOffset={10}
                collisionPadding={12}
                className="max-h-[70dvh] w-60 overflow-y-auto rounded-xl p-2"
              >
                <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">
                  Acompanhamento
                </DropdownMenuLabel>

                {routes.slice(2, 4).map((route) => (
                  <DropdownMenuItem key={route.href} asChild>
                    <Link
                      href={route.href}
                      prefetch={false}
                      aria-current={pathname === route.href ? "page" : undefined}
                      className={cn("min-h-11 gap-3", route.active && "text-primary")}
                    >
                      <route.icon aria-hidden="true" className="size-4" />
                      {route.label}
                    </Link>
                  </DropdownMenuItem>
                ))}

                <DropdownMenuSeparator />

                {routes.slice(6).map((route) => (
                  <DropdownMenuItem key={route.href} asChild>
                    <Link
                      href={route.href}
                      aria-current={route.active ? "page" : undefined}
                      className={cn("min-h-11 gap-3", route.active && "text-primary")}
                    >
                      <route.icon aria-hidden="true" className="size-4" />
                      {route.label}
                    </Link>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>
    </nav>
  );
}
