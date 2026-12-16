import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMarket } from '../src/lib/results/market';
import { marketOutcome, settleFromScore, outcomeLabel, type BetScore } from '../src/lib/results/settle';
import { betScore, type Fixture } from '../src/lib/results/fixtures';
import { fromEspnTimeline, type Lineups, type Timeline } from '../src/lib/results/player-market';
import type { Bet } from '../src/lib/types';
import type { TeamRef } from '../src/lib/results/market';

const ev = 'Flamengo x Palmeiras';
const m = (t: string, event = ev) => parseMarket(t, event)?.market ?? null;
const c = (team: TeamRef, period: number, seq: number) => ({ team, period, seq });
const g = (team: TeamRef, period: number, seq: number, scorer: string | null, own = false) => ({ team, period, seq, scorer, own });
const tl = (corners: ReturnType<typeof c>[], goals: ReturnType<typeof g>[] = []): Timeline<TeamRef> => ({
  corners, goals,
  cornerTotals: { team1: corners.filter(x => x.team === 'team1').length, team2: corners.filter(x => x.team === 'team2').length },
});
const label = (text: string, s: BetScore) => { const o = marketOutcome(m(text)!, s); return o ? outcomeLabel(o) : null; };

test('reads corner races, goal order and first or last scorer', () => {
  assert.deepEqual(m('1º tempo - corrida aos 3 escanteios Flamengo'), { kind: 'race', n: 3, pick: 'team1', period: 'ht' });
  assert.deepEqual(m('Corrida para 5 escanteios - Palmeiras'), { kind: 'race', n: 5, pick: 'team2', period: 'ft' });
  assert.deepEqual(m('Race to 7 corners: Neither'), { kind: 'race', n: 7, pick: 'none', period: 'ft' });
  assert.deepEqual(m('Primeiro a fazer 3 escanteios Palmeiras'), { kind: 'race', n: 3, pick: 'team2', period: 'ft' });
  assert.equal(m('Corrida aos 3 escanteios'), null);
  assert.deepEqual(m('Primeiro time a marcar: Palmeiras'), { kind: 'goalOrder', which: 'first', pick: 'team2', period: 'ft' });
  assert.deepEqual(m('Último time a marcar - Flamengo'), { kind: 'goalOrder', which: 'last', pick: 'team1', period: 'ft' });
  assert.deepEqual(m('Primeiro gol 1º tempo - Nenhum'), { kind: 'goalOrder', which: 'first', pick: 'none', period: 'ht' });
  assert.deepEqual(m('Primeiro marcador - Pedro (Flamengo)'), { kind: 'scorerOrder', which: 'first', player: 'pedro', initial: null, period: 'ft' });
  assert.deepEqual(m('Último a marcar: Estêvão'), { kind: 'scorerOrder', which: 'last', player: 'estevao', initial: null, period: 'ft' });
  assert.deepEqual(m('Escanteios 2º tempo Flamengo mais de 2.5'), { kind: 'stat', stat: 'corners', dir: 'over', line: 2.5, team: 'team1', period: '2h' });
  assert.equal(m('Cartões 1º tempo mais de 1.5'), null);
});

test('settles a corner race by the order of the corners, not by the totals', () => {
  // Os dois chegam a 3, mas o Palmeiras chegou primeiro.
  const order = tl([c('team1', 1, 1), c('team2', 1, 2), c('team2', 1, 3), c('team1', 1, 4), c('team2', 1, 5), c('team1', 1, 6), c('team1', 2, 7)]);
  const s: BetScore = { ft: [1, 0], ht: [1, 0], stats: { team1: { corners: 4 }, team2: { corners: 3 } }, timeline: order };
  assert.equal(label('Corrida aos 3 escanteios Palmeiras', s), 'win');
  assert.equal(label('Corrida aos 3 escanteios Flamengo', s), 'loss');
  // 1º tempo: Palmeiras 3 x 3 Flamengo, o Palmeiras chega antes.
  assert.equal(label('1º tempo - corrida aos 3 escanteios Palmeiras', s), 'win');
  // Ninguém chega a 5.
  assert.equal(label('Corrida aos 5 escanteios Nenhum', s), 'win');
  assert.equal(label('Corrida aos 4 escanteios Flamengo', s), 'win');
  // Escanteios por tempo vêm dos lances.
  assert.equal(label('Mais de 5.5 escanteios 1º tempo', s), 'win');
  assert.equal(label('Escanteios 2º tempo Flamengo mais de 1.5', s), 'loss');
  // Prorrogação (3º e 4º tempos) não entra.
  const et: BetScore = { ...s, extraTime: true, timeline: tl([...order.corners, c('team2', 3, 8), c('team2', 4, 9)]) };
  assert.equal(label('Corrida aos 4 escanteios Flamengo', et), 'win');
});

test('without the order, a race settles only when the totals already decide it', () => {
  const totals = (a: number, b: number): BetScore => ({ ft: [0, 0], ht: [0, 0], stats: { team1: { corners: a }, team2: { corners: b } } });
  assert.equal(label('Corrida aos 3 escanteios Flamengo', totals(4, 2)), 'win');
  assert.equal(label('Corrida aos 3 escanteios Palmeiras', totals(4, 2)), 'loss');
  assert.equal(label('Corrida aos 5 escanteios Flamengo', totals(4, 2)), 'loss');
  assert.equal(label('Corrida aos 3 escanteios Flamengo', totals(4, 3)), null);
  assert.equal(label('1º tempo - corrida aos 3 escanteios Flamengo', totals(4, 2)), null);
  // Lances que não batem com o box score não valem como ordem.
  const broken: BetScore = { ...totals(4, 3), timeline: { ...tl([c('team1', 1, 1)]), cornerTotals: { team1: 4, team2: 3 } } };
  assert.equal(label('Corrida aos 3 escanteios Flamengo', broken), null);
  const bet = { id: 'x', type: 'single', sport: 'Futebol', event: ev, betType: 'Corrida aos 3 escanteios Flamengo', stake: 10, odds: 2, status: 'pending', date: new Date() } as unknown as Bet;
  const r = settleFromScore(bet, totals(4, 3));
  assert.equal(r.ok, false);
  assert.match(!r.ok ? r.reason : '', /ordem dos escanteios/);
});

