import assert from 'node:assert/strict';
import test from 'node:test';
import { parseMarket } from '../src/lib/results/market';
import { marketOutcome, settleFromScore, outcomeLabel, type BetScore } from '../src/lib/results/settle';
import { fromEspnEvent, betScore } from '../src/lib/results/fixtures';
import type { Bet } from '../src/lib/types';

const fut = 'Flamengo vs Palmeiras';
const label = (text: string, s: BetScore, event = fut) => {
  const m = parseMarket(text, event)?.market;
  assert.ok(m, `não leu "${text}"`);
  const o = marketOutcome(m, s);
  return o ? outcomeLabel(o) : null;
};
const sc = (a: number, b: number, extra: Partial<BetScore> = {}): BetScore => ({ ft: [a, b], ht: null, ...extra });

test('handicap asiático: inteiro, meio e quartos', () => {
  assert.equal(label('Flamengo -1', sc(2, 1)), 'push');
  assert.equal(label('Flamengo -1', sc(3, 1)), 'win');
  assert.equal(label('Flamengo -1.5', sc(2, 1)), 'loss');
  assert.equal(label('Handicap asiático Flamengo -0.75', sc(2, 1)), 'half_win');
  assert.equal(label('Handicap asiático Flamengo -0.25', sc(1, 1)), 'half_loss');
  assert.equal(label('Palmeiras +0.25', sc(1, 1)), 'half_win');
  assert.equal(label('Palmeiras +1.25', sc(2, 1)), 'half_win');
  assert.equal(label('Handicap Flamengo -1/-1.5', sc(2, 1)), 'half_loss');
  assert.equal(label('Handicap asiático Flamengo -0.5/-1', sc(2, 1)), 'half_win');
  assert.equal(parseMarket('Handicap 0/0.5 Flamengo', fut), null);
  assert.equal(label('Handicap 1º tempo Flamengo -0.5', sc(2, 1, { ht: [0, 0] })), 'loss');
});

test('handicap europeu (3 vias) com empate', () => {
  assert.equal(label('Handicap europeu Flamengo -1', sc(2, 1)), 'loss');
  assert.equal(label('Empate (Flamengo -1)', sc(2, 1)), 'win');
  assert.equal(label('Empate (handicap -1)', sc(2, 1)), 'win');
  assert.equal(label('Empate (Palmeiras +1)', sc(2, 1)), 'win');
  assert.equal(label('Palmeiras +1 (europeu)', sc(2, 1)), 'loss');
  assert.equal(label('Palmeiras +1 (europeu)', sc(1, 1)), 'win');
  assert.equal(label('Handicap europeu Palmeiras -1', sc(0, 2)), 'win');
  assert.equal(label('Handicap europeu Palmeiras -1', sc(0, 1)), 'loss');
  assert.equal(label('Handicap 0:1 Flamengo', sc(3, 1)), 'win');
  assert.equal(label('Handicap europeu 0:1 Empate', sc(2, 1)), 'win');
  // Linha quebrada no europeu é igual ao asiático.
  assert.equal(parseMarket('Handicap europeu Flamengo -1.5', fut)?.market.kind, 'ah');
});

test('handicap de escanteios e cartões no jogo todo', () => {
  const stats = { team1: { corners: 7, cards: 2 }, team2: { corners: 4, cards: 3 } };
  assert.equal(label('Handicap de escanteios Flamengo -2.5', sc(1, 0, { stats })), 'win');
  assert.equal(label('Handicap escanteios Palmeiras +3', sc(1, 0, { stats })), 'push');
  assert.equal(label('Handicap cartões Palmeiras +1', sc(1, 0, { stats })), 'win');
  assert.equal(parseMarket('Handicap escanteios 1º tempo Flamengo -1.5', fut), null);
});

