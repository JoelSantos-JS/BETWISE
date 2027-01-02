import { RostosSuperOdd } from "@/components/odds/vale-superodd";
import { formaDe, textoDaEntrada, APOSTAS_PARA_PESAR, JANELAS, type Janelas, type NoMes, type Sugestao } from "@/lib/odds/sugestoes";
import type { EvalData } from "@/lib/bets/evaluate";
import { cn } from "@/lib/utils";
import type { Rosto } from "@/lib/odds/vale";
import { horario, odd, porcentagem } from "./formatacao";
import { IconeCasa } from "./icone-casa";
import { LinkCasa } from "./leitura-odds";

const inteiro = (chance: number) => `${Math.round(chance * 100)}%`;
const COR_FORCA = { "Muito forte": "border-ganho/50 bg-ganho/10 text-ganho", Forte: "border-primary/50 bg-primary/10 text-foreground", Boa: "border-border text-foreground" };

/** Uma linha da tabela: quantas vezes bateu em 5, 10, 15 e 20 jogos. */
function LinhaJogos({ nome, janelas, total = false }: { nome: string; janelas: Janelas; total?: boolean }) {
  return (
    <tr className={cn(total && "border-t border-border/60")}>
      <th scope="row" className={cn("min-w-0 pr-2 text-left [overflow-wrap:anywhere]", total ? "font-semibold" : "font-normal")}>{nome}</th>
      {janelas.map(([bateu, jogos], i) => (
        <td key={JANELAS[i]} className={cn("whitespace-nowrap text-right", i === JANELAS.length - 1 ? "font-semibold" : "text-muted-foreground")}>{bateu}/{jogos}</td>
      ))}
    </tr>
  );
}

function rostosDe({ entrada: e, jogo }: Sugestao, dados: EvalData | null | undefined): Rosto[] {
  if (e.jogador) return [{ nome: e.jogador, imagem: dados?.kind === "nba" ? dados.form.prop.headshot ?? null : null, foto: true }];
  const form = formaDe(dados);
  const times: Rosto[] = [{ nome: jogo.mandante, imagem: form?.team1.logo ?? null, foto: false }, { nome: jogo.visitante, imagem: form?.team2.logo ?? null, foto: false }];
  return e.alvo === "casa" ? [times[0]] : e.alvo === "fora" ? [times[1]] : times;
}

/** "11 de 16 (69%)" */
export const acertos = (t: NoMes) => `${t.greens} de ${t.apostas} (${inteiro(t.greens / t.apostas)})`;

/** Uma sugestão: a aposta, a melhor odd, se a odd paga a chance e quantas vezes bateu. */
export function ItemSugestao({ item, dados, mes }: { item: Sugestao; dados: EvalData | null | undefined; mes?: string }) {
  const { entrada: e, jogo, historico } = item;
  const casas = [e.casaNome, ...e.iguais];
  const [bateu, jogos] = item.total[JANELAS.length - 1];

  return (
    <article className="superficie flex min-w-0 flex-col gap-3 rounded-2xl border border-border/70 p-4">
      <div className="flex min-w-0 items-center gap-2 text-sm font-semibold">
        <IconeCasa id={e.casa} nome={e.casaNome} tamanho="p" />
        <span className="min-w-0 [overflow-wrap:anywhere]">{casas.slice(0, 2).join(" + ")}{casas.length > 2 && ` +${casas.length - 2}`}</span>
        {e.emPausa && <span className="text-xs font-medium text-aviso">casa em pausa</span>}
      </div>

      <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3">
        <RostosSuperOdd rostos={rostosDe(item, dados)} />
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold leading-5 [overflow-wrap:anywhere]">{textoDaEntrada(jogo, e)}</h3>
          <p className="mt-0.5 text-[13px] leading-5 text-muted-foreground [overflow-wrap:anywhere]">{jogo.jogo}</p>
          <p className="numero text-xs leading-5 text-muted-foreground">{jogo.liga} · {horario(jogo.inicio)}</p>
        </div>
        <span className="numero text-2xl font-semibold leading-none text-odds">{odd(e.odd)}</span>
      </div>

      <div className="min-w-0 space-y-1.5 border-t border-border/60 pt-2.5 text-[13px] leading-5">
        <p className="numero flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className={cn("rounded-full border px-2 text-xs font-semibold leading-5", COR_FORCA[item.forca])}>{item.forca}</span>
          <span><span className="font-semibold">{inteiro(bateu / jogos)}</span> de acerto em 20 jogos</span>
        </p>
        <table className="w-full tabular-nums">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="text-left font-normal">Bateu nos últimos</th>
              {JANELAS.map((n) => <th key={n} scope="col" className="w-11 text-right font-normal">{n}</th>)}
            </tr>
          </thead>
          <tbody>
            {item.jogos.map((linha) => <LinhaJogos key={linha.name} nome={linha.name} janelas={linha.janelas} />)}
            {item.jogos.length > 1 && <LinhaJogos nome="Total" janelas={item.total} total />}
          </tbody>
        </table>
        <p className="numero flex flex-wrap items-baseline gap-x-2">
          <span className={cn("font-semibold", item.vale ? "text-ganho" : "text-aviso")}>{item.vale ? "Vale" : "Odd baixa"}</span>
          <span className="text-muted-foreground">chance {inteiro(item.chance)}, a odd pede {inteiro(item.pede)}</span>
        </p>
        {e.justa && (
          <p className="numero text-muted-foreground" title="A odd sem a margem da casa, pelos dois lados da mesma linha">
            Odd justa {odd(e.justa.odd)} ({porcentagem((e.odd / e.justa.odd - 1) * 100)}) · {e.justa.fonte}
          </p>
        )}
        {historico && (
          <p className="numero text-muted-foreground">
            Você em {mes}, {historico.nome}: <span className="text-foreground">{acertos(historico)}</span>
            {historico.apostas < APOSTAS_PARA_PESAR && ", poucas para pesar"}
          </p>
        )}
        {item.avisos.map((a) => <p key={a} className="text-aviso">{a}</p>)}
      </div>

      {e.link && (
        <LinkCasa endereco={e.link} nome={e.casaNome} className="-mb-1 mt-auto self-end text-sm">Abrir na {e.casaNome}</LinkCasa>
      )}
    </article>
  );
}
