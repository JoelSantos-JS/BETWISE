'use client';

import { useEffect, useRef } from 'react';
import { collection, doc, getDoc, getDocs, query, setDoc, where } from 'firebase/firestore';

import { useAuth } from '@/context/auth-context';
import { useToast } from '@/hooks/use-toast';
import { db } from '@/lib/firebase';
import type { Bet } from '@/lib/types';
import type { Fixture } from '@/lib/results/fixtures';
import { applyFixtures, betTerms, planCheck } from '@/lib/results/auto-check';
import { BET_SAVED_EVENT, BETS_CHANGED_EVENT, RESULTS_SETTINGS_EVENT, readResultsSettings, withoutUndefined, type ResultsSettings } from '@/lib/results/settings';

const MIN = 60_000;
const MAX_SLEEP = 15 * MIN;
const MIN_SLEEP = 30_000;
const DAY_CACHE = 10 * MIN;
const DAYS_PER_RUN = 6; // football-data grátis: 10 consultas por minuto.
const money = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/**
 * Confere sozinho as apostas pendentes de futebol enquanto o app está aberto.
 * Descobre o horário de cada jogo, espera o fim e grava green, red ou devolvida.
 */
export function AutoSettleRunner() {
  const { user } = useAuth();
  const { toast } = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const uid = user?.uid;

  useEffect(() => {
    if (!uid) return;
    let alive = true, running = false, locked = false, timer: number | undefined;
    const days = new Map<string, { at: number; fixtures: Fixture[] }>();
    const lockKey = `betwise:auto-check-lock:${uid}`;

    const schedule = (ms: number) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void run(), Math.min(MAX_SLEEP, Math.max(MIN_SLEEP, ms)));
    };

    // Só uma aba confere por vez.
    const takeLock = () => {
      try {
        const held = Number(localStorage.getItem(lockKey) ?? 0);
        if (held > Date.now()) return false;
        localStorage.setItem(lockKey, String(Date.now() + 2 * MIN));
      } catch { /* Sem storage: segue sem trava. */ }
      return true;
    };
    const dropLock = () => { try { localStorage.removeItem(lockKey); } catch { /* ok */ } };

    const fixturesOf = async (settings: ResultsSettings, day: string) => {
      const key = `${settings.provider}:${day}`;
      const hit = days.get(key);
      if (hit && Date.now() - hit.at < DAY_CACHE) return hit.fixtures;
      const res = await fetch('/api/resultados', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: settings.provider, token: settings.token, day }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw Object.assign(new Error(body?.error ?? 'Falha na fonte'), { status: res.status });
      const fixtures = Array.isArray(body?.fixtures) ? body.fixtures as Fixture[] : [];
      days.set(key, { at: Date.now(), fixtures });
      return fixtures;
    };

    const run = async () => {
      if (!alive || running || document.visibilityState === 'hidden') return schedule(MAX_SLEEP);
      running = true;
      let sleep = MAX_SLEEP;
      try {
        const settings = readResultsSettings((await getDoc(doc(db, 'users', uid, 'settings', 'results'))).data());
        if (!settings.enabled || !(locked = takeLock())) return;
        const snap = await getDocs(query(collection(db, 'users', uid, 'bets'), where('status', '==', 'pending')));
        const now = new Date();
        const work: { bet: Bet; days: string[] }[] = [];
        for (const row of snap.docs) {
          const bet = { ...row.data(), id: row.id } as Bet;
          const plan = planCheck(bet, now);
          if (plan.action === 'wait') sleep = Math.min(sleep, plan.at.getTime() - now.getTime());
          else if (plan.action === 'lookup') work.push({ bet, days: plan.days });
          else if (plan.action === 'result') work.push({ bet, days: [plan.day] });
        }
        const wanted = [...new Set(work.flatMap(w => w.days))].sort().slice(0, DAYS_PER_RUN);
        const loaded = new Map<string, Fixture[]>();
        for (const day of wanted) {
          try { loaded.set(day, await fixturesOf(settings, day)); }
          catch (e: any) {
            if (e?.status === 429) { sleep = Math.min(sleep, 2 * MIN); break; }
            if (e?.status === 400 || (e?.status === 502 && /chave/i.test(e.message))) {
              toastRef.current({ variant: 'destructive', title: 'Conferência automática parada', description: e.message });
              return;
            }
          }
        }
        if (work.some(w => w.days.some(d => !loaded.has(d)))) sleep = Math.min(sleep, 2 * MIN);
        let changed = false;
        for (const { bet, days: needed } of work) {
          if (!alive || needed.some(d => !loaded.has(d))) continue;
          const update = applyFixtures(bet, needed.flatMap(d => loaded.get(d)!), new Date(), settings.provider);
          // Confere de novo antes de gravar: a aposta pode ter mudado enquanto buscávamos.
          const ref = doc(db, 'users', uid, 'bets', bet.id);
          const fresh = await getDoc(ref);
          const current = fresh.exists() ? { ...fresh.data(), id: fresh.id } as Bet : null;
          if (!current || current.status !== 'pending' || betTerms(current) !== betTerms(bet)) continue;
          await setDoc(ref, withoutUndefined(update), { merge: true });
          changed = true;
          const next = update.autoCheck.nextCheckAt;
          if (next) sleep = Math.min(sleep, new Date(next).getTime() - Date.now());
          if (update.status && update.status !== 'pending') {
            const profit = update.realizedProfit;
            const label = update.status === 'won' ? 'Green' : update.status === 'lost' ? 'Red' : 'Devolvida';
            toastRef.current({ title: `Aposta conferida: ${label}`,
              description: `${bet.event} · ${update.autoCheck.score ?? ''}${profit != null ? ' · ' + money(profit) : ''}` });
          }
        }
        if (changed) window.dispatchEvent(new Event(BETS_CHANGED_EVENT));
      } catch (error) {
        console.warn('Conferência automática falhou nesta rodada.', error);
        sleep = Math.min(sleep, 5 * MIN);
      } finally {
        if (locked) dropLock();
        locked = false;
        running = false;
        if (alive) schedule(sleep);
      }
    };

    const wake = () => { if (document.visibilityState === 'visible') void run(); };
    const rerun = () => { days.clear(); void run(); };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener(RESULTS_SETTINGS_EVENT, rerun);
    window.addEventListener(BET_SAVED_EVENT, rerun);
    timer = window.setTimeout(() => void run(), 3_000);
    return () => {
      alive = false;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener(RESULTS_SETTINGS_EVENT, rerun);
      window.removeEventListener(BET_SAVED_EVENT, rerun);
    };
  }, [uid]);

  return null;
}
