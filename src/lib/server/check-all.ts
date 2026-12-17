// Conferência do servidor, chamada por um agendador a cada poucos minutos (GitHub Actions).
// Olha todos os usuários (com o site fechado). Confere pela ESPN as apostas e os props pendentes,
// grava o resultado e manda o aviso. Também avisa o que o app aberto já conferiu.
import type { DocumentSnapshot, Firestore } from 'firebase-admin/firestore';
import type { Bet } from '../types';
import { betTerms, withLineups, type AutoCheck } from '../results/auto-check';
import { planRun, updateFor } from '../results/run-plan';
import { espnDay, espnPlayers } from '../results/espn-feed';
import type { Fixture } from '../results/fixtures';
import { readResultsSettings, withoutUndefined } from '../results/settings';
import { sportKind, type SportKind } from '../results/settle';
import { boardReason } from '../results/board';
import { boxScore } from '../props/espn-nba';
import { lineDecided, settleProp, type BoxScore, type PlayerProp, type PropResult } from '../props/model';
import { betNotice, propNotice } from '../props/notice';
import { propBetUpdate, trackerForBet } from '../props/settle-bet';
import { linkPropBet } from '../props/link';
import { propCandidate, shouldRetryLink } from '../props/parse';
import { pushToUser } from './push';
import { storedDate } from '../stored-date';

const MIN = 60_000, HOUR = 60 * MIN;
/** Aviso velho não vale mais: só limpa a marca. */
const PUSH_MAX_AGE = 6 * HOUR;
/** Com algo a conferir, roda de novo na próxima chamada do agendador (a cada 3 min). */
const RUN_EVERY = 2 * MIN;
/** Sem nada a conferir: uma rodada por hora, por garantia (aposta salva em outro lugar etc.). */
const IDLE_EVERY = HOUR;
const FINAL: AutoCheck['state'][] = ['settled', 'manual', 'postponed'];

export type CheckReport = { users: number; settled: number; notified: number; errors: number; stoppedEarly: boolean; checked?: number; pending?: number; errorCodes?: string[]; skipped?: number;
  /** Pendentes por situação da conferência (só contagem), para ver no log do GitHub o que ficou parado. */
  states?: Record<string, number> };

const toBet = (d: DocumentSnapshot): Bet => {
  const x = d.data() as any;
  return { ...x, id: d.id, date: storedDate(x?.date) } as Bet;
};
const age = (d: DocumentSnapshot, now: Date) => now.getTime() - (d.updateTime?.toMillis() ?? 0);

export async function checkAll(db: Firestore, now: Date, deadline: number): Promise<CheckReport> {
  const report: CheckReport = { users: 0, settled: 0, notified: 0, errors: 0, stoppedEarly: false };
  // Todo mundo: a conferência roda com o site fechado, com ou sem aviso no celular.
  const users = await db.collection('users').listDocuments();
  const uids = users.map(u => u.id);
  const feeds = new Map<string, Promise<{ fixtures: Fixture[]; partial: boolean } | null>>();
  const boxes = new Map<string, Promise<BoxScore | null>>();
  const feed = (day: string, sport: SportKind, league: string | null) => {
    const k = `${sport}|${day}|${league ?? '*'}`;
    if (!feeds.has(k)) feeds.set(k, espnDay(day, sport, league ? [league] : undefined).catch(() => null));
    return feeds.get(k)!;
  };
  const box = (eventId: string) => {
    if (!boxes.has(eventId)) boxes.set(eventId, boxScore(eventId).catch(() => null));
    return boxes.get(eventId)!;
  };
  for (const uid of uids) {
    if (Date.now() > deadline) { report.stoppedEarly = true; break; }
    report.users++;
    try { await checkUser(db, uid, now, report, feed, box); } catch (e) {
      report.errors++;
      // Só o código ou o começo da mensagem (o log do GitHub é público; não tem dado de aposta).
      const err = e as { code?: unknown; message?: unknown };
      report.errorCodes = [...(report.errorCodes ?? []), String(err?.code ?? '') + ' ' + String(err?.message ?? e).slice(0, 120)];
    }
  }
  return report;
}

/** Só o tipo do motivo, sem o texto da aposta (o log do GitHub é público). */
function reasonKind(reason: string): string {
  return /^Escreva o evento/.test(reason) ? 'evento' : /^Mercado "/.test(reason) ? 'tempo' : /^Não sei ler/.test(reason) ? 'mercado'
    : /ESPN não tem/.test(reason) ? 'semespn' : 'outro';
}
function dateKind(raw: unknown): string {
  if (raw && typeof (raw as { toDate?: unknown }).toDate === 'function') return '';
  return `-data_${raw == null ? 'faltando' : Array.isArray(raw) ? 'lista' : typeof raw === 'string' ? (Number.isFinite(new Date(raw).getTime()) ? 'texto_ok' : 'texto_ruim') : typeof raw}`;
}
function ageOf(b: Bet, now: Date): string {
  const d = (now.getTime() - new Date(b.date as unknown as string | Date).getTime()) / 86_400_000;
  return !Number.isFinite(d) ? 'semdata' : d < 1 ? 'hoje' : d < 4 ? 'ate3d' : d < 31 ? 'ate30d' : 'mais30d';
}

