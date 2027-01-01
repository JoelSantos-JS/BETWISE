import { useMemo, type RefObject } from "react";

import { Badge } from "@/components/results/badge";
import type { Hits } from "@/lib/bets/evaluate";
import type { SuperOdd } from "@/lib/odds/tipos";
import { useJogosDaOferta } from "@/lib/odds/usar-vale";
import { NOME_VALE, pedidoDaOferta, responder, rostos, valePelaJusta, type Rosto, type Vale } from "@/lib/odds/vale";
import { cn } from "@/lib/utils";
import { odd, porcentagem } from "./formatacao";

const COR: Record<Vale, string> = { vale: "text-ganho", limite: "text-aviso", nao: "text-perda" };

const conta = ([bateu, jogos]: Hits) => (jogos ? `${bateu}/${jogos}` : "—");
const inteiro = (chance: number) => `${Math.round(chance * 100)}%`;

/** Os jogos recentes, as fotos e a conta da oferta, buscados quando o cartão aparece na tela. */
export function useConferencia(item: SuperOdd, alvo: RefObject<HTMLElement | null>, primeiro: boolean) {
  const { jogo, esporteId, inicio, pernas } = item;
  const textoPernas = JSON.stringify(pernas);
  const pedido = useMemo(
    () => pedidoDaOferta({ jogo, esporteId, inicio, pernas: JSON.parse(textoPernas) }),
    [jogo, esporteId, inicio, textoPernas]
  );
  const dados = useJogosDaOferta(pedido, alvo, primeiro);
  const resposta = useMemo(() => (pedido?.betType && dados ? responder(pedido, item.odd, dados) : null), [pedido, dados, item.odd]);
  const fotos = useMemo(() => rostos(jogo, pedido, dados), [jogo, pedido, dados]);
  return { confere: Boolean(pedido?.betType), dados, resposta, rostos: fotos };
}
type Conferencia = ReturnType<typeof useConferencia>;

/** Foto do jogador com o escudo no canto, ou o escudo do time (dois, quando a aposta é do jogo). Sem imagem, as iniciais. */
export function RostosSuperOdd({ rostos: [um, dois] }: { rostos: Rosto[] }) {
  if (!um) return <span />;
  if (dois) {
    return (
      <div className="relative h-11 w-12 shrink-0" aria-hidden="true">
        <Badge src={um.imagem} name={um.nome} className="absolute left-0 top-0 size-8 text-[10px]" />
        <Badge src={dois.imagem} name={dois.nome} className="absolute bottom-0 right-0 size-8 text-[10px] ring-2 ring-card" />
      </div>
    );
  }
  return (
    <div className="relative size-11 shrink-0" aria-hidden="true">
      <Badge src={um.imagem} name={um.nome} photo={um.foto} className="size-11 text-xs" />
      {um.escudo && <Badge src={um.escudo} name="" className="absolute -bottom-1 -right-1 size-5 bg-card text-[8px] ring-2 ring-card" />}
    </div>
  );
}

/** A odd vale? Pela odd justa do mercado; sem ela, pelos jogos recentes. Embaixo, quantas vezes bateu. */
export function ValeSuperOdd({ item, conferencia: { confere, dados, resposta } }: { item: SuperOdd; conferencia: Conferencia }) {
  const justo = item.justo;
  const vale = justo ? valePelaJusta(justo.valor) : resposta?.vale ?? null;
  const carregando = confere && dados === undefined;

  if (!justo && !confere) return null;

  return (
    <div className="min-w-0 space-y-1 border-t border-border/60 pt-2 text-[13px] leading-5">
      {(justo || vale) && (
        <p className="numero flex min-w-0 flex-wrap items-baseline gap-x-2">
          {vale && <span className={cn("font-semibold", COR[vale])}>{NOME_VALE[vale]}{justo ? "" : " pelos jogos"}</span>}
          {justo ? (
            <span className="text-muted-foreground" title="A odd sem a margem da casa, calculada pelos dois lados da mesma linha">
              Odd justa {odd(justo.odd)} ({porcentagem(justo.valor)}) · {justo.fonte}
            </span>
          ) : (
            resposta?.chance != null && resposta.pede != null && (
              <span className="text-muted-foreground" title="Estimativa pelos últimos jogos na ESPN">
                chance {inteiro(resposta.chance)}, a odd pede {inteiro(resposta.pede)}
              </span>
            )
          )}
        </p>
      )}

      {resposta && resposta.jogos.length > 0 && (
        <table className="w-full tabular-nums">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="text-left font-normal">Bateu nos últimos</th>
              <th scope="col" className="w-14 text-right font-normal">10 jogos</th>
              <th scope="col" className="w-14 text-right font-normal">5 jogos</th>
            </tr>
          </thead>
          <tbody>
            {resposta.jogos.map((linha) => (
              <tr key={linha.name}>
                <td className="min-w-0 pr-2 [overflow-wrap:anywhere]">{linha.name}</td>
                <td className="text-right font-semibold">{conta(linha.last10)}</td>
                <td className="text-right font-semibold">{conta(linha.last5)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {carregando && <p className="text-muted-foreground">Buscando os últimos jogos…</p>}
      {!carregando && !resposta?.jogos.length && confere && <p className="text-muted-foreground">{dados === null ? "Não consegui buscar os últimos jogos agora." : "Sem jogos recentes na ESPN para conferir."}</p>}
    </div>
  );
}
