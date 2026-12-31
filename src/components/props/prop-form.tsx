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

const input = 'min-h-11 w-full min-w-0 rounded-lg border border-input bg-background px-3 py-2.5 text-base tabular-nums text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm';
const label = 'mb-1.5 block text-sm font-medium leading-5 text-foreground';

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
    <form onSubmit={e => void submit(e)} className="min-w-0 space-y-6">
      <div className="grid min-w-0 items-start gap-6 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] xl:gap-8">
        <div className="min-w-0 space-y-5">
          <div className="relative min-w-0">
            <label className={label} htmlFor="prop-player">Jogador (base da NBA)</label>
            <div className="relative min-w-0">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <input
                id="prop-player"
                autoComplete="off"
                value={q}
                placeholder="Digite o nome, ex.: Haliburton"
                className={input + ' pl-10 pr-10'}
                aria-busy={searching}
                aria-controls={results.length > 0 ? 'prop-player-results' : undefined}
                onChange={e => { setQ(e.target.value); if (player) { setPlayer(null); setInsight(null); } }}
              />
              {searching && <span role="status" className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground">
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                <span className="sr-only">Buscando jogadores…</span>
              </span>}
            </div>
            {results.length > 0 && (
              <ul id="prop-player-results" aria-label="Jogadores encontrados" className="absolute z-20 mt-1 max-h-72 w-full min-w-0 overflow-y-auto overscroll-contain rounded-xl border bg-popover p-1 shadow-lg">
                {results.map(p => <li key={p.id} className="min-w-0">
                  <button type="button" onClick={() => pick(p)} className="flex min-h-12 w-full min-w-0 items-center gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-muted focus-visible:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                    {p.headshot ? <img src={p.headshot} alt="" className="size-9 shrink-0 rounded-full bg-muted object-cover object-top" /> : <span className="size-9 shrink-0 rounded-full bg-muted" />}
                    <span className="min-w-0 [overflow-wrap:anywhere]">
                      <span className="block text-sm font-medium leading-5">{p.name}</span>
                      <span className="block text-xs leading-5 text-muted-foreground">{p.teamName}{p.jersey ? ` · camisa ${p.jersey}` : ''}</span>
                    </span>
                  </button>
                </li>)}
              </ul>
            )}
            {q.trim().length >= 3 && !searching && !player && !results.length && <p role="status" className="mt-2 text-xs leading-5 text-muted-foreground">Nenhum jogador da NBA com esse nome.</p>}
          </div>

          {player && (
            <div className="flex min-w-0 flex-wrap items-center gap-3">
              {player.headshot && <img src={player.headshot} alt="" className="size-12 shrink-0 rounded-full bg-muted object-cover object-top" />}
              <div className="min-w-0 flex-1 basis-36 text-sm">
                <p className="font-semibold leading-5">{player.name}</p>
                <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{player.teamName}{player.jersey ? ` · camisa ${player.jersey}` : ''}</p>
                <p role="status" className="mt-1 text-xs font-medium leading-5 tabular-nums text-foreground">
                  {!insight ? 'Buscando o próximo jogo…' : next ? `Próximo jogo: ${next.home ? 'x' : '@'} ${next.opponentName} · ${gameWhen(next.date)}${next.state === 'in' ? ' · ao vivo' : ''}` : 'Sem jogo marcado na ESPN'}
                </p>
              </div>
              {insight && <StatusBadge status={insight.status} />}
            </div>
          )}

          <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-4">
            <label className="col-span-2 block min-w-0">
              <span className={label}>Mercado</span>
              <select value={market} onChange={e => setMarket(e.target.value as PropMarket)} className={input}>
                {Object.entries(PROP_MARKETS).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
              </select>
            </label>
            <label className="col-span-2 block min-w-0">
              <span className={label}>Tipo</span>
              <select value={dir} onChange={e => setDir(e.target.value as PropDir)} className={input}>
                <option value="over">Mais de</option>
                <option value="under">Menos de</option>
              </select>
            </label>
            <label className="block min-w-0 sm:col-span-2">
              <span className={label}>Linha</span>
              <input inputMode="decimal" value={lineText} onChange={e => setLine(e.target.value)} placeholder="2,5" className={input} />
            </label>
            <label className="block min-w-0 sm:col-span-2">
              <span className={label}>Odd</span>
              <input inputMode="decimal" value={oddsText} onChange={e => setOdds(e.target.value)} placeholder="1,85" className={input} />
            </label>
          </div>

          <div className="min-w-0 border-t pt-5">
            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block min-w-0">
                <span className={label}>Casa</span>
                <select value={house} onChange={e => setHouse(e.target.value)} className={input}>
                  <option value="">Só acompanhar</option>
                  {bookmakers.filter(b => b.directoryActive !== false).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </label>
              {house && <label className="block min-w-0">
                <span className={label}>Stake (R$)</span>
                <input inputMode="decimal" value={stakeText} onChange={e => setStake(e.target.value)} placeholder="20,00" className={input} />
              </label>}
            </div>
            {house && <p className="mt-2 text-xs leading-5 text-muted-foreground">Com casa e stake, a aposta entra no histórico como pendente e é conferida sozinha pelo box score.</p>}
          </div>
        </div>

        {projection && <div className="min-w-0 space-y-6 border-t pt-5 xl:border-l xl:border-t-0 xl:pl-8 xl:pt-0">
          <ProjectionCard p={projection} market={market} />
          {projection && line !== null && <FormTiles p={projection} market={market} dir={dir} line={line} />}
        </div>}
      </div>

      {error && <p role="alert" className="text-sm leading-5 text-perda">{error}</p>}

      <div className="flex min-w-0 justify-end border-t pt-5">
        <Button className="min-h-11 w-full gap-2 sm:w-auto sm:px-6" size="lg" disabled={busy || !insight}>
          {busy && <Loader2 aria-hidden="true" className="size-4 animate-spin"/>}
          {busy ? 'Salvando…' : 'Acompanhar no painel'}
        </Button>
      </div>
    </form>
  );
}
