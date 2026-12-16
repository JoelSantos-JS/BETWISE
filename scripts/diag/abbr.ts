import { espnDay } from '../../src/lib/results/espn-feed';
import { matchFixture } from '../../src/lib/results/fixtures';
const events = ['MCI x Bradford', 'Man City x Bradford City', 'Barça x Zaragoza', 'FCB x Zaragoza', 'Sevilha x Cartagena', 'SEV x Cartagena', 'Betis x Zamora', 'Villarreal x Antequera', 'VIL x Antequera', 'Málaga x Europa', 'MAL x CE Europa', 'PSG x Bradford'];
(async () => {
  const day = await espnDay('2026-12-15', 'football');
  if (!day) throw new Error('espn');
  console.log('jogos', day.fixtures.length);
  for (const e of events) {
    const m = matchFixture(e, day.fixtures, new Date('2026-12-15T19:00:00Z'));
    console.log(e, '=>', m ? `${m.fixture.home} x ${m.fixture.away} (${m.score.toFixed(2)}${m.swapped ? ', invertido' : ''})` : 'não achou');
  }
})();
