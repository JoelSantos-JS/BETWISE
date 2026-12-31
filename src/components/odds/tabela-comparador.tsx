"use client";

import { EstadoVazio, Numero, Secao } from "@/components/base";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { RespostaJogo, Resultado } from "@/lib/odds/tipos";
import { cn } from "@/lib/utils";

import {
  horario,
  idade,
  nomesResultados,
  odd,
  resultados,
  tipoOdd,
} from "./formatacao";
import { CampoEntrada, useEntrada } from "./entrada-surebet";
import { LinkCasa } from "./leitura-odds";
import { ListaSurebets } from "./lista-surebets";

interface TabelaProps {
  dados: RespostaJogo;
}

export function TabelaComparador({ dados }: TabelaProps) {
  const { jogo, casasNomes } = dados;
  const entrada = useEntrada();
  const duplos = jogo.duplos ?? [];
  const melhores = new Map<Resultado, number>();

  for (const resultado of resultados) {
    const melhor = jogo.melhores.find((item) => item.r === resultado);

    if (melhor?.odd != null) {
      melhores.set(resultado, melhor.odd);
    } else {
      const validas = jogo.linhas
        .map((linha) => linha.odds[resultado])
        .filter((valor): valor is number => valor != null && Number.isFinite(valor));

      if (validas.length) melhores.set(resultado, Math.max(...validas));
    }
  }

  return (
    <div className="min-w-0 space-y-7 sm:space-y-9">
      <Secao
        titulo={
          <span className="text-lg font-semibold tracking-[-0.03em] sm:text-xl">
            {jogo.nome}
          </span>
        }
        descricao={
          <span className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-xs leading-5 [overflow-wrap:anywhere] sm:text-sm">
            <span>{jogo.liga}</span>
            <span className="tabular-nums">{horario(jogo.inicio)}</span>
            <span className="tabular-nums">
              {jogo.casas} {jogo.casas === 1 ? "casa" : "casas"}
            </span>
          </span>
        }
        acoes={
          jogo.refSure != null ? (
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-1 sm:flex-col sm:items-end">
              <span className="text-xs text-muted-foreground">Sure de referência</span>
              <Numero
                valor={jogo.refSure}
                formato="porcentagem"
                casas={2}
                cor="sinal"
                className="text-2xl font-semibold tracking-[-0.035em]"
              />
            </div>
          ) : undefined
        }
      >
        {!jogo.linhas.length ? (
          <EstadoVazio
            className="superficie"
            titulo="Nenhuma cotação disponível para este jogo"
          />
        ) : (
          <div className="min-w-0 space-y-3">
            <div className="grid min-w-0 grid-cols-3 gap-3 py-2 sm:gap-6 sm:py-3">
              {resultados.map((resultado) => (
                <div key={resultado} className="min-w-0 text-center">
                  <div className="text-xs font-medium leading-5 text-muted-foreground [overflow-wrap:anywhere] sm:text-sm">
                    {resultado} · {nomesResultados[resultado]}
                  </div>
                  <Numero
                    valor={melhores.get(resultado)}
                    casas={2}
                    cor="odds"
                    className="mt-1 block text-[26px] font-semibold leading-tight tracking-[-0.04em] sm:text-[32px]"
                  />
                </div>
              ))}
            </div>

            <div className="superficie min-w-0 max-w-full">
              <div
                className="tabela-responsiva rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&>div]:overflow-visible"
                role="region"
                aria-label="Comparação de odds por casa"
                tabIndex={0}
              >
                <Table className="min-w-[570px] table-fixed text-sm">
                  <TableHeader>
                    <TableRow className="border-border/80 hover:bg-transparent">
                      <TableHead scope="col" className="sticky left-0 z-10 h-14 w-[23%] bg-card px-3 text-xs font-medium sm:px-5">
                        Casa
                      </TableHead>
                      <TableHead scope="col" className="h-14 w-[16%] px-2 text-xs font-medium sm:px-3">
                        Tipo
                      </TableHead>

                      {resultados.map((resultado) => (
                        <TableHead
                          key={resultado}
                          scope="col"
                          className="h-14 w-[15%] px-2 text-right sm:px-4"
                        >
                          <span className="block text-sm font-semibold leading-5 text-foreground">
                            {resultado}
                          </span>
                          <span className="block text-xs font-normal leading-4">
                            {nomesResultados[resultado]}
                          </span>
                        </TableHead>
                      ))}

                      <TableHead scope="col" className="h-14 w-[16%] px-3 text-right text-xs font-medium sm:px-5">
                        Sure
                      </TableHead>
                    </TableRow>
                  </TableHeader>

                  <TableBody>
                    {jogo.linhas.map((linha, indice) => (
                      <TableRow
                        key={`${linha.casa}-${linha.tipo}-${indice}`}
                        className="group border-border/70 hover:bg-muted/50"
                      >
                        <TableCell className="sticky left-0 z-10 bg-card px-3 py-3 text-sm font-medium leading-5 transition-colors group-hover:bg-muted [overflow-wrap:anywhere] sm:px-5">
                          {!dados.exemplo && linha.link ? (
                            <LinkCasa endereco={linha.link} nome={casasNomes[linha.casa] || linha.casa} className="min-h-8">
                              {casasNomes[linha.casa] || linha.casa}
                            </LinkCasa>
                          ) : (
                            casasNomes[linha.casa] || linha.casa
                          )}
                          {linha.lido && dados.agora && (
                            <span className="block text-xs font-normal tabular-nums text-muted-foreground">há {idade(dados.agora - linha.lido)}</span>
                          )}
                          {linha.invertido && (
                            <span className="block text-xs font-normal text-aviso">times na ordem contrária lá</span>
                          )}
                        </TableCell>
                        <TableCell className="px-2 py-3 text-xs leading-4 [overflow-wrap:anywhere] sm:px-3">
                          {tipoOdd(linha.tipo)}
                        </TableCell>

                        {resultados.map((resultado) => {
                          const valor = linha.odds[resultado];
                          const melhor =
                            valor != null && valor === melhores.get(resultado);

                          return (
                            <TableCell
                              key={resultado}
                              className={cn(
                                "numero px-2 py-3 text-right text-[15px] font-medium sm:px-4",
                                melhor && "bg-ganho/10 text-lg font-bold text-ganho",
                                valor == null && "text-muted-foreground"
                              )}
                            >
                              {melhor && (
                                <span className="sr-only">Melhor odd da coluna, </span>
                              )}
                              {odd(valor)}
                            </TableCell>
                          );
                        })}

                        <TableCell className="px-3 py-3 text-right sm:px-5">
                          <Numero
                            valor={linha.sure}
                            formato="porcentagem"
                            casas={2}
                            cor="sinal"
                            className="text-sm font-medium"
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>

            <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-5 gap-y-1 text-xs leading-5 text-muted-foreground">
              <span className="inline-flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="size-2 shrink-0 rounded-sm bg-ganho"
                />
                Melhor odd de cada resultado
              </span>
              <span className="sm:hidden">Deslize a tabela para ver todas as colunas.</span>
            </div>
          </div>
        )}
      </Secao>

      {(jogo.sureBets.length > 0 || duplos.length > 0) && <CampoEntrada entrada={entrada} />}

      {jogo.sureBets.length > 0 && (
        <Secao titulo="Surebet deste jogo">
          <ListaSurebets itens={jogo.sureBets} entrada={entrada} agora={dados.agora} exemplo={dados.exemplo} mostrarJogo={false} />
        </Secao>
      )}

      {duplos.length > 0 && (
        <Secao titulo="Duplo green deste jogo" descricao="P.A. no 1 e no 2 em casas diferentes, com o melhor X.">
          <ListaSurebets itens={duplos} entrada={entrada} agora={dados.agora} exemplo={dados.exemplo} mostrarJogo={false} duplo />
        </Secao>
      )}
    </div>
  );
}
