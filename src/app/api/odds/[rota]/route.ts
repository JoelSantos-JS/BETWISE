import type { NextRequest } from 'next/server';
import { app } from '@/lib/firebase';
import { uidDoLogin } from '@/lib/odds/login';

// Ponte para o servidor de odds na VPS. O navegador nunca vê o endereço nem a senha dela.
export const dynamic = 'force-dynamic';

const PARAMETROS: Record<string, string[]> = { estado: [], superodds: [], surebets: ['fora'], sugestoes: [], jogos: ['liga'], jogo: ['id'] };
const falha = (erro: string, status: number) => Response.json({ erro }, { status, headers: { 'Cache-Control': 'no-store' } });

// Cada pessoa pode fazer 240 leituras por minuto; leituras iguais em 1,5 s viram um pedido só à VPS.
const usos = new Map<string, { desde: number; n: number }>();
function passou(uid: string) {
  const agora = Date.now(), u = usos.get(uid);
  if (!u || agora - u.desde > 60e3) {
    if (usos.size > 1000) usos.clear();
    usos.set(uid, { desde: agora, n: 1 });
    return false;
  }
  return ++u.n > 240;
}
type Leitura = { status: number; corpo: unknown; chegou: number };
const recentes = new Map<string, { ate: number; leitura: Promise<Leitura> }>();
function lerVps(alvo: string, senha: string): Promise<Leitura> {
  const agora = Date.now(), r = recentes.get(alvo);
  if (r && r.ate > agora) return r.leitura;
  for (const [k, v] of recentes) if (v.ate <= agora) recentes.delete(k);
  const leitura = fetch(alvo, { headers: { Authorization: `Bearer ${senha}` }, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8000) })
    .then(async (x) => ({ status: x.status, corpo: x.ok ? await x.json() : null, chegou: Date.now() }));
  leitura.catch(() => recentes.delete(alvo));
  recentes.set(alvo, { ate: agora + 1500, leitura });
  return leitura;
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ rota: string }> }) {
  const { rota } = await params;
  if (!Object.hasOwn(PARAMETROS, rota)) return falha('nao_encontrado', 404);
  const uid = await uidDoLogin(req.headers.get('authorization'), app.options.projectId ?? '');
  if (!uid) return falha('sem_login', 401);
  if (passou(uid)) return falha('fora_do_ar', 429);

  const { ODDS_API_URL, ODDS_API_TOKEN } = process.env;
  if (!ODDS_API_URL || !ODDS_API_TOKEN) return falha('nao_configurado', 503);
  try {
    const alvo = new URL(`/api/v1/${rota}`, ODDS_API_URL);
    // A senha só viaja por https; http fica para testar no próprio computador
    if (alvo.protocol !== 'https:' && !['127.0.0.1', 'localhost'].includes(alvo.hostname)) return falha('nao_configurado', 503);
    for (const p of PARAMETROS[rota]) {
      const v = req.nextUrl.searchParams.get(p);
      if (v) alvo.searchParams.set(p, v.slice(0, 300));
    }
    const r = await lerVps(alvo.href, ODDS_API_TOKEN);
    if (r.status === 404) return falha('nao_encontrado', 404);
    if (r.status !== 200) return falha('fora_do_ar', 502);
    // Quanto a resposta ficou guardada aqui: entra na conta do atraso do aviso
    const corpo = rota === 'superodds' ? { ...(r.corpo as object), guardada: Date.now() - r.chegou } : r.corpo;
    return Response.json(corpo, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return falha('fora_do_ar', 502);
  }
}
