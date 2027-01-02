import assert from 'node:assert/strict';
import test from 'node:test';
import { montarMultiplas } from '../src/lib/odds/multiplas';
import { AVISO_PRORROGACAO, type Sugestao } from '../src/lib/odds/sugestoes';

const s = (jogo: string, odd: number, x: Record<string, unknown> = {}, resto: Partial<Sugestao> = {}) => ({
  jogo: { id: jogo, jogo, inicio: `2027-01-03T1${jogo.length}:00:00Z` }, total: [[5, 5], [9, 10], [13, 15], [17, 20]], chance: 0.75, avisos: [],
  entrada: { id: 'gols', odd, casaNome: 'A', iguais: [], link: 'https://a', justa: { odd: odd / 1.01, fonte: 'Z' }, ...x }, ...resto,
}) as unknown as Sugestao;
const perto = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} x ${b}`);

test('dupla: odds e chances multiplicadas, na mesma casa', () => {
  const [d, ...resto] = montarMultiplas([s('a', 1.36), s('bb', 1.42)], 2);
  assert.equal(resto.length, 0); assert.equal(d.casa, 'A');
  perto(d.odd, 1.36 * 1.42); perto(d.chance, 0.5625); perto(d.pede, 1 / d.odd); perto(d.valor, d.chance * d.odd - 1);
  assert.equal(d.vale, true); assert.deepEqual(d.pernas.map(p => p.sugestao.jogo.id), ['a', 'bb']);
  assert.equal(montarMultiplas([s('a', 1.36), s('bb', 1.42)], 3).length, 0);
  assert.equal(montarMultiplas([s('a', 1.36), s('bb', 1.42), s('ccc', 1.5)], 3)[0].pernas.length, 3);
});

test('casas diferentes não formam bilhete; a odd é a da casa do bilhete, não a melhor', () => {
  assert.equal(montarMultiplas([s('a', 1.4), s('bb', 1.4, { casaNome: 'B' })], 2).length, 0);
  assert.equal(montarMultiplas([s('a', 1.4), s('bb', 1.4, { casaNome: 'B', iguais: ['A'] })], 2).length, 0, 'sem a lista de casas, não dá para saber se a outra está em pausa');
  const [d] = montarMultiplas([s('a', 1.4, { porCasa: [['A', 1.4, false], ['B', 1.38, true]] }), s('bb', 1.5, { casaNome: 'B', porCasa: [['B', 1.5, false]] })], 2);
  assert.equal(d.casa, 'B'); perto(d.odd, 1.38 * 1.5); assert.deepEqual(d.pernas.map(p => [p.link, p.semProrrogacaoDita]), [[null, true], ['https://a', false]]);
});

test('nunca junta duas apostas do mesmo jogo', () => {
  assert.equal(montarMultiplas([s('a', 1.4), s('a', 1.5, { id: 'escanteios' })], 2).length, 0);
  const cheios = ['a', 'bb'].flatMap(j => Array.from({ length: 25 }, (_, i) => s(j, 1.6, { id: String(i) })));
  assert.equal(montarMultiplas([...cheios, s('ccc', 1.35)], 3).length, 1, 'dois jogos cheios de opções não escondem o terceiro');
  const semFolga = [1, 2, 3].map(i => s('a', 1.6, { id: String(i), justa: { odd: 1.66, fonte: 'Z' } }, { chance: 0.8 }));
  assert.equal(montarMultiplas([...semFolga, s('a', 1.5), s('bb', 1.5)], 2)[0].vale, true, 'a perna com odd boa não some atrás das outras do mesmo jogo');
});

test('cada jogo entra num bilhete só, e os que valem vêm na frente', () => {
  const l = montarMultiplas([s('a', 1.4, {}, { chance: 0.7 }), s('bb', 1.4, {}, { chance: 0.7 }), s('ccc', 1.5), s('dddd', 1.5), s('eeeee', 1.5)], 2);
  assert.equal(l.length, 2); assert.equal(new Set(l.flatMap(m => m.pernas.map(p => p.sugestao.jogo.id))).size, 4);
  assert.ok(l[0].valor >= l[1].valor); assert.equal(l[0].vale, true);
  assert.equal(montarMultiplas(Array.from({ length: 30 }, (_, i) => s('x'.repeat(i + 1), 1.4)), 2).length, 4);
});

test('perna fraca, fora da faixa, sem odd justa ou com dúvida fica de fora', () => {
  const ok = s('a', 1.4), fora = (x: Sugestao) => assert.equal(montarMultiplas([ok, x], 2).length, 0);
  fora(s('bb', 1.29)); fora(s('bb', 1.66)); fora(s('bb', 1.4, { justa: null })); fora(s('bb', 1.4, { justa: { odd: 1.5, fonte: 'Z' } })); fora(s('bb', 1.4, { emPausa: true }));
  fora(s('bb', 1.4, {}, { avisos: ['Jogador em dúvida: confira se ele joga.'] }));
  assert.equal(montarMultiplas([ok, s('bb', 1.4, {}, { avisos: [AVISO_PRORROGACAO] })], 2).length, 1);
});

test('uma perna com odd abaixo da justa aparece, mas não como "Vale"', () => {
  const [d] = montarMultiplas([s('a', 1.5), s('bb', 1.5, { justa: { odd: 1.55, fonte: 'Z' } })], 2);
  assert.ok(d.valor > 0.03); assert.equal(d.vale, false);
});
