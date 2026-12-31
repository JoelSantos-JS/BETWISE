"use client";

import { useEffect, useState } from "react";

import { Cabecalho, Carregando, Secao } from "@/components/base";
import {
  CampoEntrada,
  FiltroCasas,
  useCasasFora,
  useEntrada,
} from "@/components/odds/entrada-surebet";
import {
  Atualizacao,
  ConteudoOdds,
} from "@/components/odds/leitura-odds";
import { ListaSurebets } from "@/components/odds/lista-surebets";
import type { RespostaSurebets } from "@/lib/odds/tipos";
import { useOdds } from "@/lib/odds/usar-odds";

function Surebets({ fora, alternar }: { fora: string[]; alternar: (id: string) => void }) {
  const leitura = useOdds<RespostaSurebets>("surebets", fora.length ? { fora: fora.join(",") } : {}, 15000);
  const entrada = useEntrada();
  const [todosDuplos, mostrarTodos] = useState(false);

  // Trocar o filtro refaz a leitura; os botões das casas não podem sumir nesse meio-tempo
  const [casas, definirCasas] = useState<NonNullable<RespostaSurebets["casas"]>>([]);
  useEffect(() => {
    if (leitura.dados?.casas) definirCasas(leitura.dados.casas);
  }, [leitura.dados]);

  return (
    <div className="pagina space-y-5 sm:space-y-6">
      <Cabecalho
        titulo="Surebets"
        descricao={
          <Atualizacao
            intervalo={15}
            atualizado={leitura.dados?.atualizado}
            atualizar={leitura.atualizar}
            carregando={leitura.carregando}
          />
        }
      />

      {casas.length > 0 && <FiltroCasas casas={casas} fora={fora} alternar={alternar} />}

      <ConteudoOdds leitura={leitura}>
        {(dados) => (
          <>
            <CampoEntrada entrada={entrada} />

            <Secao
              titulo={
                <span className="flex flex-wrap items-baseline gap-2.5">
                  Oportunidades
                  <span className="numero text-sm font-medium text-muted-foreground">
                    {dados.surebets.length}
                  </span>
                </span>
              }
              descricao="Maior retorno primeiro. Acima de 5% fica no fim, para conferir."
            >
              <ListaSurebets itens={dados.surebets} entrada={entrada} agora={dados.agora} exemplo={dados.exemplo} />
            </Secao>

            {dados.duplos && (
              <Secao
                titulo={
                  <span className="flex flex-wrap items-baseline gap-2.5">
                    Duplo green
                    <span className="numero text-sm font-medium text-muted-foreground">
                      {dados.duplos.length}
                    </span>
                  </span>
                }
                descricao="P.A. no 1 e no 2 em casas diferentes, com o melhor X. Entrada mais barata primeiro."
              >
                <ListaSurebets itens={todosDuplos ? dados.duplos : dados.duplos.slice(0, 6)} entrada={entrada} agora={dados.agora} exemplo={dados.exemplo} duplo />
                {!todosDuplos && dados.duplos.length > 6 && (
                  <div className="mt-4 flex justify-center">
                    <button type="button" className="acao-discreta min-h-11 px-5 text-foreground" onClick={() => mostrarTodos(true)}>
                      Mostrar mais ({dados.duplos.length - 6})
                    </button>
                  </div>
                )}
              </Secao>
            )}
          </>
        )}
      </ConteudoOdds>
    </div>
  );
}

export default function SurebetsPage() {
  const { fora, alternar, prontas } = useCasasFora();
  if (!prontas) return <Carregando linhas={2} />;
  return <Surebets fora={fora} alternar={alternar} />;
}
