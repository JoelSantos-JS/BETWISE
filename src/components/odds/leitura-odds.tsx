"use client";

import type { ReactNode } from "react";
import { ArrowUpRight, RefreshCw } from "lucide-react";

import {
  Carregando,
  EstadoErro,
  EstadoVazio,
} from "@/components/base";
import type { FalhaOdds } from "@/lib/odds/tipos";
import type { LeituraOdds } from "@/lib/odds/usar-odds";
import { cn } from "@/lib/utils";
import { enderecoSeguro, horario } from "./formatacao";

const mensagens: Record<FalhaOdds, { titulo: string; descricao: string }> = {
  nao_configurado: {
    titulo: "As odds ainda não estão ligadas",
    descricao: "Falta ligar o BetWise ao servidor de odds da VPS.",
  },
  fora_do_ar: {
    titulo: "Servidor de odds fora do ar",
    descricao:
      "As cotações foram ocultadas por segurança. A leitura será retomada automaticamente.",
  },
  sem_login: {
    titulo: "Entre novamente para consultar as odds",
    descricao: "Sua sessão está indisponível ou expirou.",
  },
  nao_encontrado: {
    titulo: "Conteúdo indisponível",
    descricao: "O jogo ou a consulta pode ter saído da lista de odds.",
  },
};

interface ConteudoOddsProps<T extends { exemplo?: boolean; parada?: boolean }> {
  leitura: LeituraOdds<T>;
  children: (dados: T) => ReactNode;
}

export function ConteudoOdds<T extends { exemplo?: boolean; parada?: boolean }>({
  leitura,
  children,
}: ConteudoOddsProps<T>) {
  const { dados, falha, carregando, atualizar } = leitura;

  if (!dados && falha) {
    const mensagem = mensagens[falha];

    if (falha === "nao_configurado") {
      return (
        <EstadoVazio
          className="superficie px-5 py-10"
          titulo={mensagem.titulo}
          descricao={mensagem.descricao}
          acao={
            <button type="button" className="link-acao" onClick={atualizar}>
              Verificar novamente
            </button>
          }
        />
      );
    }

    return (
      <EstadoErro
        titulo={mensagem.titulo}
        descricao={mensagem.descricao}
        aoTentarNovamente={atualizar}
        tentando={carregando}
        className="rounded-xl bg-perda/10 px-4 py-5 sm:px-5"
      />
    );
  }

  if (!dados) {
    return <Carregando rotulo="Consultando o servidor de odds…" />;
  }

  if (dados.parada) {
    return (
      <EstadoErro
        titulo="A coleta de odds está parada"
        descricao="Nenhuma casa respondeu nos últimos 6 minutos. As odds antigas foram ocultadas e voltam sozinhas quando a leitura voltar. Se o servidor acabou de ligar, a primeira leitura leva até 2 minutos."
        aoTentarNovamente={atualizar}
        tentando={carregando}
        className="rounded-xl bg-perda/10 px-4 py-5 sm:px-5"
      />
    );
  }

  return (
    <>
      {dados.exemplo && (
        <div
          role="alert"
          className="sticky top-2 z-30 flex min-h-10 min-w-0 items-center justify-center gap-2 rounded-lg border border-aviso/60 bg-card px-3 py-2.5 text-center text-sm font-semibold leading-5 text-aviso"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="size-4 shrink-0"
          >
            <path d="M10.3 4.1 2.5 17.6A2 2 0 0 0 4.2 21h15.6a2 2 0 0 0 1.7-3.4L13.7 4.1a2 2 0 0 0-3.4 0Z" />
            <path d="M12 9v4m0 4h.01" />
          </svg>
          <span>Dados de exemplo: não use para apostar</span>
        </div>
      )}

      {falha && (
        <div
          role="status"
          className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg bg-aviso/10 px-4 py-2 text-sm leading-5 text-aviso"
        >
          <span className="min-w-0">
            A leitura falhou. Exibindo a última atualização por tempo limitado.
          </span>
          <button type="button" className="acao-discreta text-foreground" onClick={atualizar}>
            Tentar novamente
          </button>
        </div>
      )}

      {children(dados)}
    </>
  );
}

interface AtualizacaoProps {
  intervalo: number;
  atualizado?: string | number | null;
  atualizar: () => void;
  carregando: boolean;
}

export function Atualizacao({
  intervalo,
  atualizado,
  atualizar,
  carregando,
}: AtualizacaoProps) {
  return (
    <div className="-my-1.5 flex min-w-0 flex-wrap items-center gap-x-1 text-xs leading-5 text-muted-foreground">
      <span className="tabular-nums">
        {atualizado != null && `Leitura em ${horario(atualizado)} · `}
        A cada {intervalo} s
      </span>
      <button
        type="button"
        className="acao-discreta size-10 shrink-0 p-0"
        aria-label="Atualizar odds agora"
        title="Atualizar agora"
        disabled={carregando}
        onClick={atualizar}
      >
        <RefreshCw
          aria-hidden="true"
          className={cn("size-3.5", carregando && "animate-spin")}
        />
      </button>
    </div>
  );
}

interface LinkCasaProps {
  endereco: string;
  nome: string;
  children?: ReactNode;
  className?: string;
}

export function LinkCasa({
  endereco,
  nome,
  children = "Abrir na casa",
  className,
}: LinkCasaProps) {
  const seguro = enderecoSeguro(endereco);

  if (!seguro) return null;

  return (
    <a
      href={seguro}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Abrir ${nome} em uma nova aba`}
      className={cn("link-acao min-h-10 max-w-full gap-1.5 font-medium", className)}
    >
      {children}
      <ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0" />
    </a>
  );
}
