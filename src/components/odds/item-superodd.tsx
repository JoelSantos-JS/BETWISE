import { useRef } from "react";

import { Progress } from "@/components/ui/progress";
import { Dinheiro, Numero } from "@/components/base";
import type { SuperOdd } from "@/lib/odds/tipos";
import { cn } from "@/lib/utils";
import { horario, idade, odd, porcentagem } from "./formatacao";
import { recente, temSurebet } from "./filtros-superodds";
import { IconeCasa } from "./icone-casa";
import { LinkCasa } from "./leitura-odds";
import { RostosSuperOdd, useConferencia, ValeSuperOdd } from "./vale-superodd";

interface ItemProps {
  item: SuperOdd;
  agora: number;
  valor: number | null;
}

/** Uma linha por casa: onde marcar, a odd e quanto colocar. */
function Distribuicao({ item, valor, agora }: { item: SuperOdd; valor: number | null; agora: number }) {
  const surebet = item.surebet;

  if (!surebet || !temSurebet(item)) return null;

  const linhas = [
    { casa: item.casa ?? item.ids[0], casaNome: item.casaNome, escolha: "Super Odd", odd: item.odd, parte: surebet.parte, link: item.link, lido: null, emPausa: false },
    ...surebet.lados,
  ];
  const valores = valor === null ? null : linhas.map((linha, i) => (i ? Math.round((valor * linha.parte * 100) / surebet.parte) / 100 : valor));
  const total = valores ? valores.reduce((a, b) => a + b, 0) : 0;
  const lucro = valores ? Math.min(...linhas.map((linha, i) => linha.odd * valores[i])) - total : 0;

  return (
    <div className="mt-3 min-w-0 rounded-xl bg-ganho/10 px-3 py-2.5">
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className="numero font-semibold text-ganho">Surebet {porcentagem(surebet.lucro)}</span>
        {valores && <span className="text-muted-foreground">Lucro <Dinheiro valor={lucro} cor="sinal" className="font-semibold" /></span>}
        {surebet.lucro > 12 && <span className="font-medium text-aviso">Alta demais, confira</span>}
      </div>

      <ul className="mt-1.5 space-y-1.5 text-sm leading-5">
        {linhas.map((linha, indice) => (
          <li key={`${linha.casa}-${linha.escolha}-${indice}`} className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2">
            <IconeCasa id={linha.casa} nome={linha.casaNome} tamanho="p" />
            <span className="min-w-0 [overflow-wrap:anywhere]">
              {linha.escolha} <span className="text-muted-foreground">· {linha.casaNome}</span>
              {linha.lido != null && <span className="block text-xs leading-4 tabular-nums text-muted-foreground">lida há {idade(agora - linha.lido)}</span>}
              {linha.emPausa && <span className="block text-xs leading-4 text-aviso">casa em pausa</span>}
            </span>
            <span className="numero text-right">
              <span className="font-semibold text-odds">{odd(linha.odd)}</span>
              <span className="ml-2 inline-block min-w-14 font-medium">
                {valores ? <Dinheiro valor={valores[indice]} /> : porcentagem(linha.parte * 100, false)}
              </span>
            </span>
          </li>
        ))}
      </ul>
      {surebet.lados[0]?.link && (
        <LinkCasa endereco={surebet.lados[0].link} nome={surebet.lados[0].casaNome} className="min-h-9 text-sm">
          Abrir na {surebet.lados[0].casaNome}
        </LinkCasa>
      )}
    </div>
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

      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-[13px] leading-5 text-muted-foreground">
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

export function ItemSuperOdd({ item, agora, valor }: ItemProps) {
  const nova = recente(item, agora);
  const destaque = nova && !item.esgotada;
  const cartao = useRef<HTMLElement>(null);
  const conferencia = useConferencia(item, cartao, destaque);

  return (
    <article
      ref={cartao}
      className={cn(
        "superficie grid min-w-0 grid-rows-[auto_auto_1fr_auto] gap-y-2 px-4 py-3.5 [overflow-wrap:anywhere] md:row-span-4 md:grid-rows-subgrid",
        destaque && "bg-popover",
        item.esgotada && "bg-background ring-1 ring-inset ring-border"
      )}
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <span className="flex min-w-0 items-center gap-2 text-sm font-semibold leading-5 tracking-tight">
          <span className="flex shrink-0 -space-x-1.5">
            {item.ids.map((id, n) => <IconeCasa key={id} id={id} nome={item.casas[n] ?? item.casaNome} tamanho="p" />)}
          </span>
          {item.casas.join(" + ") || item.casaNome}
        </span>

        {destaque && item.novaEm != null && (
          <span className="numero ml-auto text-xs font-medium leading-5 text-primary">
            {item.subiuDe != null ? "Subiu" : "Lançada"} há{" "}
            {idade(agora - item.novaEm)}
          </span>
        )}
      </div>

      <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3">
        <RostosSuperOdd rostos={conferencia.rostos} />

        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold leading-5 tracking-[-0.02em]">
            {item.jogo}
          </h3>

          <div className="mt-1 flex min-w-0 flex-wrap gap-x-2 gap-y-0.5 text-[13px] leading-5 text-muted-foreground">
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
          <div className="mt-1 flex flex-wrap items-baseline justify-end gap-x-1.5 text-[13px] leading-5 tabular-nums">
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
          <ul className="space-y-1 text-sm leading-5">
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
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-1 text-[13px] leading-5">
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
          <p className="numero text-[13px] leading-5 text-muted-foreground">
            Subiu de {odd(item.subiuDe)} para {odd(item.odd)}
          </p>
        )}

        {!item.esgotada && <ValeSuperOdd item={item} conferencia={conferencia} />}
      </div>

      <div className="min-w-0 self-start">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <div className="min-w-0 flex-1 basis-36">
            <Limite item={item} />
          </div>

          {!item.esgotada && (
            <LinkCasa
              endereco={item.link}
              nome={item.casaNome}
              className="ml-auto shrink-0 text-sm"
            >
              Abrir na {item.casaNome}
            </LinkCasa>
          )}
        </div>

        <Distribuicao item={item} valor={valor} agora={agora} />
      </div>
    </article>
  );
}
