import { cn } from "@/lib/utils";

const situacoes = {
  pending: { rotulo: "Pendente", ponto: "bg-aviso" },
  won: { rotulo: "Ganha", ponto: "bg-ganho" },
  lost: { rotulo: "Perdida", ponto: "bg-perda" },
  cashed_out: { rotulo: "Cash out", ponto: "bg-chart-4" },
  void: { rotulo: "Anulada", ponto: "bg-muted-foreground" },
} as const;

export type Situacao = keyof typeof situacoes;

export interface SeloSituacaoProps {
  situacao: Situacao;
  className?: string;
}

export function SeloSituacao({
  situacao,
  className,
}: SeloSituacaoProps) {
  const item = situacoes[situacao];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 whitespace-nowrap text-xs font-medium text-muted-foreground sm:text-sm",
        className
      )}
    >
      <span
        aria-hidden="true"
        className={cn("size-1.5 shrink-0 rounded-full", item?.ponto ?? "bg-muted-foreground")}
      />
      {item?.rotulo ?? situacao}
    </span>
  );
}
