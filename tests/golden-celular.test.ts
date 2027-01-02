import test from 'node:test';
import assert from 'node:assert/strict';
import type { Firestore } from 'firebase-admin/firestore';
import { avisoDaOferta, cadastrarCelular, colecoes, lerCelular, lerOfertas, ligarGolden, mandarGolden, senhaCerta, situacao, tirarCelular, type Enviar } from '../src/lib/server/golden';

// Firestore de mentira, na memória
function banco() {
  const dados = new Map<string, Record<string, unknown>>();
  const doc = (caminho: string) => ({
    caminho,
    get: async () => ({ data: () => dados.get(caminho) }),
    create: async (v: Record<string, unknown>) => { if (dados.has(caminho)) throw Object.assign(new Error('existe'), { code: 6 }); dados.set(caminho, v); },
    set: async (v: Record<string, unknown>) => { dados.set(caminho, v); },
    delete: async () => { dados.delete(caminho); },
  });
  const consulta = (col: string, campo: string, op: string, valor: never) => ({
    limit: () => consulta(col, campo, op, valor),
    get: async () => ({ docs: [...dados].filter(([k, v]) => k.startsWith(`${col}/`) && (op === '==' ? v[campo] === valor : (v[campo] as never) < valor)).map(([k, v]) => ({ id: k.split('/')[1], data: () => v, ref: doc(k) })) }),
  });
  const db = {
    collection: (col: string) => ({ doc: (id: string) => doc(`${col}/${id}`), where: (c: string, o: string, v: never) => consulta(col, c, o, v) }),
    runTransaction: async (f: (t: unknown) => Promise<void>) => f({ get: (r: ReturnType<typeof doc>) => r.get(), set: (r: ReturnType<typeof doc>, v: Record<string, unknown>) => { dados.set(r.caminho, v); } }),
  };
  return { db: db as unknown as Firestore, dados };
}
const agora = Date.parse('2027-01-02T12:00:00Z');
const oferta = (extra = {}) => ({ chave: 'lista|1', tag: '1|1.65', golden: true, casas: ['Betaro', 'VelvetSpin'], jogo: 'Brighton x Manchester United', liga: 'Premier League', inicio: agora + 36e5, pernas: [{ escolha: 'Sim', mercado: 'Ambas equipes marcam' }], odd: 1.65, base: 1.46, limite: 2000, novaEm: agora - 2000, link: 'https://casa.exemplo/sports#/sport/66/event/1', ...extra });
const aparelho = (n: number, nome = 'Android · navegador') => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${n}`, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) }, aparelho: nome });
const cadastrar = async (db: Firestore, uid: string, n: number, desde = agora) => { const c = lerCelular(aparelho(n), desde)!; await cadastrarCelular(db, uid, c); return c.id; };
const ok: Enviar = async () => 'ok';

test('só a senha certa passa', () => {
  const s = 'x'.repeat(64);
  assert.equal(senhaCerta(`Bearer ${s}`, s), true);
  for (const c of [null, '', s, `Bearer ${s}y`, 'Bearer ']) assert.equal(senhaCerta(c, s), false);
  assert.equal(senhaCerta('Bearer ', ''), false); assert.equal(senhaCerta('Bearer undefined', undefined), false);
});
test('o site confere a oferta de novo: faixa, Golden, idade, jogo e endereço', () => {
  const odds = (l: object[]) => lerOfertas({ ofertas: l }, agora).map((o) => o.odd);
  assert.deepEqual(odds([1.49, 1.5, 2, 2.01].map((odd) => oferta({ odd }))), [1.5, 2]);
  assert.deepEqual(odds([oferta({ golden: false, odd: 1.7 }), oferta({ novaEm: agora - 4 * 60e3 }), oferta({ inicio: agora - 1 }), oferta({ jogo: '' })]), []);
  assert.deepEqual(lerOfertas(null), []); assert.deepEqual(lerOfertas({ ofertas: [null, 3, 'x'] }, agora), []);
  assert.equal(lerOfertas({ ofertas: [oferta({ link: 'javascript:alert(1)' })] }, agora)[0].link, null);
});
test('o aviso diz odd, casa, aposta e jogo, e o toque abre o jogo na casa', () => {
  const a = avisoDaOferta(lerOfertas({ ofertas: [oferta()] }, agora)[0]);
  assert.equal(a.title, 'Golden 1,65 · Betaro + VelvetSpin');
  assert.equal(a.body.split('\n').slice(0, 2).join('|'), 'Brighton x Manchester United|Sim · Ambas equipes marcam'); assert.match(a.body, /Era 1,46 · jogo 02\/01, 10:00/);
  assert.equal(a.url, 'https://casa.exemplo/sports#/sport/66/event/1'); assert.equal(a.tag, 'betwise-1|1.65'); assert.equal(a.renotify, false);
});
test('só recebe quem ligou; o mesmo lançamento sai uma vez, mesmo repetido', async () => {
  const { db, dados } = banco(), c = colecoes('production'), enviados: string[] = [];
  const enviar: Enviar = async (s) => { enviados.push(s.endpoint); return 'ok'; };
  dados.set('users/outro/pushSubscriptions', { endpoint: 'https://fcm.googleapis.com/resultados' }); // só resultado: nunca entra
  await cadastrar(db, 'joel', 1); await cadastrar(db, 'desligou', 2); await ligarGolden(db, 'desligou', false);
  const l = lerOfertas({ ofertas: [oferta()] }, agora), col = colecoes();
  assert.deepEqual(await mandarGolden(db, l, enviar, agora, col), { celulares: 1, novas: 1, enviados: 1 });
  assert.deepEqual(await mandarGolden(db, l, enviar, agora, col), { celulares: 1, novas: 0, enviados: 0 });
  assert.deepEqual(enviados, ['https://fcm.googleapis.com/fcm/send/1']);
  assert.notEqual(c.avisos, colecoes('preview').avisos, 'a prévia não avisa os celulares do site');
});
test('sem celular ligado não marca como enviada; dois pedidos juntos mandam uma vez', async () => {
  const { db } = banco(), l = lerOfertas({ ofertas: [oferta()] }, agora);
  assert.equal((await mandarGolden(db, l, ok, agora)).celulares, 0);
  await cadastrar(db, 'joel', 1);
  const r = await Promise.all([mandarGolden(db, l, ok, agora), mandarGolden(db, l, ok, agora)]);
  assert.equal(r[0].enviados + r[1].enviados, 1);
});
test('inscrição cancelada sai da lista; as marcas velhas são apagadas', async () => {
  const { db, dados } = banco(); await cadastrar(db, 'joel', 1); await cadastrar(db, 'joel', 2);
  dados.set(`${colecoes().enviadas}/velha`, { em: agora - 4 * 864e5 });
  await mandarGolden(db, lerOfertas({ ofertas: [oferta()] }, agora), async (s) => (s.endpoint.endsWith('1') ? 'sumiu' : 'ok'), agora);
  const s = await situacao(db, 'joel'); assert.equal(s.celulares.length, 1); assert.equal(s.ligado, true);
  assert.equal(dados.has(`${colecoes().enviadas}/velha`), false);
});
test('cadastro: liga sozinho, guarda até 5, desliga sem descadastrar e tira um', async () => {
  const { db } = banco(); await ligarGolden(db, 'joel', true); assert.deepEqual(await situacao(db, 'joel'), { ligado: false, celulares: [] });
  const ids: string[] = []; for (let n = 1; n <= 6; n++) ids.push(await cadastrar(db, 'joel', n, agora + n * 1000));
  let s = await situacao(db, 'joel'); assert.equal(s.celulares.length, 5); assert.ok(!s.celulares.some((x) => x.id === ids[0]), 'sai o mais antigo');
  await ligarGolden(db, 'joel', false); s = await situacao(db, 'joel'); assert.equal(s.ligado, false); assert.equal(s.celulares.length, 5);
  await tirarCelular(db, 'joel', ids[5]); assert.equal((await situacao(db, 'joel')).celulares.length, 4);
});
test('só celular e só endereço de serviço de aviso entram no cadastro', () => {
  assert.ok(lerCelular(aparelho(1))); assert.ok(lerCelular({ ...aparelho(1, 'iPhone · app instalado'), endpoint: 'https://web.push.apple.com/abc' }));
  assert.equal(lerCelular(aparelho(1, 'Windows · navegador')), null);
  for (const endpoint of ['https://exemplo.com/x', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.mau.com/x', 'https://169.254.169.254/', 'https://fcm.googleapis.com:8443/x']) assert.equal(lerCelular({ ...aparelho(1), endpoint }), null, endpoint);
  assert.equal(lerCelular(null), null); assert.equal(lerCelular({ ...aparelho(1), keys: {} }), null);
});
