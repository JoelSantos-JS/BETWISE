"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { Cabecalho, Carregando } from "@/components/base";
import { JogosComparador } from "@/components/odds/jogos-comparador";
import {
  Atualizacao,
  ConteudoOdds,
} from "@/components/odds/leitura-odds";
import {
  LigasComparador,
  urlComparador,
} from "@/components/odds/ligas-comparador";
import { TabelaComparador } from "@/components/odds/tabela-comparador";
import { baseDoCaminho } from "@/lib/odds/base";
import type { RespostaJogo, RespostaJogos } from "@/lib/odds/tipos";
import { useOdds } from "@/lib/odds/usar-odds";

function ConsultaJogo({ liga, jogo, base }: { liga: string; jogo: string; base: string }) {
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
        acoes={
          <Link href={urlComparador(base, liga)} className="link-acao">
            <ArrowLeft aria-hidden="true" className="size-4 shrink-0" />
            {liga ? "Jogos da liga" : "Todos os jogos"}
          </Link>
        }
      />

      <ConteudoOdds leitura={leitura}>
        {(dados) => <TabelaComparador dados={dados} />}
      </ConteudoOdds>
    </div>
  );
}

function ConsultaLiga({ liga, base }: { liga: string; base: string }) {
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
      />

      <ConteudoOdds leitura={leitura}>
        {(dados) => (
          <>
            <LigasComparador ligas={dados.ligas} liga={liga} base={base} />
            <JogosComparador dados={dados} liga={liga} base={base} />
          </>
        )}
      </ConteudoOdds>
    </div>
  );
}

function Comparador() {
  const consulta = useSearchParams();
  const base = baseDoCaminho(usePathname());
  const liga = consulta.get("liga") ?? "";
  const jogo = consulta.get("jogo") ?? "";

  return jogo ? (
    <ConsultaJogo key={jogo} liga={liga} jogo={jogo} base={base} />
  ) : (
    <ConsultaLiga key={liga} liga={liga} base={base} />
  );
}

export default function ComparadorPage() {
  return (
    <Suspense fallback={<Carregando rotulo="Abrindo o comparador…" />}>
      <Comparador />
    </Suspense>
  );
}
