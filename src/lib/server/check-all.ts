// Conferência do servidor, chamada por um agendador a cada poucos minutos (GitHub Actions).
// Só olha quem ligou os avisos no celular. Confere pela ESPN as apostas e os props pendentes,
// grava o resultado e manda o aviso. Também avisa o que o app aberto já conferiu.
import type { DocumentSnapshot, Firestore } from 'firebase-admin/firestore';
import type { Bet } from '../types';
import { applyFixtures, betTerms, GAME_LENGTH, planCheck, typedKickoff, withLineups, type AutoCheck } from '../results/auto-check';
import { espnDay, espnPlayers } from '../results/espn-feed';
import type { Fixture } from '../results/fixtures';
import { readResultsSettings } from '../results/settings';
import { sportKind } from '../results/settle';
import { boxScore } from '../props/espn-nba';
import { lineDecided, settleProp, type BoxScore, type PlayerProp, type PropResult } from '../props/model';
import { betNotice, propNotice } from '../props/notice';
import { propBetUpdate, trackerForBet } from '../props/settle-bet';
import { linkPropBet } from '../props/link';
import { propCandidate, shouldRetryLink } from '../props/parse';
import { pushToUser } from './push';

const MIN = 60_000, HOUR = 60 * MIN;
/** Aviso velho não vale mais: só limpa a marca. */
const PUSH_MAX_AGE = 6 * HOUR;
const FINAL: AutoCheck['state'][] = ['settled', 'manual', 'postponed'];

export type CheckReport = { users: number; settled: number; notified: number; errors: number; stoppedEarly: boolean };

const toBet = (d: DocumentSnapshot): Bet => {
  const x = d.data() as any;
  return { ...x, id: d.id, date: x?.date?.toDate?.() ?? new Date(x?.date) } as Bet;
};
const age = (d: DocumentSnapshot, now: Date) => now.getTime() - (d.updateTime?.toMillis() ?? 0);

export async function checkAll(db: Firestore, now: Date, deadline: number): Promise<CheckReport> {
  const report: CheckReport = { users: 0, settled: 0, notified: 0, errors: 0, stoppedEarly: false };
  const subs = await db.collectionGroup('pushSubscriptions').select().get();
  const uids = [...new Set(subs.docs.map(d => d.ref.parent.parent?.id).filter((x): x is string => !!x))];
  const feeds = new Map<string, Promise<Fixture[] | null>>();
  const boxes = new Map<string, Promise<BoxScore | null>>();
  const feed = (day: string, sport: 'football' | 'basketball', league: string | null) => {
    const k = `${sport}|${day}|${league ?? '*'}`;
    if (!feeds.has(k)) feeds.set(k, espnDay(day, sport, league ? [league] : undefined).then(r => r?.fixtures ?? null).catch(() => null));
    return feeds.get(k)!;
  };
  const box = (eventId: string) => {
    if (!boxes.has(eventId)) boxes.set(eventId, boxScore(eventId).catch(() => null));
    return boxes.get(eventId)!;
  };
  for (const uid of uids) {
    if (Date.now() > deadline) { report.stoppedEarly = true; break; }
    report.users++;
    try { await checkUser(db, uid, now, report, feed, box); } catch { report.errors++; }
  }
  return report;
}

async function checkUser(db: Firestore, uid: string, now: Date, report: CheckReport,
  feed: (day: string, sport: 'football' | 'basketball', league: string | null) => Promise<Fixture[] | null>,
  box: (eventId: string) => Promise<BoxScore | null>) {
  const send = async (n: { title: string; body: string; url: string; tag: string } | null) => {
    if (n && await pushToUser(db, uid, n)) report.notified++;
  };
  const bets = db.collection(`users/${uid}/bets`);
  const settings = readResultsSettings((await db.doc(`users/${uid}/settings/results`).get()).data());

  // 0) Apostas de jogador registradas pelo cadastro comum: liga ao jogador e ao jogo na ESPN.
  const pending0 = await bets.where('status', '==', 'pending').get();
  for (const d of pending0.docs) {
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
    if (!p.eventId || !(start < now.getTime()) || now.getTime() - start > 10 * 24 * HOUR) continue;
    const b = await box(p.eventId);
    if (!b) continue;
    if (!p.hitAt && lineDecided(p, b)) { await d.ref.set({ hitAt: now.toISOString() }, { merge: true }); continue; }
    const result = settleProp(p, b, now, p.hitAt);
    if (result) await settleTracker(d.ref, p, result);
  }

  // 2) Apostas pendentes: conferência pela ESPN (só se a conferência automática estiver ligada).
  const pending = await bets.where('status', '==', 'pending').get();
  for (const d of pending.docs) {
    const bet = toBet(d);
    if (bet.prop) {
      // Aposta de prop sem o acompanhamento (apagado): confere direto.
      if (bet.prop.trackerId && open.docs.some(x => x.id === bet.prop!.trackerId)) continue;
      if (bet.prop.trackerId && (await db.doc(`users/${uid}/playerProps/${bet.prop.trackerId}`).get()).exists) continue;
      if (!(new Date(bet.prop.gameDate).getTime() < now.getTime()) || bet.autoCheck?.state === 'manual') continue;
      const b = await box(bet.prop.eventId);
      const result = b && settleProp(bet.prop, b, now);
      if (!result) continue;
      const wrote = await writeBet(db, d.ref, bet, propBetUpdate(bet, bet.prop, result));
      if (wrote) { report.settled++; await send(propNotice(bet.prop, result)); }
      continue;
    }
    if (!settings.enabled || !settings.espn) continue;
    const sport = sportKind(bet.sport);
    if (!sport) continue;
    const plan = planCheck(bet, now, { espn: true, daily: false, serp: false });
    let days: string[], league: string | null = null;
    if (plan.action === 'result' && plan.provider === 'espn') { days = [plan.day]; league = plan.league ?? null; }
    else if (plan.action === 'lookup' && plan.provider === 'espn') {
      // Jogo ainda não achado: só procura quando o horário informado diz que já deve ter acabado.
      const k = typedKickoff(bet);
      if (!k || now.getTime() < k.getTime() + GAME_LENGTH[sport] - 15 * MIN || now.getTime() - k.getTime() > 24 * HOUR) continue;
      days = plan.days;
    } else continue;
    const loaded = await Promise.all(days.map(day => feed(day, sport, sport === 'football' ? league : null)));
    if (loaded.some(x => x === null)) continue;
    const list = await withLineups(bet, loaded.flat() as Fixture[], 'espn', (league, event) => espnPlayers(league, event, true));
    if (!list) continue;
    const update = applyFixtures(bet, list, now, 'espn');
    const before = bet.autoCheck?.terms === betTerms(bet) ? bet.autoCheck?.state : null;
    const wrote = await writeBet(db, d.ref, bet, { ...update, pushPending: false });
    if (!wrote) continue;
    if (FINAL.includes(update.autoCheck.state) && before !== update.autoCheck.state) {
      if (update.autoCheck.state === 'settled') report.settled++;
      await send(betNotice({ ...bet, ...update } as Bet));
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
