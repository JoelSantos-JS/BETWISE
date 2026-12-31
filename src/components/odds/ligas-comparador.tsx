import Link from "next/link";

import type { RespostaJogos } from "@/lib/odds/tipos";
import { cn } from "@/lib/utils";

export function urlComparador(base: string, liga: string, jogo?: string) {
  const consulta = new URLSearchParams();

  if (liga) consulta.set("liga", liga);
  if (jogo) consulta.set("jogo", jogo);

  const busca = consulta.toString();

  return `${base}/comparador${busca ? `?${busca}` : ""}`;
}

/** Ligas com jogo, em botões: a lista de jogos fica sempre logo abaixo. */
export function LigasComparador({ ligas, liga, base }: { ligas: RespostaJogos["ligas"]; liga: string; base: string }) {
  const comJogo = ligas.filter((item) => item.total > 0 || item.id === liga);
  const opcoes = [{ id: "", nome: "Todas", total: ligas.reduce((soma, item) => soma + item.total, 0) }, ...comJogo];

  return (
    <nav aria-label="Ligas" className="-mx-4 flex min-w-0 gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
      {opcoes.map((item) => (
        <Link
          key={item.id}
          href={urlComparador(base, item.id)}
          prefetch={false}
          scroll={false}
          aria-current={item.id === liga ? "page" : undefined}
          className={cn(
            "inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors",
            item.id === liga ? "border-primary bg-primary/15 text-primary" : "border-border bg-card text-muted-foreground hover:text-foreground"
          )}
        >
          {item.nome}
          <span className="numero font-normal opacity-80">{item.total}</span>
        </Link>
      ))}
    </nav>
  );
}
