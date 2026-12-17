'use client';

import { useEffect, useRef } from 'react';
import { collection, doc, getDoc, getDocs, query, runTransaction, setDoc, where } from 'firebase/firestore';
import { liveQuery } from '@/lib/live-query';

import { useAuth } from '@/context/auth-context';
import { useToast } from '@/hooks/use-toast';
import { db } from '@/lib/firebase';
import type { Bet } from '@/lib/types';
import { matchFixture, espnLeagueOf, type FeedId, type Fixture } from '@/lib/results/fixtures';
import { applySerp, betTerms, brDay, espnEventOf, liveClose, needsPlayers, planCheck, shiftBrDay, withLineups, type CheckUpdate, type Sources, markPush } from '@/lib/results/auto-check';
import { canSettleEarly, earlySettlement } from '@/lib/results/early';
import { planRun, slotOf as slot, updateFor } from '@/lib/results/run-plan';
import { boardPlan, LIVE_AFTER } from '@/lib/results/board';
import type { Lineups } from '@/lib/results/player-market';
import { publishLive, type LiveEntry } from '@/lib/results/live-store';
import { sportKind, type SportKind } from '@/lib/results/settle';
import { BET_SAVED_EVENT, BETS_CHANGED_EVENT, RESULTS_SETTINGS_EVENT, readResultsSettings, withoutUndefined, type ResultsSettings } from '@/lib/results/settings';
import { storedDate } from '@/lib/stored-date';
import { wakeServer } from '@/lib/results/wake';

