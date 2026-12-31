import Link from "next/link";
import { ChevronDown } from "lucide-react";

import type { RespostaSuperOdds } from "@/lib/odds/tipos";
import { cn } from "@/lib/utils";
import { idade } from "./formatacao";

export function SituacaoSuperOdds({
  casas,
}: {
  casas: RespostaSuperOdds["casas"];
}) {
  if (!casas.length) return null;

  const saudaveis = casas.filter(
    (casa) =>
      !casa.erro &&
      casa.pronta &&
      casa.idade != null &&
      casa.idade <= 60000 &&
      !casa.atrasados
  ).length;

  const pendentes = casas.length - saudaveis;

  return (
    <details className="group min-w-0 border-t border-border/80">
      <summary className="flex min-h-14 min-w-0 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 rounded-sm py-2 text-sm [&::-webkit-details-marker]:hidden">
        <span className="font-medium">Leitura das casas</span>
        <span className="numero text-xs text-muted-foreground">
          {saudaveis} de {casas.length} em dia
        </span>

        {pendentes > 0 && (
          <span className="numero text-xs font-medium text-aviso">
            {pendentes} {pendentes === 1 ? "pendência" : "pendências"}
          </span>
        )}

        <ChevronDown
          aria-hidden="true"
          className="ml-auto size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
        />
      </summary>

      <ul className="grid min-w-0 grid-cols-1 gap-x-6 gap-y-4 pb-3 pt-2 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {casas.map((casa) => {
          const alerta =
            Boolean(casa.erro) ||
            casa.idade == null ||
            casa.idade > 60000 ||
            !casa.pronta ||
            casa.atrasados > 0;

          return (
            <li key={casa.id} className="min-w-0 text-xs leading-5">
              <div className="text-sm font-medium [overflow-wrap:anywhere]">
                {casa.nome}
              </div>

              <div
                className={cn(
                  "mt-0.5 tabular-nums [overflow-wrap:anywhere]",
                  alerta ? "text-aviso" : "text-muted-foreground"
                )}
              >
                {casa.erro
                  ? `Sem resposta · ${casa.erro}`
                  : casa.idade == null
                    ? "Lendo…"
                    : `Lida há ${idade(casa.idade)}`}
                {!casa.erro && casa.idade != null && !casa.pronta
                  ? " · Preparando"
                  : ""}
                {casa.atrasados > 0 &&
                  ` · ${casa.atrasados} ${
                    casa.atrasados === 1 ? "jogo sem resposta" : "jogos sem resposta"
                  }`}
              </div>
            </li>
          );
        })}
      </ul>

      <Link href="/dashboard/odds/casas" className="link-acao">
        Ver situação completa
      </Link>
    </details>
  );
}
