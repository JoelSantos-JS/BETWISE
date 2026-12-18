'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { ChevronDown, Pencil, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { gameElapsed, projectProp, propProgress, PROP_MARKETS, type BoxScore, type PlayerProp, type PropDir, type PropMarket, type PropResult } from '@/lib/props/model';
import type { PlayerInsight } from '@/lib/props/espn-nba';
import { propResultText } from '@/lib/props/settle-bet';
import { FormTiles, ProjectionCard, StatusBadge } from './insight';
import { QuarterRing } from './quarter-ring';
import type { FickleMarks } from '@/lib/bets/fickle';
import { PlayerBadge } from '@/components/bets/fickle-badge';
import { gameWhen, loadInsight, n1, parseNum } from './data';

export type PropRow = PlayerProp & { id: string; day: string; hitAt?: string | null; betId?: string | null; result?: PropResult | null; bookmaker?: string | null; stake?: number | null };

const input = 'w-full min-w-0 rounded-lg border border-input bg-background px-2.5 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

export function PropCard({ row, box, now, busy, onRemove, onEdit, marks = null }: {
  row: PropRow; box: BoxScore | null; now: Date; busy: boolean; marks?: FickleMarks | null;
  onRemove: (row: PropRow) => void;
  onEdit: (row: PropRow, values: { market: PropMarket; dir: PropDir; line: number; odds: number }) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false), [editing, setEditing] = useState(false);
  const [insight, setInsight] = useState<PlayerInsight | null>(null), [error, setError] = useState('');
  useEffect(() => {
    if (!open || insight) return;
    let alive = true;
    loadInsight(row.athleteId, row.teamId).then(x => alive && setInsight(x)).catch(e => alive && setError(e.message));
    return () => { alive = false; };
  }, [open, insight, row.athleteId, row.teamId]);

  const result = row.result ?? null;
  const prog = propProgress(row, result ? null : box);
  const started = new Date(row.gameDate) <= now;
  const settled = result?.state === 'settled' ? result.outcome : null;
  const tone = settled === 'win' ? 'won' : settled === 'loss' ? 'lost' : !result && box?.state === 'in' ? 'live' : 'idle';
  const elapsed = result ? 1 : box ? gameElapsed(box) : 0;
  const shown = result?.value ?? prog.current ?? 0;
  const word = PROP_MARKETS[row.market];
  const over = row.dir === 'over';
  const pips = over && prog.target <= 15 ? prog.target : 0;
  const score = box && box.state !== 'pre' ? `${box.away.abbr} ${box.away.score ?? 0} x ${box.home.score ?? 0} ${box.home.abbr}` : '';
  const stateChip = result
    ? result.state === 'manual' ? { t: 'Conferir à mão', c: 'border-amber-300/50 text-amber-200' }
      : settled === 'win' ? { t: 'Green', c: 'border-emerald-400/50 bg-emerald-400/10 text-emerald-300' }
      : settled === 'loss' ? { t: 'Red', c: 'border-rose-400/50 bg-rose-400/10 text-rose-300' } : { t: 'Devolvida', c: 'border-border text-muted-foreground' }
    : box?.state === 'in' ? { t: `Ao vivo · ${box.detail}`, c: 'border-primary/50 bg-primary/10 text-primary' }
    : box?.state === 'post' ? { t: 'Encerrado · conferindo', c: 'border-border text-muted-foreground' }
    : { t: started ? 'Começando' : `Aguardando · ${gameWhen(row.gameDate).split(' · ').pop()}`, c: 'border-border text-muted-foreground' };
  const projection = insight ? projectProp({ games: insight.games, market: row.market, dir: row.dir, line: row.line, odds: row.odds, home: row.home, status: insight.status }) : null;

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const line = parseNum(String(f.get('line') ?? '')), odds = parseNum(String(f.get('odds') ?? ''));
    if (line === null || line < 0 || line > 150 || odds === null || odds <= 1) { setError('Confira a linha (ex.: 2,5) e a odd (maior que 1).'); return; }
    setError('');
    if (await onEdit(row, { market: f.get('market') as PropMarket, dir: f.get('dir') === 'under' ? 'under' : 'over', line, odds })) setEditing(false);
  }

  return (
    <article id={`prop-${row.id}`} className={cn('min-w-0 scroll-mt-28 rounded-2xl border bg-background/40 p-3 sm:p-4', tone === 'live' && 'border-primary/40', tone === 'won' && 'border-emerald-400/40', tone === 'lost' && 'border-rose-400/40')}>
      <div className="flex items-start gap-3">
        <QuarterRing src={row.headshot} alt={row.athleteName} elapsed={elapsed} tone={tone} className="size-14 sm:size-[76px]" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="flex min-w-0 items-center font-bold uppercase tracking-wide"><span className="truncate">{row.athleteName}</span><PlayerBadge name={row.athleteName} marks={marks} /></h3>
              <p className="text-xs text-muted-foreground">{row.teamAbbr} {row.home ? 'x' : '@'} {row.opponentName} · {gameWhen(row.gameDate)}</p>
            </div>
            <span className={cn('rounded-full border px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide', stateChip.c)}>{stateChip.t}</span>
          </div>
          <p className="mt-1 text-sm font-semibold">{over ? 'Mais de' : 'Menos de'} {n1(row.line)} {word.many}{row.odds ? ` · odd ${n1(row.odds)}` : ''}{row.stake ? ` · ${row.bookmaker ?? ''} R$ ${n1(row.stake)}` : ''}</p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-end gap-x-4 gap-y-2">
        <p className="leading-none"><strong className="text-4xl font-black tabular-nums">{n1(shown)}</strong><span className="text-xl font-bold text-primary">{over ? `/${prog.target}` : ` de ${Math.max(0, prog.target)}`}</span> <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">{word.short}</span></p>
        <div className="min-w-[8rem] flex-1">
          {pips ? <div className="flex flex-wrap gap-1" aria-hidden="true">{Array.from({ length: pips }, (_, i) => <span key={i} className={cn('h-2.5 flex-1 rounded-sm', i < shown ? (tone === 'lost' ? 'bg-rose-400' : 'bg-emerald-400') : 'bg-muted')} style={{ minWidth: 8 }} />)}</div>
            : <div className="h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden="true"><div className={cn('h-full rounded-full', !over && prog.current !== null && prog.current > prog.target ? 'bg-rose-400' : 'bg-emerald-400')} style={{ width: `${Math.round((result ? 1 : prog.ratio) * 100)}%` }} /></div>}
          <p className="mt-1 text-xs text-muted-foreground">{result ? (result.state === 'manual' ? result.note : `Fez ${propResultText(row, result)}`) : prog.hint}{prog.pace !== null ? ` · ritmo ~${n1(prog.pace)} no fim` : ''}{score ? ` · ${score}` : ''}</p>
        </div>
      </div>

      {editing ? (
        <form onSubmit={e => void save(e)} className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5 sm:items-end">
          <label className="col-span-2 text-xs">Mercado<select name="market" defaultValue={row.market} className={input}>{Object.entries(PROP_MARKETS).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}</select></label>
          <label className="text-xs">Tipo<select name="dir" defaultValue={row.dir} className={input}><option value="over">Mais de</option><option value="under">Menos de</option></select></label>
          <label className="text-xs">Linha<input name="line" inputMode="decimal" defaultValue={n1(row.line)} className={input} /></label>
          <label className="text-xs">Odd<input name="odds" inputMode="decimal" defaultValue={row.odds ? n1(row.odds) : ''} className={input} /></label>
          <div className="col-span-2 flex gap-2 sm:col-span-5"><Button size="sm" disabled={busy}>Salvar</Button><Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancelar</Button></div>
        </form>
      ) : null}
      {error && <p role="alert" className="mt-2 text-xs text-rose-300">{error}</p>}

      <div className="mt-3 flex items-center gap-1 border-t border-border pt-2">
        <Button type="button" variant="ghost" size="sm" className="-ml-2 px-2" aria-expanded={open} onClick={() => setOpen(x => !x)}><ChevronDown className={cn('mr-1 size-4 transition-transform', open && 'rotate-180')} aria-hidden="true" />Leitura e forma</Button>
        <span className="ml-auto" />
        {!result && !started && !editing && <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setEditing(true)}><Pencil className="size-3.5 sm:mr-1" aria-hidden="true" /><span className="sr-only sm:not-sr-only">Editar</span></Button>}
        <Button type="button" variant="ghost" size="sm" disabled={busy} className="-mr-2 px-2 text-rose-300 hover:text-rose-200" onClick={() => onRemove(row)}><Trash2 className="size-3.5 sm:mr-1" aria-hidden="true" /><span className="sr-only sm:not-sr-only">Remover</span></Button>
      </div>
      {open && <div className="mt-3 space-y-3">
        {!insight ? <p role="status" className="text-sm text-muted-foreground">{error || 'Carregando os jogos do jogador…'}</p> : <>
          <div className="flex flex-wrap items-center gap-2"><StatusBadge status={insight.status} /><span className="text-xs text-muted-foreground">{insight.status ? 'Status na última atualização da ESPN: confira a escalação perto do jogo.' : 'Sem lesão listada pela ESPN.'}</span></div>
          {projection && <ProjectionCard p={projection} market={row.market} />}
          {projection && <FormTiles p={projection} market={row.market} dir={row.dir} line={row.line} />}
        </>}
      </div>}
    </article>
  );
}
