'use client';

// Botão "Avaliar aposta" do formulário: busca os últimos jogos e os desfalques na ESPN, junta com o histórico,
// mostra quem deve ganhar e se a odd paga a chance estimada. Só com o evento, mostra a comparação dos times. Não trava o salvar: é só uma leitura antes de apostar.

import { useEffect, useRef, useState } from 'react';
import { collection } from 'firebase/firestore';
import { Loader2, Scale } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { db } from '@/lib/firebase';
import { cachedAllRows, readAllRows } from '@/lib/all-rows-cache';
import { evaluateBet, VERDICT_LABEL, type EvalData, type Evaluation } from '@/lib/bets/evaluate';
import { buildMatchup, type Matchup } from '@/lib/bets/matchup';
import type { Bet } from '@/lib/types';
import { cn } from '@/lib/utils';
import { MatchupCard } from './matchup-card';

export type EvalFields = { sport?: string | null; event?: string | null; betType?: string | null; odds?: number | string | null; tipKickoff?: string | null; date?: Date | null };

const brDay = (d: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(d);
const keyOf = (f: EvalFields) => [f.sport, f.event, f.betType, Number(f.odds) || '', f.tipKickoff].map(x => String(x ?? '').trim()).join('|');

const TONE: Record<Evaluation['verdict'], string> = {
  valor: 'border-ganho/40 bg-ganho/10 text-ganho',
  equilibrado: 'border-aviso/40 bg-aviso/10 text-aviso',
  cara: 'border-destructive/40 bg-destructive/10 text-destructive',
  fora: 'border-destructive/40 bg-destructive/10 text-destructive',
  sem_dados: 'border-muted-foreground/30 bg-muted/40 text-muted-foreground',
};

export function BetEvaluation({ fields, uid, autoRun = false }: { fields: EvalFields; uid: string | null | undefined; /** Aberta pelo toque em "Avaliar aposta": já começa. */ autoRun?: boolean }) {
  const [state, setState] = useState<{ key: string; result: Evaluation | null; matchup: Matchup | null } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = keyOf(fields);
  const ready = Boolean(fields.event?.trim());
  const result = state?.key === key ? state.result : null;
  const matchup = state?.key === key ? state.matchup : null;
  const stale = state !== null && state.key !== key;

  const run = async () => {
    setLoading(true);
    setError(null);
    const input = { event: String(fields.event ?? '').trim(), betType: String(fields.betType ?? '').trim(), odds: Number(fields.odds) || null };
    const day = brDay(fields.date instanceof Date && Number.isFinite(fields.date.getTime()) ? fields.date : new Date());
    // Histórico do aparelho (o mesmo da Operação); sem ele a avaliação sai só com os jogos.
    const history = (async () => {
      if (!uid) return [] as Bet[];
      try { return (await cachedAllRows<Bet>(uid, 'bets')) ?? await readAllRows<Bet>(uid, 'bets', collection(db, 'users', uid, 'bets')); }
      catch { return [] as Bet[]; }
    })();
    try {
      const res = await fetch('/api/avaliar', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...input, sport: fields.sport, day, kickoff: fields.tipKickoff || null }),
      });
      const data = await res.json().catch(() => null) as EvalData | null;
      const answer: EvalData = data && 'kind' in data ? data : { kind: 'error', error: 'Não consegui avaliar agora. Tente de novo.' };
      const teams = buildMatchup(answer);
      // Sem mercado escolhido: só a comparação dos times.
      setState({ key, result: input.betType || !teams ? evaluateBet(input, answer, await history) : null, matchup: teams });
    } catch {
      setError('Sem conexão para avaliar agora.');
    } finally {
      setLoading(false);
    }
  };

  const started = useRef(false);
  useEffect(() => {
    if (!autoRun || started.current) return;
    started.current = true;
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRun]);

  return (
    <div className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-ml-2 min-h-10 max-w-full gap-2 whitespace-normal px-2 text-sm font-medium text-muted-foreground hover:text-foreground"
          onClick={run}
          disabled={!ready || loading}
          aria-busy={loading}
          title={ready ? 'Mostra quem deve ganhar e compara a odd com os jogos recentes e com o seu histórico' : 'Preencha o evento'}
        >
          {loading
            ? <Loader2 aria-hidden="true" className="size-4 shrink-0 animate-spin" />
            : <Scale aria-hidden="true" className="size-4 shrink-0" />}
          {loading ? 'Avaliando…' : state ? 'Avaliar de novo' : fields.betType?.trim() ? 'Avaliar aposta' : 'Comparar os times'}
        </Button>

        {!ready && (
          <span className="text-xs leading-5 text-muted-foreground">
            Preencha o evento
          </span>
        )}
      </div>

      {error && (
        <p role="alert" className="text-sm leading-5 text-perda">
          {error}
        </p>
      )}

      {stale && !loading && (
        <p role="status" className="text-sm leading-5 text-muted-foreground">
          Você mudou a aposta depois da última avaliação.
        </p>
      )}

      {result && (
        <section
          aria-live="polite"
          aria-label="Avaliação da aposta"
          className="min-w-0 space-y-3 border-t pt-4 text-base leading-7"
        >
          <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h4
              className={cn(
                TONE[result.verdict],
                'bg-transparent text-lg font-semibold tracking-tight',
                result.verdict === 'valor' && 'text-ganho',
                result.verdict === 'equilibrado' && 'text-aviso',
                (result.verdict === 'cara' || result.verdict === 'fora') && 'text-perda'
              )}
            >
              {VERDICT_LABEL[result.verdict]}
            </h4>

            {result.sample > 0 && (
              <span className="numero text-sm text-muted-foreground">
                {result.sample} jogos analisados
              </span>
            )}
          </div>

          <ul className="min-w-0 space-y-1.5">
            {result.reasons.map(r => <li key={r}>{r}</li>)}
          </ul>

          {result.history.length > 0 && (
            <ul className="min-w-0 space-y-1.5 border-t pt-3 tabular-nums">
              {result.history.map(h => <li key={h}>{h}</li>)}
            </ul>
          )}

          {result.thin.length > 0 && (
            <ul className="min-w-0 space-y-1 text-sm leading-5 text-muted-foreground">
              {result.thin.map(t => <li key={t}>{t}</li>)}
            </ul>
          )}

          <p className="text-sm leading-5 text-muted-foreground">
            Estimativa pelos jogos recentes na ESPN. Não garante resultado e não impede salvar.
          </p>
        </section>
      )}

      {matchup && <MatchupCard data={matchup} />}
    </div>
  );
}
