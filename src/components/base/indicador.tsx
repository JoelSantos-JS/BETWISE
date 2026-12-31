import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Numero, type NumeroProps } from "./numero";

export interface IndicadorProps extends NumeroProps {
  rotulo: string;
  detalhe?: ReactNode;
  valorClassName?: string;
}

export interface GrupoIndicadoresProps {
  children: ReactNode;
  colunas?: 2 | 3 | 4 | 5 | 6;
  className?: string;
}

const grades: Record<NonNullable<GrupoIndicadoresProps["colunas"]>, string> = {
  2: "grid-cols-2",
  3: "grid-cols-2 md:grid-cols-3",
  4: "grid-cols-2 md:grid-cols-4",
  5: "grid-cols-2 md:grid-cols-3 xl:grid-cols-5",
  6: "grid-cols-2 md:grid-cols-3 xl:grid-cols-6",
};

export function Indicador({
  rotulo,
  detalhe,
  className,
  valorClassName,
  ...numero
}: IndicadorProps) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col justify-start gap-1.5",
        className
      )}
    >
      <div className="text-xs font-medium leading-5 text-muted-foreground sm:text-sm">
        {rotulo}
      </div>

      <Numero
        {...numero}
        className={cn(
          "block text-[clamp(1rem,4.5vw,1.25rem)] font-semibold leading-tight lg:text-[22px]",
          valorClassName
        )}
      />

      {detalhe != null && (
        <div className="text-xs leading-5 text-muted-foreground">
          {detalhe}
        </div>
      )}
    </div>
  );
}

export function GrupoIndicadores({
  children,
  colunas = 4,
  className,
}: GrupoIndicadoresProps) {
  return (
    <div
      className={cn(
        "grid min-w-0 gap-x-5 gap-y-5 sm:gap-x-8",
        grades[colunas],
        className
      )}
    >
      {children}
    </div>
  );
}
