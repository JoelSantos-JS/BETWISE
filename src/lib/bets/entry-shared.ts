// Prints e textos que chegaram pelo "Compartilhar" do Android (guardados pelo public/sw.js só no aparelho).
const SHARED = 'betwise-compartilhado';

/** Pega o que foi compartilhado e apaga do aparelho. */
export async function takeShared(): Promise<{ files: File[]; text: string }> {
  if (typeof caches === 'undefined' || !(await caches.has(SHARED))) return { files: [], text: '' };
  const cache = await caches.open(SHARED), files: File[] = [], texts: string[] = [];
  const keys = [...await cache.keys()].sort((a, b) => a.url.localeCompare(b.url));
  for (const key of keys) {
    const res = await cache.match(key);
    if (!res) continue;
    if (key.url.endsWith('-texto')) texts.push(await res.text());
    else { const blob = await res.blob(); files.push(new File([blob], `print-${files.length + 1}`, { type: res.headers.get('Content-Type') ?? blob.type })); }
  }
  await caches.delete(SHARED);
  return { files, text: texts.join('\n') };
}
