// Service worker do BetWise: recebe os avisos no celular e abre o app no toque.
// Não guarda páginas em cache: os dados vêm sempre do servidor.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { title: 'BetWise', body: event.data ? event.data.text() : '' }; }
  const title = data.title || 'BetWise';
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || '',
    tag: data.tag || undefined,
    // A Golden não toca de novo se a página aberta já avisou da mesma
    renotify: Boolean(data.tag) && data.renotify !== false,
    icon: '/icons/icon-192.png',
    badge: '/icons/badge-96.png',
    data: { url: data.url || '/dashboard/operacao' },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/dashboard/operacao', self.location.origin).href;
  event.waitUntil((async () => {
    // Link de fora (a casa da Super Odd) abre em outra aba: a do BetWise continua vigiando
    if (new URL(url).origin !== self.location.origin) { await self.clients.openWindow(url); return; }
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) {
      if (c.url.startsWith(self.location.origin)) { await c.focus(); if ('navigate' in c) await c.navigate(url).catch(() => {}); return; }
    }
    await self.clients.openWindow(url);
  })());
});

// "Compartilhar" do Android: os prints ficam guardados só no aparelho até a tela de registro ler (e apagar).
const SHARED = 'betwise-compartilhado';
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'POST' || url.origin !== self.location.origin || url.pathname !== '/compartilhar') return;
  event.respondWith((async () => {
    try {
      const form = await event.request.formData();
      const cache = await caches.open(SHARED);
      const prints = form.getAll('prints').filter(f => f instanceof File && f.type.startsWith('image/')).slice(0, 20);
      const at = Date.now();
      await Promise.all(prints.map((f, i) => cache.put(`/compartilhado/${at}-${String(i).padStart(2, '0')}`, new Response(f, { headers: { 'Content-Type': f.type } }))));
      const text = [form.get('title'), form.get('text')].filter(x => typeof x === 'string' && x.trim()).join('\n').slice(0, 6000);
      if (text) await cache.put(`/compartilhado/${at}-texto`, new Response(text, { headers: { 'Content-Type': 'text/plain' } }));
      return Response.redirect('/dashboard/add-bet?compartilhado=1', 303);
    } catch {
      return Response.redirect('/dashboard/add-bet?compartilhado=falhou', 303);
    }
  })());
});
