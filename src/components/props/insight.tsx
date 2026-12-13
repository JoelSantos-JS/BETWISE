'use client';

import { AlertTriangle, CheckCircle2, CircleSlash, TrendingDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PROP_MARKETS, statusText, statusTone, type InjuryStatus, type PropDir, type PropMarket, type Projection } from '@/lib/props/model';
import { n1, pct } from './data';

const VERDICT = {
  valor: { label: 'Valor', icon: CheckCircle2, cls: 'border-emerald-400/40 bg-emerald-400/10 text-emerald-300' },
  equilibrado: { label: 'Equilibrado', icon: AlertTriangle, cls: 'border-amber-300/40 bg-amber-300/10 text-amber-200' },
  cara: { label: 'Odd curta', icon: TrendingDown, cls: 'border-rose-400/40 bg-rose-400/10 text-rose-300' },
  fora: { label: 'Fora do jogo', icon: CircleSlash, cls: 'border-rose-400/40 bg-rose-400/10 text-rose-300' },
  sem_dados: { label: 'Sem dados', icon: CircleSlash, cls: 'border-border bg-muted/40 text-muted-foreground' },
} as const;

export function StatusBadge({ status }: { status: InjuryStatus }) {
  const tone = statusTone(status);
  return <span className={cn('rounded-full border px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide',
    tone === 'ok' ? 'border-emerald-400/40 text-emerald-300' : tone === 'risk' ? 'border-amber-300/50 text-amber-200' : 'border-rose-400/50 text-rose-300')}>{statusText(status)}</span>;
}

/** Leitura do prop: veredito, chance estimada, o que a odd pede e EV. */
export function ProjectionCard({ p, market, className }: { p: Projection; market: PropMarket; className?: string }) {
  const v = VERDICT[p.verdict], Icon = v.icon;
  return (
    <div className={cn('rounded-xl border border-amber-200/20 bg-gradient-to-b from-amber-200/[0.06] to-transparent p-3', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold uppercase tracking-wide', v.cls)}><Icon className="size-3.5" aria-hidden="true" />{v.label}</span>
        {p.projection !== null && <span className="text-sm font-semibold">Projeção ~{n1(p.projection)} {PROP_MARKETS[market].many}</span>}
      </div>
      {p.chance !== null && (
        <dl className="mt-3 grid grid-cols-3 gap-2">
          {([['Chance estimada', pct(p.chance), ''], ['Odd pede', p.implied !== null ? pct(p.implied) : '—', ''],
            ['EV estimado', p.ev !== null ? (p.ev > 0 ? '+' : '') + pct(p.ev) : '—', p.ev === null ? '' : p.ev > 0 ? 'text-emerald-300' : 'text-rose-300']] as const).map(([l, val, c]) => (
            <div key={l} className="rounded-lg border border-border bg-background/60 p-2"><dt className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">{l}</dt><dd className={cn('text-base font-bold tabular-nums', c)}>{val}</dd></div>
          ))}
        </dl>
      )}
      <p className="mt-2 text-sm">{p.summary}{p.adjustments.length ? ` Ajustes: ${p.adjustments.join(', ')}.` : ''}{p.push > 0.04 ? ` Chance de ficar na linha (devolvida): ${pct(p.push)}.` : ''}</p>
      <p className="mt-1 text-xs text-muted-foreground">Forma recente manda (jogos novos pesam mais); casa/fora entra de leve e a temporada é só âncora. Não é garantia.</p>
    </div>
  );
}

/** Temporada, últimos 5 e últimos 10, com quantas vezes bateu a linha. */
export function FormTiles({ p, market, dir, line }: { p: Projection; market: PropMarket; dir: PropDir; line: number }) {
  return (
    <div className="grid gap-2 sm:grid-cols-3">
      {p.tiles.map(t => (
        <div key={t.label} className="rounded-xl border border-border bg-background/50 p-3">
          <p className="text-[11px] font-bold uppercase tracking-wide text-primary">{t.label}</p>
          {t.avg === null ? <p className="mt-1 text-sm text-muted-foreground">Sem jogos</p> : <>
            <p className="mt-1"><strong className="text-2xl tabular-nums">{n1(t.avg)}</strong> <span className="text-xs text-muted-foreground">{PROP_MARKETS[market].short.toLowerCase()}/jogo</span></p>
            {t.min !== null && <p className="text-xs text-muted-foreground">{n1(t.min)} min/jogo · {t.games} jogos</p>}
            <div className="mt-2 flex items-center justify-between text-xs"><span>Bateu {dir === 'over' ? '+' : '−'}{n1(line)}</span><strong className="tabular-nums">{t.hits}/{t.games} · {pct(t.rate ?? 0)}</strong></div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"><div className={cn('h-full rounded-full', (t.rate ?? 0) >= 0.5 ? 'bg-emerald-400' : 'bg-rose-400')} style={{ width: `${Math.round((t.rate ?? 0) * 100)}%` }} /></div>
          </>}
        </div>
      ))}
    </div>
  );
}
