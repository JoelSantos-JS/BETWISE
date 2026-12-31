"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Loader2, Pencil, Target, TrendingUp } from "lucide-react";
import { cn, formatBRL } from "@/lib/utils";

interface DailyGoalCardProps {
  goal: number;
  todayProfit: number;
  todayForecast: number;
  onSaveGoal: (value: number) => Promise<boolean | undefined>;
}

export function DailyGoalCard({ goal, todayProfit, todayForecast, onSaveGoal }: DailyGoalCardProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(goal ? String(goal) : "");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setDraft(goal ? String(goal) : "");
  }, [goal]);

  const percent = goal > 0 ? Math.max(0, (todayProfit / goal) * 100) : 0;
  const hit = goal > 0 && todayProfit >= goal;

  const handleSave = async () => {
    const value = Number(draft.replace(",", "."));
    if (!Number.isFinite(value) || value < 0) return;
    setIsSaving(true);
    try {
      if (await onSaveGoal(value)) setIsEditing(false);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card className="min-w-0 rounded-none border-0 bg-transparent shadow-none">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 p-0">
        <CardTitle className="text-sm font-medium tracking-normal text-muted-foreground">
          Lucro de hoje
        </CardTitle>

        {!isEditing && (
          <Button
            variant="ghost"
            size="icon"
            className="-mr-2 h-10 w-10 text-muted-foreground hover:bg-muted hover:text-foreground"
            onClick={() => setIsEditing(true)}
          >
            <Pencil aria-hidden="true" className="size-4" />
            <span className="sr-only">Editar meta</span>
          </Button>
        )}
      </CardHeader>

      <CardContent className="min-w-0 space-y-3 p-0">
        <p
          className={cn(
            "numero text-[clamp(2rem,5vw,3.25rem)] font-semibold leading-[1.12] tracking-[-0.055em]",
            todayProfit > 0 ? "text-ganho" : todayProfit < 0 ? "text-perda" : "text-foreground"
          )}
        >
          {formatBRL(todayProfit)}
        </p>

        {isEditing ? (
          <div className="space-y-2 pt-1">
            <label className="flex min-w-0 flex-col gap-2 text-sm font-medium">
              <span className="flex items-center gap-2">
                <Target aria-hidden="true" className="size-4 text-muted-foreground" />
                Meta diária
              </span>
              <Input
                type="number"
                step="0.01"
                min="0"
                autoFocus
                className="h-11 w-full min-w-0 bg-background text-base"
                placeholder="Ex: 100"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSave()}
              />
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                className="min-h-10"
                onClick={handleSave}
                disabled={isSaving}
              >
                {isSaving ? (
                  <>
                    <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                    <span className="sr-only">Salvando meta…</span>
                  </>
                ) : "Salvar"}
              </Button>

              <Button
                size="sm"
                variant="ghost"
                className="min-h-10"
                onClick={() => { setIsEditing(false); setDraft(goal ? String(goal) : ""); }}
              >
                Cancelar
              </Button>
            </div>
          </div>
        ) : goal > 0 ? (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 pt-1">
              <p className="text-xs leading-5 text-muted-foreground sm:text-sm">
                <span className="sr-only">Realizado hoje · </span>
                Meta diária de <span className="numero text-foreground">{formatBRL(goal)}</span>
              </p>

              <p className={cn("numero text-sm font-semibold", hit ? "text-ganho" : "text-foreground")}>
                {percent.toFixed(0)}%
              </p>
            </div>

            <Progress
              aria-label="Progresso da meta diária"
              value={Math.min(100, percent)}
              className="h-1.5 bg-secondary [&>div]:bg-ganho"
            />

            <p className="text-xs leading-5 text-muted-foreground">
              {hit ? "Meta atingida com resultados confirmados." : `Faltam ${formatBRL(Math.max(0, goal - todayProfit))} para a meta.`}
            </p>

            {hit && (
              <p className="flex items-center gap-1.5 text-xs font-medium text-ganho">
                <TrendingUp aria-hidden="true" className="h-3.5 w-3.5" /> Meta atingida
              </p>
            )}
          </>
        ) : (
          <button
            type="button"
            onClick={() => setIsEditing(true)}
            className="link-acao text-muted-foreground"
          >
            Defina uma meta de lucro diário
          </button>
        )}

        {todayForecast !== 0 && (
          <p className="text-xs leading-5 text-muted-foreground">
            Cenário das pendentes de hoje:{" "}
            <span className="numero font-medium text-aviso">{formatBRL(todayForecast)}</span>
            {" "}· não entra no progresso
          </p>
        )}
      </CardContent>
    </Card>
  );
}
