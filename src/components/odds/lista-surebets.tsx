"use client";

import {
  Dinheiro,
  EstadoVazio,
  Numero,
} from "@/components/base";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { baseDoCaminho } from "@/lib/odds/base";
import type { PernaSurebet, Surebet } from "@/lib/odds/tipos";
import { cn } from "@/lib/utils";

import type { Entrada } from "./entrada-surebet";
import {
  calcularEntrada,
  horario,
  idade,
  lucrosPorCenario,
  nomesResultados,
  odd,
  porcentagem,
  tipoOdd,
} from "./formatacao";
import { IconeCasa } from "./icone-casa";
import { LinkCasa } from "./leitura-odds";
import { urlComparador } from "./ligas-comparador";

interface ListaSurebetsProps {
  itens: Surebet[];
  entrada: Entrada;
  /** Relógio do servidor na hora da resposta: a idade da odd não depende do relógio do aparelho. */
  agora?: number;
  mostrarJogo?: boolean;
  duplo?: boolean;
  /** Texto quando não há nada na lista. */
  vazio?: { titulo: string; descricao: string };
}

/** A coleta é de 3 em 3 minutos: acima de 4, a casa falhou na última volta. */
const VELHA_MS = 4 * 60000;

function Perna({ perna, valor, agora }: { perna: PernaSurebet; valor: number | null; agora?: number }) {
  const tempo = perna.lido && agora ? agora - perna.lido : null;
  const nome = perna.casaNome || perna.casa;

  return (
    <li className="min-w-0 py-3 last:pb-0">
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-sm leading-5">
            <span className="font-medium">
              {perna.escolha ?? `${perna.resultado} · ${nomesResultados[perna.resultado]}`}
            </span>
            {(!perna.escolha || perna.pa) && <span className="text-muted-foreground">{perna.pa ? "P.A." : tipoOdd(perna.tipo)}</span>}
          </div>
          <div className="flex min-w-0 items-center gap-2">
            <IconeCasa id={perna.casa} nome={nome} tamanho="p" />
            {perna.link ? (
              <LinkCasa endereco={perna.link} nome={perna.noJogo ? `o jogo na ${nome}` : nome} className="min-h-8 min-w-0 text-[15px] font-semibold">
                {nome}
              </LinkCasa>
            ) : (
              <span className="min-w-0 text-[15px] font-semibold leading-8 [overflow-wrap:anywhere]">{nome}</span>
            )}
          </div>
        </div>

        <div className="min-w-0 text-right">
          <div className="numero text-xl font-semibold leading-6 text-odds">{odd(perna.odd)}</div>
          <div className="numero mt-0.5 text-base font-semibold leading-6">
            {valor !== null ? <Dinheiro valor={valor} /> : porcentagem(perna.fracao * 100, false)}
          </div>
        </div>
      </div>

      <div className="flex min-w-0 flex-wrap gap-x-3 text-sm leading-5 text-muted-foreground">
        {tempo !== null && (
          <span className={cn("tabular-nums", tempo > VELHA_MS && "font-medium text-aviso")}>lida há {idade(tempo)}</span>
        )}
        {perna.emPausa && <span className="font-medium text-aviso">casa em pausa</span>}
        {perna.minima != null && perna.minima < perna.odd && (
          <span className="tabular-nums">fecha até {odd(Math.ceil(perna.minima * 100) / 100)}</span>
        )}
        {perna.iguais && perna.iguais.length > 0 && (
          <span className="min-w-0 [overflow-wrap:anywhere]">mesma odd: {perna.iguais.join(", ")}</span>
        )}
      </div>

      {perna.naCasa && <p className="text-sm leading-5 text-muted-foreground [overflow-wrap:anywhere]">Na casa: {perna.naCasa}</p>}

      {perna.invertido && (
        <p className="mt-1 text-sm font-medium leading-5 text-aviso">
          Nesta casa os times estão na ordem contrária
          {perna.escolha || perna.resultado === "X" ? "." : `: marque o ${perna.resultado === "1" ? "2" : "1"}.`}
        </p>
      )}
      {perna.acima != null && perna.acima >= 15 && (
        <p className="mt-1 text-sm font-medium leading-5 text-aviso">
          {porcentagem(perna.acima, false)} acima das outras casas: confira esta primeiro.
        </p>
      )}
    </li>
  );
}

