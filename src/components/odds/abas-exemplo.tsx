"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { Brand } from "@/components/layout/brand";
import { BASE_EXEMPLO } from "@/lib/odds/base";
import { cn } from "@/lib/utils";

const abas = [
  { href: BASE_EXEMPLO, nome: "Super Odds" },
  { href: `${BASE_EXEMPLO}/surebets`, nome: "Surebets" },
  { href: `${BASE_EXEMPLO}/comparador`, nome: "Comparador" },
  { href: `${BASE_EXEMPLO}/sugestoes`, nome: "Sugestões" },
  { href: `${BASE_EXEMPLO}/casas`, nome: "Casas" },
];

export function AbasExemplo() {
  const atual = usePathname();
  return (
    <header className="mb-6 flex min-w-0 flex-wrap items-center justify-between gap-x-6 gap-y-2">
      <Brand />
      <nav aria-label="Área Odds" className="flex min-w-0 overflow-x-auto sm:gap-1">
        {abas.map((aba) => (
          <Link
            key={aba.href}
            href={aba.href}
            aria-current={atual === aba.href ? "page" : undefined}
            className={cn("acao-discreta shrink-0 rounded-full px-2.5 sm:px-3", atual === aba.href && "bg-primary/15 text-primary")}
          >
            {aba.nome}
          </Link>
        ))}
      </nav>
    </header>
  );
}
