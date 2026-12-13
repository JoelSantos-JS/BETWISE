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
} from "lucide-react";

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
      className={cn(
        "-mx-1 flex min-w-0 flex-nowrap items-center gap-1 overflow-x-auto px-1 [scrollbar-width:none] lg:mx-0 lg:px-0 [&::-webkit-scrollbar]:hidden",
        className
      )}
      {...props}
    >
      {routes.map((route) => (
        <Link
          key={route.href}
          href={route.href}
          aria-current={route.active ? "page" : undefined}
          className={cn(
            "flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:gap-2 sm:px-3 sm:text-sm lg:gap-1.5 lg:px-2 xl:gap-2 xl:px-3",
            route.active
              ? "bg-accent text-accent-foreground"
              : "text-muted-foreground"
          )}
        >
          <route.icon aria-hidden="true" className="size-4 shrink-0 lg:hidden xl:block" />
          {route.label}
        </Link>
      ))}
    </nav>
  );
}
