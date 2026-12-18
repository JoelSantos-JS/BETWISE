'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { collection, deleteDoc, doc, getDocs, query, runTransaction, Timestamp, updateDoc, where, writeBatch } from 'firebase/firestore';
import { Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useBets } from '@/context/bet-provider';
import { db } from '@/lib/firebase';
import { liveQuery } from '@/lib/live-query';
import { brDay, brKickoff, shiftBrDay } from '@/lib/results/auto-check';
import { parseMarket } from '@/lib/results/market';
import { BETS_CHANGED_EVENT, withoutUndefined } from '@/lib/results/settings';
import { lineDecided, PROP_MARKETS, propText, settleProp, type BoxScore, type PlayerProp, type PropMarket } from '@/lib/props/model';
import { propBetUpdate, trackerForBet } from '@/lib/props/settle-bet';
import { parsePropText, propCandidate, shouldRetryLink } from '@/lib/props/parse';
import type { Bet } from '@/lib/types';
import type { FickleMarks } from '@/lib/bets/fickle';
import { PushCard } from '@/components/pwa/push-card';
import { linkBet, loadBox } from './data';
import { PropCard, type PropRow } from './prop-card';
import { PropForm, type NewProp } from './prop-form';
import { PropsStrip } from './props-strip';
import { visibleProps } from '@/lib/props/visible';
import { wakeServer } from '@/lib/results/wake';
import { storedDate } from '@/lib/stored-date';

const MIN = 60_000;
const PICKS: PropMarket[] = ['points', 'rebounds', 'assists', 'threes', 'pr', 'pa', 'ra', 'pra', 'steals', 'blocks', 'dd', 'td'];
const eventName = (p: PlayerProp) => p.home ? `${p.teamName} x ${p.opponentName}` : `${p.opponentName} x ${p.teamName}`;

