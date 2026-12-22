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
      <DialogContent className="max-h-[92svh] max-w-md overflow-y-auto" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle className="line-clamp-2">{correcting ? "Corrigir resultado" : "Finalizar aposta"}</DialogTitle>
          <DialogDescription className="line-clamp-2">
            {bet.event}{correcting ? ` · hoje está como ${currentLabel}` : ""}
          </DialogDescription>
        </DialogHeader>

        {legacyLay && (
          <p role="status" className="rounded-lg border p-3 text-sm">
            Esta aposta pode ter uma perna Lay lançada no formato antigo. Abra <strong>Editar</strong> e confirme o tipo e o valor antes de apurar o resultado.
          </p>
        )}
        {status === null ? (
          <div className="grid grid-cols-2 gap-3 py-2">
            <Button
              variant="outline"
              className="h-16 flex-col gap-1 border-green-500/40 text-green-600 hover:bg-green-500/10 hover:text-green-600"
              disabled={legacyLay} onClick={() => handlePickStatus("won")}
            >
              <TrendingUp className="h-5 w-5" /> {hasLay ? "Pagou alguma" : "Ganha"}
            </Button>
            <Button
              variant="outline"
              className="h-16 flex-col gap-1 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
              disabled={legacyLay} onClick={() => handlePickStatus("lost")}
            >
              <TrendingDown className="h-5 w-5" /> {hasLay ? "Nenhuma pagou" : "Perdida"}
            </Button>
            <Button
              variant="outline"
              className="h-16 flex-col gap-1 border-blue-500/40 text-blue-600 hover:bg-blue-500/10 hover:text-blue-600"
              disabled={legacyLay} onClick={() => handlePickStatus("cashed_out")}
            >
              <DollarSign className="h-5 w-5" /> Cash Out
            </Button>
            <Button
              variant="outline"
              className="h-16 flex-col gap-1 text-muted-foreground"
              onClick={() => handlePickStatus("void")}
            >
              <GitCommitHorizontal className="h-5 w-5" /> Anular
            </Button>
            {correcting && (
              <Button variant="outline" className="col-span-2 h-12 gap-2 text-muted-foreground" onClick={() => handlePickStatus("pending")}>
                <Clock className="h-5 w-5" /> Voltar para pendente
              </Button>
            )}
          </div>
        ) : (
          <div className="space-y-4 py-2">
            {needsWinner && <SettlementWinner prefix="resolve" legs={bet.subBets ?? []} multiple={bet.type === "pa_surebet" || hasLay}
              winners={winners} onChange={setWinners} profit={result} />}
            {isCashOut && (
              <div className="space-y-2">
                <Label htmlFor="quick-resolve-profit">Lucro ou prejuízo do Cash Out (R$)</Label>
                <Input id="quick-resolve-profit" type="number" inputMode="decimal" step="0.01" className="h-11"
                  value={realizedProfit} onChange={(e) => setRealizedProfit(e.target.value)} />
                <p className="text-xs text-muted-foreground">Informe só o resultado líquido total. Use valor negativo se perdeu dinheiro.</p>
              </div>
            )}
            {!needsWinner && !isCashOut && (
              <p className={cn("text-sm", status === "lost" ? "text-destructive" : "text-muted-foreground")}>
                {status === "pending" ? "A aposta volta para pendente e o resultado gravado é apagado."
                  : status === "void" ? "A aposta será marcada como anulada, sem lucro ou prejuízo."
                  : result != null ? `Resultado calculado: ${formatBRL(result)}` : "Confira o valor apostado e a odd antes de finalizar."}
              </p>
            )}
          </div>
        )}

        <DialogFooter className="flex-row items-center justify-between gap-2 sm:justify-between">
          {status !== null ? (
            <Button variant="ghost" onClick={() => setStatus(null)} disabled={isSaving}>
              <ArrowLeft className="mr-2 h-4 w-4" /> Voltar
            </Button>
          ) : (
            <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
          )}
          {status !== null && (
            <Button onClick={() => handleConfirm(status)} disabled={isSaving || (result == null && status !== "void" && status !== "pending")}>
              {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Confirmar
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
