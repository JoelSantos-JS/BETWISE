'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { collection, deleteDoc, doc, onSnapshot, query, runTransaction, Timestamp, updateDoc, where, writeBatch } from 'firebase/firestore';
import { Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useBets } from '@/context/bet-provider';
import { db } from '@/lib/firebase';
import { brDay, brKickoff, shiftBrDay } from '@/lib/results/auto-check';
import { BETS_CHANGED_EVENT, withoutUndefined } from '@/lib/results/settings';
import { propText, settleProp, type BoxScore, type PlayerProp } from '@/lib/props/model';
import { propBetUpdate } from '@/lib/props/settle-bet';
import type { Bet } from '@/lib/types';
import { PushCard } from '@/components/pwa/push-card';
import { loadBox } from './data';
import { PropCard, type PropRow } from './prop-card';
import { PropForm, type NewProp } from './prop-form';

const MIN = 60_000;
const eventName = (p: PlayerProp) => p.home ? `${p.teamName} x ${p.opponentName}` : `${p.opponentName} x ${p.teamName}`;

/** Props de jogador da NBA na Operação: cadastro com leitura, progresso ao vivo e conferência pelo box score. */
export function PropsPanel({ uid, day, today }: { uid: string; day: string; today: string }) {
  const { bookmakers } = useBets();
  const [rows, setRows] = useState<PropRow[] | null>(null), [error, setError] = useState('');
  const [adding, setAdding] = useState(false), [busy, setBusy] = useState(false), [feedback, setFeedback] = useState('');
  const [boxes, setBoxes] = useState<Record<string, BoxScore>>({});
  const [now, setNow] = useState(() => new Date());
  const settling = useRef(new Set<string>());

  useEffect(() => { const t = window.setInterval(() => setNow(new Date()), 30_000); return () => window.clearInterval(t); }, []);
  useEffect(() => {
    setRows(null); setError('');
    const q = query(collection(db, 'users', uid, 'playerProps'), where('day', '>=', shiftBrDay(day, -3)), where('day', '<=', shiftBrDay(day, 2)));
    return onSnapshot(q, s => setRows(s.docs.map(d => ({ ...d.data(), id: d.id }) as PropRow)), () => setError('Não consegui carregar os props.'));
  }, [uid, day]);

  const shown = useMemo(() => (rows ?? [])
    .filter(r => r.day === day || (day === today && !r.result && r.day > shiftBrDay(today, -3)))
    .sort((a, b) => Number(!!a.result) - Number(!!b.result) || a.gameDate.localeCompare(b.gameDate)), [rows, day, today]);

  // Box score dos jogos em andamento ou perto de começar. Repete a cada 45 s enquanto houver jogo.
  const watched = useMemo(() => [...new Set(shown.filter(r => !r.result && new Date(r.gameDate).getTime() - now.getTime() < 30 * MIN).map(r => r.eventId))], [shown, now]);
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
    for (const r of shown) {
      const box = boxes[r.eventId];
      if (r.result || !box || settling.current.has(r.id)) continue;
      const result = settleProp(r, box, new Date());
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
          const bet = { ...betSnap.data(), id: betSnap.id, date: betSnap.data().date?.toDate?.() ?? new Date() } as Bet;
          t.set(betRef, withoutUndefined({ ...propBetUpdate(bet, r, result), pushPending: false }), { merge: true });
        }
        return true;
      }).then(ok => { if (ok && r.betId) window.dispatchEvent(new Event(BETS_CHANGED_EVENT)); })
        .catch(() => settling.current.delete(r.id));
    }
  }, [shown, boxes, uid]);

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
        : <div className="mt-4 grid gap-3 lg:grid-cols-2">{shown.map(r => <PropCard key={r.id} row={r} box={boxes[r.eventId] ?? null} now={now} busy={busy} onRemove={remove} onEdit={edit} />)}</div>}
      {day === today && <PushCard uid={uid} compact className="mt-4 bg-background/40" />}
    </section>
  );
}
