"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { format } from "date-fns";
import { ArrowUpRight, Plus } from "lucide-react";
import {
  Cabecalho,
  Carregando,
  EstadoErro,
  EstadoVazio,
  GrupoIndicadores,
  Indicador,
  Linha,
  Lista,
  Secao,
  SeloSituacao,
} from "@/components/base";
import { Button } from "@/components/ui/button";
import { QuickEntry } from "@/components/bets/quick-entry";
import { LiveBoard } from "@/components/results/live-board";
import { DailyGoalCard } from "@/components/dashboard/daily-goal-card";
import { BetStatusChart } from "@/components/bets/bet-status-chart";
import { useBetsWorkspace } from "@/components/dashboard/use-bets-workspace";

const GraficoFalhou = () => <EstadoErro titulo="O gráfico não carregou" descricao="Recarregue a página para ver o gráfico do mês." />;
// A biblioteca de gráficos é grande e o gráfico fica no fim da página: carrega depois do resto.
const DailyMonthResultChart = dynamic(
  () => import("@/components/bets/daily-month-result-chart").then(m => m.DailyMonthResultChart, () => GraficoFalhou),
  { ssr: false, loading: () => <Carregando rotulo="Carregando o gráfico…" linhas={4} className="superficie min-h-[36rem] w-full p-4 sm:p-6" /> }
);

export function VisaoGeral() {
  const {
    user,
    authLoading,
    isLoading,
    uid,
    bets,
    loadHouses,
    handleSaveBet,
    dailyGoal,
    todayProfit,
    todayForecast,
    handleSaveDailyGoal,
    monthlyProfitSummary,
    todayBets,
    dailyMonthResultChart,
    showForecast,
    savingForecast,
    handleSaveForecast,
    setChartMonth,
    historyFailed,
    setHistoryRefresh,
  } = useBetsWorkspace('overview');

  if (authLoading) {
    return (
      <Carregando
        rotulo="Carregando a visão geral…"
        linhas={4}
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
      <div className="min-w-0 space-y-4">
        <Cabecalho
          titulo="Visão geral"
          descricao={
            <span className="sr-only">
              Acompanhe o resultado, a meta e as apostas do dia.
            </span>
          }
          acoes={
            <Link
              href="/dashboard/add-bet"
              className="acao-discreta -mr-2 text-foreground"
            >
              <Plus aria-hidden="true" className="size-4" />
              Registrar aposta
            </Link>
          }
        />

        <QuickEntry
          uid={uid}
          houses={null}
          loadHouses={loadHouses}
          onSave={handleSaveBet}
        />
      </div>

      {isLoading ? (
        <Carregando
          rotulo="Carregando a visão geral…"
          linhas={4}
          className="w-full"
        />
      ) : <>
      {historyFailed && (
        <EstadoErro
          titulo="Não foi possível carregar o histórico"
          descricao="Confira a conexão antes de consultar os resultados."
          aoTentarNovamente={() => setHistoryRefresh(value => value + 1)}
        />
      )}

      <section
        id="resumo"
        aria-labelledby="banca-title"
        className="superficie scroll-mt-6 px-4 py-5 sm:px-6 sm:py-6 xl:px-8"
      >
        <h2 id="banca-title" className="sr-only">Resumo Geral</h2>

        <div className="grid min-w-0 items-center gap-6 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,1.25fr)] xl:gap-10">
          <DailyGoalCard
            goal={dailyGoal}
            todayProfit={todayProfit}
            todayForecast={todayForecast}
            onSaveGoal={handleSaveDailyGoal}
          />

          <GrupoIndicadores
            colunas={3}
            className="grid-cols-2 border-t pt-5 sm:grid-cols-3 xl:border-l xl:border-t-0 xl:pl-8 xl:pt-0"
          >
            <Indicador
              rotulo="Lucro do mês"
              valor={monthlyProfitSummary.currentMonthProfit}
              formato="moeda"
              cor="sinal"
              valorClassName="text-lg sm:text-xl"
            />

            <Indicador
              rotulo="Mês anterior"
              detalhe={monthlyProfitSummary.prevMonthLabel}
              valor={monthlyProfitSummary.prevMonthProfit}
              formato="moeda"
              cor="sinal"
              valorClassName="text-lg sm:text-xl"
            />

            <Indicador
              rotulo="Total de apostas"
              valor={bets.length}
              className="col-span-2 flex-row items-center justify-between border-t pt-4 sm:col-span-1 sm:flex-col sm:items-start sm:justify-start sm:border-0 sm:pt-0"
              valorClassName="text-lg sm:text-xl"
            />
          </GrupoIndicadores>
        </div>
      </section>

      <LiveBoard />

      <div className="grid min-w-0 items-start gap-7 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] xl:gap-8">
        <Secao
          titulo={<span id="today-bets">Apostas do dia</span>}
          descricao={
            <span className="tabular-nums">
              {todayBets.length} {todayBets.length === 1 ? 'aposta registrada' : 'apostas registradas'} ·{' '}
              {todayBets.filter(bet => bet.status === 'pending').length}{' '}
              {todayBets.filter(bet => bet.status === 'pending').length === 1 ? 'pendente' : 'pendentes'}
            </span>
          }
          acoes={
            <Link href="/dashboard/minhas-apostas" className="link-acao">
              Ver minhas apostas
              <ArrowUpRight aria-hidden="true" className="size-4" />
            </Link>
          }
        >
          {todayBets.length > 0 ? (
            <Lista rotulo="Apostas do dia" superficie={false}>
              {todayBets.slice(0, 5).map(bet => (
                <Linha
                  key={bet.id}
                  titulo={bet.event}
                  valor={<SeloSituacao situacao={bet.status} />}
                />
              ))}
            </Lista>
          ) : (
            <EstadoVazio
              titulo="Nenhuma aposta registrada para hoje."
              className="items-start px-0 text-left"
            />
          )}
        </Secao>

        <BetStatusChart data={bets} isLoading={isLoading} />
      </div>

      <section
        id="desempenho"
        className="min-w-0 scroll-mt-6"
        aria-labelledby="performance-title"
      >
        <h2 id="performance-title" className="sr-only">Desempenho</h2>

        <DailyMonthResultChart
          {...dailyMonthResultChart}
          isLoading={isLoading}
          showForecast={showForecast}
          onForecastChange={handleSaveForecast}
          savingForecast={savingForecast}
          onMonthShift={direction => {
            const [year, month] = dailyMonthResultChart.monthKey.split('-').map(Number);
            setChartMonth(format(new Date(year, month - 1 + direction, 1), 'yyyy-MM'));
          }}
        />
      </section>
      </>}
    </div>
  );
}
