'use client';

import { useState } from 'react';
import { splitEvent } from '@/lib/results/market';
import { fickleText, pickOf, playerKey, teamKey, type FickleMark, type FickleMarks } from '@/lib/bets/fickle';
import type { Bet } from '@/lib/types';

/** Imagem do gato "não dá nem água". Coloque o arquivo em public/badges/nem-agua.png (quadrado, 64x64). */
export const FICKLE_IMAGE = '/badges/nem-agua.png';
// Sem a imagem, todos os selos passam para o emoji de uma vez (sem pedir o arquivo de novo a cada selo).
let imageMissing = false;

export function FickleBadge({ mark }: { mark: FickleMark }) {
  const [missing, setMissing] = useState(imageMissing);
  const text = fickleText(mark);
  return (
    <span title={text} aria-label={text} role="img"
      className="ml-1 inline-flex h-5 shrink-0 items-center gap-0.5 rounded-full border border-amber-300/50 bg-amber-300/10 px-1 align-middle text-[10px] font-bold uppercase leading-none tracking-wide text-amber-200">
      {missing
        ? <span aria-hidden="true" className="text-xs">😾</span>
        : <img src={FICKLE_IMAGE} alt="" aria-hidden="true" className="size-4 rounded-full object-cover" onError={() => { imageMissing = true; setMissing(true); }} />}
      <span aria-hidden="true">{mark.greens}/{mark.picks}</span>
    </span>
  );
}

/** Selo do jogador da aposta, se ele for inconstante (o do time fica no nome do jogo). */
export function PlayerPickBadge({ bet, marks }: { bet: Bet; marks: FickleMarks | null }) {
  const pick = marks?.size ? pickOf(bet) : null;
  const mark = pick?.kind === 'player' ? marks!.get(pick.key) : undefined;
  return mark ? <FickleBadge mark={mark} /> : null;
}

/** Selo para um jogador pelo nome (painel de props). */
export function PlayerBadge({ name, marks }: { name: string; marks: FickleMarks | null }) {
  const mark = marks?.get(playerKey(name));
  return mark ? <FickleBadge mark={mark} /> : null;
}

/** "Time A x Time B" com o selo ao lado de cada time inconstante. */
export function EventWithBadges({ event, marks }: { event: string; marks: FickleMarks | null }) {
  const teams = marks?.size ? splitEvent(event) : null;
  const a = teams && marks!.get(teamKey(teams[0])), b = teams && marks!.get(teamKey(teams[1]));
  if (!teams || (!a && !b)) return <>{event}</>;
  return <>{teams[0]}{a && <FickleBadge mark={a} />} x {teams[1]}{b && <FickleBadge mark={b} />}</>;
}
