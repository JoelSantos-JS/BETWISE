"use client";

import { useEffect, useState } from "react";

import { Cabecalho, Carregando, Secao } from "@/components/base";
import {
  CampoEntrada,
  FiltroCasas,
  useCasasFora,
  useEntrada,
  type Entrada,
} from "@/components/odds/entrada-surebet";
import { FiltroMercados, MercadosPorCasa, filtrar, type FiltroEsporte } from "@/components/odds/filtro-mercados";
import {
  Atualizacao,
  ConteudoOdds,
} from "@/components/odds/leitura-odds";
import { ListaSurebets } from "@/components/odds/lista-surebets";
import type { RespostaSurebets, Surebet } from "@/lib/odds/tipos";
import { useOdds } from "@/lib/odds/usar-odds";

interface GrupoProps {
  titulo: string;
  descricao: string;
  itens: Surebet[];
  inicial: number;
  entrada: Entrada;
  agora?: number;
  duplo?: boolean;
  vazio?: { titulo: string; descricao: string };
}

function Grupo({ titulo, descricao, itens, inicial, entrada, agora, duplo, vazio }: GrupoProps) {
  const [todos, mostrarTodos] = useState(false);
  return (
    <Secao
      titulo={
        <span className="flex flex-wrap items-baseline gap-2.5">
          {titulo}
          <span className="numero text-sm font-medium text-muted-foreground">{itens.length}</span>
        </span>
      }
      descricao={descricao}
    >
      <ListaSurebets itens={todos ? itens : itens.slice(0, inicial)} entrada={entrada} agora={agora} duplo={duplo} vazio={vazio} />
      {!todos && itens.length > inicial && (
        <div className="mt-4 flex justify-center">
          <button type="button" className="acao-discreta min-h-11 px-5 text-foreground" onClick={() => mostrarTodos(true)}>
            Mostrar mais ({itens.length - inicial})
          </button>
        </div>
      )}
    </Secao>
  );
}

const porRetorno = (a: Surebet, b: Surebet) => Number(a.suspeita ?? false) - Number(b.suspeita ?? false) || b.roi - a.roi;

function Surebets({ fora, alternar }: { fora: string[]; alternar: (id: string) => void }) {
  const leitura = useOdds<RespostaSurebets>("surebets", fora.length ? { fora: fora.join(",") } : {}, 15000);
  const entrada = useEntrada();
  const [filtro, definirFiltro] = useState<{ esporte: FiltroEsporte; mercado: string }>({ esporte: "todos", mercado: "todos" });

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
        {(dados) => {
          const extras = dados.mercados;
          const surebets = extras ? [...dados.surebets, ...extras.surebets].sort(porRetorno) : dados.surebets;
          const so = (itens: Surebet[]) => filtrar(itens, filtro.esporte, filtro.mercado);
          const comum = { entrada, agora: dados.agora };
          const duplos = so(dados.duplos ?? []);
          const conferir = so(extras?.conferir ?? []);

          return (
            <>
              {extras && (
                <>
                  <MercadosPorCasa lidos={extras.lidos} />
                  <FiltroMercados
                    itens={[...surebets, ...extras.intervalos, ...extras.conferir]}
                    esporte={filtro.esporte}
                    mercado={filtro.mercado}
                    mudar={(esporte, mercado) => definirFiltro({ esporte, mercado })}
                  />
                </>
              )}

              <CampoEntrada entrada={entrada} />

              <Grupo {...comum} titulo="Surebets" itens={so(surebets)} inicial={12} descricao="Maior retorno primeiro. Acima de 5% fica no fim, para conferir." />

              {extras && (
                <Grupo
                  {...comum}
                  titulo="Intervalos"
                  itens={so(extras.intervalos)}
                  inicial={6}
                  descricao="Linhas diferentes em duas casas: perde um pouco fora do meio e ganha as duas dentro dele."
                  vazio={{ titulo: "Nenhum intervalo agora", descricao: "Entram os que custam até 8% fora do meio." }}
                />
              )}

              {conferir.length > 0 && (
                <Grupo {...comum} titulo="Confira a regra antes" itens={conferir} inicial={6} descricao="A conta fecha, mas as duas casas podem contar de jeitos diferentes." />
              )}

              {dados.duplos && (duplos.length > 0 || (filtro.esporte !== "basquete" && filtro.mercado === "todos")) && (
                <Grupo {...comum} titulo="Duplo green" itens={duplos} inicial={6} duplo descricao="P.A. no 1 e no 2 em casas diferentes, com o melhor X. Entrada mais barata primeiro." />
              )}
            </>
          );
        }}
      </ConteudoOdds>
    </div>
  );
}

export default function SurebetsPage() {
  const { fora, alternar, prontas } = useCasasFora();
  if (!prontas) return <Carregando linhas={2} />;
  return <Surebets fora={fora} alternar={alternar} />;
}
