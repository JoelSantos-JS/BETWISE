import { Progress } from "@/components/ui/progress";
import { Numero } from "@/components/base";
import type { SuperOdd } from "@/lib/odds/tipos";
import { cn } from "@/lib/utils";
import { horario, idade, odd, porcentagem } from "./formatacao";
import { recente, temSurebet } from "./filtros-superodds";
import { LinkCasa } from "./leitura-odds";

interface ItemProps {
  item: SuperOdd;
  agora: number;
  exemplo?: boolean;
}

function Distribuicao({ item }: { item: SuperOdd }) {
  const surebet = item.surebet;

  if (!surebet || !temSurebet(item)) return null;

  return (
    <details className="group/distribuicao mt-1 min-w-0 border-t border-border/70">
      <summary className="flex min-h-10 cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-1 py-1 text-sm [&::-webkit-details-marker]:hidden">
        <span className="numero font-semibold text-ganho">
          Surebet {porcentagem(surebet.lucro)}
        </span>

        {surebet.lucro > 12 && (
          <span className="text-xs font-medium text-aviso">
            Alta demais, confira
          </span>
        )}

        <span className="ml-auto inline-flex items-center gap-2 text-xs text-muted-foreground">
          Distribuição
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="size-3.5 shrink-0 transition-transform group-open/distribuicao:rotate-180"
          >
            <path d="m4 6 4 4 4-4" />
          </svg>
        </span>
      </summary>

      <ul className="space-y-1.5 pb-2 text-xs leading-5">
        <li className="grid min-w-0 grid-cols-[3.75rem_minmax(0,1fr)_auto] items-baseline gap-2">
          <span className="numero font-semibold">
            {porcentagem(surebet.parte * 100, false)}
          </span>
          <span className="min-w-0 text-muted-foreground [overflow-wrap:anywhere]">
            Super Odd · {item.casaNome}
          </span>
          <span className="numero font-medium">{odd(item.odd)}</span>
        </li>

        {surebet.lados.map((lado, indice) => (
          <li
            key={`${lado.casa}-${lado.escolha}-${indice}`}
            className="grid min-w-0 grid-cols-[3.75rem_minmax(0,1fr)_auto] items-baseline gap-2"
          >
            <span className="numero font-semibold">
              {porcentagem(lado.parte * 100, false)}
            </span>
            <span className="min-w-0 text-muted-foreground [overflow-wrap:anywhere]">
              {lado.escolha} · {lado.casaNome}
            </span>
            <span className="numero font-medium">{odd(lado.odd)}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function Limite({ item }: { item: SuperOdd }) {
  const { apostas, limite, esgotada } = item;
  const temLimite = limite != null && limite > 0;

  if (!temLimite && apostas == null && !esgotada) return null;

  const progresso =
    temLimite && apostas != null
      ? Math.max(0, Math.min(100, (apostas / limite) * 100))
      : null;

  return (
    <div className="min-w-0 space-y-1.5">
      {progresso !== null && (
        <Progress
          value={progresso}
          aria-label="Apostas realizadas em relação ao limite"
          className={cn(
            "h-1 bg-secondary",
            esgotada && "[&>div]:bg-muted-foreground",
            !esgotada && "[&>div]:bg-muted-foreground"
          )}
        />
      )}

      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-xs leading-4 text-muted-foreground">
        {apostas != null && (
          <span>
            <Numero valor={apostas} casas={0} />
            {temLimite && (
              <>
                {" de "}
                <Numero valor={limite} casas={0} />
              </>
            )}
            {" apostas feitas"}
          </span>
        )}

        {apostas == null && temLimite && (
          <span>
            Limite de <Numero valor={limite} casas={0} /> apostas
          </span>
        )}

        {esgotada && (
          <span className="font-semibold text-perda">
            Esgotada
          </span>
        )}
      </div>
    </div>
  );
}

export function ItemSuperOdd({ item, agora, exemplo }: ItemProps) {
  const nova = recente(item, agora);
  const destaque = nova && !item.esgotada;

  return (
    <article
      className={cn(
        "superficie grid min-w-0 grid-rows-[auto_auto_1fr_auto] gap-y-2 px-4 py-3.5 [overflow-wrap:anywhere] md:row-span-4 md:grid-rows-subgrid",
        destaque && "bg-popover",
        item.esgotada && "bg-background ring-1 ring-inset ring-border"
      )}
    >
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <span className="min-w-0 text-sm font-semibold leading-5 tracking-tight">
          {item.casas.join(" + ") || item.casaNome}
        </span>

        {destaque && item.novaEm != null && (
          <span className="numero ml-auto text-xs font-medium leading-5 text-primary">
            {item.subiuDe != null ? "Subiu" : "Lançada"} há{" "}
            {idade(agora - item.novaEm)}
          </span>
        )}
      </div>

      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3">
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold leading-5 tracking-[-0.02em]">
            {item.jogo}
          </h3>

          <div className="mt-1 flex min-w-0 flex-wrap gap-x-2 gap-y-0.5 text-xs leading-4 text-muted-foreground">
            <span className="min-w-0">{item.liga}</span>
            <span className="tabular-nums">{horario(item.inicio)}</span>
          </div>
        </div>

        <div className="flex min-w-0 max-w-28 flex-col items-end text-right">
          <Numero
            valor={item.odd}
            casas={2}
            cor={item.esgotada ? "neutra" : "odds"}
            className="text-[28px] font-semibold leading-none tracking-[-0.045em] sm:text-[30px]"
          />
          <div className="mt-1 flex flex-wrap items-baseline justify-end gap-x-1.5 text-xs leading-4 tabular-nums">
            <s className="text-muted-foreground">{odd(item.base)}</s>
            <span
              className={cn(
                "font-semibold",
                item.aumento >= 0 ? "text-ganho" : "text-perda"
              )}
            >
              {porcentagem(item.aumento)}
            </span>
          </div>
        </div>
      </div>

      <div className="min-w-0 space-y-1.5">
        {item.pernas.length > 0 && (
          <ul className="space-y-1 text-[13px] leading-5">
            {item.pernas.map((perna, indice) => (
              <li
                key={`${perna.mercado}-${perna.escolha}-${indice}`}
                className="min-w-0 [overflow-wrap:anywhere]"
              >
                <span className="font-medium">{perna.escolha}</span>
                {perna.mercado && (
                  <span className="text-muted-foreground"> · {perna.mercado}</span>
                )}
              </li>
            ))}
          </ul>
        )}

        {(item.golden || item.selo || item.novosJogadores) && (
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-1 text-xs leading-4">
            {(item.golden || item.selo) && (
              <span
                className={cn(
                  "min-w-0 font-medium [overflow-wrap:anywhere]",
                  item.golden ? "text-aviso" : "text-muted-foreground"
                )}
              >
                {item.golden && !item.selo.toLowerCase().includes("golden")
                  ? `Golden${item.selo ? ` · ${item.selo}` : ""}`
                  : item.selo}
              </span>
            )}

            {item.novosJogadores && (
              <span className="font-medium text-aviso">Só conta nova</span>
            )}
          </div>
        )}

        {item.subiuDe != null && (
          <p className="numero text-xs leading-4 text-muted-foreground">
            Subiu de {odd(item.subiuDe)} para {odd(item.odd)}
          </p>
        )}
      </div>

      <div className="min-w-0 self-start">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <div className="min-w-0 flex-1 basis-36">
            <Limite item={item} />
          </div>

          {!item.esgotada && !exemplo && (
            <LinkCasa
              endereco={item.link}
              nome={item.casaNome}
              className="ml-auto shrink-0 text-xs"
            />
          )}
        </div>

        <Distribuicao item={item} />
      </div>
    </article>
  );
}
