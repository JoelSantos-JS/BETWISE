import assert from 'node:assert/strict';
import test from 'node:test';
import { doubtsOf, fromAi, fromSlip, missingOf, toDraft, withGame } from '../src/lib/bets/entry-draft';
import { brandKey, matchHouse } from '../src/lib/bets/known-houses';
import { mergeReadings, readTyped, unsureOf } from '../src/lib/bets/print-reading';
import { houseMarks, readSlip, withMarks, type SlipBet, type SlipWord } from '../src/lib/bets/slip-text';
import type { Fixture } from '../src/lib/results/fixtures';
import type { Bookmaker } from '../src/lib/types';

const page = (rows: [number, string][][]): SlipWord[] => rows.flatMap((cells, i) => cells.flatMap(([col, text]) => {
  let at = col;
  return text.split(' ').map(t => { const w = { text: t, conf: 95, x0: at, y0: i * 60, x1: at + t.length * 14, y1: i * 60 + 28 }; at = w.x1 + 8; return w; });
}));
const HOUSES = ['Betano', 'bet365', 'Superbet', '7K Bet'];
const cadastro = HOUSES.map((name, i) => ({ id: `h${i}`, name })) as Bookmaker[];
const bet = (b: Partial<SlipBet> = {}): SlipBet => ({ event: 'Grêmio x Bahia', betType: 'Total de Gols - Mais de 2,5', bookmaker: 'Betano', stake: 50, odds: 1.85, ticketId: null, status: 'pending', oddsPrinted: true, checked: true,
  isBoostedBet: false, isFreebet: false, hasPa: false, sport: 'Futebol', multiple: false, doubts: [], unknownHouse: null, ...b });
const own = (...bets: SlipBet[]) => bets.flatMap(b => fromSlip({ type: 'single', bets: [b], others: [], otherBets: 0, missing: [] }));
const ai = (b: Record<string, unknown> = {}) => fromAi([{ type: 'single', event: 'Grêmio x Bahia', betType: 'Total de gols - Mais de 2,5', bookmaker: 'Betano', stake: 50, odds: 1.85, status: 'pending', subBets: [], ...b }]);
const slip = (...top: [number, string][][]) => page([...top, [[0, 'Mais de 2,5'], [600, '1,85']], [[0, 'Total de Gols']], [[0, 'Grêmio x Bahia']], [[0, 'Valor da aposta'], [600, 'R$ 50,00']], [[0, 'Ganho potencial'], [600, 'R$ 92,50']]]);

test('the logo read in a separate pass names the house', () => {
  const words = slip([[0, 'SuPeraAT']]);
  assert.equal(readSlip(words, HOUSES).bets[0].bookmaker, null);
  const marks = houseMarks(slip([[0, 'SUPERBET']]), HOUSES);
  assert.deepEqual(marks.map(m => m.text), ['Superbet']);
  const r = readSlip(withMarks(words, marks), HOUSES);
  assert.deepEqual([r.bets[0].bookmaker, r.bets[0].doubts, r.missing], ['Superbet', [], []]);
});

test('address, one wrong letter and unknown house', () => {
  assert.equal(houseMarks(page([[[0, 'Betano.bet.br']]]), HOUSES)[0]?.text, 'Betano');
  assert.equal(houseMarks(page([[[0, '7Kbetbr']]]), HOUSES)[0]?.text, '7K Bet');
  assert.equal(houseMarks(page([[[0, 'Superbel']]]), HOUSES).length, 0);
  const near = houseMarks(page([[[0, 'Superbel']]]), HOUSES, true);
  assert.deepEqual([near[0].text, near[0].guess], ['Superbet', true]);
  assert.deepEqual(readSlip(withMarks(slip([[0, 'x']]), near), HOUSES).bets[0].doubts, ['casa']);
  assert.equal(houseMarks(page([[[0, 'Apostas']], [[0, 'Simples']], [[0, 'Retorno']]]), [...HOUSES, 'Apostou'], true).length, 0);
  const r = readSlip(slip([[0, 'Pixbet']]), HOUSES);
  assert.deepEqual([r.bets[0].bookmaker, r.bets[0].unknownHouse], [null, 'Pixbet']);
  const d = toDraft(own(r.bets[0])[0], cadastro, 'print');
  assert.ok(d.notes.some(n => n.includes('Pixbet')) && missingOf(d, cadastro).includes('casa'));
  // Só uma casa no cadastro: a do print não vira ela.
  assert.equal(toDraft(own(r.bets[0])[0], cadastro.slice(0, 1), 'print').legs[0].house, '');
});

