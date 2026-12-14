'use client';

import Link from 'next/link';
import { AlertTriangle, Radio } from 'lucide-react';

import { cn } from '@/lib/utils';
import { useLiveScores, type LiveEntry } from '@/lib/results/live-store';
import { liveProgress } from '@/lib/results/live-progress';
import { splitEvent } from '@/lib/results/market';

const time = (iso: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
const dayTime = (iso: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
const short = (name: string) => name.replace(/[^\p{L}\p{N} ]/gu, '').split(' ').filter(Boolean).map(w => w[0]).join('').slice(0, 3).toUpperCase() || name.slice(0, 3).toUpperCase();

function Tile({ entry }: { entry: LiveEntry }) {
  const { bet, fixture: f, swapped } = entry;
  const teams = splitEvent(bet.event) ?? [bet.event, ''];
  const progress = liveProgress(bet, f, swapped);
  const live = f?.status === 'live', done = f?.status === 'finished';
  const score = f ? (done ? f.ft : f.live) : null;
  const [a, b] = score ? (swapped ? [score.away, score.home] : [score.home, score.away]) : [null, null];
  const logo = f?.logos ? (swapped ? f.logos.away : f.logos.home) : null;
  const status = live ? (f?.clock === 'Intervalo' ? 'Intervalo' : 'Em campo') : done ? 'Encerrado · fechando a aposta'
    : f?.status === 'postponed' ? 'Adiado' : entry.kickoff ? 'Aguardando' : 'Procurando o jogo';
  const market = bet.type === 'single' ? bet.betType : (bet.subBets ?? []).map(l => l.betType).filter(Boolean).join(' / ');
  return (
    <li className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-3">
      <div className="flex items-center gap-3">
        <div className={cn('flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 bg-muted text-xs font-bold',
          live ? 'border-primary' : 'border-border')}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {logo ? <img src={logo} alt="" className="h-9 w-9 object-contain" loading="lazy" /> : short(teams[0])}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{teams[0]}{teams[1] ? ` x ${teams[1]}` : ''}</p>
          <p className="truncate text-xs text-muted-foreground">{market}</p>
        </div>
        <div className="text-right">
          {a !== null ? <p className="text-lg font-bold tabular-nums">{a} x {b}</p>
            : <p className="text-xs text-muted-foreground">{entry.kickoff ? dayTime(entry.kickoff) : 'Sem horário'}</p>}
          {live && f?.clock && <p className="text-xs tabular-nums text-muted-foreground">{f.clock}</p>}
        </div>
      </div>
      {progress && (
        <div className="space-y-1">
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="font-semibold tabular-nums">{progress.text}</span>
            <span className={cn('shrink-0 whitespace-nowrap text-xs font-semibold uppercase', progress.state === 'hit' ? 'text-emerald-600 dark:text-emerald-400'
              : progress.state === 'broken' ? 'text-destructive' : 'text-muted-foreground')}>{progress.hint}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
            <div className={cn('h-full rounded-full', progress.state === 'broken' ? 'bg-destructive' : progress.state === 'hit' ? 'bg-emerald-500' : 'bg-primary')}
              style={{ width: `${Math.round(progress.ratio * 100)}%` }} />
          </div>
        </div>
      )}
      <p className={cn('flex items-center gap-1.5 text-xs font-semibold uppercase', live ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground')}>
        <span className={cn('h-1.5 w-1.5 rounded-full', live ? 'bg-emerald-500' : 'bg-primary/60')} aria-hidden="true" />{status}
      </p>
    </li>
  );
}

/**
 * Painel das pendentes com jogo agora ou nas próximas horas, com placar e estatística da ESPN.
 * always: mostra mesmo vazio (tela Ao vivo), com o motivo das apostas que ficaram de fora.
 */
export function LiveBoard({ className, always = false }: { className?: string; always?: boolean }) {
  const { entries, checkedAt, error, skipped = [], notice, ready } = useLiveScores();
  if (!entries.length && !always) return null;
  const liveCount = entries.filter(e => e.fixture?.status === 'live').length;
  return (
    <section className={cn('rounded-2xl border p-4 sm:p-5', className)} aria-labelledby="live-board-title">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="live-board-title" className="flex items-center gap-2 text-base font-semibold">
          <Radio className={cn('h-4 w-4', liveCount ? 'text-emerald-500' : 'text-muted-foreground')} aria-hidden="true" />
          {always ? 'Futebol e jogos' : 'Ao vivo'} {liveCount ? `· ${liveCount} em campo` : ''}
        </h2>
        <p className="text-xs text-muted-foreground" role="status">
          {error ?? (checkedAt ? `Atualização automática · última checagem às ${time(new Date(checkedAt).toISOString())}` : '')}
        </p>
      </div>
      {notice && (
        <p className="mb-3 rounded-lg border border-amber-400/30 bg-amber-400/5 p-2 text-sm text-amber-200">
          {notice} <Link href="/dashboard/configuracoes" className="underline">Abrir Configurações</Link>
        </p>
      )}
      {entries.length > 0 ? (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {entries.map(e => <Tile key={e.bet.id} entry={e} />)}
        </ul>
      ) : always && (
        <p className="text-sm text-muted-foreground">{ready ? 'Nenhuma aposta pendente com jogo agora ou nas próximas 24 horas.' : 'Carregando as apostas pendentes…'}</p>
      )}
      {always && skipped.length > 0 && (
        <details className="mt-4 rounded-xl border border-amber-400/30 bg-amber-400/5 p-3 text-sm">
          <summary className="flex cursor-pointer items-center gap-2 font-semibold text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            {skipped.length === 1 ? '1 aposta pendente ficou fora do painel' : `${skipped.length} apostas pendentes ficaram fora do painel`}
          </summary>
          <ul className="mt-2 space-y-2">
            {skipped.map(({ bet, reason }) => (
              <li key={bet.id} className="min-w-0 break-words">
                <span className="font-medium">{bet.type === 'single' ? bet.betType : (bet.subBets ?? []).map(l => l.betType).filter(Boolean).join(' / ')}</span>
                {bet.event ? <span className="text-muted-foreground"> · {bet.event}</span> : null}
                <br /><span className="text-xs text-muted-foreground">{reason}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
