'use client';
/* eslint-disable @next/next/no-img-element */

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Loader2, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Bookmaker } from '@/lib/types';
import type { NbaPlayer, PlayerInsight } from '@/lib/props/espn-nba';
import { projectProp, PROP_MARKETS, type PlayerProp, type PropDir, type PropMarket } from '@/lib/props/model';
import { FormTiles, ProjectionCard, StatusBadge } from './insight';
import { gameWhen, loadInsight, parseNum, searchNba } from './data';

const input = 'w-full min-w-0 rounded-lg border border-input bg-background px-2.5 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const label = 'text-[11px] font-bold uppercase tracking-wide text-primary';

export type NewProp = { prop: PlayerProp; bookmaker: Bookmaker | null; stake: number | null };

/** Cadastro de um prop: busca o jogador na base da NBA, acha o próximo jogo e mostra a leitura antes de salvar. */
export function PropForm({ bookmakers, busy, onSave }: { bookmakers: Bookmaker[]; busy: boolean; onSave: (p: NewProp) => Promise<boolean> }) {
  const [q, setQ] = useState(''), [results, setResults] = useState<NbaPlayer[]>([]), [searching, setSearching] = useState(false);
  const [player, setPlayer] = useState<NbaPlayer | null>(null), [insight, setInsight] = useState<PlayerInsight | null>(null);
  const [market, setMarket] = useState<PropMarket>('points'), [dir, setDir] = useState<PropDir>('over');
  const [lineText, setLine] = useState(''), [oddsText, setOdds] = useState(''), [house, setHouse] = useState(''), [stakeText, setStake] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const term = q.trim();
    if (player || term.length < 3) { setResults([]); return; }
    let alive = true;
    const t = window.setTimeout(() => {
      setSearching(true);
      searchNba(term).then(r => alive && setResults(r.slice(0, 8))).catch(() => alive && setResults([])).finally(() => alive && setSearching(false));
    }, 350);
    return () => { alive = false; window.clearTimeout(t); };
  }, [q, player]);

  function pick(p: NbaPlayer) {
    setPlayer(p); setQ(p.name); setResults([]); setInsight(null); setError('');
    loadInsight(p.id, p.teamId).then(setInsight).catch(e => setError(e.message));
  }

  const line = parseNum(lineText), odds = parseNum(oddsText), stake = parseNum(stakeText);
  const next = insight?.next ?? null;
  const projection = useMemo(() => insight && line !== null
    ? projectProp({ games: insight.games, market, dir, line, odds, home: next?.home ?? null, status: insight.status }) : null,
  [insight, market, dir, line, odds, next?.home]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!player || !insight) return setError('Escolha o jogador na lista.');
    if (!next || next.state === 'post') return setError('Não achei o próximo jogo deste time na ESPN.');
    if (line === null || line < 0 || line > 150) return setError('Coloca a linha da aposta, ex.: 2,5.');
    if (odds === null || odds <= 1) return setError('Coloca a odd, ex.: 1,85.');
    const bk = bookmakers.find(b => b.id === house) ?? null;
    if (bk && (stake === null || stake <= 0)) return setError('Coloca o valor apostado, ou escolha "Só acompanhar".');
    setError('');
    const ok = await onSave({
      prop: {
        league: 'nba', athleteId: player.id, athleteName: player.name, headshot: player.headshot, jersey: player.jersey,
        teamId: player.teamId, teamAbbr: player.teamAbbr, teamName: player.teamName, opponentName: next.opponentName, opponentAbbr: next.opponentAbbr,
        home: next.home, eventId: next.eventId, gameDate: next.date, market, dir, line, odds,
      },
      bookmaker: bk, stake: bk ? stake : null,
    });
    if (ok) { setPlayer(null); setQ(''); setInsight(null); setLine(''); setOdds(''); setStake(''); }
  }

  return (
    <form onSubmit={e => void submit(e)} className="space-y-3">
      <div className="relative">
        <label className={label} htmlFor="prop-player">Jogador (base da NBA)</label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" aria-hidden="true" />
          <input id="prop-player" autoComplete="off" value={q} placeholder="Digite o nome, ex.: Haliburton" className={input + ' pl-8'}
            onChange={e => { setQ(e.target.value); if (player) { setPlayer(null); setInsight(null); } }} />
          {searching && <Loader2 className="absolute right-2.5 top-2.5 size-4 animate-spin text-muted-foreground" aria-hidden="true" />}
        </div>
        {results.length > 0 && (
          <ul role="listbox" className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-xl border bg-popover p-1 shadow-xl">
            {results.map(p => <li key={p.id}><button type="button" onClick={() => pick(p)} className="flex w-full items-center gap-2 rounded-lg p-2 text-left hover:bg-muted focus-visible:bg-muted focus-visible:outline-none">
              {p.headshot ? <img src={p.headshot} alt="" className="size-8 rounded-full bg-muted object-cover object-top" /> : <span className="size-8 rounded-full bg-muted" />}
              <span className="min-w-0"><span className="block truncate text-sm font-semibold">{p.name}</span><span className="block text-xs text-muted-foreground">{p.teamName}{p.jersey ? ` · camisa ${p.jersey}` : ''}</span></span>
            </button></li>)}
          </ul>
        )}
        {q.trim().length >= 3 && !searching && !player && !results.length && <p className="mt-1 text-xs text-muted-foreground">Nenhum jogador da NBA com esse nome.</p>}
      </div>

      {player && (
        <div className="flex items-center gap-3 rounded-xl border border-amber-200/20 bg-amber-200/[0.05] p-3">
          {player.headshot && <img src={player.headshot} alt="" className="size-11 rounded-full border-2 border-amber-300 bg-muted object-cover object-top" />}
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-bold">{player.name}</p>
            <p className="text-xs text-muted-foreground">{player.teamName}{player.jersey ? ` · camisa ${player.jersey}` : ''}</p>
            <p className="text-xs font-semibold text-amber-200">{!insight ? 'Buscando o próximo jogo…' : next ? `Próximo jogo: ${next.home ? 'x' : '@'} ${next.opponentName} · ${gameWhen(next.date)}${next.state === 'in' ? ' · ao vivo' : ''}` : 'Sem jogo marcado na ESPN'}</p>
          </div>
          {insight && <StatusBadge status={insight.status} />}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <label className="col-span-2 block"><span className={label}>Mercado</span><select value={market} onChange={e => setMarket(e.target.value as PropMarket)} className={input}>{Object.entries(PROP_MARKETS).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}</select></label>
        <label className="block"><span className={label}>Tipo</span><select value={dir} onChange={e => setDir(e.target.value as PropDir)} className={input}><option value="over">Mais de</option><option value="under">Menos de</option></select></label>
        <label className="block"><span className={label}>Linha</span><input inputMode="decimal" value={lineText} onChange={e => setLine(e.target.value)} placeholder="2,5" className={input} /></label>
        <label className="block"><span className={label}>Odd</span><input inputMode="decimal" value={oddsText} onChange={e => setOdds(e.target.value)} placeholder="1,85" className={input} /></label>
        <label className="block"><span className={label}>Casa</span><select value={house} onChange={e => setHouse(e.target.value)} className={input}><option value="">Só acompanhar</option>{bookmakers.filter(b => b.directoryActive !== false).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        {house && <label className="block"><span className={label}>Stake (R$)</span><input inputMode="decimal" value={stakeText} onChange={e => setStake(e.target.value)} placeholder="20,00" className={input} /></label>}
      </div>
      {house && <p className="text-xs text-muted-foreground">Com casa e stake, a aposta entra no histórico como pendente e é conferida sozinha pelo box score.</p>}

      {projection && <ProjectionCard p={projection} market={market} />}
      {projection && line !== null && <FormTiles p={projection} market={market} dir={dir} line={line} />}
      {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
      <Button className="w-full" size="lg" disabled={busy || !insight}>{busy ? 'Salvando…' : 'Acompanhar no painel'}</Button>
    </form>
  );
}
