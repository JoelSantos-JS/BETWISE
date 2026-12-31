/* eslint-disable @next/next/no-img-element */
import { cn } from '@/lib/utils';

/** Foto do jogador dentro de um anel com os 4 quartos do jogo: cada arco enche conforme o relógio anda. */
export function QuarterRing({ src, alt, elapsed, tone, size = 76, className }: { src?: string | null; alt: string; elapsed: number; tone: 'idle' | 'live' | 'won' | 'lost'; size?: number; className?: string }) {
  const r = 34, c = 2 * Math.PI * r, gap = 5, seg = c / 4 - gap;
  const stroke = tone === 'won' ? 'stroke-emerald-400' : tone === 'lost' ? 'stroke-rose-400' : tone === 'live' ? 'stroke-primary' : 'stroke-muted-foreground/40';
  const ot = elapsed > 1;
  return (
    <div className={cn('relative isolate shrink-0', className)} style={className ? undefined : { width: size, height: size }}>
      <svg viewBox="0 0 80 80" className="pointer-events-none absolute inset-0 size-full -rotate-90" aria-hidden="true">
        {[0, 1, 2, 3].map(q => {
          const fill = Math.max(0, Math.min(1, elapsed * 4 - q));
          const offset = -(q * (c / 4)) - gap / 2;
          return <g key={q}>
            <circle
              cx="40"
              cy="40"
              r={r}
              fill="none"
              strokeWidth="3.5"
              className="stroke-secondary"
              strokeDasharray={`${seg} ${c - seg}`}
              strokeDashoffset={offset}
              strokeLinecap="round"
            />
            {fill > 0 && <circle
              cx="40"
              cy="40"
              r={r}
              fill="none"
              strokeWidth="3.5"
              className={cn('transition-[stroke-dasharray] duration-500', stroke)}
              strokeDasharray={`${seg * fill} ${c - seg * fill}`}
              strokeDashoffset={offset}
              strokeLinecap="round"
            />}
          </g>;
        })}
      </svg>
      <div className="absolute inset-[12%] overflow-hidden rounded-full bg-muted">
        {src ? <img src={src} alt={alt} className="h-full w-full object-cover object-top" loading="lazy" /> : <span role="img" aria-label={alt} className="grid h-full place-items-center text-lg font-semibold text-muted-foreground">{alt.slice(0, 1)}</span>}
      </div>
      {ot && <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-sm bg-background px-1 text-[10px] font-semibold leading-4 text-aviso">
        PRORR.
      </span>}
    </div>
  );
}
