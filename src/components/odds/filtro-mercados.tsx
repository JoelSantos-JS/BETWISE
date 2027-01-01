"use client";

import type { Esporte, MercadosLidos, Surebet } from "@/lib/odds/tipos";
import { cn } from "@/lib/utils";

export type FiltroEsporte = Esporte | "todos";

const esportes: { id: FiltroEsporte; nome: string }[] = [
  { id: "todos", nome: "Todos" },
  { id: "futebol", nome: "Futebol" },
  { id: "basquete", nome: "Basquete" },
];

const mercados: { id: string; nome: string }[] = [
  { id: "todos", nome: "Todos os mercados" },
  { id: "resultado", nome: "Resultado 1X2" },
  { id: "handicap", nome: "Handicap" },
  { id: "gols", nome: "Gols" },
  { id: "escanteios", nome: "Escanteios" },
  { id: "faltas", nome: "Faltas" },
  { id: "cartoes", nome: "Cartões" },
  { id: "chutes", nome: "Chutes e impedimentos" },
  { id: "pontos", nome: "Pontos" },
];

const esporteDe = (item: Surebet): Esporte => item.esporte ?? "futebol";
/** As surebets de 1/X/2 e o duplo green vêm sem filtro. */
const mercadoDe = (item: Surebet) => item.filtro ?? "resultado";

export function filtrar(itens: Surebet[], esporte: FiltroEsporte, mercado: string) {
  return itens.filter((item) => (esporte === "todos" || esporteDe(item) === esporte) && (mercado === "todos" || mercadoDe(item) === mercado));
}

function Opcao({ ativa, nome, total, aoTocar }: { ativa: boolean; nome: string; total?: number; aoTocar: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={ativa}
      onClick={aoTocar}
      className={cn(
        "inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        ativa ? "border-primary/60 bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:text-foreground"
      )}
    >
      {nome}
      {total !== undefined && <span className="numero text-muted-foreground">{total}</span>}
    </button>
  );
}

interface FiltroMercadosProps {
  itens: Surebet[];
  esporte: FiltroEsporte;
  mercado: string;
  mudar: (esporte: FiltroEsporte, mercado: string) => void;
}

/** Mostra só os mercados que têm alguma entrada agora, com a quantidade. */
export function FiltroMercados({ itens, esporte, mercado, mudar }: FiltroMercadosProps) {
  const visiveis = mercados.filter((m) => m.id === "todos" || m.id === mercado || filtrar(itens, esporte, m.id).length > 0);

  return (
    <div className="min-w-0 space-y-2">
      <div role="group" aria-label="Esporte" className="flex min-w-0 flex-wrap gap-2">
        {esportes.map((e) => (
          <Opcao key={e.id} ativa={esporte === e.id} nome={e.nome} total={filtrar(itens, e.id, "todos").length} aoTocar={() => mudar(e.id, "todos")} />
        ))}
      </div>
      <div role="group" aria-label="Mercado" className="flex min-w-0 flex-wrap gap-2">
        {visiveis.map((m) => (
          <Opcao key={m.id} ativa={mercado === m.id} nome={m.nome} total={m.id === "todos" ? undefined : filtrar(itens, esporte, m.id).length} aoTocar={() => mudar(esporte, m.id)} />
        ))}
      </div>
    </div>
  );
}

/** O que cada casa mandou além do resultado, para não parecer que "nenhuma surebet" quer dizer "li tudo". */
export function MercadosPorCasa({ lidos }: { lidos: MercadosLidos[] }) {
  return (
    <details className="superficie group px-4 sm:px-5">
      <summary className="flex min-h-12 cursor-pointer list-none flex-wrap items-center justify-between gap-x-3 py-2 text-sm font-medium [&::-webkit-details-marker]:hidden">
        <span>Mercados lidos agora</span>
        <span className="text-primary group-open:hidden">Ver por casa</span>
        <span className="hidden text-primary group-open:inline">Fechar</span>
      </summary>
      {lidos.length ? (
        <ul className="space-y-2 pb-4 text-sm leading-5">
          {lidos.map((item) => (
            <li key={`${item.casa}-${item.esporte}`} className="min-w-0 [overflow-wrap:anywhere]">
              <span className="font-medium">{item.nome}</span>
              <span className="text-muted-foreground">
                {" "}· {item.esporte}, {item.jogos} {item.jogos === 1 ? "jogo" : "jogos"}: {item.tipos.join(", ")}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="pb-4 text-sm leading-5 text-muted-foreground">Por enquanto as casas só mandaram o resultado final.</p>
      )}
    </details>
  );
}
