import { espnDay } from '../../src/lib/results/espn-feed';
import { applyFixtures, planCheck } from '../../src/lib/results/auto-check';
const events = ['FC Nordsjaelland x Lyngby BK', 'Hull x Tottenham', 'Juventus x Monza', 'NK Lokomotiva Zagreb x GNK Dinamo Zagreb', 'Ferencvarosi TC x Puskas Academy', 'Espanyol x Celta', 'Gaziantep FK x Besiktas', 'Benfica x Braga'];
const nba = ['Utah Jazz vs. Minnesota Timberwolves', 'Dallas Mavericks vs. Milwaukee Bucks', 'Houston Rockets vs. NY Knicks', 'Detroit Pistons vs. Brooklyn Nets'];
(async () => {
  for (const [sport, list] of [['football', events], ['basketball', nba]] as const) {
    for (const day of ['2026-12-14', '2026-12-15']) {
      const t = Date.now();
      const r = await espnDay(day, sport);
      console.log(sport, day, 'ms', Date.now() - t, 'n', r?.fixtures.length, 'partial', r?.partial);
    }
    const t = Date.now();
    const a = await espnDay('2026-12-14', sport), b = await espnDay('2026-12-15', sport);
    const all = [...(a?.fixtures ?? []), ...(b?.fixtures ?? [])];
    console.log('cached ms', Date.now() - t);
    for (const event of list) {
      const bet: any = { id: 'x', type: 'single', status: 'pending', sport: sport === 'football' ? 'Futebol' : 'Basquete', event, betType: 'Mais de 0,5', odds: 2, stake: 10, date: new Date('2026-12-14T15:00:00-03:00') };
      const plan = planCheck(bet, new Date(), { espn: true, daily: false, serp: true });
      const up = applyFixtures(bet, all, new Date(), 'espn');
      console.log(event, '| plan', plan.action, '|', up.autoCheck.state, up.autoCheck.fixture ?? '', up.autoCheck.kickoff ?? '', up.autoCheck.score ?? '', up.autoCheck.missed ?? '');
    }
  }
})();
