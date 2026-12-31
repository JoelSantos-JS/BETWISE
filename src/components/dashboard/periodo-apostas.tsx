"use client";

import { addMonths, format } from "date-fns";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  RotateCw,
  SlidersHorizontal,
} from "lucide-react";

import { Carregando, EstadoErro } from "@/components/base";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { BetsWorkspaceState } from "@/components/dashboard/use-bets-workspace";
import { cn } from "@/lib/utils";

interface PeriodoApostasProps {
  estado: BetsWorkspaceState;
  resultados?: boolean;
}

export function PeriodoApostas({
  estado,
  resultados = false,
}: PeriodoApostasProps) {
  const {
    dateFilter,
    setDateFilter,
    selectedMonth,
    setSelectedMonth,
    customDateStart,
    setCustomDateStart,
    customDateEnd,
    setCustomDateEnd,
    period,
    periodLabel,
    historyReady,
    historyFailed,
    setHistoryRefresh,
    dayFilter,
    setDayFilter,
    profitFilter,
    setProfitFilter,
    minProfit,
    setMinProfit,
    maxProfit,
    setMaxProfit,
    filterStatus,
    setFilterStatus,
    filteredStats,
    bets,
  } = estado;

  const filtrosAtivos = [
    dayFilter.length > 0,
    profitFilter !== "all",
    resultados && filterStatus !== "all",
  ].filter(Boolean).length;

  return (
    <div className="min-w-0 space-y-3">
      <section
        aria-label="Período do histórico"
        className="flex min-w-0 flex-wrap items-end justify-between gap-x-5 gap-y-3"
      >
        <div className="min-w-0">
          <h2 className="text-sm font-medium">
            {resultados ? "Período dos resultados" : "Período do histórico"}
          </h2>
          <p
            className="mt-1 text-sm tabular-nums text-muted-foreground"
            aria-live="polite"
          >
            {periodLabel}
          </p>
        </div>

        <div className="flex w-full min-w-0 flex-wrap items-end gap-2 sm:w-auto">
          <div className="min-w-0 flex-1 basis-40 space-y-1.5 sm:w-48 sm:flex-none">
            <Label htmlFor="date-filter" className="sr-only">
              Filtro por Data
            </Label>
            <Select value={dateFilter} onValueChange={setDateFilter}>
              <SelectTrigger
                id="date-filter"
                className="h-11 w-full min-w-0 bg-card text-sm sm:h-10 [&>span]:truncate"
              >
                <SelectValue placeholder="Selecione o período" />
              </SelectTrigger>
              <SelectContent className="max-w-[calc(100vw-2rem)] [&_[role=option]]:min-h-10">
                <SelectItem value="today">Hoje</SelectItem>
                <SelectItem value="week">Esta semana</SelectItem>
                <SelectItem value="month">Este mês</SelectItem>
                <SelectItem value="previous_month">Mês passado</SelectItem>
                <SelectItem value="specific_month">
                  Mês escolhido no calendário
                </SelectItem>
                <SelectItem value="custom">Período personalizado</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div
            role="group"
            aria-label="Navegação entre meses"
            className="flex min-w-0 max-w-full items-center gap-1 max-sm:order-1"
          >
            <button
              type="button"
              className="acao-discreta shrink-0"
              aria-label="Mês anterior ao exibido"
              title="Mês anterior ao exibido"
              onClick={() => {
                setSelectedMonth(format(addMonths(period?.start ?? new Date(), -1), "yyyy-MM"));
                setDateFilter("specific_month");
              }}
            >
              <ChevronLeft aria-hidden="true" className="size-4" />
            </button>

            <div className="min-w-0">
              <Label htmlFor="history-month" className="sr-only">
                Escolher mês
              </Label>
              <Input
                type="month"
                lang="pt-BR"
                id="history-month"
                placeholder="AAAA-MM"
                className="h-11 w-[10.5rem] min-w-0 bg-card px-2 text-base tabular-nums sm:h-10 sm:text-sm"
                value={dateFilter === "specific_month" ? selectedMonth : format(period?.start ?? new Date(), "yyyy-MM")}
                onChange={event => {
                  if (!/^\d{4}-\d{2}$/.test(event.target.value)) return;
                  setSelectedMonth(event.target.value);
                  setDateFilter("specific_month");
                }}
              />
            </div>

            <button
              type="button"
              className="acao-discreta shrink-0"
              aria-label="Mês seguinte ao exibido"
              title="Mês seguinte ao exibido"
              onClick={() => {
                setSelectedMonth(format(addMonths(period?.start ?? new Date(), 1), "yyyy-MM"));
                setDateFilter("specific_month");
              }}
            >
              <ChevronRight aria-hidden="true" className="size-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setDateFilter("month")}
            aria-pressed={dateFilter === "month"}
            className={cn(
              "acao-discreta max-sm:order-1",
              dateFilter === "month" && "text-primary"
            )}
          >
            Mês atual
          </button>

          <button
            type="button"
            aria-label="Atualizar período"
            title="Atualizar período"
            className="acao-discreta"
            disabled={!period}
            onClick={() => setHistoryRefresh(count => count + 1)}
          >
            <RotateCw aria-hidden="true" className="size-4" />
          </button>
        </div>
      </section>

      {dateFilter === "custom" && (
        <div className="grid min-w-0 gap-3 sm:max-w-md sm:grid-cols-2">
          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="start-date" className="text-sm">
              Data inicial
            </Label>
            <Input
              id="start-date"
              type="date"
              className="h-11 w-full min-w-0 text-base sm:text-sm"
              value={customDateStart}
              onChange={(e) => setCustomDateStart(e.target.value)}
            />
          </div>
          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="end-date" className="text-sm">
              Data final
            </Label>
            <Input
              id="end-date"
              type="date"
              className="h-11 w-full min-w-0 text-base sm:text-sm"
              value={customDateEnd}
              onChange={(e) => setCustomDateEnd(e.target.value)}
            />
          </div>
        </div>
      )}

      <details
        id="filtros"
        className="group/filtros min-w-0 border-y border-border/70"
      >
        <summary className="flex min-h-12 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 rounded-sm py-2 text-sm [&::-webkit-details-marker]:hidden">
          <SlidersHorizontal
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground"
          />
          <span className="font-medium">
            {resultados ? "Filtros dos relatórios" : "Filtros avançados"}
          </span>
          <span className="sr-only">Filtros de período e lucro</span>
          <span
            className={cn(
              "text-xs tabular-nums",
              filtrosAtivos > 0 ? "text-primary" : "text-muted-foreground"
            )}
          >
            {filtrosAtivos} {filtrosAtivos === 1 ? "ativo" : "ativos"}
          </span>

          {historyReady && (
            <span className="text-xs tabular-nums text-muted-foreground">
              {filteredStats.totalBets} de {bets.length} no período
            </span>
          )}

          <ChevronDown
            aria-hidden="true"
            className="ml-auto size-4 shrink-0 text-muted-foreground transition-transform group-open/filtros:rotate-180"
          />
        </summary>

        <div className="min-w-0 space-y-5 pb-5 pt-3">
          <div className="grid min-w-0 gap-5 lg:grid-cols-2 xl:gap-10">
            <fieldset className="min-w-0 space-y-2">
              <legend className="text-sm font-medium">Dias da semana</legend>

              <div className="grid grid-cols-4 gap-1 sm:grid-cols-7">
                {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((label, idx) => (
                  <label
                    key={label}
                    htmlFor={`history-day-${idx}`}
                    className={cn(
                      "flex min-h-11 min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-md px-1 text-xs transition-colors hover:bg-muted",
                      dayFilter.includes(idx)
                        ? "bg-accent text-accent-foreground"
                        : "text-muted-foreground"
                    )}
                  >
                    <Checkbox
                      id={`history-day-${idx}`}
                      checked={dayFilter.includes(idx)}
                      onCheckedChange={(checked) => {
                        setDayFilter(prev => {
                          const isChecked = !!checked;
                          if (isChecked) return [...prev, idx];
                          return prev.filter(d => d !== idx);
                        });
                      }}
                    />
                    {label}
                  </label>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  className="acao-discreta"
                  onClick={() => setDayFilter([1, 2, 3, 4, 5])}
                >
                  Dias úteis
                </button>
                <button
                  type="button"
                  className="acao-discreta"
                  onClick={() => setDayFilter([0, 6])}
                >
                  Finais de semana
                </button>
                <button
                  type="button"
                  className="acao-discreta"
                  onClick={() => setDayFilter([])}
                >
                  Todos
                </button>
              </div>
            </fieldset>

            <div className="min-w-0 space-y-4">
              <div className={cn(
                "grid min-w-0 gap-3",
                resultados && "sm:grid-cols-2"
              )}>
                <div className="min-w-0 space-y-2">
                  <Label htmlFor="profit-filter">Filtro por lucro</Label>
                  <Select value={profitFilter} onValueChange={setProfitFilter}>
                    <SelectTrigger
                      id="profit-filter"
                      className="h-11 w-full bg-card [&>span]:truncate"
                    >
                      <SelectValue placeholder="Selecione o tipo" />
                    </SelectTrigger>
                    <SelectContent className="[&_[role=option]]:min-h-10">
                      <SelectItem value="all">Todos os lucros</SelectItem>
                      <SelectItem value="positive">Apenas positivos</SelectItem>
                      <SelectItem value="negative">Apenas negativos</SelectItem>
                      <SelectItem value="range">Faixa personalizada</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {resultados && (
                  <div className="min-w-0 space-y-2">
                    <Label htmlFor="report-status">Situação</Label>
                    <Select value={filterStatus} onValueChange={setFilterStatus}>
                      <SelectTrigger
                        id="report-status"
                        className="h-11 w-full bg-card [&>span]:truncate"
                      >
                        <SelectValue placeholder="Selecione a situação" />
                      </SelectTrigger>
                      <SelectContent className="[&_[role=option]]:min-h-10">
                        <SelectItem value="all">Todas do período</SelectItem>
                        <SelectItem value="pending">Em andamento</SelectItem>
                        <SelectItem value="won">Ganhos</SelectItem>
                        <SelectItem value="lost">Perdidas</SelectItem>
                        <SelectItem value="other">Outras</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>

              {profitFilter === "range" && (
                <div className="grid min-w-0 grid-cols-2 gap-3">
                  <div className="min-w-0 space-y-2">
                    <Label htmlFor="min-profit" className="text-xs">
                      Lucro mínimo
                    </Label>
                    <Input
                      id="min-profit"
                      type="number"
                      step="0.01"
                      placeholder="R$ 0,00"
                      className="h-11 text-base tabular-nums sm:text-sm"
                      value={minProfit}
                      onChange={(e) => setMinProfit(e.target.value)}
                    />
                  </div>
                  <div className="min-w-0 space-y-2">
                    <Label htmlFor="max-profit" className="text-xs">
                      Lucro máximo
                    </Label>
                    <Input
                      id="max-profit"
                      type="number"
                      step="0.01"
                      placeholder="R$ 1000,00"
                      className="h-11 text-base tabular-nums sm:text-sm"
                      value={maxProfit}
                      onChange={(e) => setMaxProfit(e.target.value)}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <p className="text-xs leading-5 text-muted-foreground">
              {resultados
                ? "Estes filtros se aplicam aos relatórios. As estatísticas têm filtros próprios."
                : "Os filtros de período, situação, dias e lucro também ficam disponíveis em Resultados."}
            </p>
            <Button
              type="button"
              variant="ghost"
              className="min-h-10"
              onClick={() => {
                setDateFilter("month");
                setFilterStatus("all");
                setProfitFilter("all");
                setDayFilter([]);
                setCustomDateStart("");
                setCustomDateEnd("");
                setMinProfit("");
                setMaxProfit("");
              }}
            >
              Limpar filtros
            </Button>
          </div>
        </div>
      </details>

      {!period ? (
        <p role="status" className="py-3 text-sm leading-6 text-aviso">
          Selecione duas datas em ordem, com até 93 dias no período.
        </p>
      ) : historyFailed ? (
        <EstadoErro
          titulo="Não foi possível carregar as apostas do período."
          aoTentarNovamente={() => setHistoryRefresh(count => count + 1)}
        />
      ) : !historyReady ? (
        <Carregando
          linhas={3}
          rotulo="Carregando apostas do período…"
          className="pt-4"
        />
      ) : null}
    </div>
  );
}
