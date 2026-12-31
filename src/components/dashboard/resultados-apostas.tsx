"use client";

import Link from "next/link";
import { ArrowLeft, ChevronDown, FileDown, Loader2 } from "lucide-react";

import {
  Cabecalho,
  Carregando,
  Dinheiro,
  EstadoVazio,
  GrupoIndicadores,
  Indicador,
  Linha,
  Lista,
  Secao,
} from "@/components/base";
import { PeriodoApostas } from "@/components/dashboard/periodo-apostas";
import { ResultadosEstatisticas } from "@/components/dashboard/resultados-estatisticas";
import { ResultadosRelatorios } from "@/components/dashboard/resultados-relatorios";
import { useBetsWorkspace } from "@/components/dashboard/use-bets-workspace";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";

export function ResultadosApostas() {
  const estado = useBetsWorkspace('history');

  const {
    authLoading,
    user,
    historyReady,
    historyFailed,
    period,
    periodLabel,
    isExporting,
    exportBets,
    filteredBets,
    filteredStats,
    filteredFreeSpins,
    cpfStats,
  } = estado;

  if (authLoading) {
    return (
      <Carregando
        rotulo="Carregando os resultados…"
        linhas={5}
        className="w-full"
      />
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-[calc(100dvh-10rem)] items-center justify-center">
        <EstadoVazio
          titulo="Acesso Restrito"
          descricao="Você precisa estar autenticado para acessar o painel."
          acao={
            <Button asChild className="min-h-11">
              <Link href="/login">Entrar no BetWise</Link>
            </Button>
          }
          className="superficie w-full max-w-lg px-6 py-10"
        />
      </div>
    );
  }

  return (
    <div className="pagina">
      <Cabecalho
        titulo="Resultados"
        acoes={
          <>
            <Link href="/dashboard/minhas-apostas" className="acao-discreta max-lg:hidden">
              <ArrowLeft aria-hidden="true" className="size-4" />
              Histórico
            </Link>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  disabled={isExporting || !historyReady || historyFailed || !period}
                  className="min-h-11 gap-2"
                >
                  {isExporting ? (
                    <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                  ) : (
                    <FileDown aria-hidden="true" className="size-4" />
                  )}
                  {isExporting ? "Exportando…" : "Exportar Excel"}
                  <ChevronDown aria-hidden="true" className="size-4" />
                </Button>
              </DropdownMenuTrigger>

              <DropdownMenuContent
                align="end"
                className="w-72 max-w-[calc(100vw-2rem)]"
              >
                <DropdownMenuItem
                  className="min-h-11 whitespace-normal"
                  onClick={() => exportBets("all")}
                >
                  Histórico completo (baixar agora)
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="min-h-11 whitespace-normal"
                  onClick={() => exportBets("filtered")}
                >
                  Apostas filtradas ({filteredBets.length})
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="min-h-11 whitespace-normal"
                  onClick={() => exportBets("month")}
                >
                  Histórico completo, por mês
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />

      <PeriodoApostas estado={estado} resultados />

      {period && historyReady && !historyFailed && (
        <Tabs defaultValue="reports" className="min-w-0 space-y-6">
          <TabsList className="flex h-auto w-full flex-wrap justify-start gap-x-5 gap-y-1 rounded-none border-b bg-transparent p-0">
            <TabsTrigger
              value="reports"
              className="min-h-11 whitespace-normal rounded-none border-b-2 border-transparent px-0 py-2 text-sm text-muted-foreground shadow-none data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none"
            >
              Lucro por CPF e relatórios
            </TabsTrigger>
            <TabsTrigger
              value="stats"
              className="min-h-11 rounded-none border-b-2 border-transparent px-0 py-2 text-sm text-muted-foreground shadow-none data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none"
            >
              Estatísticas
            </TabsTrigger>
          </TabsList>

          <TabsContent
            value="reports"
            className="min-w-0 space-y-7 sm:space-y-9"
          >
            <section
              aria-label="Estatísticas do período filtrado"
              className="superficie min-w-0 px-4 py-5 sm:px-6 sm:py-6"
            >
              <div className="grid min-w-0 items-center gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] xl:gap-8">
                <Indicador
                  rotulo="Lucro do período"
                  valor={filteredStats.profit}
                  formato="moeda"
                  cor="sinal"
                  valorClassName="text-[clamp(1.875rem,6vw,2.75rem)] font-semibold leading-tight tracking-[-0.045em] lg:text-[44px]"
                  detalhe={
                    <span className="tabular-nums">
                      {periodLabel}
                      {filteredFreeSpins.length > 0 && (
                        <span className="mt-1 block">
                          Inclui os giros grátis do recorte.
                        </span>
                      )}
                    </span>
                  }
                />

                <GrupoIndicadores
                  colunas={3}
                  className="border-t pt-5 sm:grid-cols-3 xl:border-l xl:border-t-0 xl:pl-8 xl:pt-0"
                >
                  <Indicador
                    rotulo="Valor apostado"
                    valor={filteredStats.totalStaked}
                    formato="moeda"
                    className="col-span-2 sm:col-span-1"
                  />
                  <Indicador
                    rotulo="Total de apostas"
                    valor={filteredStats.totalBets}
                    detalhe={`${filteredStats.pendingBets} pendentes`}
                  />
                  <Indicador
                    rotulo="Taxa de acerto"
                    valor={filteredStats.winRate}
                    formato="porcentagem"
                    detalhe={
                      <span className="tabular-nums">
                        Ganhas/perdidas · {filteredStats.wonBets}/{filteredStats.lostBets}
                      </span>
                    }
                  />
                </GrupoIndicadores>
              </div>

              <GrupoIndicadores
                colunas={4}
                className="mt-6 border-t pt-5"
              >
                <Indicador
                  rotulo="Ganho realizado"
                  valor={filteredStats.potentialGain}
                  formato="moeda"
                  cor="sinal"
                  valorClassName="text-base sm:text-lg lg:text-lg"
                />
                <Indicador
                  rotulo="Retorno realizado"
                  valor={filteredStats.potentialPayout}
                  formato="moeda"
                  cor="sinal"
                  valorClassName="text-base sm:text-lg lg:text-lg"
                />
                <Indicador
                  rotulo="Perdas"
                  valor={filteredStats.lossAmount}
                  formato="moeda"
                  cor={filteredStats.lossAmount > 0 ? "perda" : "neutra"}
                  valorClassName="text-base sm:text-lg lg:text-lg"
                />
                <Indicador
                  rotulo="Saldo final"
                  valor={filteredStats.finalBalance}
                  formato="moeda"
                  cor="sinal"
                  detalhe="Despesas × ganhos"
                  valorClassName="text-base sm:text-lg lg:text-lg"
                />
              </GrupoIndicadores>
            </section>

            <Secao
              titulo="Lucro por CPF"
              descricao={
                <>
                  Consolidado do período filtrado · {periodLabel}
                  <span className="mt-1 block text-xs">
                    Nas surebets, cada perna entra na contagem do CPF correspondente.
                  </span>
                </>
              }
            >
              {cpfStats.length > 0 ? (
                <Lista rotulo="Lucro por CPF">
                  {cpfStats.map((row) => (
                    <Linha
                      key={row.key}
                      titulo={
                        <span className="font-medium tabular-nums">
                          {row.cpf}
                        </span>
                      }
                      descricao={row.accountName || "—"}
                      valor={
                        <div className="flex flex-wrap items-center justify-end gap-x-5 gap-y-1 sm:gap-x-10">
                          <span className="text-xs font-normal tabular-nums text-muted-foreground sm:text-sm">
                            {row.betsCount} {row.betsCount === 1 ? "aposta" : "apostas"}
                          </span>
                          <Dinheiro
                            valor={row.profit}
                            cor="sinal"
                            className="min-w-24 text-right text-base font-semibold sm:min-w-32"
                          />
                        </div>
                      }
                    />
                  ))}
                </Lista>
              ) : (
                <EstadoVazio
                  titulo="Nenhuma aposta encontrada no período."
                  className="superficie"
                />
              )}
            </Secao>

            <ResultadosRelatorios estado={estado} />
          </TabsContent>

          <TabsContent
            value="stats"
            className="min-w-0 space-y-7 sm:space-y-9"
          >
            <ResultadosEstatisticas estado={estado} />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
