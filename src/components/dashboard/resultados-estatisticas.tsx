"use client";

import { ChevronDown, SlidersHorizontal } from "lucide-react";

import {
  Dinheiro,
  EstadoVazio,
  GrupoIndicadores,
  Indicador,
  Numero,
  Secao,
  SeloSituacao,
} from "@/components/base";
import type { BetsWorkspaceState } from "@/components/dashboard/use-bets-workspace";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn, formatDateSafe } from "@/lib/utils";

interface ResultadosEstatisticasProps {
  estado: BetsWorkspaceState;
}

export function ResultadosEstatisticas({
  estado,
}: ResultadosEstatisticasProps) {
  const {
    statsTypeFilter,
    setStatsTypeFilter,
    statsStatusFilter,
    setStatsStatusFilter,
    statsSportFilter,
    setStatsSportFilter,
    statsBookmakerFilter,
    setStatsBookmakerFilter,
    statsRoiMin,
    setStatsRoiMin,
    statsRoiMax,
    setStatsRoiMax,
    statsSort,
    setStatsSort,
    statsOptions,
    statsRowsFiltered,
    statsSummary,
    statsLimit,
    setStatsLimit,
    getBetTypeLabel,
    periodLabel,
  } = estado;

  const filtrosAtivos = [
    statsTypeFilter !== "all",
    statsStatusFilter !== "all",
    statsSportFilter !== "all",
    statsBookmakerFilter !== "all",
    statsRoiMin !== "",
    statsRoiMax !== "",
  ].filter(Boolean).length;

  return (
    <>
      <Secao
        titulo="Estatísticas das apostas"
        descricao={
          <>
            <span className="tabular-nums">{periodLabel}</span>
            <span className="mt-1 block">
              Esta aba usa todas as apostas do período e os filtros abaixo.
            </span>
          </>
        }
      >
        <details className="group/estatisticas min-w-0 border-y border-border/70">
          <summary className="flex min-h-12 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 rounded-sm py-2 text-sm [&::-webkit-details-marker]:hidden">
            <SlidersHorizontal
              aria-hidden="true"
              className="size-4 text-muted-foreground"
            />
            <span className="font-medium">Filtros e ordenação</span>
            <span className={cn(
              "text-xs tabular-nums",
              filtrosAtivos > 0 ? "text-primary" : "text-muted-foreground"
            )}>
              {filtrosAtivos} {filtrosAtivos === 1 ? "ativo" : "ativos"}
            </span>
            <span
              role="status"
              className="text-xs tabular-nums text-muted-foreground"
            >
              {statsRowsFiltered.length} apostas filtradas
            </span>
            <ChevronDown
              aria-hidden="true"
              className="ml-auto size-4 text-muted-foreground transition-transform group-open/estatisticas:rotate-180"
            />
          </summary>

          <div className="min-w-0 space-y-4 pb-5 pt-3">
            <div className="grid min-w-0 gap-x-4 gap-y-4 sm:grid-cols-2 xl:grid-cols-4 [&>div]:min-w-0 [&>div]:space-y-2 [&_button[role=combobox]]:h-11 [&_button[role=combobox]]:w-full [&_button[role=combobox]]:bg-card [&_button[role=combobox]>span]:truncate">
              <div>
                <Label htmlFor="stats-type">Tipo</Label>
                <Select value={statsTypeFilter} onValueChange={setStatsTypeFilter}>
                  <SelectTrigger id="stats-type">
                    <SelectValue placeholder="Selecione o tipo" />
                  </SelectTrigger>
                  <SelectContent className="[&_[role=option]]:min-h-10">
                    <SelectItem value="all">Todos</SelectItem>
                    <SelectItem value="single">Simples</SelectItem>
                    <SelectItem value="surebet">Surebet</SelectItem>
                    <SelectItem value="pa_surebet">P.A. Surebet</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="stats-status">Status</Label>
                <Select value={statsStatusFilter} onValueChange={setStatsStatusFilter}>
                  <SelectTrigger id="stats-status">
                    <SelectValue placeholder="Selecione o status" />
                  </SelectTrigger>
                  <SelectContent className="[&_[role=option]]:min-h-10">
                    <SelectItem value="all">Todos</SelectItem>
                    <SelectItem value="pending">Pendente</SelectItem>
                    <SelectItem value="won">Ganha</SelectItem>
                    <SelectItem value="lost">Perdida</SelectItem>
                    <SelectItem value="cashed_out">Cash Out</SelectItem>
                    <SelectItem value="void">Anulada</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="stats-sport">Esporte</Label>
                <Select value={statsSportFilter} onValueChange={setStatsSportFilter}>
                  <SelectTrigger id="stats-sport">
                    <SelectValue placeholder="Selecione o esporte" />
                  </SelectTrigger>
                  <SelectContent className="max-w-[calc(100vw-2rem)] [&_[role=option]]:min-h-10">
                    <SelectItem value="all">Todos</SelectItem>
                    {statsOptions.sports.map(sport => (
                      <SelectItem
                        key={sport}
                        value={sport}
                        className="whitespace-normal [overflow-wrap:anywhere]"
                      >
                        {sport}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="stats-house">Casa</Label>
                <Select value={statsBookmakerFilter} onValueChange={setStatsBookmakerFilter}>
                  <SelectTrigger id="stats-house">
                    <SelectValue placeholder="Selecione a casa" />
                  </SelectTrigger>
                  <SelectContent className="max-w-[calc(100vw-2rem)] [&_[role=option]]:min-h-10">
                    <SelectItem value="all">Todas</SelectItem>
                    {statsOptions.bookmakers.map(bk => (
                      <SelectItem
                        key={bk}
                        value={bk}
                        className="whitespace-normal [overflow-wrap:anywhere]"
                      >
                        {bk}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="stats-roi-min">ROI mínimo (%)</Label>
                <Input
                  id="stats-roi-min"
                  type="number"
                  step="0.1"
                  className="h-11 bg-card text-base tabular-nums sm:text-sm"
                  value={statsRoiMin}
                  onChange={(e) => setStatsRoiMin(e.target.value)}
                  placeholder="-5"
                />
              </div>

              <div>
                <Label htmlFor="stats-roi-max">ROI máximo (%)</Label>
                <Input
                  id="stats-roi-max"
                  type="number"
                  step="0.1"
                  className="h-11 bg-card text-base tabular-nums sm:text-sm"
                  value={statsRoiMax}
                  onChange={(e) => setStatsRoiMax(e.target.value)}
                  placeholder="10"
                />
              </div>

              <div>
                <Label htmlFor="stats-sort">Ordenar por</Label>
                <Select value={statsSort} onValueChange={setStatsSort}>
                  <SelectTrigger id="stats-sort">
                    <SelectValue placeholder="Selecione a ordenação" />
                  </SelectTrigger>
                  <SelectContent className="[&_[role=option]]:min-h-10">
                    <SelectItem value="date_desc">Data (mais recente)</SelectItem>
                    <SelectItem value="date_asc">Data (mais antiga)</SelectItem>
                    <SelectItem value="roi_desc">ROI (maior)</SelectItem>
                    <SelectItem value="roi_asc">ROI (menor)</SelectItem>
                    <SelectItem value="net_desc">Lucro (maior)</SelectItem>
                    <SelectItem value="net_asc">Lucro (menor)</SelectItem>
                    <SelectItem value="stake_desc">Stake (maior)</SelectItem>
                    <SelectItem value="stake_asc">Stake (menor)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-end">
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-11 whitespace-normal"
                  onClick={() => {
                    setStatsTypeFilter("all");
                    setStatsStatusFilter("all");
                    setStatsSportFilter("all");
                    setStatsBookmakerFilter("all");
                    setStatsRoiMin("");
                    setStatsRoiMax("");
                    setStatsSort("date_desc");
                  }}
                >
                  Limpar filtros da aba
                </Button>
              </div>
            </div>
          </div>
        </details>
      </Secao>

      <section
        aria-label="Resumo das estatísticas"
        className="superficie min-w-0 space-y-6 p-4 sm:p-6"
      >
        <div className="grid min-w-0 items-center gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] xl:gap-8">
          <Indicador
            rotulo="Saldo final"
            valor={statsSummary.totalNet}
            formato="moeda"
            cor="sinal"
            valorClassName="text-[clamp(1.875rem,6vw,2.75rem)] font-semibold leading-tight tracking-[-0.045em] lg:text-[44px]"
            detalhe={`${statsRowsFiltered.length} apostas filtradas`}
          />

          <GrupoIndicadores
            colunas={3}
            className="border-t pt-5 sm:grid-cols-3 xl:border-l xl:border-t-0 xl:pl-8 xl:pt-0"
          >
            <Indicador
              rotulo="Total apostado"
              valor={statsSummary.totalStaked}
              formato="moeda"
              className="col-span-2 sm:col-span-1"
            />
            <Indicador
              rotulo="Lucro total"
              valor={statsSummary.totalProfit}
              formato="moeda"
              cor="sinal"
            />
            <Indicador
              rotulo="Perdas totais"
              valor={statsSummary.totalLoss}
              formato="moeda"
              cor={statsSummary.totalLoss > 0 ? "perda" : "neutra"}
            />
          </GrupoIndicadores>
        </div>

        <GrupoIndicadores colunas={4} className="border-t pt-5">
          <Indicador
            rotulo="Lucro %"
            valor={statsSummary.profitPercent}
            formato="porcentagem"
            cor="sinal"
            valorClassName="text-base sm:text-lg lg:text-lg"
          />
          <Indicador
            rotulo="Perda %"
            valor={statsSummary.lossPercent}
            formato="porcentagem"
            cor={statsSummary.lossPercent > 0 ? "perda" : "neutra"}
            valorClassName="text-base sm:text-lg lg:text-lg"
          />

          <div className="min-w-0 space-y-1.5">
            <p className="text-xs font-medium leading-5 text-muted-foreground sm:text-sm">
              Positivas/negativas
            </p>
            <p className="numero text-base font-semibold sm:text-lg">
              {statsSummary.positiveCount}/{statsSummary.negativeCount}
            </p>
          </div>

          <div className="min-w-0 space-y-1.5">
            <p className="text-xs font-medium leading-5 text-muted-foreground sm:text-sm">
              ROI negativo com lucro
            </p>
            <p className="numero text-base font-semibold sm:text-lg">
              {statsSummary.negativeRoiProfitCount}{" "}
              <span className="text-sm font-normal text-muted-foreground">
                (<Numero
                  valor={statsSummary.negativeRoiProfitRate}
                  formato="porcentagem"
                  className="text-muted-foreground"
                />)
              </span>
            </p>
          </div>
        </GrupoIndicadores>
      </section>

      <Secao titulo="Distribuição por ROI">
        {statsRowsFiltered.length > 0 ? (
          <ul
            aria-label="Distribuição das apostas por faixa de ROI"
            className="superficie min-w-0 space-y-4 px-4 py-5 sm:px-6 sm:py-6"
          >
            {statsSummary.roiBuckets.map(bucket => (
              <li
                key={bucket.key}
                className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 sm:grid-cols-[8rem_minmax(0,1fr)_8rem]"
              >
                <span className="numero text-sm font-medium">
                  {bucket.label}
                </span>
                <div
                  aria-hidden="true"
                  className="col-span-2 row-start-2 h-2 overflow-hidden rounded-full bg-muted sm:col-span-1 sm:col-start-2 sm:row-start-1"
                >
                  <div
                    className={cn(
                      "h-full rounded-full",
                      bucket.max <= 0 ? "bg-perda" : "bg-ganho"
                    )}
                    style={{ width: `${bucket.percent}%` }}
                  />
                </div>
                <span className="numero text-right text-sm">
                  {bucket.count}{" "}
                  <span className="text-muted-foreground">
                    (<Numero
                      valor={bucket.percent}
                      formato="porcentagem"
                      className="text-muted-foreground"
                    />)
                  </span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <EstadoVazio
            titulo="Nenhuma aposta cadastrada."
            descricao="Confira o período e os filtros das estatísticas."
            className="superficie"
          />
        )}
      </Secao>

      <Secao
        titulo="Jogos do período"
        descricao={
          <>
            <span className="tabular-nums">
              {statsRowsFiltered.length} apostas filtradas
            </span>
            <span className="mt-1 block text-xs xl:hidden">
              Arraste a tabela para ver mais colunas.
            </span>
          </>
        }
      >
        <div className="superficie min-w-0">
          <div
            className="tabela-responsiva rounded-xl focus-visible:ring-2 focus-visible:ring-ring"
            role="region"
            aria-label="Tabela de jogos do período"
            tabIndex={0}
          >
            <table className="w-full min-w-[830px] border-collapse text-left text-sm tabular-nums">
              <caption className="sr-only">
                Jogos do período, valores investidos, lucro ou prejuízo e ROI
              </caption>
              <thead className="border-b text-xs text-muted-foreground">
                <tr className="[&>th]:h-12 [&>th]:px-4 [&>th]:font-medium">
                  <th scope="col">Data</th>
                  <th scope="col">Evento</th>
                  <th scope="col">Tipo</th>
                  <th scope="col">Status</th>
                  <th scope="col" className="text-right">Stake</th>
                  <th scope="col" className="text-right">Lucro/Prejuízo</th>
                  <th scope="col" className="text-right">ROI</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-border/70">
                {statsRowsFiltered.length > 0 ? (
                  statsRowsFiltered.slice(0, statsLimit).map(({ bet, staked, net, roi }) => (
                    <tr
                      key={bet.id}
                      className="transition-colors hover:bg-muted/50 [&>td]:px-4 [&>td]:py-4"
                    >
                      <td className="whitespace-nowrap text-muted-foreground">
                        {formatDateSafe(bet.date, "dd/MM/yyyy")}
                      </td>
                      <td className="min-w-44 max-w-xs">
                        <p className="font-medium">{bet.event}</p>
                        <p className="mt-1 text-xs leading-5 text-muted-foreground">
                          {bet.betType ?? "—"}
                        </p>
                      </td>
                      <td className="whitespace-nowrap">
                        {getBetTypeLabel(bet.type)}
                      </td>
                      <td>
                        <SeloSituacao situacao={bet.status} />
                      </td>
                      <td className="whitespace-nowrap text-right">
                        <Dinheiro valor={staked} />
                      </td>
                      <td className="whitespace-nowrap text-right font-semibold">
                        <Dinheiro valor={net} cor="sinal" />
                      </td>
                      <td className="whitespace-nowrap text-right">
                        <Numero
                          valor={roi}
                          formato="porcentagem"
                          casas={2}
                          cor="sinal"
                        />
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-10 text-center text-muted-foreground"
                    >
                      Nenhuma aposta cadastrada.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {statsRowsFiltered.length > statsLimit && (
            <div className="flex flex-wrap items-center justify-center gap-3 border-t p-4">
              <Button
                type="button"
                variant="secondary"
                className="min-h-11"
                onClick={() => setStatsLimit(limit => limit + 40)}
              >
                Mostrar mais jogos
              </Button>
              <span className="text-xs tabular-nums text-muted-foreground">
                {statsLimit} de {statsRowsFiltered.length}
              </span>
            </div>
          )}
        </div>
      </Secao>
    </>
  );
}
