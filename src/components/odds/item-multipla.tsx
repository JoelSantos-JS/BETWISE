import { AVISO_PRORROGACAO, textoDaEntrada } from "@/lib/odds/sugestoes";
import type { Multipla } from "@/lib/odds/multiplas";
import { cn } from "@/lib/utils";
import { horario, odd } from "./formatacao";
import { LinkCasa } from "./leitura-odds";

const inteiro = (chance: number) => `${Math.round(chance * 100)}%`;

/** Uma dupla ou tripla: a casa, as pernas, a odd do bilhete e a chance de todas baterem. */
export function ItemMultipla({ item }: { item: Multipla }) {
  const link = item.pernas.find((p) => p.link)?.link;

  return (
    <article className="superficie flex min-w-0 flex-col gap-3 rounded-2xl border border-border/70 p-4">
      <div className="flex min-w-0 items-baseline justify-between gap-3">
        <span className="min-w-0 text-sm font-semibold [overflow-wrap:anywhere]">{item.casa}</span>
        <span className="numero text-2xl font-semibold leading-none text-odds">{odd(item.odd)}</span>
      </div>

      <ul className="min-w-0 space-y-2.5 border-t border-border/60 pt-3">
        {item.pernas.map(({ sugestao: s, odd: daCasa, semProrrogacaoDita }) => {
          const [bateu, jogos] = s.total[3];
          return (
            <li key={`${s.jogo.id}|${s.entrada.id}`} className="flex min-w-0 items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-[15px] font-semibold leading-5 [overflow-wrap:anywhere]">{textoDaEntrada(s.jogo, s.entrada)}</h3>
                <p className="mt-0.5 text-[13px] leading-5 text-muted-foreground [overflow-wrap:anywhere]">{s.jogo.jogo}</p>
                <p className="numero text-xs leading-5 text-muted-foreground">{horario(s.jogo.inicio)} · {inteiro(bateu / jogos)} de acerto em 20 jogos</p>
                {semProrrogacaoDita && <p className="text-xs leading-5 text-aviso">{AVISO_PRORROGACAO}</p>}
              </div>
              <span className="numero shrink-0 text-[15px] font-semibold leading-5">{odd(daCasa)}</span>
            </li>
          );
        })}
      </ul>

      <p className="numero flex flex-wrap items-baseline gap-x-2 border-t border-border/60 pt-2.5 text-[13px] leading-5">
        <span className={cn("font-semibold", item.vale ? "text-ganho" : "text-aviso")}>{item.vale ? "Vale" : "Odd baixa"}</span>
        <span className="text-muted-foreground">
          chance de bater {item.pernas.length === 2 ? "as duas" : "as três"} {inteiro(item.chance)}, a odd pede {inteiro(item.pede)}
        </span>
      </p>

      {link && <LinkCasa endereco={link} nome={item.casa} className="-mb-1 mt-auto self-end text-sm">Abrir na {item.casa}</LinkCasa>}
    </article>
  );
}
