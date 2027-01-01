"use client";

import { useEffect, useState } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { RespostaSuperOdds, SuperOdd } from "@/lib/odds/tipos";
import { cn } from "@/lib/utils";
import { numeroDigitado } from "./formatacao";

export const filtros = [
  { id: "novas", nome: "Lançadas" },
  { id: "golden", nome: "Golden" },
  { id: "sure", nome: "Surebet" },
  { id: "todas", nome: "Todas" },
] as const;

export type FiltroSuperOdd = (typeof filtros)[number]["id"];

export interface PreferenciasSuperOdds {
  filtro: FiltroSuperOdd;
  casa: string;
  minimo: string;
  /** Quanto vai na Super Odd: as outras pernas da surebet saem daí. */
  valor: string;
}

const padrao: PreferenciasSuperOdds = {
  filtro: "golden",
  casa: "",
  minimo: "25",
  valor: "",
};

export function ler(chave: string, alternativa: string) {
  try {
    return localStorage.getItem(chave) ?? alternativa;
  } catch {
    return alternativa;
  }
}

export function guardar(chave: string, valor: string) {
  try {
    localStorage.setItem(chave, valor);
  } catch {
    // Os filtros continuam funcionando sem armazenamento local.
  }
}

export function usePreferenciasSuperOdds() {
  const [preferencias, definir] = useState<PreferenciasSuperOdds>(padrao);
  const [prontas, definirProntas] = useState(false);

  useEffect(() => {
    const salvo = ler("so_filtro", padrao.filtro);
    const minimo = ler("so_minimo", padrao.minimo);

    definir({
      filtro: filtros.find((item) => item.id === salvo)?.id ?? padrao.filtro,
      casa: ler("so_casa", ""),
      minimo: numeroDigitado(minimo) !== null ? minimo : padrao.minimo,
      valor: ler("so_valor", ""),
    });

    definirProntas(true);
  }, []);

  function alterar(mudanca: Partial<PreferenciasSuperOdds>) {
    definir((anterior) => ({ ...anterior, ...mudanca }));

    if (mudanca.filtro !== undefined) guardar("so_filtro", mudanca.filtro);
    if (mudanca.valor !== undefined) guardar("so_valor", mudanca.valor);
    if (mudanca.casa !== undefined) guardar("so_casa", mudanca.casa);

    if (
      mudanca.minimo !== undefined &&
      numeroDigitado(mudanca.minimo) !== null
    ) {
      guardar("so_minimo", mudanca.minimo);
    }
  }

  return { preferencias, alterar, prontas };
}

export function temSurebet(item: SuperOdd) {
  return !item.esgotada && (item.surebet?.lucro ?? 0) > 0;
}

export function recente(item: SuperOdd, agora: number, minutos = 10) {
  if (item.novaEm == null) return false;

  const tempo = agora - item.novaEm;

  return tempo >= 0 && tempo < minutos * 60000;
}

/** A oferta só vale se alguma das casas dela foi lida no último minuto. */
export function confirmada(item: SuperOdd, casas: { id: string; idade: number | null }[]) {
  return item.ids.some((id) => casas.some((casa) => casa.id === id && casa.idade != null && casa.idade <= 60000));
}

export function interessa(item: SuperOdd, minimo: number) {
  return (
    !item.esgotada &&
    (item.golden || temSurebet(item) || item.aumento >= minimo)
  );
}

export function corresponde(item: SuperOdd, filtro: FiltroSuperOdd) {
  switch (filtro) {
    case "novas":
      return item.novaEm != null;
    case "golden":
      return item.golden;
    case "sure":
      return temSurebet(item);
    case "todas":
      return true;
  }
}

export function ordenar(filtro: FiltroSuperOdd) {
  return (a: SuperOdd, b: SuperOdd) => {
    const esgotamento = Number(Boolean(a.esgotada)) - Number(Boolean(b.esgotada));

    if (esgotamento) return esgotamento;

    if (filtro === "novas") {
      return (b.novaEm ?? 0) - (a.novaEm ?? 0);
    }

    if (filtro === "sure") {
      return (b.surebet?.lucro ?? 0) - (a.surebet?.lucro ?? 0);
    }

    return b.aumento - a.aumento;
  };
}

