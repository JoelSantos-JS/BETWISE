// Testa a classificação com mata-matas reais da ESPN e apostas de teste (nomes públicos de times).
import { espnDay } from '../../src/lib/results/espn-feed';
import { applyFixtures } from '../../src/lib/results/auto-check';
import type { Fixture } from '../../src/lib/results/fixtures';
import type { Bet } from '../../src/lib/types';

const LEAGUES = ['eng.league_cup', 'mex.1', 'esp.copa_del_rey', 'ita.coppa_italia', 'bra.copa_do_brazil', 'conmebol.sudamericana', 'conmebol.libertadores', 'ger.dfb_pokal', 'fra.coupe_de_france', 'eng.fa', 'usa.1', 'all'];
const brLocal = (iso: string) => new Date(new Date(iso).getTime() - 3 * 3600e3).toISOString().slice(0, 16);
const bet = (f: Fixture, pick: string): Bet => ({ id: 'q', userId: 'u', type: 'single', sport: 'Futebol', event: `${f.home} x ${f.away}`, betType: `${pick} para se classificar`,
  stake: 100, odds: 2, status: 'pending', date: new Date(f.kickoff), tipKickoff: brLocal(f.kickoff) } as Bet);
const show = (u: any) => u.status ? u.status : `${u.autoCheck?.state}${u.autoCheck?.firstLeg ? ' (ida)' : ''}${u.autoCheck?.note ? ': ' + u.autoCheck.note : ''}`;

(async () => {
  const days: string[] = [];
  for (let t = new Date('2026-11-28T12:00:00Z').getTime(); t <= new Date('2026-12-16T12:00:00Z').getTime(); t += 864e5) days.push(new Date(t).toISOString().slice(0, 10));
  const byDay = new Map<string, Fixture[]>();
  for (const d of days) byDay.set(d, (await espnDay(d, 'football', LEAGUES))?.fixtures ?? []);
  const per = new Map<string, number>();
  let n = 0, settled = 0, waited = 0, manual = 0, bad = 0;
  for (const [i, d] of days.entries()) {
    for (const f of byDay.get(d)!) {
      if (f.status !== 'finished' || !f.knockout) continue;
      n++;
      const later = days.slice(i, i + 11).flatMap(x => byDay.get(x)!);
      const out: string[] = [];
      const res: string[] = [];
      for (const pick of [f.home, f.away]) {
        const b = bet(f, pick);
        let u: any = applyFixtures(b, byDay.get(d)!, new Date(new Date(f.kickoff).getTime() + 4 * 3600e3), 'espn');
        let path = show(u);
        if (u.autoCheck?.firstLeg) {
          const w = { ...b, autoCheck: u.autoCheck } as Bet;
          u = applyFixtures(w, later, new Date(new Date(f.kickoff).getTime() + 11 * 864e5), 'espn');
          path += ' -> ' + show(u);
        }
        res.push(u.status ?? '');
        out.push(`"${pick}": ${path}`);
      }
      const [a, b2] = res;
      if (a && b2) { settled++; if (!((a === 'won' && b2 === 'lost') || (a === 'lost' && b2 === 'won'))) { bad++; out.push('ERR lados iguais'); } }
      else if (out.join().includes('(ida)')) waited++; else manual++;
      const lg = f.id.split(':')[1]; per.set(lg, (per.get(lg) ?? 0) + 1);
      if (lg === 'fra.coupe_de_france' && !f.aet && out.every(x => !x.includes('ERR'))) continue;
      console.log(`${f.id.split(':')[1]} ${d} ${f.home} ${f.ft ? f.ft.home + 'x' + f.ft.away : '-'} ${f.away} aet=${f.aet ? f.aet.home + 'x' + f.aet.away : '-'} ko=${JSON.stringify(f.knockout)} | ${out.join(' | ')}`);
    }
  }
  console.log('== por liga', JSON.stringify([...per]));
  console.log(`== ${n} jogos de mata-mata, ${settled} fechados, ${waited} ida sem volta achada, ${manual} ficaram, ${bad} erros`);
})();
