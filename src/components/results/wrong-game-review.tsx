'use client';
// Apostas que o robô fechou com um jogo que parece errado (já tinha acabado no registro, ou é de outro time).
// Só mostra; nada muda sem a pessoa tocar em Reabrir ou em "O jogo é esse".
import { useCallback, useEffect, useState } from 'react';
import { collection, doc, getDocs, query, runTransaction, where } from 'firebase/firestore';
import { AlertTriangle } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/auth-context';
import { useToast } from '@/hooks/use-toast';
import { markAllRowsDirty } from '@/lib/all-rows-cache';
import { db } from '@/lib/firebase';
import { betMarket } from '@/lib/props/notice';
import { brKickoff } from '@/lib/results/auto-check';
import { reopenFields, wrongGame } from '@/lib/results/reopen';
import { BET_SAVED_EVENT, BETS_CHANGED_EVENT } from '@/lib/results/settings';
import { storedDate } from '@/lib/stored-date';
import type { Bet } from '@/lib/types';
import { cn } from '@/lib/utils';

const LOOK_BACK = 30 * 24 * 3_600_000;
const FIRST = 10;
const asBet = (id: string, data: any): Bet => ({ ...data, id, date: storedDate(data?.date) }) as Bet;
const when = (iso: string | Date) => brKickoff(new Date(iso)).replace(/^\d{4}-(\d\d)-(\d\d)T/, '$2/$1 às ');
const RESULT: Partial<Record<Bet['status'], string>> = { won: 'Fechada como green', lost: 'Fechada como red', void: 'Fechada como devolvida', pending: 'Parada para conferir à mão' };

export function WrongGameReview({ className }: { className?: string }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const uid = user?.uid;
  const [rows, setRows] = useState<Bet[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [all, setAll] = useState(false);

  const load = useCallback(async () => {
    if (!uid) return [];
    const bets = collection(db, 'users', uid, 'bets');
    const [closed, pending] = await Promise.all([
      getDocs(query(bets, where('autoCheck.settledAt', '>', new Date(Date.now() - LOOK_BACK).toISOString()))),
      getDocs(query(bets, where('status', '==', 'pending'))),
    ]);
    return [...new Map([...closed.docs, ...pending.docs].map(d => [d.id, asBet(d.id, d.data())])).values()]
      .filter(b => wrongGame(b)).sort((a, b) => b.date.getTime() - a.date.getTime());
  }, [uid]);

  useEffect(() => {
    let alive = true;
    const refresh = () => { load().then(r => { if (alive) setRows(r); }).catch(() => { /* sem lista, nada a revisar */ }); };
    setRows([]);
    refresh();
    window.addEventListener(BETS_CHANGED_EVENT, refresh);
    return () => { alive = false; window.removeEventListener(BETS_CHANGED_EVENT, refresh); };
  }, [load]);

  const act = async (bet: Bet, reopen: boolean) => {
    if (!uid || busy) return;
    setBusy(bet.id);
    try {
      const done = await runTransaction(db, async t => {
        const ref = doc(db, 'users', uid, 'bets', bet.id), snap = await t.get(ref);
        const cur = snap.exists() ? asBet(snap.id, snap.data()) : null;
        if (!cur || !wrongGame(cur)) return false;
        if (!reopen) { t.update(ref, { 'autoCheck.gameOk': true }); return true; }
        // Prop ligado sozinho ao jogo errado: o acompanhamento sai junto, para ligar de novo ao jogo certo.
        const tracker = cur.prop?.trackerId ? doc(db, 'users', uid, 'playerProps', cur.prop.trackerId) : null;
        const linked = tracker ? await t.get(tracker) : null;
        t.update(ref, reopenFields(cur));
        if (tracker && linked?.exists() && linked.data()?.linkedFrom === 'bet') t.delete(tracker);
        return true;
      });
      setRows(old => old.filter(b => b.id !== bet.id));
      if (!done) return;
      markAllRowsDirty(uid);
      if (reopen) {
        window.dispatchEvent(new Event(BET_SAVED_EVENT));
        toast({ title: 'Aposta reaberta', description: `"${bet.event}" voltou para pendente. Informe o horário do jogo para ela fechar com o jogo certo.` });
      }
      window.dispatchEvent(new Event(BETS_CHANGED_EVENT));
    } catch {
      toast({ variant: 'destructive', title: 'Não foi possível salvar', description: 'A aposta continua como estava. Tente de novo.' });
    } finally { setBusy(null); }
  };

  if (!rows.length) return null;
  return (
    <section aria-labelledby="wrong-game-title" className={cn('rounded-xl border border-amber-400/40 bg-card p-4', className)}>
      <h2 id="wrong-game-title" className="flex items-center gap-2 text-lg font-semibold"><AlertTriangle className="h-5 w-5 shrink-0 text-amber-400" aria-hidden />Confira o jogo destas apostas ({rows.length})</h2>
      <p className="mt-1 text-sm text-muted-foreground">O robô usou um jogo que pode não ser o da aposta. Reabrir volta a aposta para pendente.</p>
      <ul className="mt-3 divide-y divide-border">
        {rows.slice(0, all ? undefined : FIRST).map(b => (
          <li key={b.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="break-words font-medium">{b.event}</p>
              <p className="break-words text-sm text-muted-foreground">{betMarket(b)} · registrada {when(b.date)}</p>
              <p className="break-words text-sm">{RESULT[b.status] ?? 'Conferida'} com {b.autoCheck?.fixture?.split(' · ')[0] ?? 'outro jogo'}, {when(b.autoCheck!.kickoff!)}{wrongGame(b) === 'antigo' ? ', que acabou antes do registro' : ', que parece ser de outro time'}</p>
            </div>
            <div className="flex shrink-0 gap-2">
              <Button size="sm" disabled={busy !== null} onClick={() => void act(b, true)}>Reabrir</Button>
              <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void act(b, false)}>O jogo é esse</Button>
            </div>
          </li>
        ))}
      </ul>
      {!all && rows.length > FIRST && <Button className="mt-2" size="sm" variant="ghost" onClick={() => setAll(true)}>Mostrar todas</Button>}
    </section>
  );
}
