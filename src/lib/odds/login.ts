import 'server-only';
import { createPublicKey, verify, type JsonWebKey } from 'node:crypto';

// Confere o login do Firebase no servidor, com as chaves públicas do Google (sem conta de serviço).
const CHAVES = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
let guardadas: { ate: number; lidas: number; chaves: Record<string, JsonWebKey> } = { ate: 0, lidas: 0, chaves: {} };
let lendo: Promise<void> | null = null;

async function lerChaves() {
  guardadas.lidas = Date.now(); // conta também a tentativa que falha
  const r = await fetch(CHAVES, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error('chaves do Google indisponíveis');
  const { keys } = (await r.json()) as { keys: (JsonWebKey & { kid: string })[] };
  guardadas = { ate: Date.now() + 3600e3, lidas: Date.now(), chaves: Object.fromEntries(keys.map((k) => [k.kid, k])) };
}

async function chave(kid: string): Promise<JsonWebKey | undefined> {
  // Uma leitura por vez e no máximo uma a cada 30 s: token inventado não vira enxurrada de pedidos ao Google
  const falta = Date.now() > guardadas.ate || !Object.hasOwn(guardadas.chaves, kid);
  if (falta && (lendo || Date.now() - guardadas.lidas > 30e3)) {
    lendo ??= lerChaves().finally(() => { lendo = null; });
    await lendo;
  }
  return Object.hasOwn(guardadas.chaves, kid) ? guardadas.chaves[kid] : undefined;
}

const ler = (parte: string) => JSON.parse(Buffer.from(parte, 'base64url').toString('utf8'));

/** Devolve o uid de quem está logado, ou null. */
export async function uidDoLogin(cabecalho: string | null, projeto: string): Promise<string | null> {
  try {
    const token = /^Bearer (.+)$/.exec(cabecalho ?? '')?.[1];
    const partes = token?.split('.');
    if (partes?.length !== 3) return null;
    const topo = ler(partes[0]);
    const dados = ler(partes[1]);
    const agora = Date.now() / 1000;
    if (dados.aud !== projeto || dados.iss !== `https://securetoken.google.com/${projeto}`) return null;
    if (!(dados.exp > agora) || !(dados.iat <= agora + 60) || typeof dados.sub !== 'string' || !dados.sub) return null;
    // O Firebase de teste (emulador) não assina. Só vale fora de produção e em projeto "demo-".
    const teste = process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_FIREBASE_TESTE === '1' && projeto.startsWith('demo-');
    if (teste && topo.alg === 'none') return dados.sub;
    if (topo.alg !== 'RS256' || typeof topo.kid !== 'string') return null;
    const jwk = await chave(topo.kid);
    if (!jwk) return null;
    const ok = verify('RSA-SHA256', Buffer.from(`${partes[0]}.${partes[1]}`), createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(partes[2], 'base64url'));
    return ok ? dados.sub : null;
  } catch {
    return null;
  }
}
