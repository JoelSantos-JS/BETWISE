import { espnDay, espnPlayers } from '../../src/lib/results/espn-feed';
import { matchFixture, betScore } from '../../src/lib/results/fixtures';
import { withLineups } from '../../src/lib/results/auto-check';
import { settleFromScore } from '../../src/lib/results/settle';
import { cornersComplete } from '../../src/lib/results/player-market';
import type { Bet } from '../../src/lib/types';

const bets: [string, string][] = [
  ['Bradford City x Manchester City', 'Corrida aos 3 escanteios Manchester City'],
  ['Bradford City x Manchester City', '1º tempo - corrida aos 3 escanteios Bradford'],
  ['Bradford City x Manchester City', 'Mais de 4.5 escanteios 1º tempo'],
  ['Bradford City x Manchester City', 'Escanteios 2º tempo Manchester City mais de 2.5'],
  ['Bradford City x Manchester City', 'Primeiro time a marcar: Manchester City'],
  ['Bradford City x Manchester City', 'Primeiro marcador - Nico O\'Reilly'],
  ['Bradford City x Manchester City', 'Primeiro marcador - Rayan Cherki'],
  ['Bradford City x Manchester City', 'Último a marcar: Rayan Cherki'],
  ['Antequera x Villarreal', 'Corrida aos 3 escanteios Villarreal'],
  ['Antequera x Villarreal', 'Primeiro time a marcar: Antequera'],
  ['Cartagena x Sevilla', 'Corrida aos 5 escanteios Sevilla'],
  ['Zaragoza x Barcelona', '1º tempo - corrida aos 3 escanteios Barcelona'],
  ['Europa x Málaga', 'Corrida aos 3 escanteios Málaga'],
  ['Zamora x Betis', 'Último time a marcar - Betis'],
];
(async () => {
  const day = await espnDay('2026-12-15', 'football', ['eng.league_cup', 'esp.copa_del_rey']);
  if (!day) throw new Error('espn');
  for (const [event, betType] of bets) {
    const bet = { id: 'x', type: 'single', sport: 'Futebol', event, betType, stake: 10, odds: 2, status: 'pending', date: new Date('2026-12-15T18:00:00Z') } as unknown as Bet;
    const list = await withLineups(bet, day.fixtures, 'espn', (l, e) => espnPlayers(l, e, true));
    const mf = list && matchFixture(event, list);
    if (!mf) { console.log(event, '|', betType, '=> sem jogo'); continue; }
    const s = betScore(mf.fixture, mf.swapped)!;
    const t = s.timeline;
    const info = t ? `esc=${t.corners.map(c => (c.team === 'team1' ? 'A' : 'B') + c.period).join(',')} tot=${JSON.stringify(t.cornerTotals)} completo=${cornersComplete(t, ['team1', 'team2'])} gols=${t.goals.map(g => (g.team === 'team1' ? 'A' : 'B') + g.period + (g.own ? 'c' : '') + ':' + g.scorer).join(',')}` : 'sem lances';
    const r = settleFromScore(bet, s);
    console.log(event, '|', betType, '=>', r.ok ? r.status : 'manual: ' + r.reason, '|', `ft=${s.ft} ht=${s.ht} et=${s.extraTime}`, info);
  }
})();
