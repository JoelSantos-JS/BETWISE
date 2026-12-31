"use client";

import {
  Cabecalho,
  EstadoVazio,
  GrupoIndicadores,
  Indicador,
  Lista,
  Numero,
  Secao,
} from "@/components/base";
import {
  Atualizacao,
  ConteudoOdds,
  LinkCasa,
} from "@/components/odds/leitura-odds";
import { idade } from "@/components/odds/formatacao";
import type { CasaEstado, Estado } from "@/lib/odds/tipos";
import { useOdds } from "@/lib/odds/usar-odds";
import { cn } from "@/lib/utils";

function temPendencia(casa: CasaEstado) {
  const leitura = casa.superodds;

  return (
    casa.ativa &&
    (Boolean(casa.erro) ||
      (leitura !== null &&
        (Boolean(leitura.erro) ||
          !leitura.pronta ||
          leitura.idade == null ||
          leitura.idade > 60000)))
  );
}

function EstadoSuperOdds({ casa }: { casa: CasaEstado }) {
  const leitura = casa.superodds;

  if (!leitura) {
    return (
      <span className="text-muted-foreground">
        Sem leitura de Super Odds
      </span>
    );
  }

  if (leitura.erro) {
    return (
      <span className="font-medium text-perda [overflow-wrap:anywhere]">
        {leitura.erro}
      </span>
    );
  }

  if (leitura.idade == null) {
    return <span className="text-aviso">Aguardando leitura</span>;
  }

  return (
    <span
      className={cn(
        "numero text-sm",
        leitura.idade > 60000 || !leitura.pronta
          ? "font-medium text-aviso"
          : "text-foreground"
      )}
    >
      Há {idade(leitura.idade)}
      {!leitura.pronta
        ? " · Preparando"
        : leitura.idade > 60000
          ? " · Atrasada"
          : ""}
    </span>
  );
}

function LinhaCasa({
  casa,
  exemplo,
}: {
  casa: CasaEstado;
  exemplo?: boolean;
}) {
  const pendencia = temPendencia(casa);

  return (
    <li className="grid min-w-0 grid-cols-2 items-start gap-x-4 gap-y-3 py-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_6rem_minmax(0,1.5fr)] lg:items-center lg:gap-x-5 lg:py-3">
      <div className="col-span-2 min-w-0 lg:col-span-1">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 lg:justify-start">
          <h3 className="min-w-0 text-[15px] font-semibold leading-5 tracking-tight [overflow-wrap:anywhere]">
            {casa.nome}
          </h3>
          {!exemplo && (
            <LinkCasa
              endereco={casa.site}
              nome={casa.nome}
              className="text-xs text-muted-foreground"
            >
              Site
            </LinkCasa>
          )}
        </div>

        {casa.erro && (
          <p className="mt-1 text-xs leading-5 text-perda [overflow-wrap:anywhere]">
            {casa.erro}
          </p>
        )}
      </div>

      <div className="min-w-0 text-sm">
        <div className="mb-1 text-xs text-muted-foreground lg:sr-only">
          Situação
        </div>

        <span
          className={cn(
            "inline-flex items-center gap-2 font-medium",
            !casa.ativa
              ? "text-muted-foreground"
              : pendencia
                ? "text-aviso"
                : "text-ganho"
          )}
        >
          <span
            aria-hidden="true"
            className="size-1.5 shrink-0 rounded-full bg-current"
          />
          {casa.ativa ? "Ativa" : "Inativa"}
        </span>

        {!casa.ativa && (
          <p className="mt-1 text-xs leading-5 text-muted-foreground [overflow-wrap:anywhere]">
            {casa.motivo || "Motivo não informado pela casa."}
          </p>
        )}

        {pendencia && (
          <p className="mt-1 text-xs leading-5 text-aviso">Leitura com pendência</p>
        )}
      </div>

      <div className="min-w-0 text-right lg:pr-3">
        <div className="mb-1 text-xs text-muted-foreground lg:sr-only">
          Jogos lidos
        </div>
        <Numero
          valor={casa.jogos}
          casas={0}
          className="text-base font-semibold"
        />
      </div>

      <div className="col-span-2 min-w-0 text-sm leading-5 lg:col-span-1">
        <div className="mb-1 text-xs text-muted-foreground lg:sr-only">
          Leitura de Super Odds
        </div>
        <EstadoSuperOdds casa={casa} />
      </div>
    </li>
  );
}

export default function CasasPage() {
  const leitura = useOdds<Estado>("estado", {}, 15000);

  return (
    <div className="pagina space-y-6 sm:space-y-8">
      <Cabecalho
        titulo="Situação das casas"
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
        {(dados) => {
          if (!dados.casas.length) {
            return (
              <EstadoVazio
                className="superficie"
                titulo="Nenhuma casa cadastrada no servidor de odds"
              />
            );
          }

          const ativas = dados.casas.filter((casa) => casa.ativa);
          const pendentes = dados.casas.filter(temPendencia);

          const ordenadas = [...dados.casas].sort(
            (a, b) =>
              Number(temPendencia(b)) - Number(temPendencia(a)) ||
              Number(b.ativa) - Number(a.ativa) ||
              a.nome.localeCompare(b.nome, "pt-BR")
          );

          return (
            <>
              <GrupoIndicadores
                colunas={4}
                className="superficie items-center gap-y-5 px-4 py-5 sm:px-6 sm:py-6"
              >
                <Indicador
                  rotulo="Casas"
                  valor={dados.casas.length}
                  casas={0}
                  valorClassName="text-2xl lg:text-2xl"
                />
                <Indicador
                  rotulo="Ativas"
                  valor={ativas.length}
                  casas={0}
                  cor="ganho"
                  valorClassName="text-2xl lg:text-2xl"
                />
                <Indicador
                  rotulo="Com pendência"
                  valor={pendentes.length}
                  casas={0}
                  cor={pendentes.length ? "aviso" : "neutra"}
                  valorClassName="text-2xl lg:text-2xl"
                />
                <Indicador
                  rotulo="Inativas"
                  valor={dados.casas.length - ativas.length}
                  casas={0}
                  valorClassName="text-2xl lg:text-2xl"
                />
              </GrupoIndicadores>

              <Secao
                titulo="Leitura por casa"
                descricao="As casas com pendências aparecem primeiro. A idade se refere à leitura de Super Odds."
              >
                <div className="superficie px-4 sm:px-6">
                  <div
                    aria-hidden="true"
                    className="hidden grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_6rem_minmax(0,1.5fr)] gap-x-5 border-b py-4 text-xs font-medium text-muted-foreground lg:grid"
                  >
                    <span>Casa</span>
                    <span>Situação</span>
                    <span className="pr-3 text-right">Jogos lidos</span>
                    <span>Leitura de Super Odds</span>
                  </div>

                  <Lista superficie={false} rotulo="Situação de cada casa">
                    {ordenadas.map((casa) => (
                      <LinhaCasa
                        key={casa.id}
                        casa={casa}
                        exemplo={dados.exemplo}
                      />
                    ))}
                  </Lista>
                </div>
              </Secao>
            </>
          );
        }}
      </ConteudoOdds>
    </div>
  );
}
