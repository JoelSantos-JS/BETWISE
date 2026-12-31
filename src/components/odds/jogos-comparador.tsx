"use client";

import { useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";

import { EstadoVazio, Numero } from "@/components/base";
import { Input } from "@/components/ui/input";
import type { RespostaJogos } from "@/lib/odds/tipos";

import { horario, nomesResultados, odd, resultados } from "./formatacao";
import { IconeCasa } from "./icone-casa";
import { urlComparador } from "./ligas-comparador";

const PAGINA = 30;
const semAcento = (texto: string) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function JogosComparador({ dados, liga, base }: { dados: RespostaJogos; liga: string; base: string }) {
  const [busca, definirBusca] = useState("");
  const [limite, definirLimite] = useState(PAGINA);

  const procura = semAcento(busca.trim());
  const jogos = procura ? dados.jogos.filter((jogo) => semAcento(jogo.nome).includes(procura)) : dados.jogos;

  return (
    <div className="min-w-0 space-y-3">
      <div className="relative sm:max-w-xs">
        <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={busca}
          onChange={(evento) => definirBusca(evento.target.value)}
          placeholder="Buscar time"
          aria-label="Buscar time"
          className="h-11 rounded-full border-input bg-card pl-10 text-base sm:text-sm"
        />
      </div>

      {!jogos.length ? (
        <EstadoVazio className="superficie" titulo={procura ? "Nenhum jogo com esse time" : "Nenhum jogo disponível agora"} />
      ) : (
        <div className="superficie overflow-hidden">
          <div aria-hidden="true" className="grid grid-cols-3 border-b px-3 py-2.5 text-center text-sm font-medium text-muted-foreground sm:px-5 lg:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))_4.5rem]">
            <span className="hidden text-left lg:block">Jogo</span>
            {resultados.map((resultado) => <span key={resultado}>{resultado}</span>)}
            <span className="hidden text-right lg:block">Sure</span>
          </div>

          <ul className="min-w-0 divide-y divide-border/70">
            {jogos.slice(0, limite).map((jogo) => (
              <li key={jogo.id} className="min-w-0">
                <Link
                  href={urlComparador(base, liga, jogo.id)}
                  prefetch={false}
                  className="group grid min-w-0 grid-cols-3 items-center gap-y-2 px-3 py-3 transition-colors hover:bg-muted/60 sm:px-5 lg:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))_4.5rem]"
                >
                  <div className="col-span-3 flex min-w-0 items-start justify-between gap-3 lg:col-span-1">
                    <div className="min-w-0">
                      <h3 className="text-[15px] font-semibold leading-5 tracking-tight group-hover:text-primary [overflow-wrap:anywhere]">{jogo.nome}</h3>
                      <p className="mt-0.5 text-sm leading-5 tabular-nums text-muted-foreground">
                        {horario(jogo.inicio)} · {liga ? "" : `${jogo.liga} · `}<span className="whitespace-nowrap">{jogo.casas} {jogo.casas === 1 ? "casa" : "casas"}</span>
                      </p>
                    </div>
                    <Numero valor={jogo.sure} formato="porcentagem" casas={2} cor="sinal" className="shrink-0 text-sm font-semibold lg:hidden" />
                  </div>

                  {resultados.map((resultado) => {
                    const melhor = jogo.melhores[resultado];
                    return (
                      <div key={resultado} className="flex min-w-0 items-center justify-center gap-1.5">
                        <span className="sr-only">{nomesResultados[resultado]}</span>
                        {melhor && <IconeCasa id={melhor.casa} nome={melhor.casaNome || melhor.casa} tamanho="p" titulo />}
                        <span className="numero text-lg font-semibold leading-6 text-odds">{odd(melhor?.odd)}</span>
                      </div>
                    );
                  })}

                  <Numero valor={jogo.sure} formato="porcentagem" casas={2} cor="sinal" className="hidden text-right text-sm font-semibold lg:block" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {jogos.length > limite && (
        <div className="flex justify-center pt-1">
          <button type="button" className="acao-discreta min-h-11 px-5 text-foreground tabular-nums" onClick={() => definirLimite((n) => n + PAGINA)}>
            Mostrar mais ({jogos.length - limite})
          </button>
        </div>
      )}
    </div>
  );
}
