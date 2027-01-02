// Golden no celular. Fica em coleções que só o servidor lê e escreve (as regras do Firestore não as liberam):
//   avisosGolden/{uid}        { ligado, celulares: { id: { endpoint, keys, aparelho, desde } } }
//   goldenEnviadas/{chave}    { em }, para cada lançamento sair uma vez só
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { serve } from '../../../odds-servidor/lib/golden';
import type { Inscricao, PushPayload } from './push';

// A prévia usa o mesmo Firebase do site: com coleções separadas, um não avisa os celulares do outro
export const colecoes = (ambiente = process.env.VERCEL_ENV) => {
  const fim = ambiente === 'production' ? '' : 'Previa';
  return { avisos: `avisosGolden${fim}`, enviadas: `goldenEnviadas${fim}` };
};
export const MAX_CELULARES = 5;
const VALE_MS = 3 * 60e3;
/** A Golden esgota rápido: celular sem internet há mais de 3 min não recebe a velha. */
export const TTL_GOLDEN = 180;

type Celular = Inscricao & { aparelho: string; desde: string };
type Cadastro = { ligado?: boolean; celulares?: Record<string, Celular> };
export type Enviar = (s: Inscricao, payload: PushPayload) => Promise<'ok' | 'falhou' | 'sumiu'>;
export type Oferta = {
  chave: string; tag: string; casas: string[]; jogo: string; liga: string; inicio: number; pernas: { escolha: string; mercado: string }[];
  odd: number; base: number; limite: number | null; novaEm: number; link: string | null;
};

/** Compara a senha sem dizer, pelo tempo, quantas letras acertou. */
export function senhaCerta(cabecalho: string | null, senha: string | undefined): boolean {
  if (!senha || senha.length < 32) return false;
  const resumo = (t: string) => createHash('sha256').update(t).digest();
  return timingSafeEqual(resumo(cabecalho ?? ''), resumo(`Bearer ${senha}`));
}

const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const numero = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
function linkSeguro(v: unknown) {
  try { const u = new URL(String(v)); return u.protocol === 'https:' && !u.username && !u.password ? u.href.slice(0, 500) : null; } catch { return null; }
}

/** Confere de novo o que a VPS mandou: só Golden na faixa, lançada agora e de jogo que não começou. */
export function lerOfertas(corpo: unknown, agora = Date.now()): Oferta[] {
  const lista = (corpo as { ofertas?: unknown })?.ofertas;
  if (!Array.isArray(lista)) return [];
  return lista.slice(0, 50).flatMap((bruta): Oferta[] => {
    const o = (bruta ?? {}) as Record<string, unknown>;
    const odd = numero(o.odd), base = numero(o.base), novaEm = numero(o.novaEm), inicio = numero(o.inicio);
    const chave = texto(o.chave, 120), jogo = texto(o.jogo, 120);
    if (!chave || !jogo || odd === null || base === null || novaEm === null || inicio === null || !serve(o)) return [];
    if (agora - novaEm > VALE_MS || novaEm - agora > 60e3 || inicio <= agora) return [];
    return [{
      chave, jogo, odd, base, novaEm, inicio, tag: texto(o.tag, 80) || chave, liga: texto(o.liga, 80), limite: numero(o.limite), link: linkSeguro(o.link),
      casas: (Array.isArray(o.casas) ? o.casas : []).map((c) => texto(c, 40)).filter(Boolean).slice(0, 5),
      pernas: (Array.isArray(o.pernas) ? o.pernas : []).slice(0, 6).map((p) => ({ escolha: texto(p?.escolha, 80), mercado: texto(p?.mercado, 80) })),
    }];
  });
}

const odd2 = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const quando = (t: number) => new Date(t).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export function avisoDaOferta(o: Oferta): PushPayload {
  const pernas = o.pernas.map((p) => [p.escolha, p.mercado].filter(Boolean).join(' · ')).join(' + ');
  return {
    title: `Golden ${odd2(o.odd)}${o.casas.length ? ` · ${o.casas.join(' + ')}` : ''}`,
    body: [o.jogo, pernas, `Era ${odd2(o.base)} · jogo ${quando(o.inicio)}`].filter(Boolean).join('\n'),
    // A mesma marca do aviso da página aberta: no mesmo celular, um substitui o outro
    tag: `betwise-${o.tag}`, renotify: false, url: o.link ?? '/dashboard/odds',
  };
}

/** Celulares de quem ligou o aviso, sem repetir o mesmo aparelho em duas contas. */
export async function celularesLigados(db: Firestore, c = colecoes()) {
  const contas = await db.collection(c.avisos).where('ligado', '==', true).get();
  const porEndereco = new Map<string, { uid: string; id: string; celular: Celular }>();
  for (const d of contas.docs) for (const [id, celular] of Object.entries((d.data() as Cadastro).celulares ?? {})) {
    if (celular?.endpoint && celular.keys?.p256dh && celular.keys?.auth) porEndereco.set(celular.endpoint, { uid: d.id, id, celular });
  }
  return [...porEndereco.values()];
}

