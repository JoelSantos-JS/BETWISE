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
  pending: { label: "Pendente", color: "bg-amber-400/10 text-amber-200 border-amber-400/30", icon: Hourglass },
  won: { label: "Ganha", color: "bg-emerald-400/10 text-emerald-200 border-emerald-400/30", icon: TrendingUp },
  lost: { label: "Perdida", color: "bg-rose-400/10 text-rose-200 border-rose-400/30", icon: TrendingDown },
  cashed_out: { label: "Cash Out", color: "bg-sky-400/10 text-sky-200 border-sky-400/30", icon: DollarSign },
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
    <Card role="article" aria-label={bet.event} className={cn("flex h-full flex-col overflow-hidden rounded-xl border-l-[3px]", statusAccent)}>
      <CardHeader className="p-3 pb-2 sm:p-4 sm:pb-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="outline" className={cn("gap-1", statusInfo.color)}><statusInfo.icon className="h-3 w-3" />{statusInfo.label}</Badge>
              {bet.type === "surebet" && (
                <Badge className="gap-1.5 border-transparent bg-teal-500 text-white hover:bg-teal-600">
                  <ShieldCheck className="h-3.5 w-3.5" /> Surebet
                </Badge>
              )}
              {bet.type === "pa_surebet" && (
                <Badge className="gap-1.5 border-transparent bg-orange-500 text-white hover:bg-orange-600">
                  <Target className="h-3.5 w-3.5" /> P.A. Surebet
                </Badge>
              )}
              <Badge variant="secondary">{bet.sport}</Badge>
              {bet.bookmaker && bet.type === "single" && (
                <Badge variant="outline" className="max-w-full gap-1.5 truncate">
                  <Building className="h-3 w-3 shrink-0" /> <span className="truncate">{bet.bookmaker}</span>
                </Badge>
              )}
              {bet.type === "single" && bet.isBoostedBet && (
                <Badge className="gap-1.5 border-transparent bg-yellow-500 text-black hover:bg-yellow-600">
                  <Zap className="h-3 w-3" /> Aumentada
                </Badge>
              )}
              {bet.accountName && <Badge variant="secondary" className="max-w-full truncate">{bet.accountName}</Badge>}
              {bet.accountCpf && <Badge variant="secondary">{bet.accountCpf}</Badge>}
              {scenarioInfo && scenarioInfo.icon && (
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger>
                      <Badge variant="default" className="gap-1.5">
                        <scenarioInfo.icon className="h-3.5 w-3.5" /> {scenarioInfo.label}
                      </Badge>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>Esta aposta foi resolvida como: {scenarioInfo.label}</p>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              )}
            </div>
            <h3 className="mt-2 line-clamp-2 text-base font-semibold leading-snug tracking-tight sm:text-lg">
              {bet.event}
            </h3>
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0">
                <MoreVertical className="h-4 w-4" />
                <span className="sr-only">Mais opcoes</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {onResolve && (
                <>
                  <DropdownMenuItem onClick={onResolve}>
                    <CheckCircle2 className="mr-2 h-4 w-4" /> {isPending ? "Finalizar aposta" : "Corrigir resultado"}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuItem onClick={onEdit}>
                <Edit className="mr-2 h-4 w-4" /> Editar
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onDelete} className="text-destructive focus:bg-destructive/10 focus:text-destructive">
                <Trash2 className="mr-2 h-4 w-4" /> Excluir
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </CardHeader>

      <CardContent className="flex-1 space-y-3 p-3 pt-1 sm:space-y-4 sm:p-4 sm:pt-2">
        <p className="line-clamp-1 text-sm text-muted-foreground">
          {bet.type === "single" ? [bet.betType, bet.odds ? `@${bet.odds.toFixed(2)}` : ""].filter(Boolean).join(" · ")
            : bet.subBets?.map(sub => sub.bookmaker).filter(Boolean).join(" · ")}
        </p>
        <div className="grid grid-cols-3 overflow-hidden rounded-lg border bg-background/45 text-left text-sm">
          <MetricBox label="Investido" value={formatBRL(stake)} hint={bet.type === "single" && bet.currency && bet.stakeOriginal ? `${currencySymbol(bet.currency)} ${bet.stakeOriginal.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : undefined} />
          <MetricBox label={isPending ? "Retorno estimado" : "Recebido"} value={returned == null ? "—" : formatBRL(returned)} />
          <MetricBox label={isPending ? "Cenário previsto" : "Realizado"} value={profit == null ? "—" : formatBRL(profit)}
            valueClassName={isPending ? "text-amber-200" : profit == null ? undefined : profit < 0 ? "text-rose-300" : "text-emerald-300"} />
        </div>
        {earnedFreebet && bet.status === "won" && <p className="flex items-center gap-1 text-xs text-amber-200"><Gift size={14} /> Freebet: {formatBRL(bet.earnedFreebetValue ?? 0)}</p>}
            {bet.subBets && bet.subBets.length > 0 && (
              <Accordion type="single" collapsible className="w-full">
                <AccordionItem value="sub-bets">
                  <AccordionTrigger className="py-2 text-sm">
                    <List className="mr-2 h-4 w-4" /> Ver {bet.subBets.length} Apostas
                  </AccordionTrigger>
                  <AccordionContent>
                    <ul className="mt-2 space-y-2 text-sm">
                      {bet.subBets.map((sub, index) => (
                        <li key={sub.id || index} className="rounded-md bg-secondary/50 p-2">
                          <div className="flex flex-col gap-1 font-semibold sm:flex-row sm:items-center sm:justify-between">
                            <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                              {sub.isFreebet && <Star className="h-4 w-4 text-yellow-500" />}
                              <span className="truncate">{sub.bookmaker}</span>
                              {sub.hasPa === false && (
                                <Badge variant="outline" className="text-xs text-orange-500 border-orange-500/50">
                                  Sem P.A.
                                </Badge>
                              )}
                              {sub.hasPa === true && (
                                <Badge variant="outline" className="text-xs text-green-500 border-green-500/50">
                                  P.A.
                                </Badge>
                              )}
                            </span>
                            <Badge variant="outline" className="w-fit">{sub.lay ? 'Lay ' : ''}@{typeof sub.odds === "number" ? sub.odds.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 5 }) : "--"}</Badge>
                          </div>
                          <div className="mt-1 line-clamp-2 text-xs text-muted-foreground">{sub.betType}</div>
                          <div className="mt-1 text-right font-bold text-primary">
                            {sub.lay ? 'Responsabilidade: ' : ''}{formatBRL(Number(sub.stake || 0))}
                            {sub.isFreebet && <span className="text-xs font-normal text-muted-foreground"> (Freebet)</span>}
                            {sub.cashbackValue && sub.cashbackValue > 0 && (
                              <span className="ml-2 text-xs font-normal text-purple-500">
                                cashback {sub.cashbackValue}{sub.cashbackMode === "percent" ? "%" : ""}
                              </span>
                            )}
                          </div>
                          {movements[index] && <p className="mt-1 border-t pt-1 text-xs text-muted-foreground">
                            Debitado: {formatBRL(movements[index].stake / 100)} · Recebido: {formatBRL(movements[index].payout / 100)} · Efeito: {formatBRL(movements[index].delta / 100)}
                          </p>}
                        </li>
                      ))}
                    </ul>
                    {surebetRecalculated && (surebetRecalculated.minCashback || 0) > 0 && (
                      <div className="mt-4 rounded-md border border-purple-500/20 bg-purple-500/10 p-2 text-sm">
                        <p className="text-muted-foreground">Cashback Extraivel:</p>
                        <p className="font-bold text-purple-500">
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
          <p className="flex items-start gap-1.5 text-xs text-muted-foreground"><Radar className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />{autoCheck}</p>
        )}
        {bet.notes && (
          <p className="whitespace-pre-wrap rounded-md bg-secondary/50 p-3 text-sm text-muted-foreground">{bet.notes}</p>
        )}
      </CardContent>

      <CardFooter className="mt-auto flex flex-col items-stretch gap-2 bg-secondary/30 p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
        <div className="flex items-center gap-2 text-sm">
          <Calendar className="h-4 w-4 text-muted-foreground" />
          <span>{new Date(bet.date).toLocaleDateString("pt-BR")}</span>
        </div>
        {isPending && onResolve && <Button size="sm" variant="outline" onClick={onResolve}>Finalizar</Button>}
      </CardFooter>
    </Card>
  );
}

function MetricBox({ label, value, valueClassName, hint }: { label: string; value: string; valueClassName?: string; hint?: string }) {
  return (
    <div className="min-w-0 border-r p-2 last:border-r-0">
      <p className="text-[10px] font-semibold text-muted-foreground">{label}</p>
      <p className={cn("mt-0.5 break-words text-xs font-semibold tabular-nums sm:text-sm", valueClassName)}>{value}</p>
      {hint && <p className="text-[10px] tabular-nums text-muted-foreground">{hint}</p>}
    </div>
  );
}