/** Props de jogador da NBA na Operação: cadastro com leitura, progresso ao vivo e conferência pelo box score. */
export function PropsPanel({ uid, day, today, marks = null }: { uid: string; day: string; today: string; marks?: FickleMarks | null }) {
  const { bookmakers } = useBets();
  const [rows, setRows] = useState<PropRow[] | null>(null), [error, setError] = useState('');
  const [adding, setAdding] = useState(false), [busy, setBusy] = useState(false), [feedback, setFeedback] = useState('');
  const [boxes, setBoxes] = useState<Record<string, BoxScore>>({});
  const [now, setNow] = useState(() => new Date());
  const [openRows, setOpenRows] = useState<PropRow[]>([]);
  const [pending, setPending] = useState<Bet[]>([]), [pendingRound, setPendingRound] = useState(0);
  const settling = useRef(new Set<string>()), linking = useRef(new Set<string>());

  useEffect(() => { const t = window.setInterval(() => setNow(new Date()), 30_000); return () => window.clearInterval(t); }, []);
  useEffect(() => {
    setRows(null); setError('');
    const q = query(collection(db, 'users', uid, 'playerProps'), where('day', '>=', shiftBrDay(day, -3)), where('day', '<=', shiftBrDay(day, 2)));
    return liveQuery(q, s => { setError(''); setRows(s.docs.map(d => ({ ...d.data(), id: d.id }) as PropRow)); }, () => setError('Não consegui carregar os props. Tento de novo sozinho.'));
  }, [uid, day]);

  // Props ainda abertos de qualquer dia (inclui apostas antigas ligadas agora), só na visão de hoje.
  useEffect(() => {
    if (day !== today) { setOpenRows([]); return; }
    const q = query(collection(db, 'users', uid, 'playerProps'), where('result', '==', null));
    return liveQuery(q, s => setOpenRows(s.docs.map(d => ({ ...d.data(), id: d.id }) as PropRow)));
  }, [uid, day, today]);

  // Apostas pendentes já registradas: as que forem prop de jogador entram no painel sozinhas.
  useEffect(() => {
    const again = () => setPendingRound(x => x + 1);
    window.addEventListener(BETS_CHANGED_EVENT, again);
    return () => window.removeEventListener(BETS_CHANGED_EVENT, again);
  }, []);
  useEffect(() => {
    let alive = true;
    getDocs(query(collection(db, 'users', uid, 'bets'), where('status', '==', 'pending')))
      .then(s => { if (alive) setPending(s.docs.map(d => ({ ...d.data(), id: d.id, date: storedDate(d.data().date) }) as Bet)); })
      .catch(() => { /* sem lista, nada a ligar */ });
    return () => { alive = false; };
  }, [uid, pendingRound]);
  useEffect(() => {
    const now0 = new Date();
    const todo = pending.map(b => ({ b, c: propCandidate(b) })).filter(x => x.c && x.c.market && !linking.current.has(x.b.id) && shouldRetryLink(x.b.propLink, x.c, now0));
    if (!todo.length) return;
    todo.forEach(x => linking.current.add(x.b.id));
    (async () => {
      let changed = false;
      for (const { b, c } of todo) {
        const r = await linkBet(c!).catch(() => ({ ok: false as const, reason: 'fonte', note: 'A ESPN não respondeu agora.' }));
        const betRef = doc(db, 'users', uid, 'bets', b.id), trackerRef = doc(collection(db, 'users', uid, 'playerProps'));
        await runTransaction(db, async t => {
          const fresh = await t.get(betRef);
          if (!fresh.exists()) return;
          const cur = { ...fresh.data(), id: fresh.id, date: storedDate(fresh.data().date) } as Bet;
          if (propCandidate(cur)?.terms !== c!.terms) return;
          if (r.ok) { const made = trackerForBet(r.prop, cur, trackerRef.id); t.set(trackerRef, withoutUndefined(made.tracker)); t.set(betRef, withoutUndefined(made.bet), { merge: true }); }
          else t.set(betRef, { propLink: { reason: r.reason, note: r.note, terms: c!.terms, at: new Date().toISOString() } }, { merge: true });
          changed = true;
        }).catch(() => { /* tenta de novo na próxima abertura */ });
        linking.current.delete(b.id);
      }
      if (changed) setPendingRound(x => x + 1);
    })();
  }, [pending, uid]);

  const unlinked = useMemo(() => pending.filter(b => !b.prop && b.type === 'single').flatMap(b => {
    const c = propCandidate(b);
    if (c && !c.market) return [{ b, note: 'O texto não diz o mercado. Escolha qual é:', pick: true }];
    if (c && b.propLink?.terms === c.terms) return [{ b, note: b.propLink.note, pick: false }];
    // Vencedor, handicap e total do jogo não são de jogador: ficam no Ao vivo.
    if (!c && /basquete|basket|nba/i.test(b.sport ?? '') && !parsePropText(b.betType) && !parseMarket(b.betType ?? '', b.event ?? '')) return [{ b, note: 'Não reconheci jogador e linha no texto.', pick: false }];
    return [];
  }), [pending]);

  // Tudo o que ainda pode precisar do box score: abertos de qualquer dia e os do dia escolhido.
  const tracked = useMemo(() => [...new Map([...(rows ?? []), ...openRows].map(r => [r.id, r])).values()]
    .filter(r => r.day === day || (day === today && !r.result))
    .sort((a, b) => Number(!!a.result) - Number(!!b.result) || a.gameDate.localeCompare(b.gameDate)), [rows, openRows, day, today]);
  const shown = useMemo(() => visibleProps(tracked, day, today, now.getTime()), [tracked, day, today, now]);

  // Box score dos jogos em andamento ou perto de começar. Repete a cada 45 s enquanto houver jogo.
  const watched = useMemo(() => [...new Set(tracked.filter(r => !r.result && new Date(r.gameDate).getTime() - now.getTime() < 30 * MIN).map(r => r.eventId))], [tracked, now]);
  const watchKey = watched.join(',');
  useEffect(() => {
    if (!watched.length) return;
    let alive = true, timer = 0;
    const tick = async () => {
      const got = await Promise.all(watched.map(id => loadBox(id).catch(() => null)));
      if (!alive) return;
      setBoxes(old => { const n = { ...old }; got.forEach(b => { if (b) n[b.eventId] = b; }); return n; });
      timer = window.setTimeout(tick, 45_000);
    };
    void tick();
    return () => { alive = false; window.clearTimeout(timer); };
  }, [watchKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Jogo acabou: grava o resultado do prop e da aposta ligada. O aviso no celular sai pelo servidor.
  useEffect(() => {
    for (const r of tracked) {
      const box = boxes[r.eventId];
      if (r.result || !box || settling.current.has(r.id)) continue;
      // Linha já decidida ao vivo: marca a hora e fecha no intervalo do quarto ou na próxima leitura, 3 min depois.
      if (!r.hitAt && lineDecided(r, box)) {
        const hitAt = new Date().toISOString();
        r.hitAt = hitAt;
        void updateDoc(doc(db, 'users', uid, 'playerProps', r.id), { hitAt }).catch(() => { r.hitAt = null; });
      }
      const result = settleProp(r, box, new Date(), r.hitAt);
      if (!result) continue;
      settling.current.add(r.id);
      const ref = doc(db, 'users', uid, 'playerProps', r.id);
      runTransaction(db, async t => {
        const fresh = await t.get(ref);
        if (!fresh.exists() || fresh.data().result != null) return false;
        const betRef = r.betId ? doc(db, 'users', uid, 'bets', r.betId) : null;
        const betSnap = betRef ? await t.get(betRef) : null;
        t.set(ref, { result, pushPending: true }, { merge: true });
        if (betRef && betSnap?.exists() && betSnap.data().status === 'pending') {
          const bet = { ...betSnap.data(), id: betSnap.id, date: storedDate(betSnap.data().date) } as Bet;
          t.set(betRef, withoutUndefined({ ...propBetUpdate(bet, r, result), pushPending: false }), { merge: true });
        }
        return true;
      }).then(ok => { if (ok) wakeServer(uid); if (ok && r.betId) window.dispatchEvent(new Event(BETS_CHANGED_EVENT)); })
        .catch(() => settling.current.delete(r.id));
    }
  }, [tracked, boxes, uid]);

  // Mercado que faltava no texto: grava na aposta (o texto fica como está) e ela entra no painel.
  async function pickMarket(b: Bet, market: PropMarket) {
    setBusy(true); setFeedback('');
    try { await updateDoc(doc(db, 'users', uid, 'bets', b.id), { propMarket: market }); setPendingRound(x => x + 1); setFeedback(`${PROP_MARKETS[market].label} salvo. Procurando o jogo na ESPN…`); }
    catch { setFeedback('Não consegui salvar o mercado.'); }
    finally { setBusy(false); }
  }

  async function save({ prop, bookmaker, stake }: NewProp) {
    setBusy(true); setFeedback('');
    try {
      const propRef = doc(collection(db, 'users', uid, 'playerProps'));
      const batch = writeBatch(db);
      let betId: string | null = null;
      if (bookmaker && stake) {
        const betRef = doc(collection(db, 'users', uid, 'bets'));
        betId = betRef.id;
        const bet: Omit<Bet, 'id' | 'date'> = {
          type: 'single', sport: 'Basquete', event: eventName(prop), betType: propText(prop), bookmaker: bookmaker.name, bookmakerId: bookmaker.id,
          stake, odds: prop.odds ?? null, status: 'pending', tipKickoff: brKickoff(new Date(prop.gameDate)), cashbackValue: 0, cashbackMode: 'percent',
          prop: { ...prop, trackerId: propRef.id },
        };
        batch.set(betRef, withoutUndefined({ ...bet, date: Timestamp.fromDate(new Date()) }));
      }
      batch.set(propRef, withoutUndefined({ ...prop, day: brDay(new Date(prop.gameDate)), betId, bookmaker: bookmaker?.name ?? null, stake: betId ? stake : null, result: null, createdAt: new Date().toISOString() }));
      await batch.commit();
      wakeServer(uid);
      if (betId) window.dispatchEvent(new Event(BETS_CHANGED_EVENT));
      setFeedback(betId ? 'Prop no painel e aposta registrada como pendente.' : 'Prop no painel.');
      setAdding(false);
      return true;
    } catch { setFeedback('Não consegui salvar o prop.'); return false; }
    finally { setBusy(false); }
  }

  async function edit(row: PropRow, values: Pick<PlayerProp, 'market' | 'dir' | 'line' | 'odds'>) {
    setBusy(true); setFeedback('');
    try {
      const next = { ...row, ...values };
      await runTransaction(db, async t => {
        const betRef = row.betId ? doc(db, 'users', uid, 'bets', row.betId) : null;
        const betSnap = betRef ? await t.get(betRef) : null;
        t.update(doc(db, 'users', uid, 'playerProps', row.id), values);
        if (betRef && betSnap?.exists() && betSnap.data().status === 'pending') {
          const { id: _id, day: _day, betId: _b, result: _r, bookmaker: _bk, stake: _s, ...core } = next;
          t.update(betRef, { betType: propText(next), odds: values.odds, prop: withoutUndefined({ ...core, trackerId: row.id }) });
        }
      });
      if (row.betId) window.dispatchEvent(new Event(BETS_CHANGED_EVENT));
      setFeedback('Prop atualizado.');
      return true;
    } catch { setFeedback('Não consegui atualizar o prop.'); return false; }
    finally { setBusy(false); }
  }

  async function remove(row: PropRow) {
    const text = row.betId && !row.result
      ? 'Remover este prop do painel? A aposta continua no histórico como pendente e é conferida do mesmo jeito.'
      : 'Remover este prop do painel?';
    if (!window.confirm(text)) return;
    setBusy(true); setFeedback('');
    try { await deleteDoc(doc(db, 'users', uid, 'playerProps', row.id)); setFeedback('Prop removido do painel.'); }
    catch { setFeedback('Não consegui remover.'); }
    finally { setBusy(false); }
  }

  const live = shown.filter(r => !r.result && boxes[r.eventId]?.state === 'in').length;
  return (
    <section aria-labelledby="op-props" className="rounded-2xl border bg-card p-4 text-card-foreground sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="op-props" className="text-lg font-semibold">Props de jogadores · NBA</h2>
          <p className="text-sm text-muted-foreground">Leitura antes do jogo, progresso ao vivo e conferência pelo box score da ESPN.{live ? ` ${live} ao vivo agora.` : ''}</p>
        </div>
        <Button type="button" variant={adding ? 'ghost' : 'default'} onClick={() => setAdding(x => !x)}>{adding ? <><X className="mr-1 size-4" aria-hidden="true" />Fechar</> : <><Plus className="mr-1 size-4" aria-hidden="true" />Novo prop</>}</Button>
      </div>
      <p role="status" aria-live="polite" className={feedback ? 'mt-2 text-sm text-primary' : 'sr-only'}>{feedback}</p>
      {adding && <div className="mt-4 rounded-2xl border border-border bg-background/40 p-3 sm:p-4"><PropForm bookmakers={bookmakers} busy={busy} onSave={save} /></div>}
      {error ? <p role="alert" className="mt-3 text-sm text-rose-300">{error}</p>
        : !rows ? <p role="status" className="mt-3 text-sm text-muted-foreground">Carregando os props…</p>
        : !shown.length ? <p className="mt-3 text-sm text-muted-foreground">Nenhum prop {day === today ? 'aberto ou de hoje' : 'neste dia'}.</p>
        : <>{shown.length > 1 && <PropsStrip rows={shown} boxes={boxes} />}<div className="mt-4 grid gap-3 lg:grid-cols-2">{shown.map(r => <PropCard key={r.id} row={r} box={boxes[r.eventId] ?? null} now={now} busy={busy} onRemove={remove} onEdit={edit} marks={marks} />)}</div></>}
      {day === today && unlinked.length > 0 && (
        <details className="mt-4 rounded-xl border border-amber-400/30 bg-amber-400/5 p-3 text-sm">
          <summary className="cursor-pointer font-semibold text-amber-200">{unlinked.length === 1 ? '1 aposta de jogador pendente ficou fora do painel' : `${unlinked.length} apostas de jogador pendentes ficaram fora do painel`}</summary>
          <ul className="mt-2 space-y-2">{unlinked.map(({ b, note, pick }) => <li key={b.id}><span className="font-medium">{b.betType}</span>{b.event ? <span className="text-muted-foreground"> · {b.event}</span> : null}<br /><span className="text-xs text-muted-foreground">{note}</span>
            {pick && <div className="mt-1 flex flex-wrap gap-1">{PICKS.map(m => <Button key={m} type="button" size="sm" variant="outline" disabled={busy} onClick={() => void pickMarket(b, m)}>{PROP_MARKETS[m].label}</Button>)}</div>}</li>)}</ul>
          <p className="mt-2 text-xs text-muted-foreground">Ao escolher o mercado ou corrigir o texto em Minhas apostas, a aposta entra no painel sozinha.</p>
        </details>
      )}
      {day === today && <PushCard uid={uid} compact className="mt-4 bg-background/40" />}
    </section>
  );
}