/** Manda cada lançamento uma vez só, mesmo que a VPS reinicie ou repita o pedido. */
export async function mandarGolden(db: Firestore, ofertas: Oferta[], enviar: Enviar, agora = Date.now(), c = colecoes()) {
  const celulares = ofertas.length ? await celularesLigados(db, c) : [];
  if (!celulares.length) return { celulares: celulares.length, novas: 0, enviados: 0 };
  const novas: Oferta[] = [];
  for (const o of ofertas) {
    const ref = db.collection(c.enviadas).doc(createHash('sha256').update(o.chave).digest('hex').slice(0, 40));
    try { await ref.create({ em: agora }); novas.push(o); } catch (e) {
      if ((e as { code?: number })?.code !== 6) throw e; // 6 = já existe: esta já saiu
    }
  }
  const sumiram = new Set<string>();
  let enviados = 0;
  await Promise.all(celulares.flatMap(({ uid, id, celular }) => novas.map(async (o) => {
    const r = await enviar(celular, avisoDaOferta(o));
    if (r === 'ok') enviados++;
    else if (r === 'sumiu') sumiram.add(`${uid}|${id}`);
  })));
  for (const k of sumiram) { const [uid, id] = k.split('|'); await tirarCelular(db, uid, id, c).catch(() => undefined); }
  // As marcas de mais de 3 dias são de jogos que já foram
  if (novas.length) {
    const velhas = await db.collection(c.enviadas).where('em', '<', agora - 3 * 864e5).limit(20).get().catch(() => null);
    await Promise.all((velhas?.docs ?? []).map((d) => d.ref.delete().catch(() => undefined)));
  }
  return { celulares: celulares.length, novas: novas.length, enviados };
}

export async function situacao(db: Firestore, uid: string, c = colecoes()) {
  const d = (await db.collection(c.avisos).doc(uid).get()).data() as Cadastro | undefined;
  return { ligado: d?.ligado === true, celulares: Object.entries(d?.celulares ?? {}).map(([id, x]) => ({ id, aparelho: x.aparelho })) };
}

// O servidor faz um pedido ao endereço da inscrição: só vale o dos serviços de aviso dos navegadores
const SERVICOS = /^(fcm\.googleapis\.com|android\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/;
export function lerCelular(v: unknown, agora = Date.now()): (Celular & { id: string }) | null {
  const o = (v ?? {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown }; aparelho?: unknown };
  try {
    const u = new URL(String(o.endpoint));
    const p256dh = String(o.keys?.p256dh ?? ''), auth = String(o.keys?.auth ?? ''), aparelho = texto(o.aparelho, 40);
    if (u.protocol !== 'https:' || u.port || !SERVICOS.test(u.hostname) || u.href.length > 1000) return null;
    if (!/^[\w-]{80,100}=*$/.test(p256dh) || !/^[\w-]{16,40}=*$/.test(auth) || !/^(Android|iPhone)/.test(aparelho)) return null;
    // O mesmo id que o aparelho calcula para si
    const id = createHash('sha256').update(String(o.endpoint)).digest('hex').slice(0, 40);
    return { id, endpoint: String(o.endpoint), keys: { p256dh, auth }, aparelho, desde: new Date(agora).toISOString() };
  } catch { return null; }
}

/** Cadastrar um celular já liga o aviso. Passou do máximo, sai o mais antigo. */
export async function cadastrarCelular(db: Firestore, uid: string, { id, ...celular }: Celular & { id: string }, c = colecoes()) {
  const ref = db.collection(c.avisos).doc(uid);
  await db.runTransaction(async (t) => {
    const antes = ((await t.get(ref)).data() as Cadastro | undefined)?.celulares ?? {};
    const todos = Object.entries({ ...antes, [id]: celular }).sort(([, a], [, b]) => b.desde.localeCompare(a.desde)).slice(0, MAX_CELULARES);
    t.set(ref, { ligado: true, celulares: Object.fromEntries(todos) });
  });
}

export async function tirarCelular(db: Firestore, uid: string, id: string, c = colecoes()) {
  const ref = db.collection(c.avisos).doc(uid);
  await db.runTransaction(async (t) => {
    const d = (await t.get(ref)).data() as Cadastro | undefined;
    if (!d?.celulares?.[id]) return;
    const { [id]: _, ...resto } = d.celulares;
    t.set(ref, { ligado: d.ligado === true, celulares: resto });
  });
}

/** Liga ou desliga sem descadastrar. Sem celular cadastrado, não grava nada. */
export async function ligarGolden(db: Firestore, uid: string, ligado: boolean, c = colecoes()) {
  const ref = db.collection(c.avisos).doc(uid);
  await db.runTransaction(async (t) => {
    const d = (await t.get(ref)).data() as Cadastro | undefined;
    if (d && d.ligado !== ligado) t.set(ref, { ligado, celulares: d.celulares ?? {} });
  });
}
