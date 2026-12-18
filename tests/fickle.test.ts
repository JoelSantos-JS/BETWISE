import assert from 'node:assert/strict';
import test from 'node:test';
import { fickleMarks, pickOf, playerKey, teamKey } from '../src/lib/bets/fickle';
import type { Bet } from '../src/lib/types';

let n = 0;
const bet = (event: string, betType: string, status: Bet['status'], extra: Partial<Bet> = {}): Bet =>
  ({ id: String(++n), type: 'single', sport: 'Futebol', event, betType, status, date: new Date(2026, 11, 1 + n), ...extra }) as Bet;

test('pickOf acha o time escolhido e o jogador', () => {
  assert.deepEqual(pickOf(bet('Flamengo x Palmeiras', 'Vitória Flamengo', 'won')), { kind: 'team', key: teamKey('Flamengo'), label: 'Flamengo' });
  assert.equal(pickOf(bet('Flamengo x Palmeiras', 'Handicap asiático Palmeiras +0.5', 'won'))?.label, 'Palmeiras');
  assert.equal(pickOf(bet('Flamengo x Palmeiras', 'Mais de 2.5 gols', 'won')), null);
  assert.equal(pickOf(bet('Flamengo x Palmeiras', 'Empate', 'won')), null);
  assert.equal(pickOf(bet('Flamengo x Palmeiras', 'Lay Flamengo', 'won')), null);
  const p = pickOf(bet('Real Madrid x Barcelona', 'Vini Jr mais de 0,5 chutes ao gol', 'won'));
  assert.equal(p?.kind, 'player');
  assert.equal(p?.key, playerKey('Vinicius Junior'));
  assert.equal(pickOf(bet('Lakers x Celtics', 'x', 'won', { prop: { athleteName: 'LeBron James' } as Bet['prop'] }))?.label, 'LeBron James');
  assert.equal(pickOf({ ...bet('Flamengo x Palmeiras', 'Vitória Flamengo', 'won'), type: 'surebet' }), null);
});

test('marca quem foi pego 5+ vezes com menos da metade de green', () => {
  const bets = [
    ...['won', 'lost', 'lost', 'lost', 'won'].map(s => bet('Flamengo x Palmeiras', 'Vitória Flamengo', s as Bet['status'])),
    ...['won', 'won', 'lost', 'won', 'lost'].map(s => bet('Santos x Flamengo', 'Santos vence', s as Bet['status'])),
    ...['lost', 'lost', 'lost', 'lost'].map(s => bet('Grêmio x Inter', 'Grêmio vence', s as Bet['status'])),
    bet('Flamengo x Bahia', 'Vitória Flamengo', 'void'), bet('Flamengo x Bahia', 'Vitória Flamengo', 'pending'),
  ];
  const m = fickleMarks(bets);
  assert.deepEqual([...m.keys()], [teamKey('Flamengo')]);
  assert.equal(m.get(teamKey('CR Flamengo'))?.greens, 2);
  assert.equal(m.get(teamKey('Flamengo'))?.picks, 5);
});

test('só as 10 mais recentes contam', () => {
  const old = Array.from({ length: 10 }, () => bet('Bahia x Vitória', 'Bahia vence', 'lost'));
  const recent = Array.from({ length: 10 }, (_, i) => bet('Bahia x Vitória', 'Bahia vence', i < 6 ? 'won' : 'lost'));
  assert.equal(fickleMarks([...recent, ...old]).size, 0);
  assert.equal(fickleMarks(old).get(teamKey('Bahia'))?.picks, 10);
});
