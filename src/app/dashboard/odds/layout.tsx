"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { useAuth } from "@/context/auth-context";
import { cn } from "@/lib/utils";

const abas = [
  { href: "/dashboard/odds", nome: "Super Odds" },
  { href: "/dashboard/odds/surebets", nome: "Surebets" },
  { href: "/dashboard/odds/comparador", nome: "Comparador" },
  { href: "/dashboard/odds/sugestoes", nome: "Sugestões" },
  { href: "/dashboard/odds/casas", nome: "Situação das casas" },
];

/** Área de Odds: lê o servidor da VPS, sem usar as apostas nem a banca. */
export default function OddsLayout({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const atual = usePathname();
  if (loading) return <p role="status" className="py-6 text-sm text-muted-foreground">Restaurando sessão…</p>;
  if (!user) return <p className="py-6"><Link href="/login" className="link-acao text-primary">Entrar para ver as odds</Link></p>;
  return (
    <div
      className={cn("area-odds min-w-0 max-w-full text-foreground")}
      data-pagina={abas.find((aba) => aba.href === atual)?.nome}
    >
      {children}
    </div>
  );
}
