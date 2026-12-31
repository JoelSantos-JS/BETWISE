"use client";

import { useState } from "react";

import {
  Dinheiro,
  EstadoVazio,
  Numero,
} from "@/components/base";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Surebet } from "@/lib/odds/tipos";

import {
  dividirTotal,
  horario,
  nomesResultados,
  numeroDigitado,
  odd,
  porcentagem,
  tipoOdd,
} from "./formatacao";

interface ListaSurebetsProps {
  itens: Surebet[];
  mostrarJogo?: boolean;
}

export function ListaSurebets({
  itens,
  mostrarJogo = true,
}: ListaSurebetsProps) {
  const [entrada, definirEntrada] = useState("");
  const valor = numeroDigitado(entrada);
  const total = valor != null && valor > 0 ? valor : null;
  const invalido = entrada.trim() !== "" && total === null;

  return (
    <div className="min-w-0 space-y-5">
      <div className="flex min-w-0 flex-wrap items-end gap-x-4 gap-y-2">
        <div className="w-full min-w-0 space-y-1.5 sm:max-w-60">
          <Label htmlFor="surebet-total" className="text-sm font-medium">
            Total a distribuir
          </Label>

          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-medium text-muted-foreground">
              R$
            </span>

            <Input
              id="surebet-total"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0,00"
              maxLength={16}
              value={entrada}
              aria-invalid={invalido}
              aria-describedby="surebet-ajuda"
              className="h-11 rounded-lg border-input bg-card pl-10 text-right text-base font-semibold tabular-nums aria-[invalid=true]:border-perda"
              onChange={(evento) => definirEntrada(evento.target.value)}
              onBlur={() => {
                if (total !== null) {
                  definirEntrada(
                    total.toLocaleString("pt-BR", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })
                  );
                }
              }}
            />
          </div>
        </div>

        <p
          id="surebet-ajuda"
          className={
            invalido
              ? "min-w-0 text-sm leading-5 text-perda sm:pb-3"
              : "min-w-0 max-w-md text-xs leading-5 text-muted-foreground sm:pb-3"
          }
        >
          {invalido
            ? "Informe um valor maior que zero, com até duas casas decimais."
            : "Digite o total para ver quanto colocar em cada perna."}
        </p>
      </div>

      {!itens.length ? (
        <EstadoVazio
          className="superficie py-8"
          titulo="Nenhuma surebet disponível"
          descricao="A lista será atualizada automaticamente."
        />
      ) : (
        <div className="grid min-w-0 grid-cols-1 gap-3 xl:grid-cols-2 min-[1800px]:grid-cols-3">
          {itens.map((item, indice) => {
            const valores = total !== null ? dividirTotal(item.pernas.map((perna) => perna.fracao), total) : null;
            const lucroMinimo = valores && total !== null ? Math.min(...item.pernas.map((perna, i) => valores[i] * perna.odd)) - total : null;

            return (
            <article
              key={`${item.jogo}-${item.inicio}-${indice}`}
              className="superficie flex min-w-0 flex-col px-4 py-4 sm:px-5 sm:py-5"
            >
              <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-4 gap-y-2">
                <div className="min-w-0 flex-1 basis-36">
                  {mostrarJogo && (
                    <h3 className="text-[15px] font-semibold leading-5 tracking-tight [overflow-wrap:anywhere] sm:text-base">
                      {item.jogo}
                    </h3>
                  )}

                  <div className="mt-1 flex min-w-0 flex-wrap gap-x-2.5 gap-y-0.5 text-xs leading-5 text-muted-foreground">
                    {mostrarJogo && (
                      <>
                        <span className="min-w-0 [overflow-wrap:anywhere]">
                          {item.liga}
                        </span>
                        <span className="tabular-nums">{horario(item.inicio)}</span>
                      </>
                    )}
                    <span className="tabular-nums">
                      {item.casas} {item.casas === 1 ? "casa" : "casas"}
                    </span>
                  </div>
                </div>

                <div className="ml-auto min-w-0 text-right">
                  <div className="mb-0.5 text-xs font-medium text-muted-foreground">ROI</div>
                  <Numero
                    valor={item.roi}
                    formato="porcentagem"
                    casas={2}
                    cor="sinal"
                    className="text-[26px] font-semibold leading-tight tracking-[-0.04em] sm:text-[28px]"
                  />
                </div>
              </div>

              {item.roi > 12 && (
                <p className="mt-2 text-xs font-medium leading-5 text-aviso">
                  Alta demais, confira as condições de cada perna.
                </p>
              )}

              <ul className="mt-3 min-w-0 flex-1 divide-y divide-border/70 border-t border-border/70">
                {item.pernas.map((perna, posicao) => (
                  <li
                    key={`${perna.casa}-${perna.resultado}-${posicao}`}
                    className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,40%)] items-center gap-3 py-2.5 last:pb-0"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm leading-5">
                        <span className="font-medium">
                          {perna.resultado} · {nomesResultados[perna.resultado]}
                        </span>
                        <span className="numero font-semibold text-foreground">
                          {odd(perna.odd)}
                        </span>
                      </div>

                      <div className="flex min-w-0 flex-wrap gap-x-2 text-xs leading-5 text-muted-foreground">
                        <span className="min-w-0 [overflow-wrap:anywhere]">
                          {perna.casaNome || perna.casa}
                        </span>
                        <span className="font-medium">
                          {tipoOdd(perna.tipo)}
                        </span>
                      </div>
                    </div>

                    <div className="min-w-0 text-right">
                      <div className="numero text-base font-semibold leading-5">
                        {total !== null ? (
                          <Dinheiro valor={valores?.[posicao]} />
                        ) : (
                          <span>{porcentagem(perna.fracao * 100, false)}</span>
                        )}
                      </div>

                      {total !== null && (
                        <div className="numero mt-1 text-xs text-muted-foreground">
                          {porcentagem(perna.fracao * 100, false)}
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              {lucroMinimo !== null && (
                <p className="mt-3 flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-t border-border/70 pt-3 text-xs leading-5 text-muted-foreground">
                  <span>Lucro mínimo com estes valores{" "}</span>
                  <Dinheiro valor={lucroMinimo} cor="sinal" className="ml-auto text-lg font-semibold" />
                </p>
              )}
            </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
