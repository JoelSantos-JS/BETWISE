import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface CabecalhoProps {
  titulo: string;
  descricao?: ReactNode;
  acoes?: ReactNode;
  className?: string;
}

export function Cabecalho({
  titulo,
  descricao,
  acoes,
  className,
}: CabecalhoProps) {
  return (
    <header
      className={cn(
        "flex min-w-0 flex-wrap items-center justify-between gap-x-5 gap-y-2",
        className
      )}
    >
      <div className="min-w-0">
        <h1 className="text-[22px] font-semibold leading-tight tracking-[-0.035em] sm:text-[26px]">
          {titulo}
        </h1>

        {descricao != null && (
          <div className="mt-1.5 max-w-2xl text-sm leading-5 text-muted-foreground">
            {descricao}
          </div>
        )}
      </div>

      {acoes != null && (
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
          {acoes}
        </div>
      )}
    </header>
  );
}
