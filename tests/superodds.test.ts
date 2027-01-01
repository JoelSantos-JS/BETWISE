import test from 'node:test';
import assert from 'node:assert/strict';
import { atrasoDoAviso, mediana, naCasa } from '../src/lib/odds/superodds';
import type { RespostaSuperOdds, SuperOdd } from '../src/lib/odds/tipos';

const item = {
  ids: ['betaro', 'velvet'], casas: ['Betaro', 'VelvetSpin'], casa: 'betaro', casaNome: 'Betaro', link: 'https://b.exemplo/1', apostas: 9, esgotada: true, novaEm: 1000,
  porCasa: { betaro: { link: 'https://b.exemplo/1', apostas: 9, esgotada: true }, velvet: { link: 'https://v.exemplo/1', apostas: 2, esgotada: false } },
} as unknown as SuperOdd;

test('o botão abre o jogo na casa escolhida no filtro, com a situação dela', () => {
  const v = naCasa(item, 'velvet');
  assert.deepEqual([v.casa, v.casaNome, v.link, v.apostas, v.esgotada], ['velvet', 'VelvetSpin', 'https://v.exemplo/1', 2, false]);
  assert.equal(naCasa(item, ''), item);
  assert.equal(naCasa(item, 'betaro'), item);
  assert.equal(naCasa(item, '99play'), item, 'oferta que não está na casa não muda');
  assert.equal(naCasa({ ...item, porCasa: undefined }, 'velvet').link, 'https://b.exemplo/1', 'servidor antigo: continua como era');
});
test('o atraso soma servidor, ponte e pedido, sem usar o relógio do aparelho', () => {
  const d = { enviado: 3000, guardada: 700, trajeto: 300 } as RespostaSuperOdds;
  assert.equal(atrasoDoAviso(item, d), 3000);
  assert.equal(atrasoDoAviso({ ...item, novaEm: null }, d), null);
  assert.equal(atrasoDoAviso(item, {} as RespostaSuperOdds), null);
  assert.equal(mediana([5, 1, 3]), 3); assert.equal(mediana([4, 2]), 3);
});
