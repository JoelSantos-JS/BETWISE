"use client";

import { currencySymbol } from "@/lib/fx";
import type { Bet } from "@/lib/types";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Building,
  Calendar,
  CheckCircle2,
  DollarSign,
  Edit,
  Gift,
  GitCommitHorizontal,
  Hourglass,
  List,
  MoreVertical,
  Radar,
  ShieldCheck,
  Star,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  Zap,
} from "lucide-react";
import { Badge } from "../ui/badge";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "../ui/accordion";
import { cn, formatBRL, getBetProfit } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "../ui/tooltip";
import { cashLegs } from "@/lib/bankroll";
import { conditionalProfit } from "@/lib/daily-results";
import { calculateSurebet } from "@/lib/surebet-calculator";
import { autoCheckText } from "@/lib/results/auto-check";

interface BetCardProps {
  bet: Bet;
  onEdit: () => void;
  onDelete: () => void;
  onResolve?: () => void;
}

const statusMap = {
  pending: { label: "Pendente", color: "bg-aviso/10 text-aviso border-aviso/30", icon: Hourglass },
  won: { label: "Ganha", color: "bg-ganho/10 text-ganho border-ganho/30", icon: TrendingUp },
  lost: { label: "Perdida", color: "bg-perda/10 text-perda border-perda/30", icon: TrendingDown },
  cashed_out: { label: "Cash Out", color: "bg-chart-2/10 text-chart-2 border-chart-2/30", icon: DollarSign },
  void: { label: "Anulada", color: "bg-muted text-muted-foreground border-border", icon: GitCommitHorizontal },
};

const scenarioMap = {
  double_green: { label: "Duplo Green", icon: Zap },
  pa_hedge: { label: "P.A. com Cobertura", icon: ShieldCheck },
  standard: { label: "", icon: null },
};

