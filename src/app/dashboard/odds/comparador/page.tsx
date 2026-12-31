"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { Cabecalho, Carregando } from "@/components/base";
import { JogosComparador } from "@/components/odds/jogos-comparador";
import {
  Atualizacao,
  ConteudoOdds,
} from "@/components/odds/leitura-odds";
import {
  LigasComparador,
  rotaComparador,
  urlComparador,
} from "@/components/odds/ligas-comparador";
import { TabelaComparador } from "@/components/odds/tabela-comparador";
import type { RespostaJogo, RespostaJogos } from "@/lib/odds/tipos";
import { useOdds } from "@/lib/odds/usar-odds";

interface VoltarProps {
  liga: string;
  jogo?: string;
}

function Voltar({ liga, jogo }: VoltarProps) {
  if (!liga && !jogo) return null;

  return (
    <nav aria-label="Navegação do comparador" className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
      <Link
        href={jogo && liga ? urlComparador(liga) : rotaComparador}
        className="link-acao"
      >
        <ArrowLeft aria-hidden="true" className="size-4 shrink-0" />
        {jogo && liga ? "Jogos da liga" : "Todas as ligas"}
      </Link>

      {jogo && liga && (
        <Link href={rotaComparador} className="acao-discreta">
          Todas as ligas
        </Link>
      )}
    </nav>
  );
}

function ConsultaJogo({ liga, jogo }: { liga: string; jogo: string }) {
  const leitura = useOdds<RespostaJogo>("jogo", { id: jogo }, 30000);

  return (
    <div className="pagina space-y-5 sm:space-y-6">
      <Cabecalho
        titulo="Comparador"
        descricao={
          <Atualizacao
            intervalo={30}
            atualizado={leitura.dados?.atualizado}
            atualizar={leitura.atualizar}
            carregando={leitura.carregando}
          />
        }
        acoes={<Voltar liga={liga} jogo={jogo} />}
      />

      <ConteudoOdds leitura={leitura}>
        {(dados) => <TabelaComparador dados={dados} />}
      </ConteudoOdds>
    </div>
  );
}

function ConsultaLiga({ liga }: { liga: string }) {
  const leitura = useOdds<RespostaJogos>(
    "jogos",
    liga ? { liga } : {},
    30000
  );

  return (
    <div className="pagina space-y-5 sm:space-y-6">
      <Cabecalho
        titulo="Comparador"
        descricao={
          <Atualizacao
            intervalo={30}
            atualizado={leitura.dados?.atualizado}
            atualizar={leitura.atualizar}
            carregando={leitura.carregando}
          />
        }
        acoes={<Voltar liga={liga} />}
      />

      <ConteudoOdds leitura={leitura}>
        {(dados) =>
          liga ? (
            <JogosComparador dados={dados} liga={liga} />
          ) : (
            <LigasComparador ligas={dados.ligas} />
          )
        }
      </ConteudoOdds>
    </div>
  );
}

function Comparador() {
  const consulta = useSearchParams();
  const liga = consulta.get("liga") ?? "";
  const jogo = consulta.get("jogo") ?? "";

  return jogo ? (
    <ConsultaJogo key={jogo} liga={liga} jogo={jogo} />
  ) : (
    <ConsultaLiga key={liga} liga={liga} />
  );
}

export default function ComparadorPage() {
  return (
    <Suspense fallback={<Carregando rotulo="Abrindo o comparador…" />}>
      <Comparador />
    </Suspense>
  );
}
