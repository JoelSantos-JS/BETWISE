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
    <div className="min-w-0 space-y-1 break-words rounded-md border p-3 text-base">
      <p className="text-lg font-semibold leading-snug">{t.name}</p>
      {row('Últimos jogos', t.record)}
      {row(t.home ? 'Em casa' : 'Fora de casa', t.sideRecord)}
      {row('Média', t.scored)}
      {row('Faltas por jogo', t.fouls)}
      {t.squad && t.squad.keys.length > 0 && (
        <p><span className="text-muted-foreground">Importantes:</span>{' '}
          {t.squad.keys.map((k, i) => (
            <span key={k.name} className={cn(k.state === 'out' && 'text-destructive', k.state === 'risk' && 'text-amber-500')}>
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
    <section aria-label="Quem deve ganhar" className="space-y-2 rounded-lg border bg-card p-3 text-base">
      <h4 className="text-sm font-semibold text-muted-foreground">Quem deve ganhar</h4>
      <p className="text-lg font-semibold leading-snug">{data.headline}</p>
      {data.sides && (
        <>
          <div className="flex h-2.5 overflow-hidden rounded-full" aria-hidden="true">
            {data.sides.map(s => <div key={s.key} className={BAR[s.key]} style={{ width: `${s.chance * 100}%` }} />)}
          </div>
          <ul className="space-y-1">
            {data.sides.map(s => (
              <li key={s.key} className="flex flex-wrap items-center gap-x-2">
                <span className={cn('size-2.5 shrink-0 rounded-full', BAR[s.key])} aria-hidden="true" />
                <span>{s.label}: {pct(s.chance)}</span>
                <span className="text-muted-foreground">odd justa {odd(s.fair)}, vale a partir de {odd(s.value)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="grid gap-2 md:grid-cols-2">{data.teams.map((t, i) => <Team key={i} t={t} />)}</div>
      {(data.reasons.length > 0 || data.headToHead) && (
        <ul className="space-y-1">
          {data.reasons.map(r => <li key={r}>{r}</li>)}
          {data.headToHead && <li>{data.headToHead}</li>}
        </ul>
      )}
      {data.notes.length > 0 && <ul className="space-y-1 text-sm text-muted-foreground">{data.notes.map(n => <li key={n}>{n}</li>)}</ul>}
      <p className="text-sm text-muted-foreground">Estimativa pelos últimos 10 jogos, casa ou fora e desfalques. Não mede a força dos adversários que cada time enfrentou e não garante resultado.</p>
    </section>
  );
}
