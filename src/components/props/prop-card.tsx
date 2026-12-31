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

const input = 'mt-1.5 min-h-10 w-full min-w-0 rounded-lg border border-input bg-background px-2.5 py-2 text-base tabular-nums text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm';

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
    <article
      id={`prop-${row.id}`}
      aria-labelledby={`prop-name-${row.id}`}
      className="superficie scroll-mt-24 px-4 py-4 target:ring-2 target:ring-ring sm:px-5 sm:py-5"
    >
      <div className="flex min-w-0 items-start gap-3">
        <QuarterRing src={row.headshot} alt={row.athleteName} elapsed={elapsed} tone={tone} className="size-14 sm:size-16" />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <h3 id={`prop-name-${row.id}`} className="min-w-0 text-base font-semibold leading-6 tracking-[-0.025em] sm:text-lg">
              {row.athleteName}
              <PlayerBadge name={row.athleteName} marks={marks} />
            </h3>
            <span className={cn('inline-flex min-w-0 items-center gap-1.5 text-xs font-medium leading-5 tabular-nums [overflow-wrap:anywhere]', stateChip.c, 'border-0 bg-transparent')}>
              <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current"/>
              {stateChip.t}
            </span>
          </div>
          <p className="mt-0.5 text-xs leading-5 tabular-nums text-muted-foreground">
            {row.teamAbbr} {row.home ? 'x' : '@'} {row.opponentName} · {gameWhen(row.gameDate)}
          </p>
        </div>
      </div>

      <p className="mt-4 text-sm font-medium leading-6 tabular-nums">
        {over ? 'Mais de' : 'Menos de'} {n1(row.line)} {word.many}
        <span className="font-normal text-muted-foreground">
          {row.odds ? ` · odd ${n1(row.odds)}` : ''}
          {row.stake ? ` · ${row.bookmaker ?? ''} R$ ${n1(row.stake)}` : ''}
        </span>
      </p>

      <div className="mt-4 min-w-0">
        <div className="flex min-w-0 flex-wrap items-end justify-between gap-x-4 gap-y-2">
          <p className="numero leading-none">
            <strong className={cn('text-[2.5rem] font-semibold tracking-[-0.045em]', tone === 'won' && 'text-ganho', tone === 'lost' && 'text-perda')}>
              {n1(shown)}
            </strong>
            <span className="ml-1 text-xl font-medium text-muted-foreground">
              {over ? `/${prog.target}` : ` de ${Math.max(0, prog.target)}`}
            </span>
            <span className="ml-2 text-xs font-medium text-muted-foreground">{word.short}</span>
          </p>
          {score && <p className="numero pb-1 text-sm font-medium">{score}</p>}
        </div>

        <div className="mt-3 min-w-0">
          {pips ? <div className="flex min-w-0 gap-1" aria-hidden="true">
            {Array.from({ length: pips }, (_, i) => <span
              key={i}
              className={cn('h-1.5 min-w-0 flex-1 rounded-sm transition-colors', i < shown ? (tone === 'lost' ? 'bg-perda' : 'bg-ganho') : 'bg-secondary')}
            />)}
          </div>
            : <div className="h-1.5 overflow-hidden rounded-full bg-secondary" aria-hidden="true">
              <div
                className={cn('h-full max-w-full rounded-full transition-[width] duration-300', !over && prog.current !== null && prog.current > prog.target ? 'bg-perda' : 'bg-ganho', tone === 'lost' && 'bg-perda')}
                style={{ width: `${Math.round((result ? 1 : prog.ratio) * 100)}%` }}
              />
            </div>}
          <p className="mt-2 text-xs leading-5 tabular-nums text-muted-foreground">
            {result ? (result.state === 'manual' ? result.note : `Fez ${propResultText(row, result)}`) : prog.hint}
            {prog.pace !== null ? ` · ritmo ~${n1(prog.pace)} no fim` : ''}
          </p>
        </div>
      </div>

      {editing ? (
        <form onSubmit={e => void save(e)} className="mt-5 grid min-w-0 grid-cols-2 gap-3 border-t pt-4 sm:grid-cols-4">
          <label className="col-span-2 min-w-0 text-sm font-medium sm:col-span-4">
            Mercado
            <select name="market" defaultValue={row.market} className={input}>
              {Object.entries(PROP_MARKETS).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
            </select>
          </label>
          <label className="col-span-2 min-w-0 text-sm font-medium">
            Tipo
            <select name="dir" defaultValue={row.dir} className={input}>
              <option value="over">Mais de</option>
              <option value="under">Menos de</option>
            </select>
          </label>
          <label className="min-w-0 text-sm font-medium">
            Linha
            <input name="line" inputMode="decimal" defaultValue={n1(row.line)} className={input} />
          </label>
          <label className="min-w-0 text-sm font-medium">
            Odd
            <input name="odds" inputMode="decimal" defaultValue={row.odds ? n1(row.odds) : ''} className={input} />
          </label>
          <div className="col-span-2 flex flex-wrap gap-2 sm:col-span-4">
            <Button size="sm" variant="secondary" className="min-h-10" disabled={busy}>Salvar</Button>
            <Button type="button" size="sm" variant="ghost" className="min-h-10" onClick={() => setEditing(false)}>Cancelar</Button>
          </div>
        </form>
      ) : null}

      {error && <p role="alert" className="mt-3 text-sm leading-5 text-perda">{error}</p>}

      <div className="mt-4 flex min-w-0 flex-wrap items-center gap-1 border-t pt-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-ml-2 min-h-10 gap-1.5 px-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-expanded={open}
          onClick={() => setOpen(x => !x)}
        >
          <ChevronDown className={cn('size-4 transition-transform', open && 'rotate-180')} aria-hidden="true" />
          Leitura e forma
        </Button>
        <span className="ml-auto" />
        {!result && !started && !editing && <Button
          type="button"
          variant="ghost"
          size="sm"
          className="min-h-10 min-w-10 gap-1.5 px-2 text-muted-foreground hover:bg-muted hover:text-foreground"
          disabled={busy}
          onClick={() => setEditing(true)}
        >
          <Pencil className="size-4" aria-hidden="true" />
          <span className="sr-only sm:not-sr-only">Editar</span>
        </Button>}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={busy}
          className="-mr-2 ml-1 min-h-10 min-w-10 gap-1.5 px-2 text-muted-foreground hover:bg-perda/5 hover:text-perda"
          onClick={() => onRemove(row)}
        >
          <Trash2 className="size-4" aria-hidden="true" />
          <span className="sr-only sm:not-sr-only">Remover</span>
        </Button>
      </div>

      {open && <div className="mt-3 min-w-0 space-y-5 border-t pt-4">
        {!insight ? <p role="status" className="text-sm leading-5 text-muted-foreground">{error || 'Carregando os jogos do jogador…'}</p> : <>
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <StatusBadge status={insight.status} />
            <span className="min-w-0 text-xs leading-5 text-muted-foreground">
              {insight.status ? 'Status na última atualização da ESPN: confira a escalação perto do jogo.' : 'Sem lesão listada pela ESPN.'}
            </span>
          </div>
          {projection && <ProjectionCard p={projection} market={row.market} />}
          {projection && <FormTiles p={projection} market={row.market} dir={row.dir} line={row.line} />}
        </>}
      </div>}
    </article>
  );
}