export function ListaSurebets({
  itens,
  entrada,
  agora,
  mostrarJogo = true,
  duplo = false,
  vazio,
}: ListaSurebetsProps) {
  const base = baseDoCaminho(usePathname());
  if (!itens.length) {
    return (
      <EstadoVazio
        className="superficie py-8"
        titulo={vazio ? vazio.titulo : duplo ? "Nenhum duplo com custo de até 6%" : "Nenhuma surebet agora"}
        descricao={vazio ? vazio.descricao : duplo ? "Precisa de P.A. no 1 e no 2 em casas diferentes." : "A lista atualiza sozinha."}
      />
    );
  }

  return (
    <div className="grid min-w-0 grid-cols-1 gap-3 xl:grid-cols-2 min-[1800px]:grid-cols-3">
      {itens.map((item, indice) => {
        // "Valor no X" não existe numa entrada de dois lados
        const serve = entrada.alvo === "total" || item.pernas.some((perna) => perna.resultado === entrada.alvo);
        const conta = entrada.valor !== null && serve ? calcularEntrada(item.pernas, entrada.valor, entrada.alvo, entrada.passo) : null;
        const intervalo = item.tipo === "intervalo";
        const faixas = item.cenarios && item.cenarios.length > 1 && (intervalo || item.devolve) ? item.cenarios : null;
        const lucros = conta && item.cenarios ? lucrosPorCenario(item.cenarios, conta.valores) : null;
        const lucroMinimo = lucros ? Math.min(...lucros) : conta?.lucroMinimo ?? 0;
        const idDoJogo = item.esporte === "basquete" ? null : item.jogoId ?? item.id;
        const visivel = item.desde && agora ? agora - item.desde : null;

        return (
          <article
            key={item.id ?? `${item.jogo}-${item.inicio}-${indice}`}
            className={cn("superficie flex min-w-0 flex-col px-4 py-4 sm:px-5 sm:py-5", item.suspeita && "border-aviso/60")}
          >
            <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-4 gap-y-2">
              <div className="min-w-0 flex-1 basis-36">
                {mostrarJogo && (
                  <h3 className="text-base font-semibold leading-5 tracking-tight [overflow-wrap:anywhere]">
                    {idDoJogo ? (
                      <Link href={urlComparador(base, "", idDoJogo)} prefetch={false} className="underline-offset-4 hover:text-primary hover:underline">
                        {item.jogo}
                      </Link>
                    ) : item.jogo}
                  </h3>
                )}
                {item.mercado && <p className="mt-0.5 text-sm font-medium leading-5 text-primary [overflow-wrap:anywhere]">{item.mercado}</p>}
                <div className="mt-1 flex min-w-0 flex-wrap gap-x-2.5 text-sm leading-5 text-muted-foreground">
                  {mostrarJogo && (
                    <>
                      <span className="min-w-0 [overflow-wrap:anywhere]">{item.liga}</span>
                      <span className="tabular-nums">{horario(item.inicio)}</span>
                    </>
                  )}
                  {!duplo && visivel !== null && (
                    <span className="tabular-nums">{visivel < 60000 ? "acabou de aparecer" : `no ar há ${idade(visivel)}`}</span>
                  )}
                </div>
              </div>

              <div className="ml-auto min-w-0 text-right">
                <div className="mb-0.5 text-sm font-medium text-muted-foreground">
                  {duplo ? (item.roi < 0 ? "Custo" : "Lucro já na entrada") : intervalo ? "Fora do meio" : "ROI"}
                </div>
                <Numero
                  valor={item.roi}
                  formato="porcentagem"
                  casas={2}
                  cor="sinal"
                  className="text-[26px] font-semibold leading-tight tracking-[-0.04em] sm:text-[28px]"
                />
              </div>
            </div>

            {(item.suspeita || (item.suspeita === undefined && item.roi > 5)) && (
              <p className="mt-2 text-sm font-medium leading-5 text-aviso">
                {intervalo ? "Bom demais: confira a linha, o mercado e a odd em cada casa." : "Alta demais: quase sempre é jogo trocado ou odd velha. Confira cada perna."}
              </p>
            )}
            {item.conferir && <p className="mt-2 text-sm font-medium leading-5 text-aviso">{item.conferir}</p>}

            <ul className="mt-3 min-w-0 flex-1 divide-y divide-border/70 border-t border-border/70">
              {item.pernas.map((perna, posicao) => (
                <Perna
                  key={`${perna.casa}-${perna.resultado}-${posicao}`}
                  perna={perna}
                  valor={conta ? conta.valores[posicao] : null}
                  agora={agora}
                />
              ))}
            </ul>

            {faixas && (
              <dl className="mt-3 grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 border-t border-border/70 pt-3 text-sm leading-6">
                {faixas.map((faixa, n) => (
                  <div key={faixa.quando} className="contents">
                    <dt className="min-w-0 text-muted-foreground [overflow-wrap:anywhere]">{faixa.quando}</dt>
                    <dd className="text-right">
                      {lucros ? (
                        <Dinheiro valor={lucros[n]} cor="sinal" className="font-semibold" />
                      ) : (
                        <Numero valor={faixa.lucro} formato="porcentagem" casas={1} cor="sinal" className="font-semibold" />
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            {intervalo && item.empata != null && (
              <p className="mt-2 text-sm leading-5 text-muted-foreground">
                Empata se cair no meio em {porcentagem(item.empata, false)} das vezes.
              </p>
            )}

            {(conta || item.duplo != null) && (
              <dl className="mt-3 grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-1 border-t border-border/70 pt-3 text-sm leading-6 text-muted-foreground">
                {conta && (
                  <>
                    <dt>Total apostado</dt>
                    <dd className="text-right font-medium text-foreground"><Dinheiro valor={conta.apostado} /></dd>
                    <dt>{duplo && conta.lucroMinimo < 0 ? "Sem duplo, no pior caso" : intervalo ? "No pior caso" : "Lucro mínimo"}</dt>
                    <dd className="text-right"><Dinheiro valor={lucroMinimo} cor="sinal" className="text-lg font-semibold" /></dd>
                  </>
                )}
                {item.duplo != null && (
                  <>
                    <dt>Se der duplo green</dt>
                    <dd className="text-right">
                      {conta ? (
                        <Dinheiro valor={conta.lucroDuplo} cor="sinal" className="text-lg font-semibold" />
                      ) : (
                        <span className="numero text-lg font-semibold text-ganho">{porcentagem(item.duplo)}</span>
                      )}
                    </dd>
                  </>
                )}
              </dl>
            )}
          </article>
        );
      })}
    </div>
  );
}
