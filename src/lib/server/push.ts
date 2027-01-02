// Web Push (padrão dos navegadores, sem app nativo). As chaves VAPID vêm do ambiente ou são criadas
// uma vez e guardadas no Firestore em serverConfig/webPush, que só o servidor lê (as regras não liberam).
import webpush from 'web-push';
import type { Firestore } from 'firebase-admin/firestore';

export type PushPayload = { title: string; body: string; url?: string; tag?: string; renotify?: boolean };
export type Inscricao = { endpoint: string; keys: { p256dh: string; auth: string } };
type Keys = { publicKey: string; privateKey: string };
let cached: Keys | null = null;

export async function vapidKeys(db: Firestore): Promise<Keys> {
  if (cached) return cached;
  const env = { publicKey: process.env.VAPID_PUBLIC_KEY?.trim(), privateKey: process.env.VAPID_PRIVATE_KEY?.trim() };
  if (env.publicKey && env.privateKey) return (cached = env as Keys);
  const ref = db.doc('serverConfig/webPush');
  cached = await db.runTransaction(async t => {
    const snap = await t.get(ref);
    const d = snap.data();
    if (d?.publicKey && d?.privateKey) return { publicKey: d.publicKey, privateKey: d.privateKey };
    const k = webpush.generateVAPIDKeys();
    t.set(ref, { ...k, createdAt: new Date().toISOString() });
    return k;
  });
  return cached;
}

const subject = () => process.env.VAPID_SUBJECT?.trim()
  || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'mailto:avisos@betwise.app');

/** Manda para um aparelho. 'sumiu' = o navegador cancelou a inscrição. ttl em segundos: passou disso sem entregar, some. */
export async function enviarPush(db: Firestore, s: Inscricao, payload: PushPayload, ttl: number): Promise<'ok' | 'falhou' | 'sumiu'> {
  const keys = await vapidKeys(db);
  try {
    await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } }, JSON.stringify(payload),
      { vapidDetails: { subject: subject(), ...keys }, TTL: ttl, urgency: 'high', timeout: 8000 });
    return 'ok';
  } catch (e) {
    const status = (e as { statusCode?: number })?.statusCode;
    return status === 404 || status === 410 ? 'sumiu' : 'falhou';
  }
}

/** Manda para todos os aparelhos do usuário. Apaga as inscrições que o navegador já cancelou. */
export async function pushToUser(db: Firestore, uid: string, payload: PushPayload): Promise<number> {
  const subs = await db.collection(`users/${uid}/pushSubscriptions`).get();
  let sent = 0;
  await Promise.all(subs.docs.map(async d => {
    const s = d.data();
    if (!s?.endpoint || !s?.keys?.p256dh || !s?.keys?.auth) return;
    const r = await enviarPush(db, s as Inscricao, payload, 6 * 3600);
    if (r === 'ok') sent++;
    else if (r === 'sumiu') await d.ref.delete().catch(() => {});
  }));
  return sent;
}
