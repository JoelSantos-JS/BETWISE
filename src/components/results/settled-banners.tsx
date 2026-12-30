'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { collection, query, where } from 'firebase/firestore';
import { liveQuery } from '@/lib/live-query';
import { Bot, Trophy, Undo2, X, XCircle } from 'lucide-react';

import { useAuth } from '@/context/auth-context';
import { db } from '@/lib/firebase';
import type { Bet } from '@/lib/types';
import { settledCard, type SettledCard } from '@/lib/props/notice';
import { isFresh, nextCards, noticeKey, NOTICE_FRESH, parseSeen, withSeen } from '@/lib/results/notice-seen';
import { cn } from '@/lib/utils';
import { storedDate } from '@/lib/stored-date';

const SHOW_MS = 15_000; // some sozinho depois de 15 s com a tela à vista
const MAX_CARDS = 3;
const keyOf = (uid: string) => `betwise:avisos-vistos:${uid}`;
// Vale nesta aba mesmo quando o aparelho não deixa guardar.
const memory = new Set<string>();

function readSeen(uid: string): Set<string> {
  let ids: string[] = [];
  try { ids = parseSeen(localStorage.getItem(keyOf(uid))); } catch { /* sem localStorage */ }
  return new Set([...ids, ...memory]);
}

function markSeen(uid: string, key: string) {
  memory.add(key);
  try { localStorage.setItem(keyOf(uid), JSON.stringify({ ids: withSeen(parseSeen(localStorage.getItem(keyOf(uid))), key) })); } catch { /* sem localStorage */ }
}

const asBet = (id: string, data: any): Bet => ({ ...data, id, date: storedDate(data?.date) }) as Bet;

/**
 * Cartões "Deu green!" e "Deu red!" no topo quando o robô fecha uma aposta,
 * pelo app aberto ou pelo servidor com o site fechado. Cada fechamento aparece uma vez, até uma hora depois.
 */
export function SettledBanners() {
  const { user } = useAuth();
  const uid = user?.uid;
  const [cards, setCards] = useState<SettledCard[]>([]);

  useEffect(() => {
    if (!uid) { setCards([]); return; }
    const since = new Date(Date.now() - NOTICE_FRESH).toISOString();
    const q = query(collection(db, 'users', uid, 'bets'), where('autoCheck.settledAt', '>', since));
    return liveQuery(q, snap => {
      const found = snap.docs.map(d => settledCard(asBet(d.id, d.data()))).filter((c): c is SettledCard => !!c);
      setCards(prev => nextCards(prev, found, readSeen(uid), Date.now()));
    }, error => console.warn('Avisos de green e red parados.', error));
  }, [uid]);

  const close = useCallback((key: string) => setCards(prev => prev.filter(c => noticeKey(c) !== key)), []);
  // Conta como mostrado assim que aparece com a tela à vista: recarregar ou fechar a página não repete.
  // false quando outra aba já mostrou, ou quando a tela ficou escondida até o aviso ficar velho.
  const show = useCallback((card: SettledCard) => {
    if (!uid || readSeen(uid).has(noticeKey(card)) || !isFresh(card, Date.now())) return false;
    markSeen(uid, noticeKey(card));
    return true;
  }, [uid]);

  const shown = cards.slice(-MAX_CARDS).reverse();
  if (!shown.length) return null;
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-3 z-[60] mx-auto flex w-full max-w-md flex-col gap-2 px-3">
      {shown.map(card => <Banner key={noticeKey(card)} card={card} onShow={show} onClose={close} />)}
    </div>
  );
}

function Banner({ card, onShow, onClose }: { card: SettledCard; onShow: (card: SettledCard) => boolean; onClose: (key: string) => void }) {
  const left = useRef(SHOW_MS), counted = useRef(false), latest = useRef(card), key = noticeKey(card);
  latest.current = card;
  useEffect(() => {
    const count = () => {
      if (counted.current || document.visibilityState !== 'visible') return;
      counted.current = true;
      if (!onShow(latest.current)) onClose(key);
    };
    count();
    document.addEventListener('visibilitychange', count);
    // Conta o tempo só com a tela à vista, para o aviso não sumir sem ser visto.
    let last = Date.now();
    const tick = window.setInterval(() => {
      const now = Date.now();
      if (document.visibilityState === 'visible') left.current -= now - last;
      last = now;
      if (left.current <= 0) onClose(key);
    }, 500);
    return () => { window.clearInterval(tick); document.removeEventListener('visibilitychange', count); };
  }, [key, onShow, onClose]);

  const Icon = card.tone === 'green' ? Trophy : card.tone === 'red' ? XCircle : Undo2;
  const tone = card.tone === 'green'
    ? { box: 'border-emerald-500/40', icon: 'bg-emerald-500/15 text-emerald-500', amount: 'text-emerald-500' }
    : card.tone === 'red'
      ? { box: 'border-rose-500/40', icon: 'bg-rose-500/15 text-rose-500', amount: 'text-rose-500' }
      : { box: 'border-border', icon: 'bg-muted text-muted-foreground', amount: 'text-muted-foreground' };
  const detail = [card.market, card.event].filter(Boolean).join(' · ');
  return (
    <div role="status" className={cn('pointer-events-auto flex items-start gap-3 rounded-xl border bg-card/95 p-3 text-card-foreground shadow-lg backdrop-blur animate-in fade-in slide-in-from-top-2', tone.box)}>
      <span className={cn('mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full', tone.icon)}>
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">
          {card.headline}
          {card.amount && <span className={cn('ml-1.5 tabular-nums', tone.amount)}>{card.amount}</span>}
        </p>
        {detail && <p className="truncate text-sm text-muted-foreground" title={detail}>{detail}</p>}
        <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
          <Bot className="h-3.5 w-3.5" aria-hidden />
          conferido pelo robô{card.score ? ` · ${card.score}` : ''}
        </p>
      </div>
      <button type="button" onClick={() => onClose(key)} aria-label="Fechar aviso"
        className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