const MIN = 60_000;
const MAX_SLEEP = 15 * MIN;
const MIN_SLEEP = 30_000;
const DAY_CACHE = 10 * MIN;
const DAYS_PER_RUN = 6; // football-data grátis: 10 consultas por minuto.
const SERP_PER_RUN = 5; // SerpApi grátis: 250 buscas por mês.
const LIVE_EVERY = 60_000; // placar ao vivo: a cada minuto com jogo rolando
const LIVE_BEFORE = 20 * MIN; // começa a buscar o placar 20 min antes do jogo
/** A data vem do Firestore como Timestamp: vira Date, senão o dia do jogo sai inválido e a rodada inteira falha. */
const asBet = (id: string, data: any): Bet => ({ ...data, id, date: storedDate(data?.date) }) as Bet;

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
    const days = new Map<string, { at: number; fixtures: Fixture[]; partial: boolean }>();
    // Último erro da rodada de conferência (aparece no painel; some quando uma rodada passa inteira).
    let runError: string | null = null;
    let serpWarned = false;
    let liveTimer: number | undefined, pending: Bet[] = [], pendingReady = false;
    let liveSettings: ResultsSettings | null = null;
    let lastLive = new Map<string, LiveEntry>();
    let liveBusy = false, liveAgain = false, lastForced = 0;
    // Aposta que o painel viu batida ao vivo: desde quando (fecha se continuar batida alguns minutos depois).
    const hitSince = new Map<string, number>();
    const closing = new Set<string>();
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
      if (!fresh && hit && Date.now() - hit.at < (provider === 'espn' ? 2 * MIN : DAY_CACHE) && !hit.partial) return hit.fixtures;
      const res = await fetch('/api/resultados', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(provider === 'espn' ? { provider, day, sport, leagues: league && sport === 'football' ? [league] : undefined }
          : { provider, token: settings.token, day }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw Object.assign(new Error(body?.error ?? 'Falha na fonte'), { status: res.status });
      const fixtures = Array.isArray(body?.fixtures) ? body.fixtures as Fixture[] : [];
      days.set(key, { at: Date.now(), fixtures, partial: body?.partial === true });
      return fixtures;
    };
    /** Alguma liga não respondeu nesta busca: "não achei" não vale como resposta. */
    const partialOf = (provider: FeedId, day: string, league?: string | null, sport: SportKind = 'football') =>
      days.get(`${provider}:${sport}:${day}:${league ?? '*'}`)?.partial === true;

    // Escalação com os números de cada jogador (apostas de jogador no futebol).
    const lineupsOf = async (league: string, event: string, final: boolean): Promise<Lineups | null> => {
      const res = await fetch('/api/resultados', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: 'espn', players: { league, event, final } }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error ?? 'Falha na ESPN');
      return body?.lineups ?? null;
    };

    // Painel ao vivo: placar e estatística das pendentes com jogo agora. Só lê; não grava nada.
    // Fecha já a aposta que bateu ao vivo. Confere de novo antes de gravar, como a rodada normal.
    const closeLive = async (bet: Bet, update: CheckUpdate) => {
      if (closing.has(bet.id)) return;
      closing.add(bet.id);
      try {
        const ref = doc(db, 'users', uid, 'bets', bet.id);
        const fresh = await getDoc(ref);
        const current = fresh.exists() ? asBet(fresh.id, fresh.data()) : null;
        if (!current || current.status !== 'pending' || betTerms(current) !== betTerms(bet)) return;
        await setDoc(ref, withoutUndefined(markPush(current.autoCheck, update)), { merge: true });
        hitSince.delete(bet.id);
        wakeServer(uid);
        window.dispatchEvent(new Event(BETS_CHANGED_EVENT));
      } catch (e) {
        console.warn('Falha ao fechar a aposta que bateu ao vivo.', bet.id, e);
      } finally { closing.delete(bet.id); }
    };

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
      // Jogos que vieram da ESPN nesta passada (não o último que ficou guardado).
      const freshIds = new Set<string>();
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
        // Sem horário achado ainda: procura pelo nome no dia do registro e no seguinte, em todas as ligas.
        const blindKeys = (x: (typeof board)[number]) => {
          const sport = sportKind(x.bet.sport) ?? 'football';
          const made = new Date(x.bet.date as unknown as string | Date);
          if (!Number.isFinite(made.getTime())) return [];
          const day = brDay(made);
          return [day, shiftBrDay(day, 1)].map(d => ({ key: `${sport}|${d}|*`, sport, league: null, day: d }));
        };
        for (const x of board) {
          if (!Number.isFinite(x.at)) {
            for (const k of blindKeys(x)) jobs.set(k.key, { ...k, near: Boolean(jobs.get(k.key)?.near) });
            continue;
          }
          if (x.check?.missed?.includes('espn')) continue;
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
          const list = Number.isFinite(x.at) ? got.get(keyOf(x).key) ?? [] : blindKeys(x).flatMap(k => got.get(k.key) ?? []);
          const byId = x.check?.fixtureId ? list.find(f => f.id === x.check!.fixtureId) : undefined;
          const m = byId ? { fixture: byId, swapped: Boolean(x.check?.swapped) }
            : list.length ? matchFixture(x.bet.event ?? '', list, Number.isFinite(x.at) ? new Date(x.at) : undefined) : null;
          let fixture = m?.fixture ?? null;
          // Aposta de jogador: escalação com os números de cada um, enquanto o jogo rola.
          const id = espnEventOf(fixture?.id);
          if (fixture && id && fixture.status !== 'scheduled' && needsPlayers(x.bet)) {
            const k = `${id.league}:${id.event}`;
            if (!lineups.has(k)) lineups.set(k, lineupsOf(id.league, id.event, fixture.status === 'finished').catch(() => null));
            const lu = await lineups.get(k)!;
            fixture = { ...fixture, players: lu ?? previous.get(x.bet.id)?.fixture?.players ?? null };
          }
          if (fixture) freshIds.add(x.bet.id);
          if (fixture?.status === 'live') anyLive = true;
          if (fixture?.status === 'finished') finished = true;
          entries.push({ bet: x.bet, fixture: fixture ?? previous.get(x.bet.id)?.fixture ?? null, swapped: m?.swapped ?? false, kickoff: fixture?.kickoff ?? x.kickoff });
        }
      } else {
        entries.push(...board.map(x => ({ bet: x.bet, fixture: null, swapped: false, kickoff: x.kickoff })));
      }
      lastLive = new Map(entries.map(e => [e.bet.id, e]));
      // "Mais de" que já passou da linha (ou corrida aos N já ganha): fecha sem esperar o fim do jogo.
      const seenNow = new Set<string>();
      if (settings?.enabled) {
        for (const e of entries) {
          const f = e.fixture;
          if (!f || !freshIds.has(e.bet.id) || f.status !== 'live' || f.provider !== 'espn' || !canSettleEarly(e.bet) || !earlySettlement(e.bet, f, e.swapped)) continue;
          const c = e.bet.autoCheck;
          const stored = c?.hitAt && c.fixtureId === f.id ? Date.parse(c.hitAt) : NaN;
          const since = Math.min(hitSince.get(e.bet.id) ?? now, Number.isFinite(stored) ? stored : Infinity);
          hitSince.set(e.bet.id, since);
          seenNow.add(e.bet.id);
          const update = liveClose(e.bet, f, e.swapped, new Date(), since);
          if (update) void closeLive(e.bet, update);
        }
      }
      // Deixou de estar batida (gol anulado) ou saiu do painel: começa a contar de novo. ESPN sem resposta agora não zera.
      const onBoard = new Set(entries.map(e => e.bet.id));
      for (const id of [...hitSince.keys()]) if (!seenNow.has(id) && (freshIds.has(id) || !onBoard.has(id))) hitSince.delete(id);
      publishLive({ entries, checkedAt: Date.now(), error: error ?? runError, skipped: plan.skipped, notice, ready: true });
      // Terminou algum jogo: confere já, em vez de esperar o próximo horário.
      if (finished && Date.now() - lastForced > 5 * MIN) { lastForced = Date.now(); schedule(0); }
      const soon = board.some(x => !Number.isFinite(x.at) || Math.abs(x.at - now) < LIVE_BEFORE || (x.at < now && now - x.at < LIVE_AFTER))
        || entries.some(e => e.fixture && e.fixture.status !== 'finished' && Math.abs(new Date(e.fixture.kickoff).getTime() - now) < LIVE_BEFORE);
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
        // A lista de pendentes já vem do onSnapshot (sem ler tudo de novo a cada rodada); só lê se ainda não chegou.
        const rows = pendingReady ? pending.map(b => ({ id: b.id, event: b.event, bet: () => b }))
          : (await getDocs(query(collection(db, 'users', uid, 'bets'), where('status', '==', 'pending')))).docs
            .map(row => ({ id: row.id, event: row.data()?.event, bet: () => asBet(row.id, row.data()) }));
        const now = new Date();
        // Fonte 1 (do dia) roda com a chave dela, ou com a do servidor se não houver SerpApi.
        const sources: Sources = { espn: settings.espn, daily: Boolean(settings.token) || (!settings.serpToken && !settings.espn),
          serp: Boolean(settings.serpToken), dailyProvider: settings.provider };
        // Uma aposta com dado estranho não pode parar a conferência das outras.
        const plan = planRun(rows, now, sources);
        const { work, serpWork } = plan;
        if (plan.wakeAt != null) sleep = Math.min(sleep, plan.wakeAt - now.getTime());
        const errors: string[] = plan.failed.map(f => f.event);
        // Uma consulta por fonte, dia e liga (a ESPN pede só a liga do jogo quando ela já é conhecida).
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
          try {
          const list = await withLineups(bet, needed.flatMap(d => loaded.get(slot(w, d))!), w.provider, (league, event, final) => lineupsOf(league, event, final));
          if (!list) { sleep = Math.min(sleep, 2 * MIN); continue; }
          // Nova busca que não achou: deixa como estava. Liga que não respondeu agora: tenta de novo em 2 min.
          const decided = updateFor(w, list, needed.some(d => partialOf(w.provider, d, w.league, w.sport)), new Date());
          if ('skip' in decided) { if (decided.skip === 'partial') sleep = Math.min(sleep, 2 * MIN); continue; }
          const update = decided.write;
          // Confere de novo antes de gravar: a aposta pode ter mudado enquanto buscávamos.
          const ref = doc(db, 'users', uid, 'bets', bet.id);
          const fresh = await getDoc(ref);
          const current = fresh.exists() ? asBet(fresh.id, fresh.data()) : null;
          if (!current || current.status !== 'pending' || betTerms(current) !== betTerms(bet)) continue;
          await setDoc(ref, withoutUndefined(markPush(current.autoCheck, update)), { merge: true });
          if (update.status && update.status !== 'pending') { changed = true; wakeServer(uid); }
          const next = update.autoCheck.nextCheckAt;
          if (next) sleep = Math.min(sleep, new Date(next).getTime() - Date.now());
          // O aviso de green ou red aparece pelo SettledBanners, que lê o que foi gravado.
          } catch (e) {
            console.warn('Falha ao conferir uma aposta.', bet.id, e);
            errors.push(bet.event || bet.id);
            sleep = Math.min(sleep, 5 * MIN);
          }
        }
        // SerpApi: uma busca por aposta, depois do fim do jogo. Reserva a aposta antes para outra aba ou aparelho não buscar junto.
        for (const job of serpWork.slice(0, SERP_PER_RUN)) {
          if (!alive) break;
          try {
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
          if (update.status && update.status !== 'pending') { changed = true; wakeServer(uid); }
          const next = update.autoCheck.nextCheckAt;
          if (next) sleep = Math.min(sleep, new Date(next).getTime() - Date.now());
          } catch (e) {
            console.warn('Falha na busca da SerpApi.', job.bet.id, e);
            errors.push(job.bet.event || job.bet.id);
          }
        }
        if (serpWork.length > SERP_PER_RUN) sleep = Math.min(sleep, 2 * MIN);
        if (changed) window.dispatchEvent(new Event(BETS_CHANGED_EVENT));
        const nextError = errors.length ? `Não consegui conferir ${errors.length === 1 ? 'a aposta' : 'as apostas'} ${errors.slice(0, 3).join(', ')}; as outras seguem.` : null;
        if (nextError !== runError) { runError = nextError; void live(); }
      } catch (error) {
        console.warn('Conferência automática falhou nesta rodada.', error);
        const nextError = `A conferência automática falhou: ${error instanceof Error ? error.message : String(error)}. Tento de novo em 5 min.`;
        if (nextError !== runError) { runError = nextError; void live(); }
        sleep = Math.min(sleep, 5 * MIN);
      } finally {
        if (locked) dropLock();
        locked = false;
        running = false;
        if (alive) schedule(sleep);
      }
    };

    const wake = () => { if (document.visibilityState === 'visible') { void run(); void live(); } };
    const rerun = () => { days.clear(); wakeServer(uid); void run(); };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener(RESULTS_SETTINGS_EVENT, rerun);
    window.addEventListener(BET_SAVED_EVENT, rerun);
    timer = window.setTimeout(() => void run(), 3_000);
    // Lista das pendentes sempre atual para o painel ao vivo (só lê o que muda).
    const stopPending = liveQuery(query(collection(db, 'users', uid, 'bets'), where('status', '==', 'pending')), snap => {
      pending = snap.docs.map(d => asBet(d.id, d.data()));
      pendingReady = true;
      if (liveSettings) void live();
    }, () => { pendingReady = false; });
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
