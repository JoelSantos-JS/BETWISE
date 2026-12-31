'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Radio } from 'lucide-react';

import { cn } from '@/lib/utils';
import { useLiveScores, type LiveEntry } from '@/lib/results/live-store';
import { liveProgress } from '@/lib/results/live-progress';
import { parseMarket, splitEvent } from '@/lib/results/market';
import { findPlayer } from '@/lib/results/player-market';
import type { Bet } from '@/lib/types';
import type { Fixture } from '@/lib/results/fixtures';

const time = (iso: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
const dayTime = (iso: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
const short = (name: string) => name.replace(/[^\p{L}\p{N} ]/gu, '').split(' ').filter(Boolean).map(w => w[0]).join('').slice(0, 3).toUpperCase() || name.slice(0, 3).toUpperCase();

/** Imagem redonda (escudo ou foto) que cai para as iniciais quando falta ou não carrega. */
function Badge({ src, name, className, photo = false }: { src: string | null | undefined; name: string; className?: string; photo?: boolean }) {
  const [failed, setFailed] = useState<string | null>(null);
  const ok = src && failed !== src;
  return (
    <span className={cn('flex items-center justify-center overflow-hidden rounded-full bg-muted font-semibold text-muted-foreground', className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {ok ? <img src={src} alt="" loading="lazy" onError={() => setFailed(src)} className={photo ? 'h-full w-full object-cover object-top' : 'h-[72%] w-[72%] object-contain'} />
        : short(name)}
    </span>
  );
}

/** Jogador da aposta, quando é aposta de jogador e a escalação já chegou. */
function betPlayer(bet: Bet, f: Fixture | null) {
  const text = bet.type === 'single' ? bet.betType ?? '' : '';
  const m = parseMarket(text, bet.event)?.market;
  if (m?.kind !== 'player') return null;
  const found = f?.players ? findPlayer(m, f.players) : null;
  return { name: found && 'player' in found ? found.player.name : m.player, photo: found && 'player' in found ? found.player.photo ?? null : null,
    side: found && 'player' in found ? found.player.team : null };
}

function Tile({ entry }: { entry: LiveEntry }) {
  const { bet, fixture: f, swapped } = entry;
  const teams = splitEvent(bet.event) ?? [bet.event, ''];
  const progress = liveProgress(bet, f, swapped);
  const live = f?.status === 'live', done = f?.status === 'finished';
  const score = f ? (done ? f.ft : f.live) : null;
  const [a, b] = score ? (swapped ? [score.away, score.home] : [score.home, score.away]) : [null, null];
  const logo1 = f?.logos ? (swapped ? f.logos.away : f.logos.home) : null;
  const logo2 = f?.logos ? (swapped ? f.logos.home : f.logos.away) : null;
  const player = betPlayer(bet, f);
  const playerLogo = player?.side && f?.logos ? f.logos[player.side] : null;
  const status = live ? (f?.clock === 'Intervalo' ? 'Intervalo' : 'Em campo') : done ? 'Encerrado · fechando a aposta'
    : f?.status === 'postponed' ? 'Adiado' : entry.kickoff ? 'Aguardando' : 'Procurando o jogo';
  const market = bet.type === 'single' ? bet.betType : (bet.subBets ?? []).map(l => l.betType).filter(Boolean).join(' / ');
  return (
    <li className="superficie flex min-w-0 flex-col gap-3 p-4 sm:p-5">
      <div className="flex min-w-0 items-center gap-3">
        {player ? (
          <div className="relative size-11 shrink-0">
            <Badge src={player.photo} name={player.name} photo className="size-11 text-xs" />
            {playerLogo && <Badge src={playerLogo} name="" className="absolute -bottom-1 -right-1 size-5 bg-card text-[8px] ring-2 ring-card" />}
          </div>
        ) : (
          <div className="relative h-11 w-12 shrink-0" aria-hidden="true">
            <Badge src={logo1} name={teams[0]} className="absolute left-0 top-0 size-8 text-[10px]" />
            <Badge src={logo2} name={teams[1] || teams[0]} className="absolute bottom-0 right-0 size-8 text-[10px] ring-2 ring-card" />
          </div>
        )}

        <div className="min-w-0 flex-1">
          <p className="break-words text-base font-semibold leading-6">
            {teams[0]}{teams[1] ? ` x ${teams[1]}` : ''}
          </p>
          <p className="mt-0.5 break-words text-sm leading-5 text-muted-foreground">{market}</p>
        </div>

        <div className="max-w-[35%] shrink-0 text-right">
          {a !== null ? (
            <p className="numero text-2xl font-semibold leading-7">{a} x {b}</p>
          ) : (
            <p className="text-sm leading-5 text-muted-foreground">{entry.kickoff ? dayTime(entry.kickoff) : 'Sem horário'}</p>
          )}

          {live && f?.clock && <p className="numero text-sm text-muted-foreground">{f.clock}</p>}
        </div>
      </div>

      {progress && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-sm">
            <span className="numero font-medium">{progress.text}</span>
            <span className={cn('text-sm font-medium', progress.state === 'hit' ? 'text-ganho'
              : progress.state === 'broken' ? 'text-perda' : 'text-muted-foreground')}>{progress.hint}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-secondary" aria-hidden="true">
            <div className={cn('h-full rounded-full', progress.state === 'broken' ? 'bg-perda' : progress.state === 'hit' ? 'bg-ganho' : 'bg-primary')}
              style={{ width: `${Math.round(progress.ratio * 100)}%` }} />
          </div>
        </div>
      )}

      <p className="mt-auto flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
        <span className={cn('size-1.5 shrink-0 rounded-full', live ? 'bg-primary' : 'bg-muted-foreground')} aria-hidden="true" />
        {status}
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
    <section className={cn('min-w-0', className)} aria-labelledby="live-board-title">
      <div className="mb-4 flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 id="live-board-title" className="flex flex-wrap items-center gap-2 text-base font-semibold tracking-tight sm:text-lg">
          {always ? 'Futebol e jogos' : 'Ao vivo'}
          {liveCount > 0 && (
            <span className="inline-flex items-center gap-1.5 text-sm font-medium tracking-normal text-muted-foreground">
              <Radio className="size-3.5 text-primary" aria-hidden="true" />
              {liveCount} em campo
            </span>
          )}
        </h2>

        <p className={cn("text-sm leading-5", error ? "text-perda" : "text-muted-foreground")} role="status">
          {error ?? (checkedAt ? `Atualização automática · última checagem às ${time(new Date(checkedAt).toISOString())}` : '')}
        </p>
      </div>

      {notice && (
        <p className="mb-4 text-sm leading-6 text-aviso">
          {notice} <Link href="/dashboard/configuracoes" className="inline-flex min-h-10 items-center underline underline-offset-4">Abrir Configurações</Link>
        </p>
      )}

      {entries.length > 0 ? (
        <ul className="grid min-w-0 gap-3 sm:grid-cols-2 2xl:grid-cols-3">
          {entries.map(e => <Tile key={e.bet.id} entry={e} />)}
        </ul>
      ) : always && (
        <p role="status" className="py-5 text-sm text-muted-foreground">{ready ? 'Nenhuma aposta pendente com jogo agora ou nas próximas 24 horas.' : 'Carregando as apostas pendentes…'}</p>
      )}

      {always && skipped.length > 0 && (
        <details className="mt-5 min-w-0 border-t pt-3 text-sm">
          <summary className="flex min-h-11 cursor-pointer items-center gap-2 font-medium text-aviso">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            {skipped.length === 1 ? '1 aposta pendente ficou fora do painel' : `${skipped.length} apostas pendentes ficaram fora do painel`}
          </summary>
          <ul className="mt-2 divide-y">
            {skipped.map(({ bet, reason }) => (
              <li key={bet.id} className="min-w-0 break-words py-3">
                <span className="font-medium">{bet.type === 'single' ? bet.betType : (bet.subBets ?? []).map(l => l.betType).filter(Boolean).join(' / ')}</span>
                {bet.event ? <span className="text-muted-foreground"> · {bet.event}</span> : null}
                <br /><span className="text-sm leading-5 text-muted-foreground">{reason}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
