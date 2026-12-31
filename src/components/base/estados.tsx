import type { ReactNode } from "react";
import { RotateCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export interface EstadoVazioProps {
  titulo: string;
  descricao?: ReactNode;
  acao?: ReactNode;
  className?: string;
}

export interface EstadoErroProps {
  titulo?: string;
  descricao?: ReactNode;
  aoTentarNovamente?: () => void;
  tentando?: boolean;
  className?: string;
}

export interface CarregandoProps {
  rotulo?: string;
  linhas?: number;
  className?: string;
}

export function EstadoVazio({
  titulo,
  descricao,
  acao,
  className,
}: EstadoVazioProps) {
  return (
    <div
      className={cn(
        "flex min-h-28 min-w-0 flex-col items-center justify-center px-3 py-7 text-center",
        className
      )}
    >
      <p className="text-sm font-medium text-foreground">{titulo}</p>
      {descricao != null && (
        <div className="mt-1 max-w-md text-sm leading-6 text-muted-foreground">
          {descricao}
        </div>
      )}
      {acao != null && <div className="mt-3 max-w-full">{acao}</div>}
    </div>
  );
}

export function EstadoErro({
  titulo = "Não foi possível carregar os dados",
  descricao,
  aoTentarNovamente,
  tentando = false,
  className,
}: EstadoErroProps) {
  return (
    <div
      role="alert"
      className={cn(
        "flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-lg bg-perda/5 p-4",
        className
      )}
    >
      <div className="min-w-0">
        <p className="text-sm font-semibold text-perda">{titulo}</p>
        {descricao != null && (
          <div className="mt-1 break-words text-sm leading-5 text-muted-foreground">
            {descricao}
          </div>
        )}
      </div>

      {aoTentarNovamente && (
        <Button
          type="button"
          variant="ghost"
          disabled={tentando}
          onClick={aoTentarNovamente}
          className="min-h-10 gap-2"
        >
          <RotateCw
            aria-hidden="true"
            className={cn("h-4 w-4", tentando && "animate-spin")}
          />
          {tentando ? "Tentando…" : "Tentar novamente"}
        </Button>
      )}
    </div>
  );
}

export function Carregando({
  rotulo = "Carregando dados…",
  linhas = 4,
  className,
}: CarregandoProps) {
  const quantidade = Number.isFinite(linhas)
    ? Math.max(1, Math.min(Math.trunc(linhas), 12))
    : 4;

  return (
    <div
      role="status"
      aria-busy="true"
      className={cn("min-w-0 space-y-5", className)}
    >
      <span className="sr-only">{rotulo}</span>
      <Skeleton aria-hidden="true" className="h-7 w-40 max-w-full bg-muted" />

      <div aria-hidden="true" className="space-y-3">
        {Array.from({ length: quantidade }, (_, indice) => (
          <Skeleton
            key={indice}
            className={cn(
              "w-full rounded-xl bg-muted",
              indice === 0 ? "h-28" : "h-14"
            )}
          />
        ))}
      </div>
    </div>
  );
}
