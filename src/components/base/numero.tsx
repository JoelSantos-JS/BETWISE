import { cn, formatBRL } from "@/lib/utils";

export type ValorNumerico = number | null | undefined;

export type FormatoNumero = "numero" | "moeda" | "porcentagem";

export type CorNumero =
  | "neutra"
  | "sinal"
  | "ganho"
  | "perda"
  | "aviso"
  | "principal"
  | "odds";

export interface NumeroProps {
  valor: ValorNumerico;
  formato?: FormatoNumero;
  cor?: CorNumero;
  casas?: number;
  oculto?: boolean;
  className?: string;
}

export type DinheiroProps = Omit<NumeroProps, "formato" | "casas">;

const cores: Record<Exclude<CorNumero, "sinal">, string> = {
  neutra: "text-foreground",
  ganho: "text-ganho",
  perda: "text-perda",
  aviso: "text-aviso",
  principal: "text-primary",
  odds: "text-odds",
};

export function corPorSinal(valor: ValorNumerico): string {
  if (valor == null || !Number.isFinite(valor) || valor === 0) {
    return cores.neutra;
  }

  return valor > 0 ? cores.ganho : cores.perda;
}

export function formatarDinheiro(valor: ValorNumerico): string {
  return valor == null || !Number.isFinite(valor)
    ? "—"
    : formatBRL(valor);
}

export function formatarNumero(
  valor: ValorNumerico,
  formato: FormatoNumero = "numero",
  casas?: number
): string {
  if (valor == null || !Number.isFinite(valor)) return "—";

  if (formato === "moeda") return formatarDinheiro(valor);

  const limite = casas == null || !Number.isFinite(casas)
    ? undefined
    : Math.max(0, Math.min(20, Math.trunc(casas)));

  const decimais = limite ?? (formato === "porcentagem" ? 1 : undefined);

  const texto = valor.toLocaleString("pt-BR", {
    minimumFractionDigits: decimais ?? 0,
    maximumFractionDigits: decimais ?? 2,
  });

  return formato === "porcentagem" ? `${texto}%` : texto;
}

export function Numero({
  valor,
  formato = "numero",
  cor = "neutra",
  casas,
  oculto = false,
  className,
}: NumeroProps) {
  if (oculto) {
    return (
      <span className={cn("numero text-muted-foreground", className)}>
        <span aria-hidden="true">••••••</span>
        <span className="sr-only">Valor oculto</span>
      </span>
    );
  }

  return (
    <span
      className={cn(
        "numero",
        cor === "sinal" ? corPorSinal(valor) : cores[cor],
        className
      )}
    >
      {formatarNumero(valor, formato, casas)}
    </span>
  );
}

export function Dinheiro(props: DinheiroProps) {
  return <Numero {...props} formato="moeda" />;
}
