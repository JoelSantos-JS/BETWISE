"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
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
      className={cn(
        "flex min-w-0 flex-wrap items-center gap-1",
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
            "flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:gap-2 sm:px-3 sm:text-sm",
            route.active
              ? "bg-accent text-accent-foreground"
              : "text-muted-foreground"
          )}
        >
          <route.icon aria-hidden="true" className="size-4 shrink-0" />
          {route.label}
        </Link>
      ))}
    </nav>
  );
}