test('spread no basquete e na NFL conta a prorrogação; quartos não', () => {
  const nba = 'Los Angeles Lakers vs Boston Celtics';
  assert.equal(label('Lakers -5.5', sc(110, 104), nba), 'win');
  assert.equal(label('Lakers -5.5 pontos', sc(110, 105), nba), 'loss');
  assert.equal(label('Spread Celtics +3', sc(110, 107), nba), 'push');
  assert.equal(label('Handicap Chiefs -2.5', sc(27, 24), 'Kansas City Chiefs vs Buffalo Bills'), 'win');
  const quarters: [number, number][] = [[30, 25], [20, 28], [27, 27], [25, 22]];
  assert.equal(label('Handicap Celtics -1.5 1º quarto', sc(102, 102, { quarters }), nba), 'loss');
  assert.equal(label('Celtics +2.5 4º quarto', sc(102, 102, { quarters }), nba), 'loss');
  assert.equal(label('Handicap Celtics -3.5 2Q', sc(102, 102, { quarters }), nba), 'win');
  assert.equal(label('Total de pontos 3º quarto mais de 55.5', sc(102, 102, { quarters }), nba), 'loss');
  assert.equal(label('Empate 3º quarto', sc(102, 102, { quarters }), nba), 'win');
  assert.equal(parseMarket('Ambas marcam 1º quarto', nba), null);

  const bet = (betType: string): Bet => ({ id: 'b', userId: 'u', type: 'single', sport: 'NBA', event: nba, betType, stake: 100, odds: 2,
    status: 'pending', date: new Date('2026-12-12T20:00:00-03:00') } as Bet);
  // Jogo foi para a prorrogação: o placar da ESPN já tem ela, e o spread vale com ela.
  const ot = sc(118, 115, { extraTime: true, quarters });
  assert.equal((settleFromScore(bet('Lakers -2.5'), ot) as any).status, 'won');
  assert.equal(settleFromScore(bet('Handicap europeu Lakers -1'), ot).ok, false);
  // Vencedor do quarto empatado: depende da casa.
  assert.equal(settleFromScore(bet('Lakers vence o 3º quarto'), ot).ok, false);
  assert.equal((settleFromScore(bet('Empate 3º quarto'), ot) as any).status, 'won');
  assert.equal(settleFromScore(bet('Celtics -1.5 1º quarto'), sc(118, 115)).ok, false);
});

test('futebol com prorrogação: handicap vale nos 90 minutos', () => {
  const bet: Bet = { id: 'b', userId: 'u', type: 'single', sport: 'Futebol', event: fut, betType: 'Flamengo -0.5', stake: 100, odds: 2,
    status: 'pending', date: new Date('2026-12-12T20:00:00-03:00') } as Bet;
  // ft já vem com o placar dos 90 (1 x 1); a prorrogação não entra.
  assert.equal((settleFromScore(bet, sc(1, 1, { extraTime: true })) as any).status, 'lost');
});

test('quartos da ESPN vão para o placar da aposta, sem a prorrogação', () => {
  const team = (id: string, name: string, homeAway: string, score: string, ls: number[]) =>
    ({ homeAway, score, team: { id, displayName: name }, linescores: ls.map(value => ({ value })) });
  const ev = { id: '9', date: '2026-12-12T00:00Z', competitions: [{ status: { period: 5, type: { name: 'STATUS_FINAL', state: 'post', completed: true } },
    competitors: [team('1', 'Los Angeles Lakers', 'home', '118', [30, 20, 27, 25, 16]), team('2', 'Boston Celtics', 'away', '115', [25, 28, 27, 22, 13])] }] };
  const f = fromEspnEvent(ev, 'basketball', 'nba')!;
  assert.deepEqual(f.quarters, [{ home: 30, away: 25 }, { home: 20, away: 28 }, { home: 27, away: 27 }, { home: 25, away: 22 }]);
  assert.deepEqual(betScore(f, true)!.quarters?.[0], [25, 30]);
  assert.equal(f.extraTime, true);
});

test('nome de time com "under"/"over" dentro não atrapalha', () => {
  assert.equal(parseMarket('Handicap escanteios Sunderland +1.5', 'Crystal Palace vs Sunderland')?.market.kind, 'statAh');
  assert.equal(parseMarket('Handicap Hannover -1', 'Hannover 96 vs Hertha Berlin')?.market.kind, 'ah');
});

test('time com número no nome, "U17/U20" e "Rangers" não confundem a linha', () => {
  const k = (text: string, event: string) => parseMarket(text, event)?.market;
  assert.deepEqual(k('Handicap asiático 1. FC Heidenheim 1846 +0.25', 'VfL Bochum vs 1. FC Heidenheim 1846'), { kind: 'ah', pick: 'team2', line: 0.25, period: 'ft' });
  assert.equal(k('Handicap escanteios 1. FC Heidenheim 1846 +1.5', 'VfL Bochum vs 1. FC Heidenheim 1846')?.kind, 'statAh');
  assert.deepEqual(k('Handicap asiático Rangers +0.25', 'Hibernian vs Rangers'), { kind: 'ah', pick: 'team2', line: 0.25, period: 'ft' });
  assert.deepEqual(k('Senegal U17 -0.75', 'Senegal U17 vs France U17'), { kind: 'ah', pick: 'team1', line: -0.75, period: 'ft' });
  assert.deepEqual(k('Flamengo U20 mais de 1.5 gols', 'Flamengo U20 vs Palmeiras U20'), { kind: 'total', dir: 'over', line: 1.5, team: 'team1', period: 'ft' });
  assert.deepEqual(k('Empate (Spain U17 -1)', 'Spain U17 vs Italy U17'), { kind: 'eh', pick: 'draw', line: -1, period: 'ft' });
  assert.deepEqual(k('u2.5', 'Flamengo vs Palmeiras'), { kind: 'total', dir: 'under', line: 2.5, team: null, period: 'ft' });
});
