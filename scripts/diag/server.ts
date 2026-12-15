// Diagnóstico temporário: a conferência do servidor (checkAll) com um Firestore de mentira e a ESPN de verdade.
import { checkAll } from '../../src/lib/server/check-all';
import { espnDay } from '../../src/lib/results/espn-feed';
import type { SportKind } from '../../src/lib/results/settle';

const store = new Map<string, any>();
const isObj = (x: any) => x && typeof x === 'object' && !Array.isArray(x) && !(x instanceof Date);
const merge = (a: any, b: any): any => { if (!isObj(a) || !isObj(b)) return b; const o = { ...a }; for (const k of Object.keys(b)) o[k] = merge(a[k], b[k]); return o; };
const clean = (x: any): any => Array.isArray(x) ? x.map(clean) : isObj(x) ? Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined).map(([k, v]) => [k, clean(v)])) : x;
let auto = 0;
class Snap { constructor(public ref: DocRef, private d: any) {} get exists() { return this.d !== undefined; } get id() { return this.ref.id; } data() { return this.d === undefined ? undefined : structuredClone(this.d); } updateTime = { toMillis: () => Date.now() }; }
class DocRef {
  constructor(public path: string) {}
  get id() { return this.path.split('/').pop()!; }
  get parent() { const p = this.path.split('/'); return new ColRef(p.slice(0, -1).join('/')); }
  async get() { return new Snap(this, store.get(this.path)); }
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
    return { docs, empty: !docs.length, size: docs.length };
  }
}
class ColRef extends Query {
  doc(id?: string) { return new DocRef(`${this.path}/${id ?? 'auto' + ++auto}`); }
  async listDocuments() { const n = this.path.split('/').length; return [...new Set([...store.keys()].filter(p => p.startsWith(this.path + '/')).map(p => p.split('/')[n]))].map(id => new DocRef(`${this.path}/${id}`)); }
}
const db: any = {
  collection: (p: string) => new ColRef(p), doc: (p: string) => new DocRef(p), collectionGroup: () => new Query('__none__'),
  runTransaction: async (fn: any) => fn({ get: (r: DocRef) => r.get(), set: (r: DocRef, d: any, o?: any) => r.set(d, o), update: (r: DocRef, d: any) => r.update(d) }),
};

const last = (s: string) => s.split(' ').pop()!;
(async () => {
  store.set('users/joel/settings/results', { enabled: true, espn: true });
  const brt = (iso: string) => new Date(new Date(iso).getTime() - 3 * 3600_000);
  let n = 0;
  const add = (sport: string, event: string, betType: string, date: Date, tipKickoff: string | null = null) => {
    store.set(`users/joel/bets/b${++n}`, { type: 'single', status: 'pending', sport, event, betType, stake: 10, odds: 2, date, tipKickoff });
  };
  const sports: [SportKind, string][] = [['american_football', 'Futebol Americano'], ['hockey', 'Hóquei'], ['basketball', 'Basquete']];
  for (const [kind, label] of sports) {
    for (const day of ['2026-12-13', '2026-12-14']) {
      const r = await espnDay(day, kind);
      const fin = (r?.fixtures ?? []).filter(f => f.status === 'finished');
      console.log(`${kind} ${day}: ${r?.fixtures.length ?? 'null'} jogos, ${fin.length} terminados, partial=${r?.partial}`);
      for (const f of fin.slice(0, 2)) {
        console.log(`   real: ${f.id} ${f.home} ${f.ft?.home} x ${f.ft?.away} ${f.away} (${f.competition}) ${f.kickoff}`);
        // Registro sem horário, com o apelido do time, como o Joel escreve.
        add(label, `${last(f.home)} x ${last(f.away)}`, `Vencedor - ${last(f.home)}`, new Date(new Date(f.kickoff).getTime() - 4 * 3600_000));
      }
    }
  }
  // Futebol de ontem do Joel, sem horário.
  for (const [ev, bt] of [['Benfica x Braga', 'Mais de 1.5'], ['Hull x Tottenham', 'Ambas marcam - Sim'], ['Juventus x Monza', 'Vencedor - Juventus'],
    ['Espanyol x Celta', 'Mais de 0,5'], ['Gaziantep FK x Besiktas', 'Resultado Final - Besiktas']])
    add('Futebol', ev, bt, new Date('2026-12-14T11:00:00-03:00'));
  for (let i = 1; i <= 2; i++) {
    const t = Date.now();
    const rep = await checkAll(db, new Date(), Date.now() + 45_000);
    console.log(`\n== checkAll ${i}: ${JSON.stringify(rep)} em ${Date.now() - t} ms`);
  }
  for (const [p, b] of store) if (p.includes('/bets/'))
    console.log(`  ${b.sport.padEnd(17)} ${b.event.padEnd(28)} ${b.betType.padEnd(28)} → ${b.status} | ${b.autoCheck?.state} | ${b.autoCheck?.score ?? ''} | ${b.autoCheck?.fixture ?? ''} | horário ${b.tipKickoff ?? '-'}${b.autoCheck?.note ? ' | ' + b.autoCheck.note : ''}`);
})();