export function BetCard({ bet, onEdit, onDelete, onResolve }: BetCardProps) {
  const statusInfo = statusMap[bet.status];
  const scenarioInfo = bet.outcomeScenario ? scenarioMap[bet.outcomeScenario] : null;
  const earnedFreebet = Boolean(bet.earnedFreebetValue && bet.earnedFreebetValue > 0);

  const surebetRecalculated =
    (bet.type === "surebet" || bet.type === "pa_surebet") && bet.subBets
      ? calculateSurebet(bet.subBets)
      : null;

  const isPending = bet.status === "pending";
  const autoCheck = autoCheckText(bet);
  const profit = isPending ? conditionalProfit(bet) : bet.status === "void" ? 0 : getBetProfit(bet);
  const movements = cashLegs(bet);
  const stake = movements.length ? movements.reduce((sum, leg) => sum + leg.stake, 0) / 100
    : bet.type === "single" ? bet.stake ?? 0 : surebetRecalculated?.totalStake ?? bet.totalStake ?? 0;
  const returned = isPending ? profit == null ? null : stake + profit
    : movements.length ? movements.reduce((sum, leg) => sum + leg.payout, 0) / 100
    : profit == null ? null : stake + profit;
  const statusAccent = isPending ? "border-l-amber-400" : bet.status === "won" ? "border-l-emerald-400"
    : bet.status === "lost" ? "border-l-rose-400" : "border-l-sky-400";

  return (
    <Card
      role="article"
      aria-label={bet.event}
      className="flex h-full min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 shadow-none [overflow-wrap:anywhere] sm:p-5 group-data-[layout=list]/historico:h-auto group-data-[layout=list]/historico:rounded-none group-data-[layout=list]/historico:border-0 group-data-[layout=list]/historico:bg-transparent group-data-[layout=list]/historico:px-0 group-data-[layout=list]/historico:py-4 xl:group-data-[layout=list]/historico:grid xl:group-data-[layout=list]/historico:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_7rem] xl:group-data-[layout=list]/historico:items-center xl:group-data-[layout=list]/historico:gap-x-6 xl:group-data-[layout=list]/historico:gap-y-2"
    >
      <CardHeader className="min-w-0 space-y-0 p-0 xl:group-data-[layout=list]/historico:col-start-1 xl:group-data-[layout=list]/historico:row-start-1">
        <div className="flex min-w-0 items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="mb-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-2 font-medium">
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-1.5 shrink-0 rounded-full",
                    isPending ? "bg-aviso"
                      : bet.status === "won" ? "bg-ganho"
                      : bet.status === "lost" ? "bg-perda"
                      : bet.status === "cashed_out" ? "bg-chart-4"
                      : "bg-muted-foreground"
                  )}
                />
                {statusInfo.label}
              </span>
              <span className="tabular-nums">
                {new Date(bet.date).toLocaleDateString("pt-BR")}
              </span>
              {bet.type === "surebet" && (
                <span>Surebet</span>
              )}
              {bet.type === "pa_surebet" && (
                <span>P.A. Surebet</span>
              )}
              {bet.type === "single" && bet.isBoostedBet && (
                <span className="font-medium text-aviso">Aumentada</span>
              )}
            </div>

            <h3 className="text-base font-semibold leading-snug tracking-[-0.025em]">
              {bet.event}
            </h3>

            {bet.type === "single" ? (
              <div className="mt-1.5 min-w-0 space-y-1">
                <p className="text-sm leading-5 text-muted-foreground">
                  {[bet.betType, bet.odds ? `@${bet.odds.toFixed(2)}` : ""].filter(Boolean).join(" · ")}
                </p>
                {bet.bookmaker && (
                  <p className="text-sm font-medium leading-5">
                    {bet.bookmaker}
                  </p>
                )}
              </div>
            ) : (
              <div className="mt-1.5 min-w-0 space-y-1">
                {bet.betType && (
                  <p className="text-sm leading-5 text-muted-foreground">
                    {bet.betType}
                  </p>
                )}
                <p className="text-sm font-medium leading-5">
                  {bet.subBets?.map(sub => sub.bookmaker).filter(Boolean).join(" · ")}
                </p>
                {bet.subBets && bet.subBets.length > 0 && (
                  <p className="text-xs leading-5 text-muted-foreground">
                    {bet.subBets.map(sub => [
                      sub.betType,
                      typeof sub.odds === "number"
                        ? `${sub.lay ? "Lay " : ""}@${sub.odds.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 5 })}`
                        : "",
                    ].filter(Boolean).join(" ")).join(" · ")}
                  </p>
                )}
              </div>
            )}

            {(bet.sport || bet.accountName || bet.accountCpf) && (
              <p className="mt-2 text-xs leading-5 text-muted-foreground">
                {[bet.sport, bet.accountName, bet.accountCpf].filter(Boolean).join(" · ")}
              </p>
            )}

            {scenarioInfo && scenarioInfo.icon && (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-sm text-xs font-medium text-foreground underline decoration-muted-foreground/50 decoration-dotted underline-offset-4"
                    >
                      {scenarioInfo.label}
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>Esta aposta foi resolvida como: {scenarioInfo.label}</p>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            )}
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="-mr-2 -mt-2 size-10 shrink-0 text-muted-foreground hover:text-foreground"
              >
                <MoreVertical aria-hidden="true" className="size-4" />
                <span className="sr-only">Mais opções de {bet.event}</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="w-52 max-w-[calc(100vw-2rem)]"
            >
              {onResolve && (
                <>
                  <DropdownMenuItem className="min-h-11" onClick={onResolve}>
                    <CheckCircle2 aria-hidden="true" className="mr-2 size-4" />
                    {isPending ? "Finalizar aposta" : "Corrigir resultado"}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuItem className="min-h-11" onClick={onEdit}>
                <Edit aria-hidden="true" className="mr-2 size-4" />
                Editar
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={onDelete}
                className="min-h-11 text-perda focus:bg-perda/10 focus:text-perda"
              >
                <Trash2 aria-hidden="true" className="mr-2 size-4" />
                Excluir
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </CardHeader>

      <CardContent className="min-w-0 p-0 xl:group-data-[layout=list]/historico:col-start-2 xl:group-data-[layout=list]/historico:row-start-1">
        <div className="grid min-w-0 grid-cols-2 gap-x-3 gap-y-3 border-t border-border/70 pt-4 sm:grid-cols-3 xl:group-data-[layout=list]/historico:border-0 xl:group-data-[layout=list]/historico:pt-0">
          <MetricBox
            label="Investido"
            value={formatBRL(stake)}
            hint={bet.type === "single" && bet.currency && bet.stakeOriginal ? `${currencySymbol(bet.currency)} ${bet.stakeOriginal.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : undefined}
          />
          <MetricBox
            label={isPending ? "Retorno estimado" : "Recebido"}
            value={returned == null ? "—" : formatBRL(returned)}
            valueClassName="text-muted-foreground font-medium"
          />
          <div className="col-span-2 min-w-0 sm:col-span-1 sm:text-right">
            <MetricBox
              label={isPending ? "Cenário previsto" : "Realizado"}
              value={profit == null ? "—" : formatBRL(profit)}
              valueClassName={cn(
                "text-lg font-semibold sm:text-base",
                isPending ? "text-aviso"
                  : profit == null || profit === 0 ? "text-foreground"
                  : profit < 0 ? "text-perda"
                  : "text-ganho"
              )}
            />
          </div>
        </div>
      </CardContent>

      {((earnedFreebet && bet.status === "won") || (bet.subBets && bet.subBets.length > 0) || autoCheck || bet.notes) && (
        <div className="min-w-0 space-y-2 xl:group-data-[layout=list]/historico:col-span-3 xl:group-data-[layout=list]/historico:row-start-2">
          {earnedFreebet && bet.status === "won" && (
            <p className="flex items-center gap-1.5 text-xs text-aviso">
              <Gift aria-hidden="true" size={14} />
              Freebet: {formatBRL(bet.earnedFreebetValue ?? 0)}
            </p>
          )}

          {bet.subBets && bet.subBets.length > 0 && (
            <Accordion type="single" collapsible className="w-full min-w-0">
              <AccordionItem value="sub-bets" className="border-0">
                <AccordionTrigger className="min-h-10 gap-2 py-2 text-left text-sm font-medium text-muted-foreground hover:text-foreground hover:no-underline">
                  Ver {bet.subBets.length} apostas
                </AccordionTrigger>
                <AccordionContent className="pb-1">
                  <ul className="min-w-0 divide-y divide-border/70 border-t text-sm">
                    {bet.subBets.map((sub, index) => (
                      <li key={sub.id || index} className="min-w-0 space-y-2 py-3">
                        <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 flex-1 basis-32">
                            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                              <span className="font-medium">
                                {sub.bookmaker}
                              </span>
                              {sub.isFreebet && (
                                <Star aria-hidden="true" className="size-3.5 text-aviso" />
                              )}
                              {sub.hasPa === false && (
                                <span className="text-xs text-aviso">
                                  Sem P.A.
                                </span>
                              )}
                              {sub.hasPa === true && (
                                <span className="text-xs text-muted-foreground">
                                  P.A.
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-xs leading-5 text-muted-foreground">
                              {sub.betType}
                            </p>
                            {(sub.accountName || sub.accountCpf) && (
                              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                                {[sub.accountName, sub.accountCpf].filter(Boolean).join(" · ")}
                              </p>
                            )}
                          </div>
                          <span className="numero text-sm font-medium">
                            {sub.lay ? 'Lay ' : ''}@{typeof sub.odds === "number" ? sub.odds.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 5 }) : "--"}
                          </span>
                        </div>

                        <p className="numero text-sm font-semibold">
                          {sub.lay ? 'Responsabilidade: ' : ''}{formatBRL(Number(sub.stake || 0))}
                          {sub.isFreebet && (
                            <span className="text-xs font-normal text-muted-foreground">
                              {" "}(Freebet)
                            </span>
                          )}
                          {sub.cashbackValue && sub.cashbackValue > 0 && (
                            <span className="ml-2 text-xs font-normal text-chart-4">
                              cashback {sub.cashbackValue}{sub.cashbackMode === "percent" ? "%" : ""}
                            </span>
                          )}
                        </p>

                        {movements[index] && (
                          <p className="text-xs leading-5 tabular-nums text-muted-foreground">
                            Debitado: {formatBRL(movements[index].stake / 100)} · Recebido: {formatBRL(movements[index].payout / 100)} · Efeito: {formatBRL(movements[index].delta / 100)}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>

                  {surebetRecalculated && (surebetRecalculated.minCashback || 0) > 0 && (
                    <div className="min-w-0 border-t pt-3 text-sm">
                      <p className="text-muted-foreground">Cashback extraível:</p>
                      <p className="numero mt-1 font-semibold text-chart-4">
                        {surebetRecalculated.minCashback === surebetRecalculated.maxCashback
                          ? formatBRL(surebetRecalculated.minCashback)
                          : `${formatBRL(surebetRecalculated.minCashback)} ~ ${formatBRL(surebetRecalculated.maxCashback)}`}
                      </p>
                    </div>
                  )}
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          )}

          {autoCheck && (
            <p className="flex min-w-0 items-start gap-1.5 text-xs leading-5 text-muted-foreground">
              <Radar aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
              <span className="min-w-0">{autoCheck}</span>
            </p>
          )}

          {bet.notes && (
            <p className="whitespace-pre-wrap text-xs leading-5 text-muted-foreground">
              <span className="sr-only">Observação: </span>
              {bet.notes}
            </p>
          )}
        </div>
      )}

      {isPending && onResolve && (
        <CardFooter className="mt-auto flex min-w-0 justify-end p-0 xl:group-data-[layout=list]/historico:col-start-3 xl:group-data-[layout=list]/historico:row-start-1 xl:group-data-[layout=list]/historico:mt-0">
          <Button
            type="button"
            variant="ghost"
            className="min-h-11 border border-primary/50 bg-primary/15 px-4 text-[15px] font-semibold text-primary hover:bg-primary hover:text-primary-foreground"
            onClick={onResolve}
          >
            Finalizar
          </Button>
        </CardFooter>
      )}
    </Card>
  );
}

function MetricBox({ label, value, valueClassName, hint }: { label: string; value: string; valueClassName?: string; hint?: string }) {
  return (
    <div className="min-w-0">
      <p className="text-xs leading-5 text-muted-foreground">{label}</p>
      <p className={cn("numero mt-1 text-sm font-semibold leading-5", valueClassName)}>
        {value}
      </p>
      {hint && (
        <p className="numero mt-1 text-xs leading-4 text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}
