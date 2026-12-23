import assert from 'node:assert/strict';
import test from 'node:test';
import { agree, columnCut, readSlip, type SlipWord } from '../src/lib/bets/slip-text';
import { parseMarket } from '../src/lib/results/market';

/** Monta as palavras como o leitor entrega: cada célula é [coluna, texto], cada linha 40 px abaixo da outra. */
const page = (rows: [number, string][][], x = 0, y = 0): SlipWord[] => rows.flatMap((cells, i) => cells.flatMap(([col, text]) => {
  let at = x + col;
  return text.split(' ').map(t => { const w = { text: t, conf: 95, x0: at, y0: y + i * 60, x1: at + t.length * 14, y1: y + i * 60 + 28 }; at = w.x1 + 8; return w; });
}));
const HOUSES = ['Betano', 'Bet365', 'Superbet', 'Stake'];

test('reads a single bet and keeps the market name with the line', () => {
  const r = readSlip(page([
    [[0, 'Betano']],
    [[0, 'Simples R$50,00'], [900, '1.85']],
    [[40, 'Mais de 3.5'], [900, '1.85']],
    [[40, 'Total de Cartões']],
    [[40, 'Atalanta - Mjallby'], [800, '17/12, 17:00']],
    [[0, 'Aposta'], [860, 'R$50,00']],
    [[0, 'Ganhos Potenciais'], [860, 'R$92,50']],
    [[0, 'ID da aposta: 2389441027']],
    [[300, 'CASH OUT R$41,20']],
  ]), HOUSES);
  assert.equal(r.type, 'single');
  const b = r.bets[0];
  assert.deepEqual([b.event, b.betType, b.stake, b.odds, b.bookmaker, b.ticketId], ['Atalanta x Mjallby', 'Total de Cartões - Mais de 3.5', 50, 1.85, 'Betano', '2389441027']);
  assert.deepEqual(r.missing, []);
  const m = parseMarket(b.betType!, b.event!)?.market;
  assert.ok(m?.kind === 'stat' && m.stat === 'cards');
});

test('a line with no market name stays empty instead of turning into goals', () => {
  const r = readSlip(page([
    [[0, 'PSG x Monaco']], [[0, 'Mais de 3,5 @1.75']],
    [[0, 'Investido'], [700, 'R$ 30,00']], [[0, 'Retorno estimado'], [700, 'R$ 52,50']],
  ]));
  assert.equal(r.bets[0].betType, null);
  assert.ok(r.missing.includes('tipo de aposta') && r.missing.includes('casa'));
  assert.deepEqual([r.bets[0].stake, r.bets[0].odds], [30, 1.75]);
});

test('the return fixes a lost comma and an odd that does not add up stays empty', () => {
  const slip = (odd: string) => readSlip(page([
    [[0, 'Porto x Braga']], [[0, 'Resultado Final'], [500, 'Empate'], [800, odd]],
    [[0, 'APOSTA:'], [800, '20,00 R$']], [[0, 'GANHO POTENCIAL'], [800, '22,80 R$']],
  ])).bets[0];
  assert.equal(slip('114').odds, 1.14);
  assert.equal(slip('1.74').odds, null);
  assert.equal(slip('1.14').stake, 20);
});

test('stacked teams, pick by number and lost bets', () => {
  const r = readSlip(page([
    [[0, 'Perdida']], [[0, 'Hoje 21:30']], [[0, 'Palmeiras'], [800, '1']], [[0, 'Bahia'], [800, '2']],
    [[0, 'Resultado Final'], [500, '1'], [800, '1.62']], [[0, 'Stake'], [800, 'R$ 35,00']], [[0, 'Retorno'], [800, 'R$ 0,00']],
  ]), HOUSES);
  const b = r.bets[0];
  assert.deepEqual([b.event, b.betType, b.stake, b.odds, b.status, b.bookmaker], ['Palmeiras x Bahia', 'Resultado Final - Palmeiras', 35, 1.62, 'lost', null]);
});

const leg = (house: string, pick: string, odd: string, stake: string, ev: string): [number, string][][] => [
  [[0, house]], [[0, pick], [500, odd]], [[0, 'Total de Gols']], [[0, ev]], [[0, 'Aposta'], [500, stake]], [[0, 'Retorno Potencial'], [500, 'R$130,00']],
];
test('two slips of the same game make a surebet, stacked or side by side; different games do not', () => {
  const one = leg('Bet365', 'Mais de 2.5', '2.50', 'R$52,00', 'Ajax v Getafe'), two = leg('Betano', 'Menos de 2.5', '1.85', 'R$70,27', 'Ajax - Getafe');
  for (const words of [[...page(one), ...page(two, 0, 500)], [...page(one), ...page(two, 1000)]]) {
    const r = readSlip(words, HOUSES);
    assert.equal(r.type, 'surebet');
    assert.deepEqual(r.bets.map(b => [b.bookmaker, b.stake, b.odds, b.betType]), [['Bet365', 52, 2.5, 'Total de Gols - Mais de 2.5'], ['Betano', 70.27, 1.85, 'Total de Gols - Menos de 2.5']]);
  }
  assert.ok(columnCut([...page(one), ...page(two, 1000)], 1700));
  assert.equal(columnCut(page(one), 650), null);
  const other = readSlip([...page(one), ...page(leg('Betano', 'Menos de 2.5', '1.85', 'R$70,27', 'Lyon - Nice'), 0, 500)], HOUSES);
  assert.deepEqual([other.type, other.bets.length, other.otherBets], ['single', 1, 1]);
});

test('two readings complete each other and a number they disagree on stays empty', () => {
  const r = (odd: string, ev: string | null) => readSlip(page([...(ev ? [[[0, ev]] as [number, string][]] : []), [[0, 'Ambas Marcam - Sim']], [[0, 'Odd'], [600, odd]], [[0, 'Aposta'], [600, 'R$ 10,00']]]));
  assert.equal(agree(r('1.90', null), r('1.90', 'Lens x Nice')).bets[0].event, 'Lens x Nice');
  const clash = agree(r('1.90', 'Lens x Nice'), r('1.96', 'Lens x Nice'));
  assert.equal(clash.bets[0].odds, null);
  assert.ok(clash.missing.includes('odd'));
  assert.equal(clash.bets[0].stake, 10);
});

test('nothing readable gives nothing', () => {
  const r = readSlip([]);
  assert.deepEqual([r.bets[0].event, r.bets[0].stake, r.bets[0].odds, r.bets[0].betType], [null, null, null, null]);
});
