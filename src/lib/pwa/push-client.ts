'use client';
// Inscrição deste aparelho nos avisos (Web Push). Guarda em users/{uid}/pushSubscriptions.
import { deleteDoc, doc, setDoc } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';

export type PushSupport = 'ok' | 'ios_needs_install' | 'unsupported' | 'denied';

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;

export function pushSupport(): PushSupport {
  if (typeof window === 'undefined') return 'unsupported';
  if (isIos() && !isStandalone()) return 'ios_needs_install';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  return 'ok';
}

const toKey = (b64: string) => {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
};
async function idFor(endpoint: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
  return Array.from(new Uint8Array(hash)).slice(0, 20).map(b => b.toString(16).padStart(2, '0')).join('');
}
async function registration() {
  return (await navigator.serviceWorker.getRegistration('/')) ?? navigator.serviceWorker.register('/sw.js', { scope: '/' });
}

export async function currentSubscription() {
  if (pushSupport() !== 'ok') return null;
  const reg = await navigator.serviceWorker.getRegistration('/');
  return reg ? reg.pushManager.getSubscription() : null;
}

function device() {
  const ua = navigator.userAgent;
  const os = /android/i.test(ua) ? 'Android' : isIos() ? 'iPhone' : /windows/i.test(ua) ? 'Windows' : /mac/i.test(ua) ? 'Mac' : 'Outro';
  return `${os} · ${isStandalone() ? 'app instalado' : 'navegador'}`;
}

/** Pede a permissão (precisa vir de um toque) e inscreve este aparelho. */
export async function enablePush(uid: string): Promise<string | null> {
  const support = pushSupport();
  if (support === 'ios_needs_install') return 'No iPhone, primeiro adicione o BetWise à Tela de Início (Compartilhar > Adicionar à Tela de Início) e abra por lá.';
  if (support === 'denied') return 'As notificações estão bloqueadas para este site. Libere nas configurações do navegador.';
  if (support !== 'ok') return 'Este navegador não recebe avisos. No Android use o Chrome; no iPhone, o app instalado (iOS 16.4 ou mais novo).';
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return 'Sem permissão de notificação, não dá para avisar.';
  const res = await fetch('/api/push');
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body?.publicKey) return body?.error ?? 'O servidor não respondeu.';
  const reg = await registration();
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  const key = toKey(body.publicKey);
  if (sub && sub.options.applicationServerKey) {
    const same = new Uint8Array(sub.options.applicationServerKey).every((b, i) => b === key[i]);
    if (!same) { await sub.unsubscribe(); sub = null; }
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const json = sub.toJSON();
  await setDoc(doc(db, 'users', uid, 'pushSubscriptions', await idFor(sub.endpoint)), {
    endpoint: sub.endpoint, keys: { p256dh: json.keys?.p256dh ?? '', auth: json.keys?.auth ?? '' }, device: device(), createdAt: new Date().toISOString(),
  });
  return null;
}

export async function disablePush(uid: string) {
  const sub = await currentSubscription();
  if (!sub) return;
  await deleteDoc(doc(db, 'users', uid, 'pushSubscriptions', await idFor(sub.endpoint))).catch(() => {});
  await sub.unsubscribe().catch(() => {});
}

export async function testPush(): Promise<string> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) return 'Entre de novo para testar.';
  const res = await fetch('/api/push', { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) return body?.error ?? 'O servidor não respondeu.';
  return body.sent ? `Aviso de teste enviado para ${body.sent} aparelho${body.sent > 1 ? 's' : ''}.` : 'Nenhum aparelho inscrito recebeu. Ligue os avisos neste aparelho de novo.';
}
