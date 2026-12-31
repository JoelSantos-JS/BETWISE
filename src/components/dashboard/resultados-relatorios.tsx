"use client";

import { ChevronDown } from "lucide-react";

import {
  Dinheiro,
  EstadoVazio,
  GrupoIndicadores,
  Indicador,
  Linha,
  Lista,
  Secao,
  SeloSituacao,
} from "@/components/base";
import {
  calcBetNet,
  type BetsWorkspaceState,
} from "@/components/dashboard/use-bets-workspace";
import { formatDateSafe } from "@/lib/utils";

interface ResultadosRelatoriosProps {
  estado: BetsWorkspaceState;
}

export function ResultadosRelatorios({
  estado,
}: ResultadosRelatoriosProps) {
  const {
    dateFilter,
    profitFilter,
    dayFilter,
    dailyStats,
    monthlyStats,
    boostedBetStats,
  } = estado;

  return (
    <>
      {(dateFilter !== "all" || profitFilter !== "all" || dayFilter.length > 0) && dailyStats.length > 0 && (
        <Secao titulo="Resumo por dia da semana">
          <div className="superficie divide-y divide-border/70 px-4 sm:px-6">
            <div
              aria-hidden="true"
              className="hidden grid-cols-[minmax(5rem,0.65fr)_repeat(5,minmax(0,1fr))] gap-4 py-4 text-right text-xs font-medium text-muted-foreground xl:grid"
            >
              <span className="text-left">Dia</span>
              <span>Apostado</span>
              <span>Ganho realizado</span>
              <span>Retorno realizado</span>
              <span>Perdas</span>
              <span>Saldo final</span>
            </div>

            {dailyStats.map(d => (
              <div key={d.day} className="min-w-0 py-4">
                <div className="grid min-w-0 grid-cols-2 items-start gap-x-4 gap-y-4 sm:grid-cols-3 xl:grid-cols-[minmax(5rem,0.65fr)_repeat(5,minmax(0,1fr))] xl:items-center">
                  <div className="col-span-2 flex min-w-0 flex-wrap items-center justify-between gap-2 sm:col-span-3 xl:col-span-1 xl:block">
                    <h3 className="text-sm font-semibold">{d.label}</h3>
                    <p className="text-xs tabular-nums text-muted-foreground xl:mt-1">
                      {d.count} {d.count === 1 ? "aposta" : "apostas"}
                    </p>
                  </div>

                  <div className="min-w-0 text-sm xl:text-right">
                    <p className="mb-1 text-xs text-muted-foreground xl:sr-only">
                      Apostado
                    </p>
                    <Dinheiro valor={d.totalStaked} />
                  </div>

                  <div className="min-w-0 text-sm xl:text-right">
                    <p className="mb-1 text-xs text-muted-foreground xl:sr-only">
                      Ganho realizado
                    </p>
                    <Dinheiro valor={d.potentialGain} cor="sinal" />
                  </div>

                  <div className="min-w-0 text-sm xl:text-right">
                    <p className="mb-1 text-xs text-muted-foreground xl:sr-only">
                      Retorno realizado
                    </p>
                    <Dinheiro valor={d.potentialPayout} cor="sinal" />
                  </div>

                  <div className="min-w-0 text-sm xl:text-right">
                    <p className="mb-1 text-xs text-muted-foreground xl:sr-only">
                      Perdas
                    </p>
                    <Dinheiro
                      valor={d.lossAmount}
                      cor={d.lossAmount > 0 ? "perda" : "neutra"}
                    />
                  </div>

                  <div className="col-span-2 min-w-0 text-sm sm:col-span-1 xl:text-right">
                    <p className="mb-1 text-xs text-muted-foreground xl:sr-only">
                      Saldo final
                    </p>
                    <Dinheiro
                      valor={d.finalBalance}
                      cor="sinal"
                      className="font-semibold"
                    />
                  </div>
                </div>

                {d.noPaBets.length > 0 && (
                  <div className="mt-4 min-w-0 space-y-1.5">
                    <p className="text-xs font-medium text-aviso">
                      ⚠️ Sem P.A. em alguma perna:
                    </p>
                    <ul className="space-y-1 text-xs leading-5 text-muted-foreground">
                      {d.noPaBets.map((item, i) => (
                        <li key={i} className="[overflow-wrap:anywhere]">
                          {item.event}{" "}
                          <span className="text-aviso">
                            ({item.bookmakers.join(", ")})
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ))}
          </div>
        </Secao>
      )}

      {monthlyStats.length > 0 && (
        <Secao titulo="Resumo por mês">
          <div className="superficie divide-y divide-border/70 px-4 sm:px-6">
            {monthlyStats.map(m => (
              <div
                key={m.key}
                className="grid min-w-0 items-center gap-4 py-5 md:grid-cols-[minmax(0,1fr)_minmax(0,2.5fr)]"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold tracking-tight">
                      {m.label}
                    </h3>
                    {m.isCurrent && (
                      <span className="text-xs text-muted-foreground">
                        em andamento
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs tabular-nums text-muted-foreground">
                    Apostas no mês: {m.count}
                  </p>
                </div>

                <GrupoIndicadores
                  colunas={3}
                  className="gap-x-4 gap-y-3 sm:grid-cols-3"
                >
                  <Indicador
                    rotulo="Apostado"
                    valor={m.totalStaked}
                    formato="moeda"
                    valorClassName="text-sm sm:text-base lg:text-base"
                  />
                  <Indicador
                    rotulo="Perdas"
                    valor={m.lossAmount}
                    formato="moeda"
                    cor={m.lossAmount > 0 ? "perda" : "neutra"}
                    valorClassName="text-sm sm:text-base lg:text-base"
                  />
                  <Indicador
                    rotulo="Saldo final"
                    valor={m.finalBalance}
                    formato="moeda"
                    cor="sinal"
                    className="col-span-2 sm:col-span-1"
                    valorClassName="text-base sm:text-lg lg:text-lg"
                  />
                </GrupoIndicadores>
              </div>
            ))}
          </div>
        </Secao>
      )}

      <details className="group/aumentadas hidden min-w-0 border-t pt-3">
        <summary className="flex min-h-12 cursor-pointer list-none flex-wrap items-center justify-between gap-3 rounded-sm [&::-webkit-details-marker]:hidden">
          <span className="text-base font-semibold tracking-tight sm:text-lg">
            Relatório de apostas aumentadas
          </span>
          <span className="flex items-center gap-3 text-sm tabular-nums text-muted-foreground">
            {boostedBetStats.count} {boostedBetStats.count === 1 ? "aposta" : "apostas"}
            <ChevronDown
              aria-hidden="true"
              className="size-4 transition-transform group-open/aumentadas:rotate-180"
            />
          </span>
        </summary>

        <div className="min-w-0 space-y-6 pt-4">
          <GrupoIndicadores
            colunas={3}
            className="superficie p-4 sm:p-6"
          >
            <Indicador
              rotulo="Aumentadas"
              valor={boostedBetStats.count}
            />
            <Indicador
              rotulo="Saldo das aumentadas"
              valor={boostedBetStats.totalNet}
              formato="moeda"
              cor="sinal"
            />
            <Indicador
              rotulo="Lucro das aumentadas"
              valor={boostedBetStats.totalProfit}
              formato="moeda"
              cor="sinal"
            />
            <Indicador
              rotulo="Perdas das aumentadas"
              valor={boostedBetStats.totalLoss}
              formato="moeda"
              cor={boostedBetStats.totalLoss > 0 ? "perda" : "neutra"}
            />
            <Indicador
              rotulo="Apostado em aumentadas"
              valor={boostedBetStats.totalStaked}
              formato="moeda"
            />
            <Indicador
              rotulo="ROI das aumentadas"
              valor={boostedBetStats.roi}
              formato="porcentagem"
              cor="sinal"
            />
          </GrupoIndicadores>

          <Secao titulo="Últimas apostas aumentadas">
            {boostedBetStats.recent.length > 0 ? (
              <Lista rotulo="Últimas apostas aumentadas" superficie={false}>
                {boostedBetStats.recent.map((bet) => {
                  const net = calcBetNet(bet);
                  return (
                    <Linha
                      key={bet.id}
                      titulo={bet.event}
                      descricao={
                        <>
                          {formatDateSafe(bet.date, "dd/MM/yyyy")} ·{" "}
                          {bet.bookmaker ?? "Sem casa"} ·{" "}
                          {bet.betType ?? "Sem mercado"}
                        </>
                      }
                      valor={
                        <div className="flex flex-wrap items-center justify-end gap-x-5 gap-y-2">
                          <SeloSituacao situacao={bet.status} />
                          <Dinheiro
                            valor={net}
                            cor="sinal"
                            className="min-w-24 text-right"
                          />
                        </div>
                      }
                    />
                  );
                })}
              </Lista>
            ) : (
              <EstadoVazio
                titulo="Nenhuma aposta aumentada encontrada neste recorte."
              />
            )}
          </Secao>
        </div>
      </details>
    </>
  );
}