test('house names from the AI find the registered one', () => {
  assert.equal(brandKey('https://www.betano.bet.br'), 'betano');
  assert.equal(matchHouse(cadastro, 'Superbet Brasil')?.name, 'Superbet');
  assert.equal(matchHouse([{ name: 'Betano Joel' }, { name: 'KTO' }], 'Betano')?.name, 'Betano Joel');
  assert.equal(matchHouse([{ name: 'Betano 1' }, { name: 'Betano 2' }], 'Betano'), undefined);
  assert.equal(matchHouse(cadastro, 'Betsson'), undefined);
  assert.equal(matchHouse(cadastro, null), undefined);
});

test('team badges and the player line stay out of the game', () => {
  const r = readSlip(page([[[0, '(os) Golden State Warriors']], [[0, '(PS) Phoenix Suns']], [[0, 'Stephen Curry mais de 4,5'], [700, '1,91']], [[0, 'Cestas de 3 pontos']], [[0, 'Valor apostado'], [600, 'R$ 30,00']], [[0, 'Retorno potencial'], [600, 'R$ 57,30']]]));
  assert.deepEqual([r.bets[0].event, r.bets[0].betType, r.bets[0].sport], ['Golden State Warriors x Phoenix Suns', 'Cestas de 3 pontos - Stephen Curry mais de 4,5', 'Basquete']);
});

test('one logo on top of a list of different games is used for all, with a warning', () => {
  const card = (home: string, away: string, odd: string, ret: string): [number, string][][] => [[[0, 'Mais de 2,5'], [600, odd]], [[0, 'Total de Gols']], [[0, `${home} x ${away}`]], [[0, 'Valor da aposta'], [600, 'R$ 50,00']], [[0, 'Ganho potencial'], [600, `R$ ${ret}`]]];
  const list = readSlip(page([[[0, 'Superbet']], ...card('Lens', 'Lille', '1,50', '75,00'), [], [], ...card('Porto', 'Braga', '1,80', '90,00')]), HOUSES);
  assert.deepEqual([...list.bets, ...list.others].map(b => [b.bookmaker, b.doubts.includes('casa')]), [['Superbet', false], ['Superbet', true]]);
  // Mesmo jogo pode ser surebet em outra casa: não herda.
  const sure = readSlip(page([[[0, 'Superbet']], ...card('Lens', 'Lille', '1,50', '75,00'), [], [], ...card('Lens', 'Lille', '1,80', '90,00')]), HOUSES);
  assert.deepEqual(sure.bets.map(b => b.bookmaker), ['Superbet', null]);
});

test('AI is asked only when something is missing or doubtful', () => {
  assert.deepEqual(unsureOf(own(bet())[0]), []);
  assert.deepEqual(unsureOf(own(bet({ bookmaker: null }))[0]), ['casa']);
  assert.deepEqual(unsureOf(own(bet({ bookmaker: null, unknownHouse: 'Pixbet' }))[0]), []);
  assert.deepEqual(unsureOf(own(bet({ doubts: ['jogo'], betType: 'Mais de 2,5', odds: null, stake: null }))[0]), ['jogo', 'mercado', 'odd', 'valor']);
});

test('AI fills the gaps, never swaps a sure value in silence', () => {
  const [e] = mergeReadings(own(bet({ bookmaker: null, doubts: ['jogo'], event: 'Grernio x Bahia' })), ai({ stake: 500 }));
  assert.deepEqual([e.event, e.legs[0].bookmaker, e.legs[0].stake, e.legs[0].odds], ['Grêmio x Bahia', 'Betano', 50, 1.85]);
  assert.ok(e.notes.some(n => n.includes('completou') && n.includes('jogo') && n.includes('casa')));
  assert.ok(e.notes.some(n => n.includes('valor 500,00 em vez de 50,00')));
  assert.deepEqual(doubtsOf(toDraft(e, cadastro, 'print')), []);
  // Sem nada em comum com o que o aparelho leu, a IA não mexe.
  const two = mergeReadings(own(bet(), bet({ event: 'Lens x Lille', odds: 2.4, stake: 20, bookmaker: null })), ai({ event: 'Porto x Braga', odds: 3.1, stake: 7 }));
  assert.deepEqual(two.map(x => [x.event, x.legs[0].bookmaker]), [['Grêmio x Bahia', 'Betano'], ['Lens x Lille', null]]);
});