async function checkUser(db: Firestore, uid: string, now: Date, report: CheckReport,
  feed: (day: string, sport: SportKind, league: string | null) => Promise<{ fixtures: Fixture[]; partial: boolean } | null>,
  box: (eventId: string) => Promise<BoxScore | null>) {
  const send = async (n: { title: string; body: string; url: string; tag: string } | null) => {
    if (n && await pushToUser(db, uid, n)) report.notified++;
  };
  const bets = db.collection(`users/${uid}/bets`);
  // Portão: o Firestore grátis tem 50 mil leituras por dia. Só faz a rodada inteira quando há jogo a conferir,
  // quando o app avisou de algo novo (aposta salva, fechada ou prop novo) ou a cada hora, por garantia.
  const cronRef = db.doc(`users/${uid}/settings/cron`);
  const gate = (await cronRef.get()).data() as { nextAt?: string | null } | undefined;
  if (gate?.nextAt && new Date(gate.nextAt).getTime() > now.getTime()) { report.skipped = (report.skipped ?? 0) + 1; return; }
  let nextAt = now.getTime() + IDLE_EVERY;
  const soon = (t: number) => { nextAt = Math.min(nextAt, Math.max(t, now.getTime() + RUN_EVERY)); };
  const settings = readResultsSettings((await db.doc(`users/${uid}/settings/results`).get()).data());

  // 0) Apostas de jogador registradas pelo cadastro comum: liga ao jogador e ao jogo na ESPN.
  const pending = await bets.where('status', '==', 'pending').get();
  for (const d of pending.docs) {
    const bet = toBet(d), c = propCandidate(bet);
    if (!c || !c.market || !shouldRetryLink(bet.propLink, c, now)) continue;
    const r = await linkPropBet(c);
    const trackerRef = db.collection(`users/${uid}/playerProps`).doc();
    await db.runTransaction(async t => {
      const fresh = await t.get(d.ref);
      const cur = fresh.exists ? toBet(fresh) : null;
      if (!cur || propCandidate(cur)?.terms !== c.terms) return;
      if (r.ok) {
        const made = trackerForBet(r.prop, cur, trackerRef.id);
        t.set(trackerRef, made.tracker);
        t.set(d.ref, made.bet, { merge: true });
      } else t.set(d.ref, { propLink: { reason: r.reason, note: r.note, terms: c.terms, at: now.toISOString() } }, { merge: true });
    }).catch(() => { report.errors++; });
  }

  // 1) Props de jogador (painel da Operação), e a aposta ligada quando tem stake.
  const settleTracker = async (ref: FirebaseFirestore.DocumentReference, p: PlayerProp & { betId?: string | null }, result: PropResult) => {
    const done = await db.runTransaction(async t => {
      const fresh = await t.get(ref);
      if (!fresh.exists || fresh.data()?.result != null) return false;
      const betRef = p.betId ? bets.doc(p.betId) : null;
      const betSnap = betRef ? await t.get(betRef) : null;
      t.set(ref, { result, pushPending: false }, { merge: true });
      if (betRef && betSnap?.exists && betSnap.data()?.status === 'pending') t.set(betRef, { ...propBetUpdate(toBet(betSnap), p, result), pushPending: false }, { merge: true });
      return true;
    });
    if (done) { report.settled++; await send(propNotice({ ...p, id: ref.id }, result)); }
  };
  const open = await db.collection(`users/${uid}/playerProps`).where('result', '==', null).get();
  for (const d of open.docs) {
    const p = d.data() as PlayerProp & { betId?: string | null; hitAt?: string | null };
    const start = new Date(p.gameDate).getTime();
    if (p.eventId && start > now.getTime()) soon(start);
    if (!p.eventId || !(start < now.getTime()) || now.getTime() - start > 10 * 24 * HOUR) continue;
    // Jogo rolando e o prop aberto: volta na próxima chamada, até 8 h do início; depois disso, de hora em hora.
    if (now.getTime() - start < 8 * HOUR) soon(now.getTime());
    const b = await box(p.eventId);
    if (!b) continue;
    if (!p.hitAt && lineDecided(p, b)) { await d.ref.set({ hitAt: now.toISOString() }, { merge: true }); continue; }
    const result = settleProp(p, b, now, p.hitAt);
    if (result) await settleTracker(d.ref, p, result);
  }

  // 2) Apostas pendentes: conferência pela ESPN (só se a conferência automática estiver ligada).
  report.pending = (report.pending ?? 0) + pending.size;
  for (const d of pending.docs) {
    const b = toBet(d), c = b.autoCheck && b.autoCheck.terms === betTerms(b) ? b.autoCheck : null;
    const at = c?.kickoff ? new Date(c.kickoff).getTime() : NaN;
    const key = `u${report.users}:${b.prop ? 'prop' : sportKind(b.sport) ?? 'outro'}:${c?.state ?? 'sem'}${Number.isFinite(at) && now.getTime() - at > 6 * 3600_000 ? ':velho' : ''}${!b.prop && boardReason(b, c) ? ':fora-' + reasonKind(boardReason(b, c)!) : ''}:${ageOf(b, now)}${dateKind(d.data()?.date)}`;
    report.states = { ...report.states, [key]: (report.states?.[key] ?? 0) + 1 };
  }
  for (const d of pending.docs) {
    const bet = toBet(d);
    if (bet.prop) {
      // Aposta de prop sem o acompanhamento (apagado): confere direto.
      if (bet.prop.trackerId && open.docs.some(x => x.id === bet.prop!.trackerId)) continue;
      if (bet.prop.trackerId && (await db.doc(`users/${uid}/playerProps/${bet.prop.trackerId}`).get()).exists) continue;
      if (bet.autoCheck?.state === 'manual') continue;
      const propStart = new Date(bet.prop.gameDate).getTime();
      if (!(propStart < now.getTime())) { if (Number.isFinite(propStart)) soon(propStart); continue; }
      soon(now.getTime());
      const b = await box(bet.prop.eventId);
      const result = b && settleProp(bet.prop, b, now);
      if (!result) continue;
      const wrote = await writeBet(db, d.ref, bet, propBetUpdate(bet, bet.prop, result));
      if (wrote) { report.settled++; await send(propNotice(bet.prop, result)); }
      continue;
    }
  }
  // Mesma rodada do app aberto (só ESPN): acha o jogo, guarda o horário, espera o fim e fecha.
  if (settings.enabled && settings.espn) {
    const rows = pending.docs.filter(d => !toBet(d).prop).map(d => ({ id: d.id, event: d.data()?.event, bet: () => toBet(d) }));
    const plan = planRun(rows, now, { espn: true, daily: false, serp: false });
    report.errors += plan.failed.length;
    if (plan.wakeAt != null) soon(plan.wakeAt);
    for (const w of plan.work) {
      if (w.provider !== 'espn') continue;
      try {
        const loaded = await Promise.all(w.days.map(day => feed(day, w.sport, w.sport === 'football' ? w.league ?? null : null)));
        if (loaded.some(x => x === null)) { soon(now.getTime()); continue; }
        const partial = loaded.some(x => x!.partial);
        const list = await withLineups(w.bet, loaded.flatMap(x => x!.fixtures), 'espn', (league, event, final) => espnPlayers(league, event, final));
        if (!list) { soon(now.getTime()); continue; }
        const decided = updateFor(w, list, partial, now);
        if ('skip' in decided) { if (decided.skip === 'partial') soon(now.getTime()); continue; }
        const update = decided.write;
        const again = update.autoCheck.nextCheckAt ? Date.parse(update.autoCheck.nextCheckAt) : NaN;
        if (Number.isFinite(again)) soon(again);
        const bet = w.bet;
        const before = bet.autoCheck?.terms === betTerms(bet) ? bet.autoCheck?.state : null;
        const wrote = await writeBet(db, bets.doc(bet.id), bet, withoutUndefined({ ...update, pushPending: false }));
        if (!wrote) continue;
        report.checked = (report.checked ?? 0) + 1;
        if (FINAL.includes(update.autoCheck.state) && before !== update.autoCheck.state) {
          if (update.autoCheck.state === 'settled') report.settled++;
          await send(betNotice({ ...bet, ...update } as Bet));
        }
      } catch { report.errors++; soon(now.getTime()); }
    }
  }

  // 3) O que o app aberto conferiu e ainda não avisou.
  for (const [col, kind] of [[bets, 'bet'], [db.collection(`users/${uid}/playerProps`), 'prop']] as const) {
    const flagged = await col.where('pushPending', '==', true).get();
    for (const d of flagged.docs) {
      const claimed = await db.runTransaction(async t => {
        const fresh = await t.get(d.ref);
        if (fresh.data()?.pushPending !== true) return false;
        t.update(d.ref, { pushPending: false });
        return true;
      });
      if (!claimed || age(d, now) > PUSH_MAX_AGE) continue;
      if (kind === 'bet') await send(betNotice(toBet(d)));
      else { const p = d.data() as PlayerProp & { result?: PropResult | null }; if (p.result) await send(propNotice({ ...p, id: d.id }, p.result)); }
    }
  }
  await cronRef.set({ nextAt: new Date(nextAt).toISOString(), ranAt: now.toISOString() }, { merge: true });
}

/** Grava só se a aposta continua pendente e com os mesmos termos. */
async function writeBet(db: Firestore, ref: FirebaseFirestore.DocumentReference, bet: Bet, update: Partial<Bet>) {
  return db.runTransaction(async t => {
    const fresh = await t.get(ref);
    if (!fresh.exists) return false;
    const cur = toBet(fresh);
    if (cur.status !== 'pending' || betTerms(cur) !== betTerms(bet)) return false;
    t.set(ref, update, { merge: true });
    return true;
  });
}
