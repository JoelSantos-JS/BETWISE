import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface ListaProps {
  children: ReactNode;
  rotulo?: string;
  superficie?: boolean;
  className?: string;
}

export interface LinhaProps {
  titulo: ReactNode;
  descricao?: ReactNode;
  valor?: ReactNode;
  acoes?: ReactNode;
  children?: ReactNode;
  className?: string;
}

export function Lista({
  children,
  rotulo,
  superficie = true,
  className,
}: ListaProps) {
  return (
    <ul
      aria-label={rotulo}
      className={cn(
        "min-w-0 divide-y divide-border/70",
        superficie && "superficie px-4 sm:px-6",
        className
      )}
    >
      {children}
    </ul>
  );
}

export function Linha({
  titulo,
  descricao,
  valor,
  acoes,
  children,
  className,
}: LinhaProps) {
  return (
    <li className={cn("min-w-0 py-3.5", className)}>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 basis-32">
          <div className="break-words text-sm font-medium leading-5 [overflow-wrap:anywhere]">
            {titulo}
          </div>

          {descricao != null && (
            <div className="mt-1 break-words text-xs leading-5 text-muted-foreground [overflow-wrap:anywhere]">
              {descricao}
            </div>
          )}
        </div>

        {(valor != null || acoes != null) && (
          <div className="ml-auto flex min-w-0 max-w-full flex-wrap items-center justify-end gap-x-3 gap-y-1">
            {valor != null && (
              <div className="min-w-0 text-right text-sm font-semibold tabular-nums">
                {valor}
              </div>
            )}

            {acoes != null && (
              <div className="flex min-w-0 flex-wrap items-center gap-1">
                {acoes}
              </div>
            )}
          </div>
        )}
      </div>

      {children != null && (
        <div className="mt-3 min-w-0">{children}</div>
      )}
    </li>
  );
}
