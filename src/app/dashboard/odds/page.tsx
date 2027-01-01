"use client";

import { useState } from "react";

import {
  Cabecalho,
  Carregando,
  EstadoVazio,
  Secao,
} from "@/components/base";

import { AvisoSuperOdds } from "@/components/odds/aviso-superodds";
import {
  confirmada,
  corresponde,
  filtros,
  FiltrosSuperOdds,
  interessa,
  ordenar,
  recente,
  usePreferenciasSuperOdds,
} from "@/components/odds/filtros-superodds";
import { numeroDigitado } from "@/components/odds/formatacao";
import { ItemSuperOdd } from "@/components/odds/item-superodd";
import {
  Atualizacao,
  ConteudoOdds,
} from "@/components/odds/leitura-odds";
import { SituacaoSuperOdds } from "@/components/odds/situacao-superodds";
import { naCasa } from "@/lib/odds/superodds";
import type { RespostaSuperOdds, SuperOdd } from "@/lib/odds/tipos";
import { useOdds } from "@/lib/odds/usar-odds";

const MAXIMO = 60;

interface GradeProps {
  itens: SuperOdd[];
  dados: RespostaSuperOdds;
  valor: number | null;
}

function Grade({ itens, dados, valor }: GradeProps) {
  return (
    <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2 min-[1480px]:grid-cols-3 min-[1840px]:grid-cols-4">
      {itens.map((item) => (
        <ItemSuperOdd
          key={`${item.chave}-${item.id}-${item.ids.join()}`}
          item={item}
          agora={dados.agora}
          valor={valor}
        />
      ))}
    </div>
  );
}

export default function SuperOddsPage() {
  const leitura = useOdds<RespostaSuperOdds>("superodds", {}, 4000);
  const { preferencias, alterar, prontas } = usePreferenciasSuperOdds();

  const [limite, setLimite] = useState(MAXIMO);

  const minimo = numeroDigitado(preferencias.minimo) ?? 25;

  const valor = numeroDigitado(preferencias.valor) || null;

  const nomeFiltro =
    filtros.find((filtro) => filtro.id === preferencias.filtro)?.nome ??
    "Super Odds";

  return (
    <div className="pagina space-y-5 sm:space-y-6">
      <Cabecalho
        titulo="Super Odds"
        descricao={
          <Atualizacao
            intervalo={4}
            atualizado={leitura.dados?.agora}
            atualizar={leitura.atualizar}
            carregando={leitura.carregando}
          />
        }
        acoes={
          <AvisoSuperOdds
            dados={leitura.dados}
            minimo={minimo}
            casa={preferencias.casa}
            prontas={prontas}
            semLeitura={leitura.falha !== null}
          />
        }
      />

      <ConteudoOdds leitura={leitura}>
        {(dados) => {
          if (!prontas) return <Carregando linhas={2} />;

          const daCasa = dados.itens
            .filter((item) => !preferencias.casa || item.ids.includes(preferencias.casa))
            .map((item) => naCasa(item, preferencias.casa));
          const todas = daCasa.filter((item) => confirmada(item, dados.casas));
          const ocultas = daCasa.length - todas.length;

          const lancamentos = todas
            .filter(
              (item) => recente(item, dados.agora) && interessa(item, minimo)
            )
            .sort((a, b) => (b.novaEm ?? 0) - (a.novaEm ?? 0));

          const filtradas = todas
            .filter((item) => corresponde(item, preferencias.filtro))
            .sort(ordenar(preferencias.filtro));

          const novas = lancamentos.slice(0, MAXIMO);
          const destacadas = new Set(novas.map((item) => item.chave));

          const restantes = filtradas.filter(
            (item) => !destacadas.has(item.chave)
          );

          const lista = restantes.slice(0, limite);
          return (
            <>
              <FiltrosSuperOdds
                casas={dados.casas}
                itens={todas}
                preferencias={preferencias}
                alterar={alterar}
              />

              {ocultas > 0 && (
                <p role="status" className="rounded-lg bg-aviso/10 px-4 py-3 text-sm leading-5 text-aviso">
                  {ocultas === 1 ? "1 oferta oculta" : `${ocultas} ofertas ocultas`}: a casa está sem leitura há mais de 1 minuto.
                </p>
              )}

              <Secao
                titulo={
                  <span className="flex flex-wrap items-baseline gap-2.5">
                    Lançadas agora
                    <span className="numero text-lg font-semibold text-primary sm:text-xl">
                      {lancamentos.length}
                    </span>
                  </span>
                }
                descricao={
                  <span className="block text-xs leading-5">
                    Últimos 10 minutos. O aviso com som vale para todas as casas, mesmo com uma escolhida no filtro.
                  </span>
                }
              >
                {novas.length ? (
                  <Grade itens={novas} dados={dados} valor={valor} />
                ) : (
                  <EstadoVazio
                    className="min-h-0 items-start rounded-lg bg-card px-4 py-3 text-left sm:flex-row sm:flex-wrap sm:items-baseline sm:justify-start sm:gap-x-3 sm:py-3 [&>div]:mt-0.5 [&>div]:max-w-none [&>div]:text-xs [&>div]:leading-5"
                    titulo="Nenhum lançamento nos últimos 10 minutos"
                    descricao="Deixe esta aba aberta para acompanhar as próximas Super Odds."
                  />
                )}
              </Secao>

              <Secao
                className="pt-1 sm:pt-2"
                titulo={
                  <span className="flex flex-wrap items-baseline gap-2.5">
                    {nomeFiltro}
                    <span className="numero text-sm font-medium text-muted-foreground">
                      {filtradas.length}
                    </span>
                  </span>
                }
                descricao={
                  filtradas.length > restantes.length
                    ? "Os lançamentos já aparecem acima."
                    : undefined
                }
              >
                {lista.length ? (
                  <Grade itens={lista} dados={dados} valor={valor} />
                ) : filtradas.length === 0 ? (
                  <EstadoVazio
                    className="superficie py-8"
                    titulo="Nenhuma Super Odd neste filtro"
                    descricao="Experimente outra casa ou consulte todas as ofertas."
                    acao={
                      <button
                        type="button"
                        className="link-acao"
                        onClick={() => alterar({ casa: "", filtro: "todas" })}
                      >
                        Ver todas as ofertas
                      </button>
                    }
                  />
                ) : restantes.length === 0 ? (
                  <p className="py-3 text-sm leading-5 text-muted-foreground">
                    Todas as ofertas deste filtro estão em Lançadas agora.
                  </p>
                ) : null}

                {restantes.length > lista.length && (
                  <div className="mt-4 flex justify-center">
                    <button type="button" className="acao-discreta min-h-11 px-5 text-foreground tabular-nums" onClick={() => setLimite((n) => n + MAXIMO)}>
                      Mostrar mais ({restantes.length - lista.length})
                    </button>
                  </div>
                )}
              </Secao>

              <SituacaoSuperOdds casas={dados.casas} />
            </>
          );
        }}
      </ConteudoOdds>
    </div>
  );
}
