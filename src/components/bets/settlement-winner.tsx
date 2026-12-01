"use client";

import { formatBRL } from "@/lib/utils";

export function SettlementWinner({ prefix, legs, multiple, winners, onChange, profit, preserve }: {
  prefix: string;
  legs: { bookmaker: string; betType: string }[];
  multiple: boolean;
  winners: number[];
  onChange: (winners: number[]) => void;
  profit: number | null;
  preserve?: boolean;
}) {
  return (
    <fieldset className="space-y-2 rounded-lg border p-3">
      <legend className="px-1 text-sm font-semibold">{multiple ? "Quais pernas pagaram?" : "Onde a aposta bateu?"}</legend>
      {preserve && !winners.length && <p className="text-xs text-muted-foreground">O resultado salvo será mantido se você não selecionar outra perna.</p>}
      {legs.map((leg, index) => (
        <label key={index} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm focus-within:ring-2 focus-within:ring-ring">
          <input type={multiple ? "checkbox" : "radio"} name={prefix + "-winners"} value={index} checked={winners.includes(index)}
            onChange={() => onChange(multiple ? (winners.includes(index) ? winners.filter(i => i !== index) : [...winners, index]) : [index])} />
          <span className="min-w-0 break-words"><strong>{index + 1}. {leg.bookmaker || "Sem casa"}</strong>{leg.betType && <span className="text-muted-foreground"> · {leg.betType}</span>}</span>
        </label>
      ))}
      <p aria-live="polite" className="text-sm">{profit != null ? <><strong>Resultado calculado: {formatBRL(profit)}</strong><span className="block text-xs text-muted-foreground">Sem cashback, taxas ou ajustes externos.</span></> : (multiple ? "Marque todas as pernas que pagaram para calcular o resultado." : "Selecione a perna que pagou para calcular o resultado.")}</p>
    </fieldset>
  );
}
