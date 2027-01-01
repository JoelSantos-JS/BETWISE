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
import { cn } from "@/lib/utils";

import { numeroDigitado, type AlvoValor } from "./formatacao";
import { IconeCasa } from "./icone-casa";

const alvos: { id: AlvoValor; nome: string }[] = [
  { id: "total", nome: "Total a distribuir" },
  { id: "1", nome: "Valor no 1 ou Mais" },
  { id: "X", nome: "Valor no X" },
  { id: "2", nome: "Valor no 2 ou Menos" },
];

const passos = [
  { id: "0.01", nome: "Centavos" },
  { id: "1", nome: "R$ 1" },
  { id: "5", nome: "R$ 5" },
  { id: "10", nome: "R$ 10" },
];

interface Preferencias {
  valor: string;
  alvo: AlvoValor;
  passo: string;
}

const padrao: Preferencias = { valor: "", alvo: "total", passo: "0.01" };
const CHAVE = "odds_entrada";
const CHAVE_FORA = "odds_casas_fora";

function ler<T>(chave: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(chave) ?? "null") as T | null;
  } catch {
    return null;
  }
}

function guardar(chave: string, valor: unknown) {
  try {
    localStorage.setItem(chave, JSON.stringify(valor));
  } catch {
    // A tela continua funcionando sem armazenamento local.
  }
}

/** Valor da entrada, lembrado neste aparelho. Vale para as surebets e para o duplo green. */
export function useEntrada() {
  const [preferencias, definir] = useState(padrao);

  useEffect(() => {
    const salvas = ler<Partial<Preferencias>>(CHAVE);
    if (!salvas) return;
    definir({
      valor: typeof salvas.valor === "string" ? salvas.valor : padrao.valor,
      alvo: alvos.find((item) => item.id === salvas.alvo)?.id ?? padrao.alvo,
      passo: passos.find((item) => item.id === salvas.passo)?.id ?? padrao.passo,
    });
  }, []);

  function alterar(mudanca: Partial<Preferencias>) {
    const novas = { ...preferencias, ...mudanca };
    definir(novas);
    guardar(CHAVE, novas);
  }

  const numero = numeroDigitado(preferencias.valor);

  return {
    preferencias,
    alterar,
    valor: numero != null && numero > 0 ? numero : null,
    alvo: preferencias.alvo,
    passo: Number(preferencias.passo),
  };
}

export type Entrada = ReturnType<typeof useEntrada>;

