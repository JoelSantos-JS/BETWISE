// Quadro "Quem deve ganhar": chance de cada time, odd justa, forma, jogadores importantes e desfalques.

import type { MatchTeam, Matchup } from '@/lib/bets/matchup';
import type { Absence } from '@/lib/bets/squad';
import { cn } from '@/lib/utils';

const pct = (x: number) => `${Math.round(x * 100)}%`;
const odd = (n: number) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
const BAR = { team1: 'bg-primary', draw: 'bg-muted-foreground/40', team2: 'bg-amber-500' } as const;

const absenceText = (a: Absence) => `${a.name} (${a.note})`;

function absencesOf(t: MatchTeam) {
  const s = t.squad;
  if (!s?.source) return 'não consegui saber na ESPN';
  if (s.absences.length) {
    const shown = [...s.absences].sort((a, b) => Number(s.counted.includes(b.name)) - Number(s.counted.includes(a.name)) || Number(b.state === 'out') - Number(a.state === 'out'));
    return shown.slice(0, 6).map(absenceText).join(', ') + (shown.length > 6 ? ` e mais ${shown.length - 6}` : '');
  }
  return s.source === 'escalacao' ? 'titulares de costume escalados' : 'nenhum na lista da ESPN';
}

function Team({ t }: { t: MatchTeam }) {
  const row = (label: string, value: string | null | undefined) => value ? <p><span className="text-muted-foreground">{label}:</span> {value}</p> : null;
  return (
    <div className="min-w-0 space-y-2 text-sm leading-6 tabular-nums [overflow-wrap:anywhere]">
      <h5 className="mb-3 text-base font-semibold leading-snug tracking-tight">
        {t.name}
      </h5>

      {row('Últimos jogos', t.record)}
      {row(t.home ? 'Em casa' : 'Fora de casa', t.sideRecord)}
      {row('Média', t.scored)}
      {row('Faltas por jogo', t.fouls)}

      {t.squad && t.squad.keys.length > 0 && (
        <p className="pt-1">
          <span className="text-muted-foreground">Importantes:</span>{' '}
          {t.squad.keys.map((k, i) => (
            <span
              key={k.name}
              className={cn(
                k.state === 'out' && 'text-perda',
                k.state === 'risk' && 'text-aviso'
              )}
            >
              {i > 0 && '; '}{k.name}, {k.text}{k.state === 'out' ? ' (fora)' : k.state === 'risk' ? ' (dúvida)' : ''}
            </span>
          ))}
        </p>
      )}

      {row('Desfalques', absencesOf(t))}
    </div>
  );
}

export function MatchupCard({ data }: { data: Matchup }) {
  return (
    <section
      aria-label="Quem deve ganhar"
      className="min-w-0 space-y-5 border-t pt-5 text-sm leading-6 [overflow-wrap:anywhere]"
    >
      <header className="min-w-0 space-y-1.5">
        <h4 className="text-sm font-medium text-muted-foreground">
          Quem deve ganhar
        </h4>
        <p className="text-lg font-semibold leading-snug tracking-tight sm:text-xl">
          {data.headline}
        </p>
      </header>

      {data.sides && (
        <div className="min-w-0 space-y-3">
          <div className="flex h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
            {data.sides.map(s => (
              <div
                key={s.key}
                className={cn(
                  BAR[s.key],
                  s.key === 'team1' && 'bg-foreground',
                  s.key === 'draw' && 'bg-muted-foreground',
                  s.key === 'team2' && 'bg-chart-4'
                )}
                style={{ width: `${s.chance * 100}%` }}
              />
            ))}
          </div>

          <ul className="min-w-0 divide-y divide-border">
            {data.sides.map(s => (
              <li
                key={s.key}
                className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 py-3 sm:grid-cols-[minmax(0,1fr)_4rem_minmax(0,1.5fr)] sm:gap-x-5"
              >
                <span className="flex min-w-0 items-center gap-2 font-medium">
                  <span
                    className={cn(
                      'size-2 shrink-0 rounded-full',
                      BAR[s.key],
                      s.key === 'team1' && 'bg-foreground',
                      s.key === 'draw' && 'bg-muted-foreground',
                      s.key === 'team2' && 'bg-chart-4'
                    )}
                    aria-hidden="true"
                  />
                  <span className="min-w-0">
                    {s.label}<span className="sr-only">:</span>
                  </span>
                </span>

                <span className="numero text-right text-lg font-semibold">
                  {pct(s.chance)}
                </span>

                <span className="col-span-2 pl-4 text-xs leading-5 text-muted-foreground tabular-nums sm:col-span-1 sm:pl-0 sm:text-right sm:text-sm">
                  odd justa <span className="font-medium text-foreground">{odd(s.fair)}</span>, vale a partir de <span className="font-medium text-foreground">{odd(s.value)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid min-w-0 grid-cols-1 gap-5 border-y py-5 sm:grid-cols-2 sm:gap-6 [&>div+div]:border-t [&>div+div]:pt-5 sm:[&>div+div]:border-l sm:[&>div+div]:border-t-0 sm:[&>div+div]:pl-6 sm:[&>div+div]:pt-0">
        {data.teams.map((t, i) => <Team key={i} t={t} />)}
      </div>

      {(data.reasons.length > 0 || data.headToHead) && (
        <ul className="min-w-0 space-y-1.5">
          {data.reasons.map(r => <li key={r}>{r}</li>)}
          {data.headToHead && <li>{data.headToHead}</li>}
        </ul>
      )}

      {data.notes.length > 0 && (
        <ul className="min-w-0 space-y-1 text-sm leading-5 text-muted-foreground">
          {data.notes.map(n => <li key={n}>{n}</li>)}
        </ul>
      )}

      <p className="text-xs leading-5 text-muted-foreground sm:text-sm">
        Estimativa pelos últimos 10 jogos, casa ou fora e desfalques. Não mede a força dos adversários que cada time enfrentou e não garante resultado.
      </p>
    </section>
  );
}
