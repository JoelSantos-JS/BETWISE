"use client"

import * as React from "react"
import type { ChartConfig } from "@/components/ui/chart"
import { Skeleton } from "@/components/ui/skeleton"
import type { Bet } from "@/lib/types"
import { EstadoVazio, Secao } from "@/components/base"

type BetStatusChartProps = {
    data: Bet[];
    isLoading?: boolean;
}

const statusConfigMap = {
  pending: { label: 'Pendentes', color: "hsl(var(--chart-3))" },
  won: { label: 'Ganhas', color: "hsl(var(--chart-2))" },
  lost: { label: 'Perdidas', color: "hsl(var(--chart-1))" },
  cashed_out: { label: 'Cash Out', color: "hsl(var(--chart-4))" },
  void: { label: 'Anuladas', color: "hsl(var(--chart-5))" },
}


export function BetStatusChart({ data, isLoading }: BetStatusChartProps) {
  const chartData = React.useMemo(() => {
    if (!data || data.length === 0) return [];
    
    const statusCounts = data.reduce((acc, bet) => {
      acc[bet.status] = (acc[bet.status] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    return Object.entries(statusCounts).map(([status, count]) => ({
        name: statusConfigMap[status as keyof typeof statusConfigMap].label,
        value: count,
        fill: statusConfigMap[status as keyof typeof statusConfigMap].color,
    }));

  }, [data]);

  const chartConfig = Object.fromEntries(
    chartData.map(item => [item.name, {label: item.name, color: item.fill}])
  ) as ChartConfig;


  return (
    <Secao
      titulo="Resultados das apostas"
      descricao="Distribuição por status"
      superficie
      className="min-w-0"
    >
      {isLoading ? (
        <div role="status" aria-busy="true" className="space-y-4">
          <span className="sr-only">Carregando resultados das apostas…</span>
          <Skeleton className="h-2.5 w-full bg-muted" />
          <Skeleton className="h-12 w-full bg-muted" />
        </div>
      ) : chartData.length > 0 ? (
        <div className="space-y-5">
          <div
            aria-hidden="true"
            className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted"
          >
            {(["won", "lost", "pending", "cashed_out", "void"] as const).map(status => (
              <React.Fragment key={status}>
                {chartData
                  .filter(entry => entry.name === statusConfigMap[status].label)
                  .map(entry => (
                    <span
                      key={entry.name}
                      style={{
                        flexGrow: entry.value,
                        flexBasis: 0,
                        backgroundColor:
                          status === "won" ? "hsl(var(--ganho))" :
                          status === "lost" ? "hsl(var(--perda))" :
                          status === "void" ? "hsl(var(--muted-foreground))" :
                          entry.fill,
                      }}
                      className="min-w-px first:rounded-l-full last:rounded-r-full"
                    />
                  ))}
              </React.Fragment>
            ))}
          </div>

          <dl className="grid min-w-0 grid-cols-2 gap-x-5 gap-y-3">
            {(["won", "lost", "pending", "cashed_out", "void"] as const).map(status => (
              <div
                key={status}
                className="flex min-w-0 items-center justify-between gap-2"
              >
                <dt className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground sm:text-sm">
                  <span
                    aria-hidden="true"
                    className="size-2 shrink-0 rounded-full"
                    style={{
                      backgroundColor:
                        status === "won" ? "hsl(var(--ganho))" :
                        status === "lost" ? "hsl(var(--perda))" :
                        status === "void" ? "hsl(var(--muted-foreground))" :
                        statusConfigMap[status].color,
                    }}
                  />
                  {chartConfig[statusConfigMap[status].label]?.label ?? statusConfigMap[status].label}
                </dt>

                <dd className="numero text-sm font-semibold">
                  {chartData.find(entry => entry.name === statusConfigMap[status].label)?.value ?? 0}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ) : (
        <EstadoVazio
          titulo="Nenhum dado para exibir."
          descricao="Adicione apostas para ver o gráfico."
          className="min-h-20 px-0 py-3"
        />
      )}
    </Secao>
  )
}
