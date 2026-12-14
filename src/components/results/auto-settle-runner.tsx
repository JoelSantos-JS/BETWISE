'use client';

import { useEffect, useRef } from 'react';
import { collection, doc, getDoc, getDocs, onSnapshot, query, runTransaction, setDoc, where } from 'firebase/firestore';

import { useAuth } from '@/context/auth-context';
import { useToast } from '@/hooks/use-toast';
import { db } from '@/lib/firebase';
import type { Bet } from '@/lib/types';
import { matchFixture, espnLeagueOf, type FeedId, type Fixture } from '@/lib/results/fixtures';
import { applyFixtures, applySerp, betTerms, brDay, espnEventOf, needsPlayers, planCheck, withLineups, type Sources, markPush } from '@/lib/results/auto-check';
import { boardPlan, LIVE_AFTER } from '@/lib/results/board';
import type { Lineups } from '@/lib/results/player-market';
import { publishLive, type LiveEntry } from '@/lib/results/live-store';
import { sportKind, type SportKind } from '@/lib/results/settle';
import { BET_SAVED_EVENT, BETS_CHANGED_EVENT, RESULTS_SETTINGS_EVENT, readResultsSettings, withoutUndefined, type ResultsSettings } from '@/lib/results/settings';

const MIN = 60_000;
const MAX_SLEEP = 15 * MIN;
const MIN_SLEEP = 30_000;
const DAY_CACHE = 10 * MIN;
const DAYS_PER_RUN = 6; // football-data grátis: 10 consultas por minuto.
const SERP_PER_RUN = 5; // SerpApi grátis: 250 buscas por mês.
const LIVE_EVERY = 60_000; // placar ao vivo: a cada minuto com jogo rolando
const LIVE_BEFORE = 20 * MIN; // começa a buscar o placar 20 min antes do jogo
/** A data vem do Firestore como Timestamp: vira Date, senão o dia do jogo sai inválido e a rodada inteira falha. */
const asBet = (id: string, data: any): Bet => ({ ...data, id, date: data?.date?.toDate?.() ?? new Date(data?.date) }) as Bet;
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
    let serpWarned = false;
    let liveTimer: number | undefined, pending: Bet[] = [];
    let liveSettings: ResultsSettings | null = null;
    let lastLive = new Map<string, LiveEntry>();
    let liveBusy = false, liveAgain = false, lastForced = 0;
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

    const fixturesOf = async (settings: ResultsSettings, provider: FeedId, day: string, league?: string | null, fresh = false, sport: SportKind = 'football') => {
      const key = `${provider}:${sport}:${day}:${league ?? '*'}`;
      const hit = days.get(key);
      if (!fresh && hit && Date.now() - hit.at < (provider === 'espn' ? 2 * MIN : DAY_CACHE)) return hit.fixtures;
      const res = await fetch('/api/resultados', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(provider === 'espn' ? { provider, day, sport, leagues: league && sport === 'football' ? [league] : undefined }
          : { provider, token: settings.token, day }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw Object.assign(new Error(body?.error ?? 'Falha na fonte'), { status: res.status });
      const fixtures = Array.isArray(body?.fixtures) ? body.fixtures as Fixture[] : [];
      days.set(key, { at: Date.now(), fixtures });
      return fixtures;
    };

    // Escalação com os números de cada jogador (apostas de jogador no futebol).
    const lineupsOf = async (league: string, event: string, final: boolean): Promise<Lineups | null> => {
      const res = await fetch('/api/resultados', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: 'espn', players: { league, event, final } }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error ?? 'Falha na ESPN');
      return body?.lineups ?? null;
    };

    // Painel ao vivo: placar e estatística das pendentes com jogo agora. Só lê; não grava nada.
    const live = async (): Promise<void> => {
      if (liveBusy) { liveAgain = true; return; }
      window.clearTimeout(liveTimer);
      if (!alive) return;
      liveBusy = true;
      try { await livePass(); } finally {
        liveBusy = false;
        if (liveAgain && alive) { liveAgain = false; void live(); }
      }
    };
    const livePass = async () => {
      const settings = liveSettings;
      const now = Date.now();
      const plan = boardPlan(pending, now);
      const board = plan.rows;
      const previous = lastLive;
      const entries: LiveEntry[] = [];
      let anyLive = false, finished = false, error: string | null = null;
      const notice = !settings ? null : !settings.enabled
        ? 'A conferência automática está desligada: o placar e o fechamento sozinho só rodam com ela ligada em Configurações.'
        : !settings.espn ? 'A ESPN está desligada em Configurações: sem placar ao vivo.' : null;
      if (settings?.enabled && settings.espn && document.visibilityState !== 'hidden') {
        const keyOf = (x: (typeof board)[number]) => {
          const sport = sportKind(x.bet.sport) ?? 'football';
          const league = x.check?.provider === 'espn' ? espnLeagueOf(x.check.fixtureId) : null;
          return { key: `${sport}|${brDay(new Date(x.at))}|${league ?? '*'}`, sport, league, day: brDay(new Date(x.at)) };
        };
        // Também os jogos mais tarde no dia: trazem o escudo dos times antes de começar (com cache de 2 min).
        const jobs = new Map<string, ReturnType<typeof keyOf> & { near: boolean }>();
        for (const x of board) {
          if (!Number.isFinite(x.at) || x.check?.missed?.includes('espn')) continue;
          const k = keyOf(x), near = x.at - now <= LIVE_BEFORE;
          jobs.set(k.key, { ...k, near: near || Boolean(jobs.get(k.key)?.near) });
        }
        const got = new Map<string, Fixture[]>();
        for (const [key, j] of jobs) {
          try { got.set(key, await fixturesOf(settings, 'espn', j.day, j.league, j.near, j.sport)); }
          catch { error = 'A ESPN não respondeu agora; tento de novo em um minuto.'; }
        }
        const lineups = new Map<string, Promise<Lineups | null>>();
        for (const x of board) {
          const list = Number.isFinite(x.at) ? got.get(keyOf(x).key) ?? [] : [];
          const byId = x.check?.fixtureId ? list.find(f => f.id === x.check!.fixtureId) : undefined;
          const m = byId ? { fixture: byId, swapped: Boolean(x.check?.swapped) } : list.length ? matchFixture(x.bet.event, list, new Date(x.at)) : null;
          let fixture = m?.fixture ?? null;
          // Aposta de jogador: escalação com os números de cada um, enquanto o jogo rola.
          const id = espnEventOf(fixture?.id);
          if (fixture && id && fixture.status !== 'scheduled' && needsPlayers(x.bet)) {
            const k = `${id.league}:${id.event}`;
            if (!lineups.has(k)) lineups.set(k, lineupsOf(id.league, id.event, fixture.status === 'finished').catch(() => null));
            const lu = await lineups.get(k)!;
            fixture = { ...fixture, players: lu ?? previous.get(x.bet.id)?.fixture?.players ?? null };
          }
          if (fixture?.status === 'live') anyLive = true;
          if (fixture?.status === 'finished') finished = true;
          entries.push({ bet: x.bet, fixture: fixture ?? previous.get(x.bet.id)?.fixture ?? null, swapped: m?.swapped ?? false, kickoff: fixture?.kickoff ?? x.kickoff });
        }
      } else {
        entries.push(...board.map(x => ({ bet: x.bet, fixture: null, swapped: false, kickoff: x.kickoff })));
      }
      lastLive = new Map(entries.map(e => [e.bet.id, e]));
      publishLive({ entries, checkedAt: Date.now(), error, skipped: plan.skipped, notice, ready: true });
      // Terminou algum jogo: confere já, em vez de esperar o próximo horário.
      if (finished && Date.now() - lastForced > 5 * MIN) { lastForced = Date.now(); schedule(0); }
      const soon = board.some(x => Math.abs(x.at - now) < LIVE_BEFORE || (x.at < now && now - x.at < LIVE_AFTER));
      if (alive && (anyLive || soon)) liveTimer = window.setTimeout(() => void live(), LIVE_EVERY);
    };

    const run = async () => {
      if (!alive || running || document.visibilityState === 'hidden') return schedule(MAX_SLEEP);
      running = true;
      let sleep = MAX_SLEEP;
      try {
        const settings = readResultsSettings((await getDoc(doc(db, 'users', uid, 'settings', 'results'))).data());
        const flipped = !liveSettings || liveSettings.enabled !== settings.enabled || liveSettings.espn !== settings.espn;
        liveSettings = settings;
        if (flipped) void live();
        if (!settings.enabled || !(locked = takeLock())) return;
        const snap = await getDocs(query(collection(db, 'users', uid, 'bets'), where('status', '==', 'pending')));
        const now = new Date();
        // Fonte 1 (do dia) roda com a chave dela, ou com a do servidor se não houver SerpApi.
        const sources: Sources = { espn: settings.espn, daily: Boolean(settings.token) || (!settings.serpToken && !settings.espn),
          serp: Boolean(settings.serpToken), dailyProvider: settings.provider };
        const work: { bet: Bet; days: string[]; provider: FeedId; league?: string | null; sport: SportKind }[] = [];
        const serpWork: { bet: Bet; query: string; sport: SportKind }[] = [];
        for (const row of snap.docs) {
          const bet = asBet(row.id, row.data());
          const plan = planCheck(bet, now, sources);
          if (plan.action === 'wait') sleep = Math.min(sleep, plan.at.getTime() - now.getTime());
          else if (plan.action === 'lookup') work.push({ bet, days: plan.days, provider: plan.provider, sport: sportKind(bet.sport) ?? 'football' });
          else if (plan.action === 'result') work.push({ bet, days: [plan.day], provider: plan.provider, league: plan.league, sport: sportKind(bet.sport) ?? 'football' });
          else if (plan.action === 'serp') serpWork.push({ bet, query: plan.query, sport: plan.sport });
        }
        // Uma consulta por fonte, dia e liga (a ESPN pede só a liga do jogo quando ela já é conhecida).
        const slot = (w: { provider: FeedId; league?: string | null; sport: SportKind }, day: string) => `${w.provider}|${w.sport}|${day}|${w.league ?? '*'}`;
        const wanted = [...new Map(work.flatMap(w => w.days.map(d => [slot(w, d), { provider: w.provider, day: d, league: w.league ?? null, sport: w.sport }] as const))).entries()];
        const loaded = new Map<string, Fixture[]>();
        let keyed = 0, keyStop = false;
        for (const [key, job] of wanted) {
          if (job.provider !== 'espn' && (keyStop || ++keyed > DAYS_PER_RUN)) continue;
          try { loaded.set(key, await fixturesOf(settings, job.provider, job.day, job.league, false, job.sport)); }
          catch (e: any) {
            if (job.provider === 'espn') continue;
            if (e?.status === 429) { sleep = Math.min(sleep, 2 * MIN); keyStop = true; continue; }
            if (e?.status === 400 || (e?.status === 502 && /chave/i.test(e.message))) {
              toastRef.current({ variant: 'destructive', title: 'Fonte de resultados parada', description: e.message });
              keyStop = true;
            }
          }
        }
        if (work.some(w => w.days.some(d => !loaded.has(slot(w, d))))) sleep = Math.min(sleep, 2 * MIN);
        let changed = false;
        for (const w of work) {
          const { bet, days: needed } = w;
          if (!alive || needed.some(d => !loaded.has(slot(w, d)))) continue;
          const list = await withLineups(bet, needed.flatMap(d => loaded.get(slot(w, d))!), w.provider, (league, event) => lineupsOf(league, event, true));
          if (!list) { sleep = Math.min(sleep, 2 * MIN); continue; }
          const update = applyFixtures(bet, list, new Date(), w.provider);
          // Confere de novo antes de gravar: a aposta pode ter mudado enquanto buscávamos.
          const ref = doc(db, 'users', uid, 'bets', bet.id);
          const fresh = await getDoc(ref);
          const current = fresh.exists() ? asBet(fresh.id, fresh.data()) : null;
          if (!current || current.status !== 'pending' || betTerms(current) !== betTerms(bet)) continue;
          await setDoc(ref, withoutUndefined(markPush(current.autoCheck, update)), { merge: true });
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
        // SerpApi: uma busca por aposta, depois do fim do jogo. Reserva a aposta antes para outra aba ou aparelho não buscar junto.
        for (const job of serpWork.slice(0, SERP_PER_RUN)) {
          if (!alive) break;
          const ref = doc(db, 'users', uid, 'bets', job.bet.id);
          const claimed = await runTransaction(db, async tx => {
            const snap = await tx.get(ref);
            if (!snap.exists()) return null;
            const bet = asBet(snap.id, snap.data());
            if (planCheck(bet, new Date(), sources).action !== 'serp') return null;
            const prior = bet.autoCheck && bet.autoCheck.terms === betTerms(bet) ? bet.autoCheck : null;
            const autoCheck = { ...(prior ?? {}), state: prior?.state ?? 'waiting', terms: betTerms(bet), provider: 'serpapi' as const,
              serpTries: prior?.provider === 'serpapi' ? prior.serpTries ?? 0 : 0, nextCheckAt: new Date(Date.now() + 15 * MIN).toISOString() };
            tx.set(ref, withoutUndefined({ autoCheck }), { merge: true });
            return { ...bet, autoCheck } as Bet;
          }).catch(() => null);
          if (!claimed) continue;
          const res = await fetch('/api/resultados', { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ provider: 'serpapi', token: settings.serpToken, query: job.query, sport: job.sport }) });
          const body = await res.json().catch(() => ({}));
          if (!res.ok) {
            if (!serpWarned && (res.status === 429 || /chave/i.test(body?.error ?? ''))) {
              serpWarned = true;
              toastRef.current({ variant: 'destructive', title: 'SerpApi parada', description: body?.error ?? 'A SerpApi não respondeu.' });
            }
            break;
          }
          const update = applySerp(claimed, Array.isArray(body?.fixtures) ? body.fixtures : [], new Date());
          const fresh = await getDoc(ref);
          const current = fresh.exists() ? asBet(fresh.id, fresh.data()) : null;
          if (!current || current.status !== 'pending' || betTerms(current) !== betTerms(claimed)) continue;
          await setDoc(ref, withoutUndefined(markPush(current.autoCheck, update)), { merge: true });
          changed = true;
          const next = update.autoCheck.nextCheckAt;
          if (next) sleep = Math.min(sleep, new Date(next).getTime() - Date.now());
          if (update.status && update.status !== 'pending') {
            const label = update.status === 'won' ? 'Green' : update.status === 'lost' ? 'Red' : 'Devolvida';
            toastRef.current({ title: `Aposta conferida: ${label}`,
              description: `${claimed.event} · ${update.autoCheck.score ?? ''}${update.realizedProfit != null ? ' · ' + money(update.realizedProfit) : ''}` });
          }
        }
        if (serpWork.length > SERP_PER_RUN) sleep = Math.min(sleep, 2 * MIN);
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

    const wake = () => { if (document.visibilityState === 'visible') { void run(); void live(); } };
    const rerun = () => { days.clear(); void run(); };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener(RESULTS_SETTINGS_EVENT, rerun);
    window.addEventListener(BET_SAVED_EVENT, rerun);
    timer = window.setTimeout(() => void run(), 3_000);
    // Lista das pendentes sempre atual para o painel ao vivo (só lê o que muda).
    const stopPending = onSnapshot(query(collection(db, 'users', uid, 'bets'), where('status', '==', 'pending')), snap => {
      pending = snap.docs.map(d => asBet(d.id, d.data()));
      if (liveSettings) void live();
    }, () => undefined);
    return () => {
      alive = false;
      stopPending();
      window.clearTimeout(timer);
      window.clearTimeout(liveTimer);
      publishLive({ entries: [], checkedAt: null, error: null });
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener(RESULTS_SETTINGS_EVENT, rerun);
      window.removeEventListener(BET_SAVED_EVENT, rerun);
    };
  }, [uid]);

  return null;
}
