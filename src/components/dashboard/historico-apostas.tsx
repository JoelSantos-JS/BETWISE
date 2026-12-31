"use client";

import { memo, startTransition, useDeferredValue, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  FileDown,
  LayoutGrid,
  List,
  Loader2,
  Plus,
  Search,
  X,
} from "lucide-react";

import {
  Cabecalho,
  Carregando,
  EstadoVazio,
  GrupoIndicadores,
  Indicador,
  Secao,
} from "@/components/base";
import { BetCard } from "@/components/bets/bet-card";
import { DialogosApostas } from "@/components/dashboard/dialogos-apostas";
import { PeriodoApostas } from "@/components/dashboard/periodo-apostas";
import { useBetsWorkspace } from "@/components/dashboard/use-bets-workspace";
import { WrongGameReview } from "@/components/results/wrong-game-review";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { recordedLegs } from "@/lib/bankroll";
import type { Bet } from "@/lib/types";
import { cn } from "@/lib/utils";

const semAcento = (texto: string) => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Só redesenha o cartão da aposta que mudou.
const CartaoHistorico = memo(function CartaoHistorico({ bet, editar, excluir, finalizar }: {
  bet: Bet; editar: (bet: Bet) => void; excluir: (bet: Bet) => void; finalizar: (bet: Bet) => void;
}) {
  return (
    <BetCard
      bet={bet}
      onEdit={() => editar(bet)}
      onDelete={() => excluir(bet)}
      onResolve={() => finalizar(bet)}
    />
  );
});

const PRIMEIROS = 8;
/** Desenha primeiro o que cabe na tela; o resto da página da lista entra logo em seguida, sem travar o toque. */
function CartoesHistorico({ bets, ...acoes }: { bets: Bet[] } & Omit<React.ComponentProps<typeof CartaoHistorico>, 'bet'>) {
  const [todos, setTodos] = useState(false);
  useEffect(() => { startTransition(() => setTodos(true)); }, []);
  return <>{(todos ? bets : bets.slice(0, PRIMEIROS)).map(bet => <CartaoHistorico key={bet.id} bet={bet} {...acoes} />)}</>;
}

