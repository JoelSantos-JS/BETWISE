// Diagnóstico: o portão de leituras do servidor (settings/cron) com Firestore de mentira e ESPN de verdade.
import { checkAll } from '../../src/lib/server/check-all';
import { espnDay } from '../../src/lib/results/espn-feed';
import { brKickoff } from '../../src/lib/results/auto-check';
import type { SportKind } from '../../src/lib/results/settle';

const store = new Map<string, any>();
const isObj = (x: any) => x && typeof x === 'object' && !Array.isArray(x) && !(x instanceof Date);
const merge = (a: any, b: any): any => { if (!isObj(a) || !isObj(b)) return b; const o = { ...a }; for (const k of Object.keys(b)) o[k] = merge(a[k], b[k]); return o; };
const clean = (x: any): any => Array.isArray(x) ? x.map(clean) : isObj(x) ? Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined).map(([k, v]) => [k, clean(v)])) : x;
let auto = 0;
let reads = 0;
class Snap { constructor(public ref: DocRef, private d: any) {} get exists() { return this.d !== undefined; } get id() { return this.ref.id; } data() { return this.d === undefined ? undefined : structuredClone(this.d); } updateTime = { toMillis: () => Date.now() }; }
class DocRef {
  constructor(public path: string) {}
  get id() { return this.path.split('/').pop()!; }
  get parent() { const p = this.path.split('/'); return new ColRef(p.slice(0, -1).join('/')); }
  async get() { reads++; return new Snap(this, store.get(this.path)); }
  async set(d: any, o?: { merge?: boolean }) { const c = clean(d); store.set(this.path, o?.merge ? merge(store.get(this.path) ?? {}, c) : c); }
  async update(d: any) { store.set(this.path, merge(store.get(this.path) ?? {}, clean(d))); }
  async delete() { store.delete(this.path); }
  collection(n: string) { return new ColRef(`${this.path}/${n}`); }
}
class Query {
  constructor(public path: string, public filters: [string, any][] = []) {}
  where(f: string, _op: string, v: any) { return new Query(this.path, [...this.filters, [f, v]]); }
  select() { return this; }
  async get() {
    const depth = this.path.split('/').length + 1;
    const docs = [...store.entries()].filter(([p, d]) => p.startsWith(this.path + '/') && p.split('/').length === depth
      && this.filters.every(([f, v]) => (d[f] ?? null) === v)).map(([p, d]) => new Snap(new DocRef(p), d));
    reads += Math.max(1, docs.length);
    return { docs, empty: !docs.length, size: docs.length };
  }
}
class ColRef extends Query {
  doc(id?: string) { return new DocRef(`${this.path}/${id ?? 'auto' + ++auto}`); }
  async listDocuments() { reads++; const n = this.path.split('/').length; return [...new Set([...store.keys()].filter(p => p.startsWith(this.path + '/')).map(p => p.split('/')[n]))].map(id => new DocRef(`${this.path}/${id}`)); }
}
const db: any = {
  collection: (p: string) => new ColRef(p), doc: (p: string) => new DocRef(p), collectionGroup: () => new Query('__none__'),
  runTransaction: async (fn: any) => fn({ get: (r: DocRef) => r.get(), set: (r: DocRef, d: any, o?: any) => r.set(d, o), update: (r: DocRef, d: any) => r.update(d) }),
};


(async () => {
  store.set('users/joel/settings/results', { enabled: true, espn: true });
  let n = 0;
  const add = (b: any) => store.set(`users/joel/bets/b${++n}`, { type: 'single', status: 'pending', stake: 10, odds: 2, ...b });
  const r = await espnDay('2026-12-15', 'football');
  const fin = (r?.fixtures ?? []).filter(f => f.status === 'finished');
  console.log(`futebol 15/12: ${r?.fixtures.length ?? 'null'} jogos, ${fin.length} terminados`);
  for (const f of fin.slice(0, 2)) {
    console.log(`  real: ${f.home} ${f.ft?.home} x ${f.ft?.away} ${f.away} ${f.kickoff}`);
    add({ sport: 'Futebol', event: `${f.home} x ${f.away}`, betType: `Vencedor - ${f.home}`, date: new Date(f.kickoff), tipKickoff: brKickoff(new Date(f.kickoff)) });
  }
  const t = await espnDay('2026-12-16', 'football');
  const up = (t?.fixtures ?? []).find(f => f.status === 'scheduled' && Date.parse(f.kickoff) > Date.now() + 3600_000);
  if (up) { console.log(`  futuro: ${up.home} x ${up.away} ${up.kickoff}`); add({ sport: 'Futebol', event: `${up.home} x ${up.away}`, betType: `Vencedor - ${up.home}`, date: new Date(up.kickoff), tipKickoff: brKickoff(new Date(up.kickoff)) }); }
  else console.log('  sem jogo futuro hoje na ESPN');
  for (let i = 0; i < 25; i++) add({ sport: 'Futebol', event: `Antigo ${i} x Velho ${i}`, betType: 'Mais de 1.5', date: { seconds: 1717200000 + i * 86400 } });
  const show = (tag: string, rep: any, before: number) => console.log(`\n== ${tag}: leituras=${reads - before} ${JSON.stringify(rep)}\n   cron=${JSON.stringify(store.get('users/joel/settings/cron'))}`);
  let b = reads; let rep = await checkAll(db, new Date(), Date.now() + 45_000); show('1ª rodada', rep, b);
  b = reads; rep = await checkAll(db, new Date(), Date.now() + 45_000); show('2ª rodada (logo depois)', rep, b);
  store.set('users/joel/settings/cron', { ...store.get('users/joel/settings/cron'), nextAt: null });
  b = reads; rep = await checkAll(db, new Date(), Date.now() + 45_000); show('3ª rodada (app acordou)', rep, b);
  const next = Date.parse(store.get('users/joel/settings/cron').nextAt);
  b = reads; rep = await checkAll(db, new Date(next - 60_000), Date.now() + 45_000); show('1 min antes do nextAt', rep, b);
  b = reads; rep = await checkAll(db, new Date(next + 1000), Date.now() + 45_000); show('no nextAt', rep, b);
  for (const [p, x] of store) if (p.includes('/bets/') && !x.event.startsWith('Antigo'))
    console.log(`  ${x.event.padEnd(40)} → ${x.status} | ${x.autoCheck?.state} | ${x.autoCheck?.score ?? ''} | próxima ${x.autoCheck?.nextCheckAt ?? '-'}`);
  console.log(`  antigos tocados: ${[...store].filter(([p, x]) => p.includes('/bets/') && x.event.startsWith('Antigo') && x.autoCheck).length}`);
})();
