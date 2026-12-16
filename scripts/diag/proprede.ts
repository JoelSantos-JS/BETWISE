// Testes sintéticos (jogadores públicos, textos inventados) contra a ESPN real. Só códigos no log.
import { linkPropBet } from '../../src/lib/props/link';
import { nbaTeams, teamRoster } from '../../src/lib/props/espn-nba';
const synth = [
  { text: 'Jayson Tatumm (BOS) mais 7,5', event: '', market: 'rebounds' as const },
  { text: 'Stephen Curryy (GSW) mais 3,5 3pt conseguidos (incluindo Prorrogação)', event: '', market: null },
  { text: 'Jalen Brunsonn mais 25,5 pontos', event: 'New York Knicks x Boston Celtics', market: null },
];
(async () => {
  const teams = await nbaTeams();
  console.log('times', teams.length, 'abbr_ok', teams.some(t => t.abbr === 'BOS'));
  const bos = teams.find(t => t.abbr === 'BOS');
  if (bos) console.log('elenco_bos', (await teamRoster(bos)).length);
  for (const [i, c] of synth.entries()) {
    for (const day of ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17']) {
      const r = await linkPropBet({ text: c.text, event: c.event, day, market: c.market });
      console.log('caso', i + 1, day, r.ok ? `ok ${r.prop.athleteName} ${r.prop.market} ${r.prop.line}` : `nao ${r.reason}`);
      if (r.ok || r.reason !== 'jogo') break;
    }
  }
})().catch(e => { console.log('erro', String(e).slice(0, 120)); });