export function HistoricoApostas() {
  const estado = useBetsWorkspace('history');

  const {
    user,
    authLoading,
    isLoading,
    bets,
    bookmakers,
    isExporting,
    handleExport,
    historyQuery,
    setHistoryQuery,
    historyLayout,
    setHistoryLayout,
    filterStatus,
    setFilterStatus,
    filteredBets,
    filteredStats,
    filteredFreeSpins,
    historyReady,
    historyFailed,
    period,
    listLimit,
    setListLimit,
    setBetToEdit,
    setBetToDelete,
    setBetToResolve,
  } = estado;

  // O texto de busca de cada aposta é montado uma vez, não a cada letra digitada.
  const buscaveis = useMemo(() => {
    const casas = new Map(bookmakers.map(h => [h.id, h.name]));
    return filteredBets.map(bet => {
      const labels = recordedLegs(bet).flatMap(leg => [leg.bookmaker, leg.bookmakerId ? casas.get(leg.bookmakerId) : undefined]);
      return { bet, texto: semAcento([bet.event, bet.sport, bet.betType, ...labels].filter(Boolean).join(' ')) };
    });
  }, [filteredBets, bookmakers]);
  // O campo responde na hora; a lista acompanha assim que der.
  const query = semAcento(useDeferredValue(historyQuery).trim());
  const list = useMemo(() => buscaveis.filter(x => x.texto.includes(query)).map(x => x.bet), [buscaveis, query]);
  const naTela = useMemo(() => list.slice(0, listLimit), [list, listLimit]);

  if (authLoading) {
    return (
      <Carregando
        rotulo="Carregando o histórico…"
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

  const renderBetList = () => {
    if (list.length > 0) {
      return (
        <>
          <p
            role="status"
            className="mb-3 text-xs tabular-nums text-muted-foreground"
          >
            {query
              ? `${list.length} de ${filteredBets.length} na busca`
              : `${list.length} ${list.length === 1 ? "registro" : "registros"}`}
          </p>

          <div
            data-layout={historyLayout}
            className={cn(
              "group/historico min-w-0",
              historyLayout === "list"
                ? "superficie divide-y divide-border/70 px-4 sm:px-5"
                : "grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3"
            )}
          >
            <CartoesHistorico
              bets={naTela}
              editar={setBetToEdit}
              excluir={setBetToDelete}
              finalizar={setBetToResolve}
            />
          </div>

          {list.length > listLimit && (
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <Button
                type="button"
                variant="secondary"
                className="min-h-11"
                onClick={() => setListLimit(limit => limit + 40)}
              >
                Mostrar mais apostas
              </Button>
              <span className="text-sm tabular-nums text-muted-foreground">
                {listLimit} de {list.length} neste recorte
              </span>
            </div>
          )}
        </>
      );
    }

    return (
      <EstadoVazio
        titulo="Nenhum registro neste recorte"
        descricao="Mude os filtros para ver outros registros ou registre uma aposta já feita."
        className="superficie py-12"
        acao={
          <div className="flex flex-wrap items-center justify-center gap-4">
            {historyQuery.trim() && (
              <button
                type="button"
                className="acao-discreta"
                onClick={() => setHistoryQuery("")}
              >
                Limpar busca
              </button>
            )}
            <Link href="/dashboard/add-bet" className="link-acao">
              <Plus aria-hidden="true" className="size-4" />
              Registrar aposta
            </Link>
          </div>
        }
      />
    );
  };

  return (
    <div className="pagina">
      <Cabecalho
        titulo="Histórico de apostas"
        descricao={
          <span className="sr-only">
            Diário de apostas. Minhas apostas. Consulte, filtre e finalize seus
            registros. Veja também os lucros por CPF.
          </span>
        }
        acoes={
          <>
            <Link
              href="/dashboard/minhas-apostas/resultados"
              className="link-acao mr-1 max-lg:hidden"
            >
              Resultados
              <ArrowUpRight aria-hidden="true" className="size-4" />
            </Link>

            <button
              type="button"
              className="acao-discreta"
              disabled={isLoading}
              onClick={() => estado.setIsHouseRegistryOpen(true)}
            >
              Cadastro de casas
            </button>

            <button
              type="button"
              className="acao-discreta"
              onClick={handleExport}
              disabled={isExporting || !historyReady || !bets.length || historyFailed}
            >
              {isExporting ? (
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <FileDown aria-hidden="true" className="size-4" />
              )}
              {isExporting ? "Exportando…" : "Exportar período"}
            </button>

            <Button asChild className="min-h-11 gap-2 max-lg:hidden">
              <Link href="/dashboard/add-bet">
                <Plus aria-hidden="true" className="size-4" />
                Registrar aposta
              </Link>
            </Button>
          </>
        }
      />

      <WrongGameReview />

      <PeriodoApostas estado={estado} />

      {period && historyReady && !historyFailed && (
        <>
          <section
            aria-label="Resumo do período"
            className="superficie grid min-w-0 items-center gap-5 px-4 py-5 sm:px-6 sm:py-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)] xl:gap-8"
          >
            <Indicador
              rotulo="Lucro do período"
              valor={filteredStats.profit}
              formato="moeda"
              cor="sinal"
              valorClassName="text-[clamp(1.75rem,6vw,2.5rem)] font-semibold leading-tight tracking-[-0.045em] lg:text-[40px]"
              detalhe={
                filteredFreeSpins.length > 0
                  ? "Inclui os giros grátis do recorte."
                  : undefined
              }
            />

            <GrupoIndicadores
              colunas={3}
              className="border-t pt-5 sm:grid-cols-3 xl:border-l xl:border-t-0 xl:pl-8 xl:pt-0"
            >
              <Indicador
                rotulo="Investido"
                valor={filteredStats.totalStaked}
                formato="moeda"
                className="col-span-2 sm:col-span-1"
              />
              <Indicador
                rotulo="Apostas"
                valor={filteredStats.totalBets}
                detalhe={`${filteredStats.wonBets} ganhas · ${filteredStats.lostBets} perdidas`}
              />
              <Indicador
                rotulo="Pendentes"
                valor={filteredStats.pendingBets}
                cor={filteredStats.pendingBets > 0 ? "aviso" : "neutra"}
              />
            </GrupoIndicadores>
          </section>

          <Secao
            titulo={<span id="historico">Minhas apostas</span>}
            className="scroll-mt-6"
            acoes={
              <div
                role="group"
                aria-label="Visualização do histórico"
                className="flex items-center gap-1"
              >
                <button
                  type="button"
                  className={cn(
                    "acao-discreta px-3",
                    historyLayout === "list" && "bg-muted text-foreground"
                  )}
                  aria-pressed={historyLayout === "list"}
                  onClick={() => setHistoryLayout("list")}
                >
                  <List aria-hidden="true" className="size-4" />
                  Lista
                </button>
                <button
                  type="button"
                  className={cn(
                    "acao-discreta px-3",
                    historyLayout === "grid" && "bg-muted text-foreground"
                  )}
                  aria-pressed={historyLayout === "grid"}
                  onClick={() => setHistoryLayout("grid")}
                >
                  <LayoutGrid aria-hidden="true" className="size-4" />
                  Grade
                </button>
              </div>
            }
          >
            <div className="mb-4 flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-3">
              <div className="relative min-w-0 flex-1 basis-72">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  type="search"
                  className="h-11 w-full min-w-0 bg-card pl-10 pr-11 text-base sm:text-sm [&::-webkit-search-cancel-button]:hidden"
                  aria-label="Buscar no histórico"
                  placeholder="Buscar por evento, esporte ou casa"
                  value={historyQuery}
                  onChange={e => setHistoryQuery(e.target.value)}
                />
                {historyQuery && (
                  <button
                    type="button"
                    aria-label="Limpar busca"
                    className="acao-discreta absolute right-0.5 top-1/2 -translate-y-1/2"
                    onClick={() => setHistoryQuery("")}
                  >
                    <X aria-hidden="true" className="size-4" />
                  </button>
                )}
              </div>

              <div
                role="group"
                aria-label="Filtrar por situação"
                className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-1"
              >
                {[
                  ["all", "Todas do período"],
                  ["pending", "Em andamento"],
                  ["won", "Ganhos"],
                  ["lost", "Perdidas"],
                  ["other", "Outras"],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={filterStatus === value}
                    onClick={() => setFilterStatus(value)}
                    className={cn(
                      "acao-discreta px-2.5 text-sm",
                      filterStatus === value && "bg-accent text-primary"
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {historyQuery.trim() && (
              <p className="mb-3 text-xs leading-5 text-muted-foreground">
                A busca altera apenas a lista. O resumo mantém os filtros do período.
              </p>
            )}

            {renderBetList()}
          </Secao>
        </>
      )}

      <DialogosApostas estado={estado} />
    </div>
  );
}
