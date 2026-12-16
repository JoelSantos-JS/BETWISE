// Testa o handicap com placares reais da ESPN e apostas de teste (nomes públicos de times).
import { espnDay } from '../../src/lib/results/espn-feed';
import { betScore } from '../../src/lib/results/fixtures';
import { settleFromScore, type SportKind } from '../../src/lib/results/settle';
import type { Bet } from '../../src/lib/types';

const days = (from: string, n: number) => Array.from({ length: n }, (_, i) => new Date(new Date(from + 'T12:00:00Z').getTime() - i * 864e5).toISOString().slice(0, 10));
const bet = (sport: string, event: string, betType: string): Bet => ({ id: 'x', userId: 'u', type: 'single', sport, event, betType, stake: 100, odds: 2, status: 'pending', date: new Date() } as Bet);
const res = (s: ReturnType<typeof settleFromScore>) => s.ok ? `${s.status}${s.legs[0] ? '/' + s.legs[0].outcome : ''}` : `fica:${s.reason}`;
// Conta independente: margem do time da casa + linha.
const exp = (m: number) => m > 0 ? 'win' : m === 0 ? 'push' : 'loss';

async function run(sport: SportKind, name: string, list: string[], max: number) {
  let shown = 0, ot = 0, games = 0, bad = 0;
  for (const d of list) {
    const r = await espnDay(d, sport);
    for (const f of r?.fixtures ?? []) {
      if (f.status !== 'finished' || !f.ft) continue;
      games++;
      const s = betScore(f, false)!;
      const ev = `${f.home} vs ${f.away}`;
      const diff = f.ft.home - f.ft.away;
      if (f.extraTime) ot++;
      const qsum = f.quarters ? f.quarters.reduce((a, q) => a + q.home + q.away, 0) : null;
      const lines: string[] = [];
      const check = (bt: string, want: string) => {
        const got = res(settleFromScore(bet(name, ev, bt), s));
        const ok = got.endsWith('/' + want) || (want.startsWith('fica') && got.startsWith('fica'));
        if (!ok) { bad++; console.log(`ERR ${name} ${ev} ${f.ft!.home}x${f.ft!.away} ht=${f.ht ? f.ht.home + 'x' + f.ht.away : '-'} q=${f.quarters ? JSON.stringify(f.quarters) : '-'} prorr=${f.extraTime} st=${JSON.stringify(f.stats ?? null)} "${bt}" -> ${got} (esperado ${want})`); }
        lines.push(`  ${ok ? 'ok ' : 'ERR'} "${bt}" -> ${got} (esperado ${want})`);
      };
      const nick = f.home.split(' ').pop()!;
      if (sport === 'football') {
        check(`${f.home} -0.75`, diff >= 2 ? 'win' : diff === 1 ? 'half_win' : 'loss');
        check(`Handicap asiático ${f.away} +0.25`, -diff > 0 ? 'win' : diff === 0 ? 'half_win' : 'loss');
        check(`Handicap europeu ${f.home} -1`, exp(diff - 1) === 'push' ? 'loss' : exp(diff - 1));
        check(`Empate (${f.home} -1)`, diff - 1 === 0 ? 'win' : 'loss');
        if (f.stats?.home.corners != null && f.stats?.away.corners != null && !f.extraTime)
          check(`Handicap escanteios ${f.away} +1.5`, exp(f.stats.away.corners - f.stats.home.corners + 1.5));
      } else {
        check(`${nick} -3.5`, exp(diff - 3.5));
        check(`Handicap ${f.away} +7`, exp(-diff + 7));
        if (f.quarters) {
          const q1 = f.quarters[0], q4 = f.quarters[3];
          check(`Handicap ${f.home} -1.5 1º quarto`, exp(q1.home - q1.away - 1.5));
          check(`${f.away} +2.5 4º quarto`, exp(q4.away - q4.home + 2.5));
        }
        if (f.ht) check(`${f.home} -2.5 1º tempo`, exp(f.ht.home - f.ht.away - 2.5));
      }
      if (shown < max || f.extraTime) {
        shown++;
        console.log(`${name} ${d} ${ev} ${f.ft.home}x${f.ft.away} ht=${f.ht ? f.ht.home + 'x' + f.ht.away : '-'} q=${f.quarters ? f.quarters.map(q => q.home + '-' + q.away).join(',') : '-'} qsum=${qsum} prorr=${f.extraTime}`);
        console.log(lines.join('\n'));
      }
    }
  }
  console.log(`== ${name}: ${games} jogos, ${ot} com prorrogação, ${bad} erros\n`);
}

(async () => {
  await run('basketball', 'NBA', days('2026-12-15', 6), 3);
  await run('american_football', 'NFL', days('2026-12-15', 4), 3);
  await run('football', 'Futebol', days('2026-12-16', 4), 4);
})();
