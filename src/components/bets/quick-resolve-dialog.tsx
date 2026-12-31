"use client";

import { useEffect, useState } from "react";
import type { Bet, OutcomeScenario } from "@/lib/types";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ArrowLeft, Clock, DollarSign, GitCommitHorizontal, Loader2, TrendingDown, TrendingUp } from "lucide-react";
import { cn, formatBRL } from "@/lib/utils";
import { SettlementWinner } from "./settlement-winner";
import { hasRecordedLay, needsLayConfirmation } from "@/lib/recorded-lay";
import { settleBetProfit, winnerReturns } from "@/lib/bet-settlement";

type ResolveStatus = "won" | "lost" | "cashed_out" | "void" | "pending";

interface QuickResolveDialogProps {
  bet: Bet | null;
  onOpenChange: (open: boolean) => void;
  onConfirm: (update: { status: ResolveStatus; realizedProfit: number | null; outcomeScenario: OutcomeScenario | null; houseReturns?: number[] | null }) => Promise<void> | void;
}

export function QuickResolveDialog({ bet, onOpenChange, onConfirm }: QuickResolveDialogProps) {
  const [status, setStatus] = useState<ResolveStatus | null>(null);
  const [realizedProfit, setRealizedProfit] = useState("");
  const [winners, setWinners] = useState<number[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setStatus(null);
    setRealizedProfit("");
    setIsSaving(false);
    setWinners([]);
  }, [bet]);

  if (!bet) return null;

  const correcting = bet.status !== "pending";
  const currentLabel = { won: "ganha", lost: "perdida", cashed_out: "cash out", void: "anulada", pending: "pendente" }[bet.status];
  const hasLay = hasRecordedLay(bet.subBets);
  const legacyLay = bet.subBets?.some(needsLayConfirmation);
  const needsWinner = status === "won" && bet.type !== "single";
  const isCashOut = status === "cashed_out";
  const cashOut = realizedProfit.trim() === "" ? null : Number(realizedProfit);
  const result = status ? settleBetProfit(bet, status, winners, cashOut) : null;

  const handlePickStatus = (next: ResolveStatus) => {
    setStatus(next);
    setWinners([]);
    setRealizedProfit("");
  };

  const handleConfirm = async (finalStatus: ResolveStatus) => {
    if (result == null && finalStatus !== "void" && finalStatus !== "pending") return;
    setIsSaving(true);
    try {
      await onConfirm({
        status: finalStatus,
        realizedProfit: result,
        outcomeScenario: needsWinner && bet.type === "pa_surebet" ? (winners.length > 1 ? "double_green" : "standard") : null,
        houseReturns: needsWinner ? winnerReturns(bet, winners) : null,
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={!!bet} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[92svh] w-[calc(100vw-1.5rem)] max-w-md gap-6 overflow-y-auto overscroll-contain rounded-xl border-border bg-card p-5 sm:p-6 [&>button:last-child]:grid [&>button:last-child]:size-10 [&>button:last-child]:place-items-center"
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogHeader className="min-w-0 space-y-2 pr-8 text-left">
          <DialogTitle className="text-xl font-semibold tracking-[-0.03em]">
            {correcting ? "Corrigir resultado" : "Finalizar aposta"}
          </DialogTitle>
          <DialogDescription className="text-sm leading-6">
            {bet.event}{correcting ? ` · hoje está como ${currentLabel}` : ""}
          </DialogDescription>
        </DialogHeader>

        {legacyLay && (
          <p role="status" className="rounded-lg bg-aviso/10 p-3 text-sm leading-6 text-aviso">
            Esta aposta pode ter uma perna Lay lançada no formato antigo. Abra <strong>Editar</strong> e confirme o tipo e o valor antes de apurar o resultado.
          </p>
        )}

        {status === null ? (
          <div
            role="group"
            aria-label="Escolha o resultado da aposta"
            className="grid min-w-0 grid-cols-2 gap-2.5"
          >
            <Button
              variant="secondary"
              className="h-auto min-h-16 min-w-0 flex-col gap-1.5 whitespace-normal px-2 py-3 text-foreground"
              disabled={legacyLay} onClick={() => handlePickStatus("won")}
            >
              <TrendingUp aria-hidden="true" className="size-5 text-ganho" />
              {hasLay ? "Pagou alguma" : "Ganha"}
            </Button>
            <Button
              variant="secondary"
              className="h-auto min-h-16 min-w-0 flex-col gap-1.5 whitespace-normal px-2 py-3 text-foreground"
              disabled={legacyLay} onClick={() => handlePickStatus("lost")}
            >
              <TrendingDown aria-hidden="true" className="size-5 text-perda" />
              {hasLay ? "Nenhuma pagou" : "Perdida"}
            </Button>
            <Button
              variant="secondary"
              className="h-auto min-h-16 min-w-0 flex-col gap-1.5 whitespace-normal px-2 py-3 text-foreground"
              disabled={legacyLay} onClick={() => handlePickStatus("cashed_out")}
            >
              <DollarSign aria-hidden="true" className="size-5 text-muted-foreground" />
              Cash Out
            </Button>
            <Button
              variant="secondary"
              className="h-auto min-h-16 min-w-0 flex-col gap-1.5 whitespace-normal px-2 py-3 text-foreground"
              onClick={() => handlePickStatus("void")}
            >
              <GitCommitHorizontal aria-hidden="true" className="size-5 text-muted-foreground" />
              Anular
            </Button>
            {correcting && (
              <Button
                variant="ghost"
                className="col-span-2 mt-1 min-h-11 gap-2 whitespace-normal text-muted-foreground"
                onClick={() => handlePickStatus("pending")}
              >
                <Clock aria-hidden="true" className="size-4" />
                Voltar para pendente
              </Button>
            )}
          </div>
        ) : (
          <div className="min-w-0 space-y-5">
            <p className="text-sm font-medium">
              {status === "won" ? (hasLay ? "Pagou alguma" : "Ganha")
                : status === "lost" ? (hasLay ? "Nenhuma pagou" : "Perdida")
                : status === "cashed_out" ? "Cash Out"
                : status === "void" ? "Anular"
                : "Voltar para pendente"}
            </p>

            {needsWinner && <SettlementWinner prefix="resolve" legs={bet.subBets ?? []} multiple={bet.type === "pa_surebet" || hasLay}
              winners={winners} onChange={setWinners} profit={result} />}

            {isCashOut && (
              <div className="min-w-0 space-y-2">
                <Label htmlFor="quick-resolve-profit" className="leading-5">
                  Lucro ou prejuízo do Cash Out (R$)
                </Label>
                <Input
                  id="quick-resolve-profit"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  aria-describedby="quick-resolve-profit-help"
                  className="h-12 w-full bg-background text-base font-medium tabular-nums"
                  value={realizedProfit}
                  onChange={(e) => setRealizedProfit(e.target.value)}
                />
                <p
                  id="quick-resolve-profit-help"
                  className="text-xs leading-5 text-muted-foreground"
                >
                  Informe só o resultado líquido total. Use valor negativo se perdeu dinheiro.
                </p>
              </div>
            )}

            {!needsWinner && !isCashOut && (
              <p
                role="status"
                className={cn(
                  "text-sm leading-6",
                  status === "lost" ? "text-perda" : "text-muted-foreground",
                  result != null && status !== "pending" && status !== "void" &&
                    "numero text-lg font-semibold leading-7",
                  result != null && result > 0 && status !== "pending" && status !== "void" &&
                    "text-ganho",
                  result != null && result < 0 && "text-perda"
                )}
              >
                {status === "pending" ? "A aposta volta para pendente e o resultado gravado é apagado."
                  : status === "void" ? "A aposta será marcada como anulada, sem lucro ou prejuízo."
                  : result != null ? `Resultado calculado: ${formatBRL(result)}` : "Confira o valor apostado e a odd antes de finalizar."}
              </p>
            )}
          </div>
        )}

        <DialogFooter className="flex-row flex-wrap items-center justify-between gap-2 border-t pt-4 sm:justify-between sm:space-x-0">
          {status !== null ? (
            <Button
              variant="ghost"
              className="min-h-11 gap-2 px-3"
              onClick={() => setStatus(null)}
              disabled={isSaving}
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
              Voltar
            </Button>
          ) : (
            <Button
              variant="ghost"
              className="min-h-11 px-3"
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
          )}

          {status !== null && (
            <Button
              className="min-h-11 gap-2"
              aria-busy={isSaving}
              onClick={() => handleConfirm(status)}
              disabled={isSaving || (result == null && status !== "void" && status !== "pending")}
            >
              {isSaving && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}
              Confirmar
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