interface FiltrosProps {
  casas: RespostaSuperOdds["casas"];
  itens: SuperOdd[];
  preferencias: PreferenciasSuperOdds;
  alterar: (mudanca: Partial<PreferenciasSuperOdds>) => void;
}

export function FiltrosSuperOdds({
  casas,
  itens,
  preferencias,
  alterar,
}: FiltrosProps) {
  const invalido = numeroDigitado(preferencias.minimo) === null;
  const ausente =
    preferencias.casa &&
    !casas.some((casa) => casa.id === preferencias.casa);

  return (
    <div className="min-w-0 space-y-3">
      <div className="grid min-w-0 grid-cols-2 items-end gap-3 sm:grid-cols-[minmax(0,16rem)_8rem_11rem]">
        <div className="col-span-2 min-w-0 space-y-1.5 sm:col-span-1">
          <Label htmlFor="so-casa" className="text-xs font-medium text-muted-foreground">
            Casa
          </Label>
          <Select
            value={preferencias.casa || "__todas__"}
            onValueChange={(valor) =>
              alterar({ casa: valor === "__todas__" ? "" : valor })
            }
          >
            <SelectTrigger id="so-casa" className="h-10 min-w-0 rounded-lg border-input bg-card text-sm font-medium [&>span]:truncate">
              <SelectValue placeholder="Todas as casas" />
            </SelectTrigger>
            <SelectContent className="max-w-[calc(100vw-2rem)]">
              <SelectItem value="__todas__" className="min-h-10">Todas as casas</SelectItem>
              {ausente && (
                <SelectItem value={preferencias.casa} className="min-h-10">
                  Casa indisponível
                </SelectItem>
              )}
              {casas.map((casa) => (
                <SelectItem key={casa.id} value={casa.id} className="min-h-10 [overflow-wrap:anywhere]">
                  {casa.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="so-minimo" className="text-xs font-medium text-muted-foreground">
            Aumento mín.
          </Label>
          <div className="relative">
            <Input
              id="so-minimo"
              inputMode="decimal"
              autoComplete="off"
              maxLength={8}
              aria-invalid={invalido}
              aria-describedby="so-ajuda"
              value={preferencias.minimo}
              className="h-10 rounded-lg border-input bg-card pr-8 text-base font-medium tabular-nums aria-[invalid=true]:border-perda sm:text-sm"
              onChange={(evento) => alterar({ minimo: evento.target.value })}
              onBlur={() => {
                if (invalido) alterar({ minimo: padrao.minimo });
              }}
            />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
              %
            </span>
          </div>
        </div>

        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="so-valor" className="text-xs font-medium text-muted-foreground">
            Valor na Super Odd
          </Label>
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">R$</span>
            <Input
              id="so-valor"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0,00"
              maxLength={12}
              value={preferencias.valor}
              className="h-10 rounded-lg border-input bg-card pl-10 text-right text-base font-medium tabular-nums sm:text-sm"
              onChange={(evento) => alterar({ valor: evento.target.value })}
            />
          </div>
        </div>

        <p
          id="so-ajuda"
          className={cn(
            "col-span-full min-w-0 text-sm leading-5",
            invalido ? "text-perda" : "text-muted-foreground"
          )}
        >
          {invalido
            ? "Informe um percentual válido."
            : "O mínimo vale para lançamentos e avisos; Golden e surebet entram sempre. O valor divide a surebet entre as casas."}
        </p>
      </div>

      <div
        role="group"
        aria-label="Filtrar Super Odds"
        className="grid min-w-0 grid-cols-4 gap-x-1 border-b sm:flex sm:flex-wrap sm:gap-x-6"
      >
        {filtros.map((filtro) => {
          const ativo = preferencias.filtro === filtro.id;
          const quantidade = itens.filter((item) =>
            corresponde(item, filtro.id)
          ).length;

          return (
            <button
              key={filtro.id}
              type="button"
              aria-pressed={ativo}
              onClick={() => alterar({ filtro: filtro.id })}
              className={cn(
                "-mb-px flex min-h-12 min-w-0 flex-col items-center justify-center gap-y-0.5 border-b-2 px-0.5 py-1.5 text-xs font-medium transition-colors sm:min-h-11 sm:flex-row sm:gap-2 sm:px-1 sm:text-sm",
                ativo
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              )}
            >
              {filtro.nome}
              <span className="numero text-xs font-normal">
                {quantidade.toLocaleString("pt-BR")}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
