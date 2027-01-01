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
import { IconeCasa } from "@/components/odds/icone-casa";
import { horario, idade } from "@/components/odds/formatacao";
import type { CasaEstado, Estado } from "@/lib/odds/tipos";
import { useOdds } from "@/lib/odds/usar-odds";
import { cn } from "@/lib/utils";

/** A casa não mandou agora, mas o que ela mandou antes ainda vale por alguns minutos. */
function aindaValem(casa: CasaEstado) {
  const { guardados, maisVelha } = casa.leitura ?? {};
  if (!guardados) return "";
  const jogos = guardados === 1 ? "1 jogo continua" : `${guardados} jogos continuam`;
  return ` ${jogos} na tela${maisVelha != null ? `, com odds de até ${idade(maisVelha)} atrás` : ""}. Somem com 6 min.`;
}

/** O que está acontecendo com as odds normais da casa, em uma frase. */
function situacao(casa: CasaEstado): { tom: "ok" | "aviso" | "erro" | "desligada"; nome: string; detalhe: string | null } {
  const { leitura } = casa;

  if (!casa.ativa) return { tom: "desligada", nome: "Desligada", detalhe: maiuscula(casa.motivo || "motivo não informado") };
  if (leitura?.pausaAte) {
    return { tom: "erro", nome: "Em pausa", detalhe: `${maiuscula(casa.erro ?? "a casa recusou")}. Nova tentativa: ${horario(leitura.pausaAte)}.${aindaValem(casa)}` };
  }
  if (casa.erro) return { tom: "erro", nome: "Falhou", detalhe: maiuscula(casa.erro) };
  // Servidor antigo não manda a leitura: fica só o que ele diz
  if (leitura === null) return { tom: "aviso", nome: "Aguardando", detalhe: "Ainda não foi lida." };
  if (leitura?.idade != null && leitura.idade > 6 * 60000) {
    return { tom: "erro", nome: "Parada", detalhe: `Última leitura há ${idade(leitura.idade)}.` };
  }
  if (leitura && !leitura.lidos) {
    return { tom: "aviso", nome: "Sem jogos", detalhe: "Respondeu, mas não veio nenhum jogo. O site dela pode ter mudado." };
  }
  if (leitura?.aviso) return { tom: "aviso", nome: "Incompleta", detalhe: maiuscula(leitura.aviso) };
  if (!casa.jogos) return { tom: "aviso", nome: "Fora das ligas", detalhe: "Nenhum jogo das ligas acompanhadas agora." };

  return { tom: "ok", nome: "Funcionando", detalhe: null };
}

const maiuscula = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1);

function superOddsComProblema(casa: CasaEstado) {
  const leitura = casa.superodds;
  return casa.ativa && leitura !== null && (Boolean(leitura.erro) || !leitura.pronta || leitura.idade == null || leitura.idade > 60000);
}

function temPendencia(casa: CasaEstado) {
  return casa.ativa && (situacao(casa).tom !== "ok" || superOddsComProblema(casa));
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

function LinhaCasa({ casa }: { casa: CasaEstado }) {
  const { tom, nome, detalhe } = situacao(casa);
  const leitura = casa.leitura;

  return (
    <li className="grid min-w-0 grid-cols-2 items-start gap-x-4 gap-y-3 py-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1.4fr)_9rem_minmax(0,1.2fr)] lg:items-center lg:gap-x-5 lg:py-3">
      <div className="col-span-2 min-w-0 lg:col-span-1">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 lg:justify-start">
          <IconeCasa id={casa.id} nome={casa.nome} className={casa.ativa ? undefined : "opacity-50 grayscale"} />
          <h3 className="mr-auto min-w-0 text-[15px] lg:mr-0 font-semibold leading-5 tracking-tight [overflow-wrap:anywhere]">
            {casa.nome}
          </h3>
          <LinkCasa
            endereco={casa.site}
            nome={casa.nome}
            className="text-sm text-muted-foreground"
          >
            Site
          </LinkCasa>
        </div>

        {casa.ativa && leitura?.idade != null && (
          <p className="text-sm leading-5 tabular-nums text-muted-foreground lg:pl-11">Lida há {idade(leitura.idade)}</p>
        )}
      </div>

      <div className="min-w-0 text-sm">
        <div className="mb-1 text-xs text-muted-foreground lg:sr-only">
          Situação
        </div>

        <span
          className={cn(
            "inline-flex items-center gap-2 font-medium",
            { ok: "text-ganho", aviso: "text-aviso", erro: "text-perda", desligada: "text-muted-foreground" }[tom]
          )}
        >
          <span
            aria-hidden="true"
            className="size-1.5 shrink-0 rounded-full bg-current"
          />
          {nome}
        </span>

        {detalhe && (
          <p className="mt-1 text-sm leading-5 text-muted-foreground [overflow-wrap:anywhere]">{detalhe}</p>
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
        {casa.jogos > 0 && leitura?.emComum != null && (
          <p className="text-xs leading-5 tabular-nums text-muted-foreground">
            {leitura.emComum} em outra casa
            {leitura.comPA ? <span className="block">{leitura.comPA} com P.A.</span> : null}
          </p>
        )}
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
              {dados.coletaParada && (
                <p role="alert" className="rounded-lg bg-perda/10 px-4 py-3 text-sm font-medium leading-5 text-perda">
                  Nenhuma casa respondeu nos últimos 6 minutos. As odds antigas estão ocultas nas outras telas.
                </p>
              )}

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
                  rotulo="Funcionando"
                  valor={ativas.length - pendentes.length}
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
                  rotulo="Desligadas"
                  valor={dados.casas.length - ativas.length}
                  casas={0}
                  valorClassName="text-2xl lg:text-2xl"
                />
              </GrupoIndicadores>

              <Secao
                titulo="Leitura por casa"
                descricao="Quem precisa de atenção aparece primeiro. As odds normais são lidas a cada 3 minutos; as Super Odds, a cada 10 segundos."
              >
                <div className="superficie px-4 sm:px-6">
                  <div
                    aria-hidden="true"
                    className="hidden grid-cols-[minmax(0,1.1fr)_minmax(0,1.4fr)_9rem_minmax(0,1.2fr)] gap-x-5 border-b py-4 text-xs font-medium text-muted-foreground lg:grid"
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
