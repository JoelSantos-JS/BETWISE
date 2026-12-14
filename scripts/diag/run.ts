// Diagnóstico temporário: a rodada nova da conferência contra a API de produção e a ESPN de verdade.
import { applyFixtures, betTerms, brDay, shiftBrDay } from '../../src/lib/results/auto-check';
import { planRun, slotOf, updateFor } from '../../src/lib/results/run-plan';
import { matchFixture, type Fixture } from '../../src/lib/results/fixtures';
import { boardPlan } from '../../src/lib/results/board';
import type { Bet } from '../../src/lib/types';

const API = 'https://betwise-pearl.vercel.app/api/resultados';
const cache = new Map<string, { fixtures: Fixture[]; partial: boolean }>();
async function feed(day: string, sport: string, league?: string | null) {
  const key = `${sport}|${day}|${league ?? '*'}`;
  if (cache.has(key)) return cache.get(key)!;
  const t = Date.now();
  const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider: 'espn', day, sport, leagues: league && sport === 'football' ? [league] : undefined }) });
  const body: any = await res.json();
  const out = { fixtures: (body.fixtures ?? []) as Fixture[], partial: body.partial === true };
  console.log(`  GET ${key}: ${res.status} ${Date.now() - t}ms ${out.fixtures.length} jogos partial=${out.partial}`);
  cache.set(key, out);
  return out;
}

const made = new Date('2026-12-14T11:00:00-03:00');
const mk = (id: string, sport: string, event: string, betType: string): Bet =>
  ({ id, type: 'single', status: 'pending', sport, event, betType, odds: 2, stake: 10, date: made, tipKickoff: null } as unknown as Bet);
const seed: Bet[] = [
  mk('nords', 'Futebol', 'FC Nordsjaelland x Lyngby BK', 'Mais de 2.5'),
  mk('hull', 'Futebol', 'Hull x Tottenham', 'Mais de 4,5 Tottenham escanteios'),
  mk('juve', 'Futebol', 'Juventus x Monza', 'Vencedor - Juventus'),
  mk('loko', 'Futebol', 'NK Lokomotiva Zagreb x GNK Dinamo Zagreb', 'Mais de 2.5'),
  mk('fer', 'Futebol', 'Ferencvarosi TC x Puskas Academy', 'Mais de 1.5'),
  mk('esp', 'Futebol', 'Espanyol x Celta', 'Mais de 0,5'),
  mk('gaz', 'Futebol', 'Gaziantep FK x Besiktas', 'Resultado Final - Besiktas'),
  mk('ben', 'Futebol', 'Benfica x Braga', 'Mais de 1.5'),
  mk('jazz', 'Basquete', 'Jazz x Wolves', 'Vencedor - Jazz'),
  mk('mavs', 'Basquete', 'Mavs x Bucks', 'Vencedor - Mavs'),
  mk('rockets', 'Basquete', 'Rockets x Knicks', 'Vencedor - Rockets'),
  mk('pistons', 'Basquete', 'Pistons x Nets', 'Vencedor - Pistons'),
];
// As mesmas apostas presas do jeito antigo: a ESPN "não tinha" e nada mais procurava.
const stuck = seed.filter(b => b.sport === 'Futebol').map(b => {
  const s = { ...b, id: b.id + '-presa' } as Bet;
  return { ...s, autoCheck: applyFixtures(s, [], new Date('2026-12-14T11:05:00-03:00'), 'espn').autoCheck } as Bet;
});
const store = new Map<string, any>([...seed, ...stuck].map(b => [b.id, b]));
store.set('quebrada', { id: 'quebrada', type: 'single', status: 'pending', sport: 'Futebol', event: 'Data quebrada x Teste', betType: 'Over 2.5', date: new Date('14/12/2026') });

async function run(label: string) {
  const now = new Date();
  console.log(`\n== Rodada ${label} (${now.toISOString()})`);
  const plan = planRun([...store.values()].map(b => ({ id: b.id, event: b.event, bet: () => b as Bet })), now, { espn: true, daily: false, serp: false });
  console.log('  fora da rodada por erro:', JSON.stringify(plan.failed));
  for (const w of plan.work) for (const d of w.days) await feed(d, w.sport, w.league);
  for (const w of plan.work) {
    const list = w.days.flatMap(d => cache.get(`${w.sport}|${d}|${w.league ?? '*'}`)!.fixtures);
    const partial = w.days.some(d => cache.get(`${w.sport}|${d}|${w.league ?? '*'}`)!.partial);
    const r = updateFor(w, list, partial, now);
    if ('skip' in r) { console.log(`  ${w.bet.id.padEnd(11)} ${w.retry ? 'nova busca' : 'busca'} → não grava (${r.skip})`); continue; }
    const u = r.write;
    store.set(w.bet.id, { ...store.get(w.bet.id), ...u });
    console.log(`  ${w.bet.id.padEnd(11)} ${w.retry ? 'nova busca' : 'busca'} → ${u.autoCheck.state} | ${u.autoCheck.fixture ?? '-'} | horário ${u.tipKickoff ?? '-'} | ${u.status ?? 'pending'} ${u.autoCheck.score ?? ''} | missed ${JSON.stringify(u.autoCheck.missed)}`);
  }
  console.log('  esperando:', plan.wakeAt ? new Date(plan.wakeAt).toISOString() : '-', '| SerpApi:', plan.serpWork.length);
}

(async () => {
  // Painel com o código novo, antes de qualquer gravação: acha o jogo pelo nome mesmo sem horário.
  console.log('== Painel (sem nada gravado)');
  const rows = boardPlan(seed, Date.now()).rows;
  for (const x of rows) {
    const sport = x.bet.sport === 'Basquete' ? 'basketball' : 'football';
    const day = brDay(new Date(x.bet.date));
    const list = [...(await feed(day, sport)).fixtures, ...(await feed(shiftBrDay(day, 1), sport)).fixtures];
    const m = matchFixture(x.bet.event, list);
    const f = m?.fixture;
    console.log(`  ${x.bet.event.padEnd(42)} → ${f ? `${f.home} x ${f.away} | ${f.status} | ${f.ft ? f.ft.home + ' x ' + f.ft.away : '-'} | ${f.kickoff}` : 'sem jogo na ESPN'}`);
  }
  await run('1');
  await run('2 (logo depois)');
  console.log('\n== Estado final');
  for (const b of store.values()) console.log(`  ${b.id.padEnd(11)} ${b.status} | ${b.autoCheck?.state ?? '-'} | ${b.autoCheck?.score ?? ''} | horário ${b.tipKickoff ?? '-'} | terms ok ${b.autoCheck ? b.autoCheck.terms === betTerms(b) : '-'}`);
})();
