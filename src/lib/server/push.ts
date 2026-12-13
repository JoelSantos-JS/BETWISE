// Web Push (padrão dos navegadores, sem app nativo). As chaves VAPID vêm do ambiente ou são criadas
// uma vez e guardadas no Firestore em serverConfig/webPush, que só o servidor lê (as regras não liberam).
import webpush from 'web-push';
import type { Firestore } from 'firebase-admin/firestore';

export type PushPayload = { title: string; body: string; url?: string; tag?: string };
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

/** Manda para todos os aparelhos do usuário. Apaga as inscrições que o navegador já cancelou. */
export async function pushToUser(db: Firestore, uid: string, payload: PushPayload): Promise<number> {
  const keys = await vapidKeys(db);
  const subs = await db.collection(`users/${uid}/pushSubscriptions`).get();
  let sent = 0;
  await Promise.all(subs.docs.map(async d => {
    const s = d.data();
    if (!s?.endpoint || !s?.keys?.p256dh || !s?.keys?.auth) return;
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } }, JSON.stringify(payload),
        { vapidDetails: { subject: subject(), ...keys }, TTL: 6 * 3600, urgency: 'high', timeout: 8000 });
      sent++;
    } catch (e: any) {
      if (e?.statusCode === 404 || e?.statusCode === 410) await d.ref.delete().catch(() => {});
    }
  }));
  return sent;
}
