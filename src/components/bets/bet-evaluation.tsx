'use client';

// Botão "Avaliar aposta" do formulário: busca os últimos jogos e os desfalques na ESPN, junta com o histórico,
// mostra quem deve ganhar e se a odd paga a chance estimada. Só com o evento, mostra a comparação dos times. Não trava o salvar: é só uma leitura antes de apostar.

import { useState } from 'react';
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
  valor: 'border-green-500/40 bg-green-500/10 text-green-500',
  equilibrado: 'border-amber-400/40 bg-amber-400/10 text-amber-500',
  cara: 'border-destructive/40 bg-destructive/10 text-destructive',
  fora: 'border-destructive/40 bg-destructive/10 text-destructive',
  sem_dados: 'border-muted-foreground/30 bg-muted/40 text-muted-foreground',
};

export function BetEvaluation({ fields, uid }: { fields: EvalFields; uid: string | null | undefined }) {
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

  return (
    <div className="space-y-2">
      <Button type="button" variant="outline" size="sm" className="w-full sm:w-auto" onClick={run} disabled={!ready || loading}
        title={ready ? 'Mostra quem deve ganhar e compara a odd com os jogos recentes e com o seu histórico' : 'Preencha o evento'}>
        {loading ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Scale className="mr-2 size-4" />}
        {loading ? 'Avaliando…' : state ? 'Avaliar de novo' : fields.betType?.trim() ? 'Avaliar aposta' : 'Comparar os times'}
      </Button>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      {stale && !loading && <p className="text-xs text-muted-foreground">Você mudou a aposta depois da última avaliação.</p>}
      {result && (
        <section aria-live="polite" aria-label="Avaliação da aposta" className="space-y-2 rounded-lg border bg-card p-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className={cn('rounded-full border px-2 py-0.5 text-xs font-semibold', TONE[result.verdict])}>{VERDICT_LABEL[result.verdict]}</span>
            {result.sample > 0 && <span className="text-xs text-muted-foreground">{result.sample} jogos analisados</span>}
          </div>
          <ul className="space-y-1">
            {result.reasons.map(r => <li key={r}>{r}</li>)}
          </ul>
          {result.history.length > 0 && (
            <ul className="space-y-1 border-t pt-2 text-xs">
              {result.history.map(h => <li key={h}>{h}</li>)}
            </ul>
          )}
          {result.thin.length > 0 && (
            <ul className="space-y-1 text-xs text-muted-foreground">
              {result.thin.map(t => <li key={t}>{t}</li>)}
            </ul>
          )}
          <p className="text-[11px] text-muted-foreground">Estimativa pelos jogos recentes na ESPN. Não garante resultado e não impede salvar.</p>
        </section>
      )}
      {matchup && <MatchupCard data={matchup} />}
    </div>
  );
}
