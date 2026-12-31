"use client";

import { useId, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { Bar, CartesianGrid, Cell, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { cn, formatBRL } from "@/lib/utils";
import { daySign, shortSigned, type DayResult } from "@/lib/daily-results";

const compact = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const realizedColor = "hsl(var(--ganho))";
const negativeColor = "hsl(var(--perda))";
const forecastColor = "hsl(var(--aviso))";
const accumulatedColor = "hsl(var(--chart-2))";

type Props = {
  data: DayResult[]; monthLabel: string; firstWeekday: number; isLoading?: boolean;
  showForecast: boolean; savingForecast: boolean; onForecastChange: (value: boolean) => void; onMonthShift: (direction: -1 | 1) => void;
};
export function DailyMonthResultChart({ data, monthLabel, firstWeekday, isLoading, showForecast, savingForecast, onForecastChange, onMonthShift }: Props) {
  return <DailyPanel key={monthLabel} data={data} monthLabel={monthLabel} firstWeekday={firstWeekday}
    isLoading={isLoading} showForecast={showForecast} savingForecast={savingForecast} onForecastChange={onForecastChange} onMonthShift={onMonthShift} />;
}

function DailyPanel({ data, monthLabel, firstWeekday, isLoading, showForecast, savingForecast, onForecastChange, onMonthShift }: Props) {
  const [mode, setMode] = useState<"month" | "week">("month");
  const [week, setWeek] = useState(0);
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const forecastId = useId();
  const patternId = `forecast-${useId().replace(/[^a-zA-Z0-9-]/g, '')}`;
  const selected = selectedDay == null ? undefined : data[selectedDay - 1];
  const finalWeek = Math.ceil(data.length / 7) - 1;
  const days = mode === "month" ? data : data.slice(week * 7, week * 7 + 7);
  const lastSettled = data.reduce((last, day) => day.settled ? day.day : last, 0);
  let cumulative = 0;
  const points = data.map(day => {
    cumulative += day.profit;
    return { ...day, realized: day.settled ? day.profit : null, cumulative: day.day <= lastSettled ? cumulative : null };
  }).filter(row => mode === "month" || Math.floor((row.day - 1) / 7) === week);
  const settledDays = days.filter(d => d.settled);
  const positiveDays = data.filter(d => daySign(d.profit) > 0).length;
  const negativeDays = data.filter(d => daySign(d.profit) < 0).length;
  const total = settledDays.reduce((sum, d) => sum + d.profit, 0);
  const best = settledDays.reduce<DayResult | null>((top, d) => !top || d.profit > top.profit ? d : top, null);

  return (
    <Card aria-label="Resultados por dia do mês" className="superficie shadow-none">
      <CardHeader className="flex flex-wrap gap-x-5 gap-y-3 space-y-0 p-4 pb-5 sm:flex-row sm:items-center sm:justify-between sm:p-6 sm:pb-6">
        <div className="min-w-0">
          <h2 className="text-base font-semibold tracking-[-0.025em] sm:text-lg">
            Resultados por dia do mês
          </h2>
          <CardDescription className="mt-1 text-sm">{monthLabel}</CardDescription>
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-2">
          <div className="inline-flex gap-1" role="group" aria-label="Intervalo do gráfico">
            <Button
              size="sm"
              className="min-h-10 px-3"
              variant={mode === "month" ? "secondary" : "ghost"}
              aria-pressed={mode === "month"}
              onClick={() => setMode("month")}
            >
              Mês
            </Button>
            <Button
              size="sm"
              className="min-h-10 px-3"
              variant={mode === "week" ? "secondary" : "ghost"}
              aria-pressed={mode === "week"}
              onClick={() => { if (selectedDay) setWeek(Math.floor((selectedDay - 1) / 7)); setMode("week"); }}
            >
              7 dias
            </Button>
          </div>

          <label
            htmlFor={forecastId}
            className={cn(
              "flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium",
              showForecast ? "text-aviso" : "text-muted-foreground"
            )}
          >
            <Switch
              id={forecastId}
              checked={showForecast}
              onCheckedChange={onForecastChange}
              disabled={isLoading || savingForecast}
              className="data-[state=checked]:bg-aviso"
            />
            Ver previsto
          </label>
        </div>
      </CardHeader>

      <CardContent className="grid min-w-0 gap-7 p-4 pt-0 sm:p-6 sm:pt-0 xl:grid-cols-[minmax(0,1fr)_20rem] xl:gap-8">
        <div className="min-w-0 space-y-5">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-3">
            {[
              ["Realizado no recorte", formatBRL(total)],
              ["Média por dia com resultado", settledDays.length ? formatBRL(total / settledDays.length) : "—"],
              ["Melhor dia", best ? `${best.day} · ${formatBRL(best.profit)}` : "—"],
            ].map(([label, value]) => (
              <div
                key={label}
                className="min-w-0 last:col-span-2 sm:last:col-span-1"
              >
                <dt className="text-xs leading-5 text-muted-foreground">{label}</dt>
                <dd className="numero mt-1 text-base font-semibold sm:text-lg">{value}</dd>
              </div>
            ))}
          </dl>

          <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground" aria-label="Legenda">
            <span className="inline-flex items-center gap-2">
              <i aria-hidden="true" className="size-2 rounded-sm" style={{ backgroundColor: realizedColor }} />
              <i aria-hidden="true" className="-ml-1 size-2 rounded-sm" style={{ backgroundColor: negativeColor }} />
              Realizado
            </span>

            <span className="inline-flex items-center gap-2">
              <i aria-hidden="true" className="h-0.5 w-4" style={{ backgroundColor: accumulatedColor }} />
              Acumulado do mês
            </span>

            {showForecast && (
              <span className="inline-flex items-center gap-2">
                <i aria-hidden="true" className="size-2.5 rounded-sm border border-dashed border-aviso bg-aviso/20" />
                Cenário previsto
              </span>
            )}
          </div>

          {mode === "week" && (
            <div className="flex items-center justify-between gap-2 text-sm">
              <Button
                variant="ghost"
                size="icon"
                className="size-10"
                aria-label="Sete dias anteriores"
                disabled={!week}
                onClick={() => setWeek(w => w - 1)}
              >
                <ChevronLeft size={17} />
              </Button>
              <span className="tabular-nums">Dias {days[0]?.day} a {days.at(-1)?.day}</span>
              <Button
                variant="ghost"
                size="icon"
                className="size-10"
                aria-label="Próximos sete dias"
                disabled={week >= finalWeek}
                onClick={() => setWeek(w => w + 1)}
              >
                <ChevronRight size={17} />
              </Button>
            </div>
          )}

          <div
            className="h-[220px] w-full min-w-0 sm:h-[270px]"
            aria-label="Gráfico de resultados. Veja os valores por dia no calendário."
          >
            {isLoading ? (
              <div role="status" className="h-full">
                <span className="sr-only">Carregando resultados…</span>
                <Skeleton className="h-full w-full bg-muted" />
              </div>
            ) : !days.some(day => day.count > 0) ? (
              <div className="flex h-full flex-col items-center justify-center gap-1 text-center">
                <p className="text-sm font-medium">Nenhum registro neste período.</p>
                <p className="text-xs text-muted-foreground">Selecione outro período no calendário.</p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <ComposedChart data={points} margin={{ left: 0, right: 7, top: 9, bottom: 0 }}>
                  <defs>
                    <pattern id={patternId} width={7} height={7} patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
                      <rect width={7} height={7} fill="hsl(var(--aviso) / 0.2)" />
                      <path d="M0 0V7" stroke={forecastColor} strokeWidth={2} />
                    </pattern>
                  </defs>

                  <CartesianGrid vertical={false} strokeDasharray="3 5" stroke="hsl(var(--border))" />

                  <XAxis
                    dataKey="label"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    minTickGap={13}
                    tickMargin={8}
                    tick={{ fill: "hsl(var(--muted-foreground))" }}
                  />

                  <YAxis
                    width={50}
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: "hsl(var(--muted-foreground))" }}
                    tickFormatter={v => compact.format(Number(v))}
                  />

                  <ReferenceLine y={0} stroke="hsl(var(--muted-foreground))" strokeOpacity={0.45} />

                  <Tooltip
                    cursor={{ fill: "hsl(var(--muted))", opacity: 0.5 }}
                    contentStyle={{
                      background: "hsl(var(--popover))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: "var(--radius)",
                      fontSize: 12,
                      fontVariantNumeric: "tabular-nums",
                      maxWidth: "min(280px, 80vw)",
                    }}
                    labelStyle={{ color: "hsl(var(--muted-foreground))" }}
                    itemStyle={{ color: "hsl(var(--foreground))" }}
                    labelFormatter={v => `Dia ${v}`}
                    formatter={v => formatBRL(Number(v))}
                  />

                  <Bar
                    dataKey="realized"
                    name="Realizado"
                    maxBarSize={24}
                    radius={[3, 3, 0, 0]}
                    isAnimationActive={false}
                  >
                    {points.map(p => (
                      <Cell key={p.day} fill={p.profit < 0 ? negativeColor : realizedColor} />
                    ))}
                  </Bar>

                  {showForecast && (
                    <Bar
                      dataKey="forecast"
                      name="Cenário previsto"
                      fill={`url(#${patternId})`}
                      stroke={forecastColor}
                      strokeDasharray="3 2"
                      radius={[3, 3, 0, 0]}
                      maxBarSize={24}
                      isAnimationActive={false}
                    />
                  )}

                  <Line
                    dataKey="cumulative"
                    name="Acumulado do mês"
                    type="monotone"
                    stroke={accumulatedColor}
                    strokeWidth={2}
                    dot={{ r: 2, fill: accumulatedColor }}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </div>

          {showForecast && (
            <p className="text-xs leading-relaxed text-muted-foreground">
              Valores condicionais das pendentes, não lucro esperado por probabilidade. Não entram na curva nem no realizado. Registros sem dados suficientes não são estimados.
            </p>
          )}
        </div>

        <section
          aria-label="Calendário de resultados"
          className="min-w-0 border-t pt-5 xl:border-l xl:border-t-0 xl:pl-6 xl:pt-0"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">
              Calendário
            </h3>

            <div className="flex items-center gap-0.5">
              <Button
                variant="ghost"
                size="icon"
                className="size-10"
                aria-label="Mês anterior"
                onClick={() => onMonthShift(-1)}
              >
                <ChevronLeft size={17} />
              </Button>

              <Button
                variant="ghost"
                size="icon"
                className="size-10"
                aria-label="Mês seguinte"
                onClick={() => onMonthShift(1)}
              >
                <ChevronRight size={17} />
              </Button>
            </div>
          </div>

          <p className="mb-4 mt-1 text-xs leading-5 text-muted-foreground">
            Resultado de cada dia em reais. Selecione um dia para ver os registros.
          </p>

          <div className="mx-auto grid max-w-[25rem] grid-cols-7 gap-x-0.5 gap-y-1">
            {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map(label => (
              <span key={label} className="pb-1 text-center text-[11px] font-medium text-muted-foreground">
                {label}
              </span>
            ))}

            {Array.from({ length: firstWeekday }, (_, i) => <span key={i} />)}

            {data.map(d => {
              const sign = daySign(d.profit);
              return <button
                type="button"
                key={d.day}
                aria-label={`Dia ${d.day}, ${d.settled ? `resultado ${sign > 0 ? "+" : ""}${formatBRL(sign ? d.profit : 0)}` : "sem resultado"}, ${d.count} registros, ${d.pending} pendentes`}
                aria-pressed={selectedDay === d.day}
                onClick={() => { setSelectedDay(d.day); if (mode === "week") setWeek(Math.floor((d.day - 1) / 7)); }}
                className={cn(
                  "flex min-h-12 min-w-0 flex-col items-center justify-center rounded-md text-[13px] font-medium leading-tight tabular-nums transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary",
                  sign > 0 ? "bg-ganho/15 text-ganho hover:bg-ganho/25"
                    : sign < 0 ? "bg-perda/15 text-perda hover:bg-perda/25"
                    : d.count > 0 ? "bg-muted text-foreground hover:bg-secondary" : "text-muted-foreground hover:bg-secondary",
                  selectedDay === d.day && "ring-2 ring-primary"
                )}
              >
                <span>{d.day}</span>
                {d.count > 0 && (
                  <span
                    aria-hidden="true"
                    className="mt-0.5 whitespace-nowrap text-[11px] font-semibold tracking-tight"
                  >
                    {d.settled > 0 && shortSigned(d.profit)}
                    {d.pending > 0 && <span className="text-aviso">*</span>}
                  </span>
                )}
              </button>;
            })}
          </div>

          <ul aria-label="Legenda do calendário" className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs tabular-nums text-muted-foreground">
            <li className="inline-flex items-center gap-1.5">
              <i aria-hidden="true" className="size-2 rounded-sm bg-ganho" />
              {positiveDays} {positiveDays === 1 ? "dia positivo" : "dias positivos"}
            </li>
            <li className="inline-flex items-center gap-1.5">
              <i aria-hidden="true" className="size-2 rounded-sm bg-perda" />
              {negativeDays} {negativeDays === 1 ? "dia negativo" : "dias negativos"}
            </li>
            <li><span className="font-semibold text-aviso">*</span> há registros pendentes</li>
          </ul>

          {selected && (
            <dl aria-live="polite" className="mt-4 space-y-2 border-t pt-4 text-sm tabular-nums">
              <dt className="flex items-center gap-2 font-semibold">
                <CalendarDays aria-hidden="true" className="size-4 text-muted-foreground" />
                Dia {selected.day} · {selected.count} registros
              </dt>
              <dd className="text-muted-foreground">
                Realizado:{" "}
                <span className={cn(
                  "numero font-medium",
                  daySign(selected.profit) > 0 ? "text-ganho" : daySign(selected.profit) < 0 ? "text-perda" : "text-foreground"
                )}>
                  {formatBRL(selected.profit)}
                </span>
              </dd>
              <dd className="text-muted-foreground">Pendentes: {selected.pending}</dd>
              {showForecast && selected.forecast !== null && (
                <dd className="text-aviso">Cenário previsto: {formatBRL(selected.forecast)}</dd>
              )}
              {showForecast && selected.unpriced > 0 && <dd>{selected.unpriced} sem projeção</dd>}
            </dl>
          )}
        </section>
      </CardContent>
    </Card>
  );
}