test('each slip of a list gets its own data from the AI, and bets only the AI saw are added', () => {
  const list = fromAi([
    { type: 'single', event: 'Lens x Lille', betType: 'Resultado final - Lens', bookmaker: 'bet365', stake: 20, odds: 2.4, status: 'pending', subBets: [] },
    { type: 'single', event: 'Grêmio x Bahia', betType: 'Total de gols - Mais de 2,5', bookmaker: 'Betano', stake: 50, odds: 1.85, status: 'pending', subBets: [] },
    { type: 'single', event: 'Porto x Braga', betType: 'Resultado final - Porto', bookmaker: 'bet365', stake: 10, odds: 1.5, status: 'pending', subBets: [] },
  ]);
  const out = mergeReadings(own(bet({ bookmaker: null }), bet({ event: null, betType: null, odds: 2.4, stake: 20, bookmaker: null })), list);
  assert.deepEqual(out.map(e => [e.event, e.legs[0].bookmaker, e.legs[0].odds]), [['Grêmio x Bahia', 'Betano', 1.85], ['Lens x Lille', 'bet365', 2.4], ['Porto x Braga', 'bet365', 1.5]]);
  assert.equal(mergeReadings([], list).length, 3);
});

test('a team name with swapped letters is fixed by the real game, and only by one game', () => {
  const now = new Date('2026-12-31T18:00:00Z');
  const f = (id: string, home: string, away: string): Fixture => ({ id, provider: 'espn', kickoff: '2026-12-31T23:00:00Z', competition: '', home, away, homeNames: [home], awayNames: [away], status: 'scheduled', ft: null, ht: null }) as unknown as Fixture;
  const d = toDraft(own(bet({ event: 'Penaro!l x Nacional', doubts: ['jogo'] }))[0], cadastro, 'print');
  const hit = withGame(d, [f('1', 'Peñarol', 'Nacional'), f('2', 'River Plate', 'Boca Juniors')], now);
  assert.deepEqual([hit.event, doubtsOf(hit), hit.kickoff], ['Peñarol x Nacional', [], '2026-12-31T20:00']);
  assert.equal(withGame(d, [f('2', 'River Plate', 'Boca Juniors')], now), d);
  const same = toDraft(own(bet())[0], cadastro, 'print');
  assert.equal(withGame(same, [f('3', 'Grêmio', 'Bahia')], now).event, 'Grêmio x Bahia');
});

test('typed and spoken bets call the AI only when the device did not get everything', async t => {
  let calls = 0, fail = false;
  const real = globalThis.fetch, log = t.mock.method(console, 'error', () => {});
  globalThis.fetch = (async () => { calls++; return fail ? new Response('quota', { status: 429 }) : Response.json({ bets: [{ type: 'single', event: 'Lens x Lille', betType: 'Empate', bookmaker: 'Betano', stake: 10, odds: 3, status: 'pending', subBets: [] }] }); }) as typeof fetch;
  try {
    const key = { apiKey: 'x', model: '' }, read = (said: string, k: typeof key | null = key) => readTyped(said, HOUSES, k, '2027-01-02');
    for (const said of ['Flamengo x Palmeiras, mais de 2,5 gols, odd 1,85, 50 reais na Betano', 'Santos vence odd 1,75 20 reais Betano', 'Flamengo vence odd 1,80, Santos vence odd 2, 50 reais em cada, tudo na Betano',
      'surebet Arsenal x Chelsea, Betano mais de 2,5 gols odd 2,10 100 reais, bet365 menos de 2,5 gols odd 2,05 102 reais']) {
      const r = await read(said);
      assert.deepEqual([calls, r.ai], [0, 'fora'], said); assert.ok(r.entries.length);
    }
    const noHouse = 'Flamengo x Palmeiras, mais de 2,5 gols, odd 1,85, 50 reais';
    assert.equal((await read(noHouse, null)).entries[0].event, 'Flamengo x Palmeiras'); assert.equal(calls, 0, 'sem chave nunca chama');
    const asked = await read(noHouse);
    assert.deepEqual([calls, asked.ai, asked.entries[0].event, asked.entries[0].said], [1, 'ajudou', 'Lens x Lille', noHouse]);
    await read('o jogo do mengão lá que eu te falei'); assert.equal(calls, 2, 'não achou nada: pergunta');
    fail = true;
    const kept = await read(noHouse);
    assert.deepEqual([kept.ai, kept.entries[0].event, log.mock.callCount()], ['falhou', 'Flamengo x Palmeiras', 1]);
  } finally { globalThis.fetch = real; }
});
