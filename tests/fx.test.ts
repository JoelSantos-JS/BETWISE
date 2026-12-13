import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchRates, parseAwesome, parseFrankfurter, toBrl } from '../src/lib/fx';

test('lê a cotação da AwesomeAPI', () => {
  const r = parseAwesome({ USDBRL: { bid: '5.4321', create_date: '2026-12-13 20:00:00' }, EURBRL: { bid: '6.1' } });
  assert.deepEqual(r, { USD: 5.4321, EUR: 6.1, at: '2026-12-13 20:00:00', source: 'AwesomeAPI' });
  assert.equal(parseAwesome({ status: 429 }), null);
  assert.equal(parseAwesome({ USDBRL: { bid: '0' }, EURBRL: { bid: '6' } }), null);
});

test('cai para o Frankfurter quando a AwesomeAPI falha', async () => {
  const r = await fetchRates(async (url) => {
    if (url.includes('awesomeapi')) throw new Error('fora');
    return url.includes('from=USD') ? { date: '2026-12-12', rates: { BRL: 5.5 } } : { rates: { BRL: 6.2 } };
  });
  assert.deepEqual(r, { USD: 5.5, EUR: 6.2, at: '2026-12-12', source: 'Frankfurter (BCE)' });
  assert.equal(await fetchRates(async () => { throw new Error('sem rede'); }), null);
  assert.equal(parseFrankfurter({ rates: {} }, { rates: { BRL: 6 } }), null);
});

test('converte para reais com 2 casas', () => {
  assert.equal(toBrl(10, 5.4321), 54.32);
  assert.equal(toBrl(33.33, 6.105), 203.48);
});