test('first and last team to score use the score first and the goal order when both scored', () => {
  assert.equal(label('Primeiro time a marcar: Palmeiras', { ft: [0, 2], ht: [0, 1] }), 'win');
  assert.equal(label('Primeiro gol - Nenhum', { ft: [0, 0], ht: [0, 0] }), 'win');
  const goals = tl([], [g('team2', 1, 1, 'Vitor Roque'), g('team1', 2, 2, 'Fabrício Bruno', true), g('team1', 2, 3, 'Pedro')]);
  const s: BetScore = { ft: [2, 1], ht: [0, 1], timeline: goals };
  assert.equal(label('Primeiro time a marcar: Palmeiras', s), 'win');
  assert.equal(label('Último time a marcar - Flamengo', s), 'win');
  assert.equal(label('Primeiro time a marcar: Flamengo', { ft: [2, 1], ht: [0, 1] }), null);
});

test('first and last scorer skip own goals and give the stake back when the player did not play', () => {
  const players: Lineups = { home: [
    { name: 'Pedro', team: 'home', played: true, stats: { goals: 1 } },
    { name: 'Bruno Henrique', team: 'home', played: false, stats: {} },
  ], away: [{ name: 'Vitor Roque', team: 'away', played: true, stats: { goals: 1 } }] };
  const s: BetScore = { ft: [2, 1], ht: [1, 0], players,
    timeline: tl([], [g('team1', 1, 1, 'Gustavo Gómez', true), g('team2', 2, 2, 'Vitor Roque'), g('team1', 2, 3, 'Pedro')]) };
  assert.equal(label('Primeiro marcador - Vitor Roque', s), 'win');
  assert.equal(label('Primeiro marcador - Pedro', s), 'loss');
  assert.equal(label('Último a marcar: Pedro', s), 'win');
  assert.equal(label('Primeiro marcador - Bruno Henrique', s), 'push');
  assert.equal(label('Primeiro marcador - Arrascaeta', s), null);
});

test('reads the ESPN summary into ordered corners and goals and flips sides with the bet', () => {
  const team = (id: string, name: string) => ({ id, displayName: name });
  const body = {
    header: { competitions: [{ competitors: [{ homeAway: 'home', team: team('1', 'Flamengo') }, { homeAway: 'away', team: team('2', 'Palmeiras') }] }] },
    commentary: [
      { sequence: 3, play: { type: { text: 'Corner Awarded' }, team: team('2', 'Palmeiras'), period: { number: 1 } } },
      { sequence: 1, play: { type: { text: 'Corner Awarded' }, team: team('1', 'Flamengo'), period: { number: 1 } } },
      { sequence: 2, play: { type: { text: 'Shot Off Target' }, team: team('1', 'Flamengo'), period: { number: 1 } } },
    ],
    keyEvents: [
      { type: { text: 'Goal' }, scoringPlay: true, team: team('1', 'Flamengo'), period: { number: 1 }, participants: [{ athlete: { displayName: 'Pedro' } }] },
      { type: { text: 'Own Goal' }, scoringPlay: true, team: team('2', 'Palmeiras'), period: { number: 2 }, participants: [{ athlete: { displayName: 'Léo Ortiz' } }] },
      { type: { text: 'Penalty - Scored' }, scoringPlay: true, shootout: true, team: team('1', 'Flamengo'), period: { number: 5 } },
      { type: { text: 'Substitution' }, team: team('1', 'Flamengo'), period: { number: 2 } },
    ],
    boxscore: { teams: [{ team: team('1', 'Flamengo'), statistics: [{ name: 'wonCorners', displayValue: '1' }] },
      { team: team('2', 'Palmeiras'), statistics: [{ name: 'wonCorners', displayValue: '1' }] }] },
  };
  const t = fromEspnTimeline(body)!;
  assert.deepEqual(t.corners, [{ team: 'home', period: 1, seq: 1 }, { team: 'away', period: 1, seq: 3 }]);
  assert.deepEqual(t.goals.map(x => [x.team, x.scorer, x.own]), [['home', 'Pedro', false], ['away', 'Léo Ortiz', true]]);
  assert.deepEqual(t.cornerTotals, { home: 1, away: 1 });
  const f: Fixture = { id: 'espn:bra.1:1', provider: 'espn', kickoff: '2026-12-15T20:00:00Z', competition: 'x', home: 'Flamengo', away: 'Palmeiras',
    homeNames: ['Flamengo'], awayNames: ['Palmeiras'], status: 'finished', ft: { home: 1, away: 1 }, ht: { home: 1, away: 0 },
    players: { home: [], away: [], timeline: t } };
  const s = betScore(f, true)!;
  assert.deepEqual(s.timeline!.corners.map(x => x.team), ['team2', 'team1']);
  assert.deepEqual(s.timeline!.cornerTotals, { team1: 1, team2: 1 });
  const o = marketOutcome(parseMarket('Corrida aos 1 escanteios Flamengo', 'Palmeiras x Flamengo')!.market, s);
  assert.equal(outcomeLabel(o!), 'win');
});
