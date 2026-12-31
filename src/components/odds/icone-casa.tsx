import { cn } from "@/lib/utils";

/**
 * Ícone de cada casa. Os arquivos ficam no próprio site (public/casas): buscar na casa a cada abertura mostraria
 * o acesso para ela e poderia ser bloqueado. Para usar o ícone de verdade, coloque o arquivo em public/casas e
 * escreva o caminho em `arquivo`. Sem arquivo, aparece o selo com as iniciais.
 */
const casas: Record<string, { sigla: string; cor: string; arquivo?: string }> = {
  superscore: { sigla: "SS", cor: "#2563eb" },
  chute: { sigla: "CS", cor: "#15803d" },
  amazonia: { sigla: "AM", cor: "#0f766e" },
  jogada7: { sigla: "J7", cor: "#c2410c" },
  recsports: { sigla: "RS", cor: "#b91c1c" },
  bota: { sigla: "BF", cor: "#52525b" },
  bingocasa: { sigla: "BC", cor: "#a21caf" },
  betfury: { sigla: "FU", cor: "#9f1239" },
  "99play": { sigla: "99", cor: "#7c3aed" },
  betaro: { sigla: "BT", cor: "#a16207" },
  br365: { sigla: "BR", cor: "#047857" },
  velvet: { sigla: "VS", cor: "#86198f" },
  bettou: { sigla: "BO", cor: "#0369a1" },
  betako: { sigla: "BK", cor: "#4338ca" },
  futamina: { sigla: "FT", cor: "#4d7c0f" },
  fut365: { sigla: "F3", cor: "#be185d" },
};

const tamanhos = { p: "size-5 rounded-md text-[9px]", m: "size-8 rounded-[10px] text-xs", g: "size-10 rounded-xl text-sm" };

/** Decorativo: o nome da casa sempre aparece ao lado, ou vem em `titulo` quando não aparece. */
export function IconeCasa({ id, nome, tamanho = "m", titulo, className }: { id: string; nome: string; tamanho?: keyof typeof tamanhos; titulo?: boolean; className?: string }) {
  const casa = casas[id];
  const acesso = titulo ? { role: "img", "aria-label": nome, title: nome } : { "aria-hidden": true };

  if (casa?.arquivo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={casa.arquivo} alt={titulo ? nome : ""} title={titulo ? nome : undefined} className={cn("shrink-0 object-cover", tamanhos[tamanho], className)} />;
  }

  return (
    <span
      {...acesso}
      className={cn("inline-flex shrink-0 select-none items-center justify-center font-bold leading-none tracking-tight text-white ring-1 ring-inset ring-white/15", tamanhos[tamanho], className)}
      style={{ backgroundColor: casa?.cor ?? "#3f3f46" }}
    >
      {casa?.sigla ?? nome.slice(0, 2).toUpperCase()}
    </span>
  );
}
