'use client';

import { cn } from '@/lib/utils';
import { gameElapsed, propProgress, PROP_MARKETS, type BoxScore } from '@/lib/props/model';
import type { PropRow } from './prop-card';
import { QuarterRing } from './quarter-ring';

const short = (name: string) => { const p = name.split(' '); return p.length > 1 ? `${p[0][0]}. ${p.slice(1).join(' ')}` : name; };

/** Todos os jogadores numa fileira: foto no anel dos quartos, número contra a linha e o estado. Toque leva ao card. */
export function PropsStrip({ rows, boxes }: { rows: PropRow[]; boxes: Record<string, BoxScore> }) {
  return (
    <ul className="mt-4 flex gap-3 overflow-x-auto pb-2" aria-label="Resumo dos jogadores">
      {rows.map(r => {
        const box = r.result ? null : boxes[r.eventId] ?? null;
        const prog = propProgress(r, box);
        const won = r.result?.outcome === 'win' || (!r.result && r.dir === 'over' && prog.state === 'live' && (prog.current ?? 0) >= prog.target);
        const lost = r.result?.outcome === 'loss' || (!r.result && prog.hint === 'Estourou a linha');
        const live = !r.result && box?.state === 'in';
        const out = !r.result && prog.state === 'dnp';
        const tone = won ? 'won' : lost ? 'lost' : live && !out ? 'live' : 'idle';
        const value = r.result?.value ?? prog.current ?? 0;
        const label = r.result ? (r.result.state === 'manual' ? 'Conferir' : won ? 'Green' : lost ? 'Red' : 'Devolvida')
          : won ? 'Linha batida' : lost ? 'Estourou' : out ? (box?.state === 'post' ? 'Não jogou' : 'Fora até agora') : live ? 'Em quadra' : box?.state === 'post' ? 'Encerrado' : 'Aguardando';
        return (
          <li key={r.id} className="shrink-0">
            <a href={`#prop-${r.id}`} className="flex w-28 flex-col items-center gap-1 rounded-xl p-2 text-center hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <QuarterRing src={r.headshot} alt={r.athleteName} elapsed={r.result ? 1 : box ? gameElapsed(box) : 0} tone={tone} size={60} />
              <span className="w-full truncate text-xs font-semibold">{short(r.athleteName)}</span>
              <span className="text-lg font-bold leading-none tabular-nums">{value}<span className="text-xs font-medium text-muted-foreground">/{r.dir === 'over' ? prog.target : `≤${Math.max(0, prog.target)}`} {PROP_MARKETS[r.market].short}</span></span>
              <span className={cn('text-[10px] font-semibold uppercase', tone === 'won' ? 'text-emerald-300' : tone === 'lost' ? 'text-rose-300' : tone === 'live' ? 'text-primary' : 'text-muted-foreground')}>{label}</span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}
