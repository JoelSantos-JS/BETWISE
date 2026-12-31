'use client';

import { AlertTriangle, CheckCircle2, CircleSlash, TrendingDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PROP_MARKETS, statusText, statusTone, type InjuryStatus, type PropDir, type PropMarket, type Projection } from '@/lib/props/model';
import { n1, pct } from './data';

const VERDICT = {
  valor: { label: 'Valor', icon: CheckCircle2, cls: 'text-ganho' },
  equilibrado: { label: 'Equilibrado', icon: AlertTriangle, cls: 'text-aviso' },
  cara: { label: 'Odd curta', icon: TrendingDown, cls: 'text-perda' },
  fora: { label: 'Fora do jogo', icon: CircleSlash, cls: 'text-perda' },
  sem_dados: { label: 'Sem dados', icon: CircleSlash, cls: 'text-muted-foreground' },
} as const;

export function StatusBadge({ status }: { status: InjuryStatus }) {
  const tone = statusTone(status);
  return <span className={cn('inline-flex min-w-0 items-center gap-2 text-xs font-medium leading-5 [overflow-wrap:anywhere]',
    tone === 'ok' ? 'text-muted-foreground' : tone === 'risk' ? 'text-aviso' : 'text-perda')}>
    <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current"/>
    {statusText(status)}
  </span>;
}

/** Leitura do prop: veredito, chance estimada, o que a odd pede e EV. */
export function ProjectionCard({ p, market, className }: { p: Projection; market: PropMarket; className?: string }) {
  const v = VERDICT[p.verdict], Icon = v.icon;
  return (
    <div className={cn('min-w-0', className)}>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <span className={cn('inline-flex min-w-0 items-center gap-1.5 text-sm font-semibold', v.cls)}>
          <Icon className="size-4 shrink-0" aria-hidden="true" />
          {v.label}
        </span>
        {p.projection !== null && <span className="numero min-w-0 text-sm font-medium">
          Projeção ~{n1(p.projection)} {PROP_MARKETS[market].many}
        </span>}
      </div>

      {p.chance !== null && (
        <dl className="mt-5 grid min-w-0 grid-cols-3 items-end gap-x-3 sm:gap-x-5">
          {([['Chance estimada', pct(p.chance), ''], ['Odd pede', p.implied !== null ? pct(p.implied) : '—', ''],
            ['EV estimado', p.ev !== null ? (p.ev > 0 ? '+' : '') + pct(p.ev) : '—', p.ev === null ? '' : p.ev > 0 ? 'text-emerald-300' : 'text-rose-300']] as const).map(([l, val, c]) => (
            <div key={l} className="min-w-0">
              <dt className="text-xs font-medium leading-5 text-muted-foreground">{l}</dt>
              <dd className={cn('numero mt-1 text-lg font-semibold leading-tight sm:text-xl', c)}>{val}</dd>
            </div>
          ))}
        </dl>
      )}

      <p className="mt-4 text-sm leading-6">
        {p.summary}{p.adjustments.length ? ` Ajustes: ${p.adjustments.join(', ')}.` : ''}{p.push > 0.04 ? ` Chance de ficar na linha (devolvida): ${pct(p.push)}.` : ''}
      </p>
      <p className="mt-2 text-xs leading-5 text-muted-foreground">Forma recente manda (jogos novos pesam mais); casa/fora entra de leve e a temporada é só âncora. Não é garantia.</p>
    </div>
  );
}

/** Temporada, últimos 5 e últimos 10, com quantas vezes bateu a linha. */
export function FormTiles({ p, market, dir, line }: { p: Projection; market: PropMarket; dir: PropDir; line: number }) {
  return (
    <div className="min-w-0 divide-y divide-border/70 border-t">
      {p.tiles.map(t => (
        <div key={t.label} className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-x-4 gap-y-2 py-4 last:pb-0">
          <div className="min-w-0">
            <p className="text-sm font-medium leading-5">{t.label}</p>
            {t.avg !== null && <p className="numero mt-1 leading-5">
              <strong className="text-lg font-semibold">{n1(t.avg)}</strong>{' '}
              <span className="text-xs text-muted-foreground">{PROP_MARKETS[market].short.toLowerCase()}/jogo</span>
            </p>}
            {t.avg !== null && t.min !== null && <p className="mt-0.5 text-xs leading-5 tabular-nums text-muted-foreground">{n1(t.min)} min/jogo · {t.games} jogos</p>}
          </div>

          {t.avg === null ? <p className="text-right text-sm text-muted-foreground">Sem jogos</p> : <div className="min-w-0">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs">
              <span className="tabular-nums text-muted-foreground">Bateu {dir === 'over' ? '+' : '−'}{n1(line)}</span>
              <strong className="numero font-semibold">{t.hits}/{t.games} · {pct(t.rate ?? 0)}</strong>
            </div>
            <div aria-hidden="true" className="mt-2 h-1.5 overflow-hidden rounded-full bg-secondary">
              <div className={cn('h-full rounded-full', (t.rate ?? 0) >= 0.5 ? 'bg-ganho' : 'bg-perda')} style={{ width: `${Math.round((t.rate ?? 0) * 100)}%` }} />
            </div>
          </div>}
        </div>
      ))}
    </div>
  );
}
