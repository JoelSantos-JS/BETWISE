import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { EstadoVazio, Numero, Secao } from "@/components/base";
import type { RespostaJogos } from "@/lib/odds/tipos";

import {
  horario,
  nomesResultados,
  odd,
  resultados,
} from "./formatacao";
import { rotaComparador, urlComparador } from "./ligas-comparador";

interface JogosProps {
  dados: RespostaJogos;
  liga: string;
}

export function JogosComparador({ dados, liga }: JogosProps) {
  const nome =
    dados.ligas.find((item) => item.id === liga)?.nome ??
    dados.jogos[0]?.liga ??
    "Jogos da liga";

  if (!dados.jogos.length) {
    return (
      <Secao titulo={nome}>
        <EstadoVazio
          className="superficie"
          titulo="Nenhum jogo disponível nesta liga"
          descricao="Consulte outra liga ou aguarde a próxima atualização."
          acao={
            <Link href={rotaComparador} className="link-acao">
              Ver todas as ligas
            </Link>
          }
        />
      </Secao>
    );
  }

  return (
    <Secao
      titulo={nome}
      descricao={`${dados.jogos.length} ${
        dados.jogos.length === 1 ? "jogo" : "jogos"
      } · Melhores odds por resultado`}
    >
      <div className="superficie px-4 sm:px-5 lg:px-6">
        <div
          aria-hidden="true"
          className="hidden min-w-0 grid-cols-[minmax(0,2.1fr)_repeat(3,minmax(0,1fr))_5rem_1rem] items-center gap-3 border-b py-4 text-xs font-medium text-muted-foreground lg:grid xl:gap-5"
        >
          <span>Jogo</span>
          {resultados.map((resultado) => (
            <span key={resultado} className="text-center">
              {resultado} · {nomesResultados[resultado]}
            </span>
          ))}
          <span className="text-right">Sure</span>
          <span />
        </div>

        <ul className="min-w-0 divide-y divide-border/70">
          {dados.jogos.map((jogo) => (
            <li key={jogo.id} className="min-w-0">
              <Link
                href={urlComparador(liga, jogo.id)}
                prefetch={false}
                className="group -mx-2 grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 rounded-lg px-2 py-4 transition-colors hover:bg-muted/60 lg:grid-cols-[minmax(0,2.1fr)_repeat(3,minmax(0,1fr))_5rem_1rem] lg:gap-3 lg:py-3 xl:gap-5"
              >
                <div className="min-w-0">
                  <h3 className="text-[15px] font-semibold leading-5 tracking-tight transition-colors group-hover:text-primary [overflow-wrap:anywhere]">
                    {jogo.nome}
                  </h3>
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs leading-5 tabular-nums text-muted-foreground">
                    <span>{horario(jogo.inicio)}</span>
                    <span>
                      {jogo.casas} {jogo.casas === 1 ? "casa" : "casas"}
                    </span>
                  </div>
                </div>

                <div className="col-span-2 row-start-2 grid min-w-0 grid-cols-3 gap-2 lg:contents">
                  {resultados.map((resultado) => {
                    const melhor = jogo.melhores[resultado];

                    return (
                      <div key={resultado} className="min-w-0 text-center">
                        <div className="text-[11px] leading-4 text-muted-foreground sm:text-xs lg:sr-only">
                          {resultado} · {nomesResultados[resultado]}
                        </div>
                        <div className="numero mt-1 text-xl font-semibold leading-6 text-odds lg:mt-0">
                          {odd(melhor?.odd)}
                        </div>
                        <div className="mt-0.5 text-xs leading-4 text-muted-foreground [overflow-wrap:anywhere]">
                          {melhor?.casaNome || melhor?.casa || "—"}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="col-start-2 row-start-1 min-w-0 text-right lg:col-auto lg:row-auto">
                  <span className="mb-0.5 block text-xs text-muted-foreground lg:sr-only">
                    Sure
                  </span>
                  <Numero
                    valor={jogo.sure}
                    formato="porcentagem"
                    casas={2}
                    cor="sinal"
                    className="text-sm font-semibold"
                  />
                </div>

                <ChevronRight
                  aria-hidden="true"
                  className="hidden size-4 text-muted-foreground transition-colors group-hover:text-primary lg:block"
                />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </Secao>
  );
}