export function CampoEntrada({ entrada }: { entrada: Entrada }) {
  const { preferencias, alterar, valor } = entrada;
  const invalido = preferencias.valor.trim() !== "" && valor === null;

  return (
    <div className="min-w-0 space-y-2">
      <div className="grid min-w-0 grid-cols-2 items-end gap-3 sm:grid-cols-[minmax(0,13rem)_minmax(0,12rem)_minmax(0,9rem)]">
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="surebet-alvo" className="text-sm font-medium">
            O valor é
          </Label>
          <Select value={preferencias.alvo} onValueChange={(alvo) => alterar({ alvo: alvo as AlvoValor })}>
            <SelectTrigger id="surebet-alvo" className="h-11 min-w-0 rounded-lg border-input bg-card text-sm font-medium [&>span]:truncate">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {alvos.map((item) => (
                <SelectItem key={item.id} value={item.id} className="min-h-10">{item.nome}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="order-first col-span-2 min-w-0 space-y-1.5 sm:col-span-1">
          <Label htmlFor="surebet-valor" className="text-sm font-medium">
            Valor da entrada
          </Label>
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-medium text-muted-foreground">
              R$
            </span>
            <Input
              id="surebet-valor"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0,00"
              maxLength={16}
              value={preferencias.valor}
              aria-invalid={invalido}
              aria-describedby="surebet-ajuda"
              className="h-11 rounded-lg border-input bg-card pl-10 text-right text-base font-semibold tabular-nums aria-[invalid=true]:border-perda"
              onChange={(evento) => alterar({ valor: evento.target.value })}
              onBlur={() => {
                if (valor !== null) {
                  alterar({ valor: valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) });
                }
              }}
            />
          </div>
        </div>

        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="surebet-passo" className="text-sm font-medium">
            Arredondar
          </Label>
          <Select value={preferencias.passo} onValueChange={(passo) => alterar({ passo })}>
            <SelectTrigger id="surebet-passo" className="h-11 min-w-0 rounded-lg border-input bg-card text-sm font-medium [&>span]:truncate">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {passos.map((item) => (
                <SelectItem key={item.id} value={item.id} className="min-h-10">{item.nome}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <p id="surebet-ajuda" className={cn("text-sm leading-5", invalido ? "text-perda" : "text-muted-foreground")}>
        {invalido
          ? "Informe um valor maior que zero, com até duas casas decimais."
          : preferencias.alvo === "total"
            ? "Digite o total para ver quanto colocar em cada perna."
            : preferencias.alvo === "X"
              ? "Digite quanto já está (ou cabe) no X. Só vale para entradas com empate."
              : `Digite quanto já está (ou cabe) na ${preferencias.alvo === "1" ? "primeira" : "última"} perna. As outras saem desse valor.`}
      </p>
    </div>
  );
}

/** Casas em que a pessoa não aposta. A conta é refeita no servidor sem elas. */
export function useCasasFora() {
  const [fora, definir] = useState<string[]>([]);
  const [prontas, definirProntas] = useState(false);

  useEffect(() => {
    const salvas = ler<unknown>(CHAVE_FORA);
    if (Array.isArray(salvas)) definir(salvas.filter((id): id is string => typeof id === "string"));
    definirProntas(true);
  }, []);

  function alternar(id: string) {
    const novas = fora.includes(id) ? fora.filter((item) => item !== id) : [...fora, id].sort();
    definir(novas);
    guardar(CHAVE_FORA, novas);
  }

  return { fora, alternar, prontas };
}

interface FiltroCasasProps {
  casas: { id: string; nome: string; jogos: number }[];
  fora: string[];
  alternar: (id: string) => void;
}

export function FiltroCasas({ casas, fora, alternar }: FiltroCasasProps) {
  if (!casas.length) return null;
  const usadas = casas.filter((casa) => !fora.includes(casa.id)).length;

  return (
    <details className="superficie group px-4 sm:px-5">
      <summary className="flex min-h-12 cursor-pointer list-none flex-wrap items-center justify-between gap-x-3 py-2 text-sm font-medium [&::-webkit-details-marker]:hidden">
        <span>
          Casas na conta <span className="numero text-muted-foreground">{usadas} de {casas.length}</span>
        </span>
        <span className="text-primary group-open:hidden">Escolher</span>
        <span className="hidden text-primary group-open:inline">Fechar</span>
      </summary>
      <p className="text-sm leading-5 text-muted-foreground">
        Desmarque onde você não tem conta ou está limitado. As combinações são refeitas só com as outras.
      </p>
      <div role="group" aria-label="Casas usadas na conta" className="flex min-w-0 flex-wrap gap-2 py-4">
        {casas.map((casa) => {
          const usada = !fora.includes(casa.id);
          return (
            <button
              key={casa.id}
              type="button"
              aria-pressed={usada}
              onClick={() => alternar(casa.id)}
              className={cn(
                "inline-flex min-h-10 items-center gap-2 rounded-full border py-1 pl-2 pr-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                usada ? "border-primary/60 bg-primary/10 text-foreground" : "border-border text-muted-foreground line-through"
              )}
            >
              <IconeCasa id={casa.id} nome={casa.nome} tamanho="p" className={cn("rounded-full", !usada && "opacity-40 grayscale")} />
              {casa.nome}
              {usada && !casa.jogos && <span className="ml-1.5 font-normal text-aviso">sem leitura</span>}
            </button>
          );
        })}
      </div>
    </details>
  );
}
