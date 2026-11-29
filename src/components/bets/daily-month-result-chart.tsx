"use client";

import { useId, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { Bar, CartesianGrid, Cell, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { cn, formatBRL } from "@/lib/utils";
import type { DayResult } from "@/lib/daily-results";

const compact = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const realizedColor = "#44d7a8";
const negativeColor = "#fb7185";
const forecastColor = "#fbbf63";
const accumulatedColor = "#7dd3fc";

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
  const total = settledDays.reduce((sum, d) => sum + d.profit, 0);
  const best = settledDays.reduce<DayResult | null>((top, d) => !top || d.profit > top.profit ? d : top, null);

  return (
    <Card aria-label="Resultados por dia do mês" className="overflow-hidden">
      <CardHeader className="gap-4 border-b bg-muted/30 sm:flex-row sm:items-center sm:justify-between sm:space-y-0">
        <div className="flex items-center gap-3">
          <div className="rounded-xl border border-primary/25 bg-primary/10 p-2.5 text-primary"><CalendarDays size={19} aria-hidden /></div>
          <div>
            <h3 className="text-lg font-semibold tracking-tight sm:text-xl">Resultados por dia do mês</h3>
            <CardDescription className="mt-1">{monthLabel}</CardDescription>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex gap-1 rounded-lg border bg-background/50 p-1" role="group" aria-label="Intervalo do gráfico">
            <Button size="sm" variant={mode === "month" ? "secondary" : "ghost"} aria-pressed={mode === "month"} onClick={() => setMode("month")}>Mês</Button>
            <Button size="sm" variant={mode === "week" ? "secondary" : "ghost"} aria-pressed={mode === "week"} onClick={() => { if (selectedDay) setWeek(Math.floor((selectedDay - 1) / 7)); setMode("week"); }}>7 dias</Button>
          </div>
          <label htmlFor={forecastId} className="flex min-h-11 items-center gap-2 rounded-lg border border-amber-400/25 bg-amber-400/5 px-3 text-sm font-medium text-amber-300">
            <Switch id={forecastId} checked={showForecast} onCheckedChange={onForecastChange} disabled={isLoading || savingForecast} /> Ver previsto
          </label>
        </div>
      </CardHeader>
      <CardContent className="grid min-w-0 gap-5 p-4 md:p-6 xl:grid-cols-[minmax(0,1fr)_minmax(16rem,21rem)]">
        <div className="min-w-0 space-y-4">
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {[
              ["Realizado no recorte", formatBRL(total)],
              ["Média por dia com resultado", settledDays.length ? formatBRL(total / settledDays.length) : "—"],
              ["Melhor dia", best ? `${best.day} · ${formatBRL(best.profit)}` : "—"],
            ].map(([label, value]) => <div key={label} className="min-w-0 rounded-lg border bg-background/50 p-2.5 sm:p-3">
              <dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words text-base font-semibold tabular-nums sm:text-lg">{value}</dd>
            </div>)}
          </dl>
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground" aria-label="Legenda">
            <span className="inline-flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-sm bg-emerald-400" /> Realizado</span>
            <span className="inline-flex items-center gap-2"><i className="h-0.5 w-4 bg-sky-300" /> Acumulado do mês</span>
            {showForecast && <span className="inline-flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-sm border border-dashed border-amber-300 bg-amber-400/30" /> Cenário previsto</span>}
          </div>
          {mode === "week" && <div className="flex items-center justify-between gap-2 text-sm">
            <Button variant="outline" size="icon" aria-label="Sete dias anteriores" disabled={!week} onClick={() => setWeek(w => w - 1)}><ChevronLeft size={17} /></Button>
            <span className="tabular-nums">Dias {days[0]?.day} a {days.at(-1)?.day}</span>
            <Button variant="outline" size="icon" aria-label="Próximos sete dias" disabled={week >= finalWeek} onClick={() => setWeek(w => w + 1)}><ChevronRight size={17} /></Button>
          </div>}
          <div className="h-[235px] w-full min-w-0 sm:h-[285px]" aria-label="Gráfico de resultados. Veja os valores por dia no calendário.">
            {isLoading ? <Skeleton className="h-full w-full" /> : (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={points} margin={{ left: 0, right: 7, top: 9, bottom: 0 }}>
                  <defs>
                    <pattern id={patternId} width={7} height={7} patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
                      <rect width={7} height={7} fill="#40331b" /><path d="M0 0V7" stroke={forecastColor} strokeWidth={2} />
                    </pattern>
                  </defs>
                  <CartesianGrid vertical={false} strokeDasharray="3 4" stroke="hsl(var(--border))" />
                  <XAxis dataKey="label" fontSize={11} tickLine={false} axisLine={false} minTickGap={13} tick={{ fill: "hsl(var(--muted-foreground))" }} />
                  <YAxis width={47} fontSize={11} tickLine={false} axisLine={false} tick={{ fill: "hsl(var(--muted-foreground))" }} tickFormatter={v => compact.format(Number(v))} />
                  <ReferenceLine y={0} stroke="hsl(var(--muted-foreground))" strokeOpacity={0.5} />
                  <Tooltip cursor={{ fill: "hsl(var(--muted))", opacity: 0.4 }} contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: "var(--radius)" }}
                    labelStyle={{ color: "hsl(var(--foreground))" }} itemStyle={{ color: "hsl(var(--foreground))" }} labelFormatter={v => `Dia ${v}`} formatter={(v: number) => formatBRL(v)} />
                  <Bar dataKey="realized" name="Realizado" maxBarSize={28} radius={[4, 4, 0, 0]} isAnimationActive={false}>
                    {points.map(p => <Cell key={p.day} fill={p.profit < 0 ? negativeColor : realizedColor} />)}
                  </Bar>
                  {showForecast && <Bar dataKey="forecast" name="Cenário previsto" fill={`url(#${patternId})`} stroke={forecastColor} strokeDasharray="3 2" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />}
                  <Line dataKey="cumulative" name="Acumulado do mês" type="monotone" stroke={accumulatedColor} strokeWidth={2} dot={{ r: 2, fill: accumulatedColor }} isAnimationActive={false} />
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </div>
          {showForecast && <p className="text-xs leading-relaxed text-muted-foreground">Valores condicionais das pendentes, não lucro esperado por probabilidade. Não entram na curva nem no realizado. Registros sem dados suficientes não são estimados.</p>}
        </div>
        <section aria-label="Calendário de resultados" className="h-fit rounded-xl border bg-background/45 p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Calendário</h3>
            <div className="flex gap-1">
              <Button variant="outline" size="icon" className="h-8 w-8" aria-label="Mês anterior" onClick={() => onMonthShift(-1)}><ChevronLeft size={16} /></Button>
              <Button variant="outline" size="icon" className="h-8 w-8" aria-label="Mês seguinte" onClick={() => onMonthShift(1)}><ChevronRight size={16} /></Button>
            </div>
          </div>
          <p className="mb-3 mt-1 text-xs text-muted-foreground">Selecione um dia para ver os registros.</p>
          <div className="grid grid-cols-7 gap-1">
            {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map(label => <span key={label} className="pb-1 text-center text-[10px] font-medium uppercase text-muted-foreground">{label}</span>)}
            {Array.from({ length: firstWeekday }, (_, i) => <span key={i} />)}
            {data.map(d => <button type="button" key={d.day}
              aria-label={`Dia ${d.day}, ${d.count} registros, ${d.pending} pendentes`}
              aria-pressed={selectedDay === d.day}
              onClick={() => { setSelectedDay(d.day); if (mode === "week") setWeek(Math.floor((d.day - 1) / 7)); }}
              className={cn("flex min-h-10 min-w-0 flex-col items-center justify-center rounded-md border text-xs font-medium leading-tight tabular-nums transition hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary",
                d.pending ? "border-amber-300/30 bg-amber-300/10 text-amber-200" : d.count ? "border-primary/30 bg-primary/10 text-primary" : "border-border bg-muted/20 text-muted-foreground",
                selectedDay === d.day && "ring-2 ring-primary ring-offset-1 ring-offset-background")}>
              <span>{d.day}</span>{d.count > 0 && <span aria-hidden className="text-[9px]">{d.pending ? `${d.count}*` : d.count}</span>}
            </button>)}
          </div>
          <p className="mt-2 text-[10px] text-muted-foreground">* Há registros pendentes</p>
          {selected && <dl aria-live="polite" className="mt-3 space-y-1 border-t pt-3 text-xs">
            <dt className="font-semibold">Dia {selected.day} · {selected.count} registros</dt>
            <dd>Realizado: {formatBRL(selected.profit)}</dd>
            <dd>Pendentes: {selected.pending}</dd>
            {showForecast && selected.forecast !== null && <dd className="text-amber-200">Cenário previsto: {formatBRL(selected.forecast)}</dd>}
            {showForecast && selected.unpriced > 0 && <dd>{selected.unpriced} sem projeção</dd>}
          </dl>}
        </section>
      </CardContent>
    </Card>
  );
}
