"use client";

import { Cabecalho, Secao } from "@/components/base";
import {
  Atualizacao,
  ConteudoOdds,
} from "@/components/odds/leitura-odds";
import { ListaSurebets } from "@/components/odds/lista-surebets";
import type { RespostaSurebets } from "@/lib/odds/tipos";
import { useOdds } from "@/lib/odds/usar-odds";

export default function SurebetsPage() {
  const leitura = useOdds<RespostaSurebets>("surebets", {}, 15000);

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

      <ConteudoOdds leitura={leitura}>
        {(dados) => (
          <Secao
            titulo={
              <span className="flex flex-wrap items-baseline gap-2.5">
                Oportunidades
                <span className="numero text-sm font-medium text-muted-foreground">
                  {dados.surebets.length}
                </span>
              </span>
            }
            descricao="Ordenadas pelo maior retorno sobre o valor distribuído."
            conteudoClassName="pt-1"
          >
            <ListaSurebets
              itens={[...dados.surebets].sort((a, b) => b.roi - a.roi)}
            />
          </Secao>
        )}
      </ConteudoOdds>
    </div>
  );
}
