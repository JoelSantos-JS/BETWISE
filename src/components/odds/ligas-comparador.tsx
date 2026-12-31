import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { EstadoVazio, Lista, Secao } from "@/components/base";
import type { RespostaJogos } from "@/lib/odds/tipos";

export const rotaComparador = "/dashboard/odds/comparador";

export function urlComparador(liga: string, jogo?: string) {
  const consulta = new URLSearchParams();

  if (liga) consulta.set("liga", liga);
  if (jogo) consulta.set("jogo", jogo);

  const busca = consulta.toString();

  return busca ? `${rotaComparador}?${busca}` : rotaComparador;
}

export function LigasComparador({
  ligas,
}: {
  ligas: RespostaJogos["ligas"];
}) {
  if (!ligas.length) {
    return (
      <EstadoVazio
        className="superficie"
        titulo="Nenhuma liga disponível"
        descricao="As ligas aparecerão quando o servidor concluir a leitura."
      />
    );
  }

  const ordenadas = [...ligas].sort(
    (a, b) =>
      Number(b.total > 0) - Number(a.total > 0) ||
      a.nome.localeCompare(b.nome, "pt-BR")
  );

  return (
    <Secao
      titulo="Ligas"
      descricao="Escolha uma liga para comparar as odds dos jogos."
    >
      <Lista
        rotulo="Ligas disponíveis"
        superficie={false}
        className="superficie grid min-w-0 grid-cols-1 gap-x-8 divide-y-0 px-4 py-1 sm:px-5 md:grid-cols-2 xl:gap-x-12 xl:px-6 2xl:grid-cols-3"
      >
        {ordenadas.map((liga) => (
          <li
            key={liga.id}
            className="min-w-0"
          >
            <Link
              href={urlComparador(liga.id)}
              prefetch={false}
              className="group -mx-2 flex min-h-14 min-w-0 items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-muted/60"
            >
              <span className="min-w-0 flex-1 text-sm font-medium leading-5 transition-colors group-hover:text-primary [overflow-wrap:anywhere]">
                {liga.nome}
              </span>

              <span className="inline-flex shrink-0 items-baseline gap-1.5 text-xs text-muted-foreground">
                <span className="numero text-base font-semibold text-foreground">
                  {liga.total.toLocaleString("pt-BR")}
                </span>
                {" "}
                {liga.total === 1 ? "jogo" : "jogos"}
              </span>

              <ChevronRight
                aria-hidden="true"
                className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary"
              />
            </Link>
          </li>
        ))}
      </Lista>
    </Secao>
  );
}
