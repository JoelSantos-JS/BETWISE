import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface SecaoProps {
  titulo: ReactNode;
  descricao?: ReactNode;
  acoes?: ReactNode;
  children: ReactNode;
  superficie?: boolean;
  className?: string;
  conteudoClassName?: string;
}

export function Secao({
  titulo,
  descricao,
  acoes,
  children,
  superficie = false,
  className,
  conteudoClassName,
}: SecaoProps) {
  const id = useId();

  return (
    <section
      aria-labelledby={id}
      className={cn("min-w-0", superficie && "superficie", className)}
    >
      <div
        className={cn(
          "flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1",
          superficie ? "px-4 pb-4 pt-5 sm:px-6 sm:pt-6" : "mb-3"
        )}
      >
        <div className="min-w-0">
          <h2
            id={id}
            className="break-words text-base font-semibold tracking-[-0.025em] sm:text-lg"
          >
            {titulo}
          </h2>

          {descricao != null && (
            <div className="mt-1 text-sm leading-5 text-muted-foreground">
              {descricao}
            </div>
          )}
        </div>

        {acoes != null && (
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5">
            {acoes}
          </div>
        )}
      </div>

      <div
        className={cn(
          "min-w-0",
          superficie && "px-4 pb-5 sm:px-6 sm:pb-6",
          conteudoClassName
        )}
      >
        {children}
      </div>
    </section>
  );
}
