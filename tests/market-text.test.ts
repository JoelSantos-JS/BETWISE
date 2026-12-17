import assert from 'node:assert/strict';
import test from 'node:test';
import { withMarketName } from '../src/lib/bets/market-text';
import { parseMarket } from '../src/lib/results/market';
import { settleFromScore } from '../src/lib/results/settle';
import { earlySettlement } from '../src/lib/results/early';
import type { Fixture } from '../src/lib/results/fixtures';
import type { Bet } from '../src/lib/types';

const ev = 'Atalanta vs. Mjallby';
const kind = (t: string) => { const m = parseMarket(t, ev)?.market; return m ? (m.kind === 'stat' ? `stat:${m.stat}` : m.kind) : null; };

test('a bare line read from the slip gets the market name back', () => {
  assert.equal(withMarketName('Mais de 3,5', 'Total de Cartões'), 'Total de Cartões - Mais de 3,5');
  assert.equal(withMarketName('Over 9.5', 'Escanteios'), 'Escanteios - Over 9.5');
  assert.equal(withMarketName('+2.5', 'Total de Gols'), 'Total de Gols - +2.5');
  assert.equal(withMarketName('Menos 10', 'Faltas'), 'Faltas - Menos 10');
  // Já diz o mercado, ou não há nome: fica como veio.
  assert.equal(withMarketName('Mais de 3,5 cartões', 'Total de Cartões'), 'Mais de 3,5 cartões');
  assert.equal(withMarketName('Atalanta', 'Resultado Final'), 'Atalanta');
  assert.equal(withMarketName('Mais de 3,5', null), 'Mais de 3,5');
  assert.equal(withMarketName('Mais de 3,5', 'Mais de 3,5'), 'Mais de 3,5');
  assert.equal(withMarketName(null, 'Total de Cartões'), null);
});

test('with the market name the line is read as cards, corners or shots, not goals', () => {
  assert.equal(kind('Mais de 3,5'), 'total');
  assert.equal(kind(withMarketName('Mais de 3,5', 'Total de Cartões')!), 'stat:cards');
  assert.equal(kind(withMarketName('Mais de 9,5', 'Escanteios')!), 'stat:corners');
  assert.equal(kind(withMarketName('Mais de 22,5', 'Total de chutes')!), 'stat:shots');
  assert.equal(kind(withMarketName('Mais de 8,5', 'Chutes ao gol')!), 'stat:shotsOnTarget');
  assert.equal(kind(withMarketName('Mais de 2,5', 'Total de gols')!), 'total');
});

const bet = (betType: string): Bet => ({ id: 'b', type: 'single', sport: 'Futebol', event: ev, betType, stake: 30, odds: 1.75, status: 'pending', date: new Date() } as Bet);

test('cards settle from the ESPN card count, and wait for the user when it is missing or there was a red', () => {
  const b = bet('Total de cartões - Mais de 3,5');
  const lost = settleFromScore(b, { ft: [2, 0], ht: null, stats: { team1: { cards: 1, red: 0 }, team2: { cards: 2, red: 0 } } });
  assert.ok(lost.ok && lost.status === 'lost' && lost.realizedProfit === -30);
  const won = settleFromScore(b, { ft: [2, 0], ht: null, stats: { team1: { cards: 2, red: 0 }, team2: { cards: 2, red: 0 } } });
  assert.ok(won.ok && won.status === 'won' && Math.abs(won.realizedProfit! - 22.5) < 0.001);
  const none = settleFromScore(b, { ft: [2, 0], ht: null, stats: { team1: { cards: null }, team2: { cards: null } } });
  assert.ok(!none.ok && /cartões/.test(none.reason));
  const red = settleFromScore(b, { ft: [2, 0], ht: null, stats: { team1: { cards: 2, red: 1 }, team2: { cards: 2, red: 0 } } });
  assert.ok(!red.ok && /vermelho/.test(red.reason));
});

test('goals on the scoreboard never close a cards bet early', () => {
  const f: Fixture = { id: 'espn:uefa.europa:1', provider: 'espn', kickoff: '2026-12-17T20:00:00Z', competition: '', home: 'Atalanta', away: 'Mjallby',
    homeNames: ['Atalanta'], awayNames: ['Mjallby'], status: 'live', ft: null, ht: null, live: { home: 3, away: 1 }, extraTime: false,
    stats: { home: { cards: 1, red: 0 }, away: { cards: 1, red: 0 } } };
  assert.equal(earlySettlement(bet('Total de cartões - Mais de 3,5'), f, false), null);
  assert.ok(earlySettlement(bet('Total de cartões - Mais de 3,5'), { ...f, stats: { home: { cards: 3, red: 0 }, away: { cards: 1, red: 0 } } }, false));
});
