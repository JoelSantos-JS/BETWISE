import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePropParts, parsePropText, propCandidate, shouldRetryLink } from '../src/lib/props/parse';
import { cleanName, linkPropBet, playerScore, sameAbbr } from '../src/lib/props/link';
import { trackerForBet } from '../src/lib/props/settle-bet';

test('lê o texto de apostas de jogador já registradas', () => {
  assert.deepEqual(parsePropText('Kevin Durant mais de 17,5 pontos'), { player: 'kevin durant', initial: null, market: 'points', dir: 'over', line: 17.5, teamAbbr: null });
  assert.deepEqual(parsePropText('S. Barnes 20+ pontos'), { player: 'barnes', initial: 's', market: 'points', dir: 'over', line: 19.5, teamAbbr: null });
  assert.equal(parsePropText('Buddy Hield Mais de 1,5 cestas de 3')?.market, 'threes');
  assert.equal(parsePropText('Tatum 3 pontos convertidos mais de 2.5')?.market, 'threes');
  assert.equal(parsePropText('Luka Doncic Pontos, Rebotes e Assistências Mais de 45.5')?.market, 'pra');
  assert.deepEqual(parsePropText('Jokic menos de 11,5 rebotes'), { player: 'jokic', initial: null, market: 'rebounds', dir: 'under', line: 11.5, teamAbbr: null });
  assert.equal(parsePropText('Pontos - Shai Gilgeous-Alexander - Mais de 29.5')?.player, 'shai gilgeous-alexander');
  assert.equal(parsePropText('Over 2.5 gols'), null);
  assert.equal(parsePropText('Mais de 220,5 pontos'), null);
  assert.equal(parsePropText('Vitória Lakers'), null);
});

test('escolhe quais apostas pendentes ligar', () => {
  const base = { type: 'single', status: 'pending', event: 'Houston Rockets x Chicago Bulls', betType: 'Kevin Durant mais de 17,5 pontos', odds: 1.8, tipKickoff: '2026-12-13T20:00', date: new Date('2026-12-13T15:00:00Z') };
  const c = propCandidate({ ...base, sport: 'Futebol' })!;
  assert.equal(c.day, '2026-12-13');
  assert.equal(c.strict, false, 'pontos só existe no basquete');
  assert.equal(propCandidate({ ...base, sport: 'Futebol', betType: 'Vinicius mais de 0,5 assistências' })?.strict, true);
  assert.equal(propCandidate({ ...base, sport: 'Basquete', betType: 'LeBron mais de 7,5 assistências' })?.strict, false);
  assert.equal(propCandidate({ ...base, sport: 'Tênis' }), null);
  assert.equal(propCandidate({ ...base, sport: 'Basquete', prop: {} }), null);
  assert.equal(propCandidate({ ...base, sport: 'Basquete', status: 'won' }), null);
  assert.equal(propCandidate({ ...base, sport: 'Basquete', type: 'surebet' }), null);
  assert.equal(propCandidate({ ...base, sport: 'Basquete', tipKickoff: null })?.day, '2026-12-13');
  const now = new Date('2026-12-13T21:00:00Z');
  assert.equal(shouldRetryLink(null, c, now), true);
  assert.equal(shouldRetryLink({ terms: c.terms, reason: 'jogo', at: '2026-12-13T20:00:00Z' }, c, now), false);
  assert.equal(shouldRetryLink({ terms: c.terms, reason: 'jogo', at: '2026-12-13T17:00:00Z' }, c, now), true);
  assert.equal(shouldRetryLink({ terms: 'outro', reason: 'jogador', at: '2026-12-13T20:59:00Z' }, c, now), true);
});

// Jogos de 13/12 como o scoreboard da ESPN mostra (o app guarda o scoreboard por alguns minutos).
const ev = (id: string, date: string, away: string, home: string) => ({ id, date, competitions: [{ status: { type: { state: 'pre', name: 'STATUS_SCHEDULED' } }, competitors: [
  { homeAway: 'home', team: { displayName: home } }, { homeAway: 'away', team: { displayName: away } }] }] });
const MORE = [
  ev('401910100', '2026-12-13T22:00Z', 'Detroit Pistons', 'Indiana Pacers'),
  ev('401910102', '2026-12-14T00:00Z', 'LA Clippers', 'San Antonio Spurs'),
  ev('401910105', '2026-12-14T02:00Z', 'New Orleans Pelicans', 'Sacramento Kings'),
];
const durant = { id: '3202', name: 'Kevin Durant', jersey: '7', position: 'F', headshot: 'h.png', teamId: '10', teamAbbr: 'HOU', teamName: 'Houston Rockets' };
test('nota do jogador e nome sem o time', () => {
  assert.equal(cleanName(parsePropText('Rockets Kevin Durant mais de 17,5 pontos')!, 'Houston Rockets x Chicago Bulls'), 'kevin durant');
  assert.ok(playerScore(durant, 'kevin durant', null, 'Houston Rockets x Chicago Bulls') >= 1.5);
  assert.ok(playerScore(durant, 'durant', 'k', '') >= 1);
  assert.ok(playerScore(durant, 'durant', 's', '') < 0.7);
  assert.ok(playerScore({ ...durant, name: 'Shai Gilgeous-Alexander' }, 'shai gilgeous-alexander', null, '') >= 1);
});

test('liga a aposta ao jogador e ao jogo pela ESPN', async () => {
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    const u = String(url);
    const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });
    if (u.includes('/search?')) return json({ items: [
      { id: '3202', type: 'player', league: 'nba', displayName: 'Kevin Durant', jersey: '7', headshot: { href: 'h.png' }, teamRelationships: [{ core: { id: '10', abbreviation: 'HOU', displayName: 'Houston Rockets' } }] },
      { id: '9', type: 'player', league: 'nba', displayName: 'Kevin Love', teamRelationships: [{ core: { id: '14', abbreviation: 'MIA', displayName: 'Miami Heat' } }] },
    ] });
    if (u.includes('/scoreboard?')) return json({ events: u.includes('20261213') ? [{
      id: '401810', date: '2026-12-13T23:00Z',
      competitions: [{ status: { type: { state: 'pre', name: 'STATUS_SCHEDULED' } }, competitors: [
        { homeAway: 'home', team: { displayName: 'Chicago Bulls', shortDisplayName: 'Bulls' } },
        { homeAway: 'away', team: { displayName: 'Houston Rockets', shortDisplayName: 'Rockets' } }] }],
    }, ...MORE] : [] });
    return new Response('{}', { status: 404 });
  }) as typeof fetch;
  try {
    const r = await linkPropBet({ text: 'Kevin Durant mais de 17,5 pontos', event: 'Houston Rockets x Chicago Bulls', day: '2026-12-13', odds: 1.8 });
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.equal(r.prop.athleteId, '3202');
    assert.equal(r.prop.eventId, '401810');
    assert.equal(r.prop.home, false);
    assert.equal(r.prop.opponentName, 'Chicago Bulls');
    assert.equal(r.prop.line, 17.5);
    assert.equal(r.prop.odds, 1.8);
    const made = trackerForBet(r.prop, { id: 'b1', bookmaker: 'Bet365', stake: 20 }, 't1');
    assert.equal(made.tracker.day, '2026-12-13');
    assert.equal(made.tracker.betId, 'b1');
    assert.equal(made.tracker.result, null);
    assert.equal(made.bet.prop.trackerId, 't1');
    const miss = await linkPropBet({ text: 'Fulano Silva mais de 3,5 rebotes', event: '', day: '2026-12-13' });
    assert.equal(miss.ok, false);
    const noGame = await linkPropBet({ text: 'Kevin Durant mais de 17,5 pontos', event: '', day: '2026-12-20' });
    assert.equal(!noGame.ok && noGame.reason, 'jogo');
  } finally { globalThis.fetch = real; }
});

test('formato das casas: sigla do time, "mais" sem "de", separador e prorrogação', () => {
  const cases: [string, object][] = [
    ['Tyrese Haliburton (IND) mais 4,5 Assistências', { player: 'tyrese haliburton', market: 'assists', dir: 'over', line: 4.5, teamAbbr: 'IND' }],
    ['Michael Porter (NOP) mais 14,5 Pontos (incluindo Prorrogação)', { player: 'michael porter', market: 'points', dir: 'over', line: 14.5, teamAbbr: 'NOP' }],
    ['Kevin Durant (HOU) mais 17,5 Pontos (incluindo Prorrogação)', { player: 'kevin durant', market: 'points', dir: 'over', line: 17.5, teamAbbr: 'HOU' }],
    ['Jeremiah Fears (NOP) mais 3,5 - Assistências (incluindo Prorrogação)', { player: 'jeremiah fears', market: 'assists', dir: 'over', line: 3.5, teamAbbr: 'NOP' }],
    ['Buddy Hield (CHI) mais 1,5', { player: 'buddy hield', market: null, dir: 'over', line: 1.5, teamAbbr: 'CHI' }],
    ['Stephon Castle (SAS) mais 1,5', { player: 'stephon castle', market: null, dir: 'over', line: 1.5, teamAbbr: 'SAS' }],
    ['Tyrese Haliburton (IND) mais 11,5', { player: 'tyrese haliburton', market: null, dir: 'over', line: 11.5, teamAbbr: 'IND' }],
    ['Jalen Brunson (NYK) menos 26,5 Pontos', { player: 'jalen brunson', market: 'points', dir: 'under', line: 26.5, teamAbbr: 'NYK' }],
  ];
  for (const [text, want] of cases) {
    const got = parsePropParts(text);
    assert.ok(got, text);
    for (const [k, v] of Object.entries(want)) assert.deepEqual((got as any)[k], v, `${text}: ${k}`);
  }
  // Sem mercado no texto: vira candidata (tem sigla do time), mas só liga depois de escolher o mercado.
  const bet = { type: 'single', status: 'pending', sport: 'Futebol', event: 'Chicago Bulls vs. Houston Rockets', betType: 'Buddy Hield (CHI) mais 1,5', odds: 2, tipKickoff: null, date: new Date('2026-12-13T18:00:00Z') };
  assert.equal(propCandidate(bet)?.market, null);
  const picked = propCandidate({ ...bet, propMarket: 'threes' })!;
  assert.equal(picked.market, 'threes');
  assert.notEqual(picked.terms, propCandidate(bet)!.terms, 'escolher o mercado tenta ligar de novo');
  assert.equal(propCandidate({ ...bet, betType: 'Flamengo mais 2,5' }), null, 'total de futebol não vira prop');
  assert.ok(sameAbbr('NOP', 'NO') && sameAbbr('SAS', 'SA') && !sameAbbr('CHI', 'HOU'));
});

test('liga as apostas reais de 13/12 com os dados da ESPN', async () => {
  const real = globalThis.fetch;
  const players: Record<string, any[]> = {
    'michael porter': [{ id: '4278104', displayName: 'Michael Porter Jr.', team: ['18', 'NO', 'New Orleans Pelicans'] }],
    'jeremiah fears': [{ id: '5144091', displayName: 'Jeremiah Fears', team: ['18', 'NO', 'New Orleans Pelicans'] }],
    'tyrese haliburton': [{ id: '4396993', displayName: 'Tyrese Haliburton', team: ['11', 'IND', 'Indiana Pacers'] }],
    'stephon castle': [{ id: '4845367', displayName: 'Stephon Castle', team: ['24', 'SA', 'San Antonio Spurs'] }],
  };
  globalThis.fetch = (async (url: string) => {
    const u = decodeURIComponent(String(url));
    const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
    if (u.includes('/search?')) {
      const q = /query=([^&]+)/.exec(u)![1];
      return json({ items: (players[q] ?? []).map(p => ({ id: p.id, type: 'player', league: 'nba', displayName: p.displayName, teamRelationships: [{ core: { id: p.team[0], abbreviation: p.team[1], displayName: p.team[2] } }] })) });
    }
    if (u.includes('/scoreboard?')) return json({ events: u.includes('20261213') ? MORE : [] });
    return new Response('{}', { status: 404 });
  }) as typeof fetch;
  try {
    const porter = await linkPropBet({ text: 'Michael Porter (NOP) mais 14,5 Pontos (incluindo Prorrogação)', event: 'Sacramento Kings vs. New Orleans Pelicans', day: '2026-12-13' });
    assert.ok(porter.ok && porter.prop.athleteName === 'Michael Porter Jr.' && porter.prop.eventId === '401910105' && porter.prop.market === 'points' && !porter.prop.home);
    const fears = await linkPropBet({ text: 'Jeremiah Fears (NOP) mais 3,5 - Assistências (incluindo Prorrogação)', event: 'Sacramento Kings vs. New Orleans Pelicans', day: '2026-12-13' });
    assert.ok(fears.ok && fears.prop.market === 'assists' && fears.prop.line === 3.5);
    const hali = await linkPropBet({ text: 'Tyrese Haliburton (IND) mais 4,5 Assistências', event: 'Indiana Pacers vs. Detroit Pistons', day: '2026-12-13' });
    assert.ok(hali.ok && hali.prop.home && hali.prop.opponentName === 'Detroit Pistons');
    const noMarket = await linkPropBet({ text: 'Stephon Castle (SAS) mais 1,5', event: 'San Antonio Spurs vs. LA Clippers', day: '2026-12-13' });
    assert.equal(!noMarket.ok && noMarket.reason, 'mercado');
    const castle = await linkPropBet({ text: 'Stephon Castle (SAS) mais 1,5', event: 'San Antonio Spurs vs. LA Clippers', day: '2026-12-13', market: 'threes' });
    assert.ok(castle.ok && castle.prop.market === 'threes' && castle.prop.eventId === '401910102');
  } finally { globalThis.fetch = real; }
});

test('lê mercados combinados no formato das casas', () => {
  const cases: [string, string, string, number][] = [
    ['Grayson Allen (CHA) mais 11,5 Pts-Reb', 'grayson allen', 'pr', 11.5],
    ['Grayson Allen (CHA) mais 15,5 Pts-Ast', 'grayson allen', 'pa', 15.5],
    ['Julius Randle (BKN) menos 9,5 Reb-Ast', 'julius randle', 'ra', 9.5],
    ['Julius Randle (BKN) mais 30,5 Pts-Reb-Ast', 'julius randle', 'pra', 30.5],
    ['Julius Randle (BKN) mais 20,5 Pts/Reb', 'julius randle', 'pr', 20.5],
    ['Julius Randle (BKN) mais 20,5 Pontos + Rebotes', 'julius randle', 'pr', 20.5],
    ['Wendell Carter (ORL) mais 7,5 Reb.-Ast', 'wendell carter', 'ra', 7.5],
    ['Grayson Allen (CHA) mais 11,5 Pts.-Reb.', 'grayson allen', 'pr', 11.5],
    ['Julius Randle (BKN) mais 30,5 Pts.-Reb.-Ast.', 'julius randle', 'pra', 30.5],
  ];
  for (const [text, player, market, line] of cases) {
    const p = parsePropText(text);
    assert.ok(p, text);
    assert.equal(p.player, player, text);
    assert.equal(p.market, market, text);
    assert.equal(p.line, line, text);
  }
  // Nome com hífen continua inteiro.
  assert.equal(parsePropText('Shai Gilgeous-Alexander (OKC) mais 30,5 Pontos')?.player, 'shai gilgeous-alexander');
});

test('duplo e triplo-duplo do jogador; vencedor do jogo não vira prop', async () => {
  const { parseMarket } = await import('../src/lib/results/market');
  const { settleProp, statValue } = await import('../src/lib/props/model');
  const kat = parsePropText('Karl-Anthony Towns (NYK) Para fazer um Duplo Duplo (incluindo Prorrogação)');
  assert.deepEqual(kat, { player: 'karl-anthony towns', initial: null, market: 'dd', dir: 'over', line: 1.5, teamAbbr: 'NYK' });
  assert.equal(parsePropText('Nikola Jokic (DEN) Triplo-Duplo')?.market, 'td');
  assert.equal(parsePropText('Nikola Jokic (DEN) Triplo-Duplo')?.line, 2.5);
  assert.equal(parsePropText('Nikola Jokic Triple-Double - Não')?.dir, 'under');
  assert.equal(statValue({ pts: 22, reb: 11, ast: 3, stl: 1, blk: 0 }, 'dd'), 2);
  assert.equal(statValue({ pts: 22, reb: 9, ast: 3 }, 'dd'), 1);
  const box = (s: Record<string, number>) => ({ eventId: '1', state: 'post', completed: true, detail: 'Final/OT', period: 5, clock: '0:00', home: { abbr: 'NYK', score: 110 }, away: { abbr: 'HOU', score: 108 }, players: { '7': { min: 40, ...s } } }) as never;
  const p = { athleteId: '7', market: 'dd' as const, dir: 'over' as const, line: 1.5 };
  assert.equal(settleProp(p, box({ pts: 24, reb: 12, ast: 2, stl: 0, blk: 1 }), new Date())?.outcome, 'win');
  assert.equal(settleProp(p, box({ pts: 24, reb: 9, ast: 2, stl: 0, blk: 1 }), new Date())?.outcome, 'loss');
  const games: [string, string, string][] = [
    ['Vencedor (incluindo Prorrogação) - Minnesota Timberwolves', 'Utah Jazz vs. Minnesota Timberwolves', 'team2'],
    ['Vencedor (incluindo Prorrogação) - Dallas Mavericks', 'Dallas Mavericks vs. Milwaukee Bucks', 'team1'],
    ['Vencedor (incluindo Prorrogação) - Houston Rockets', 'Houston Rockets vs. NY Knicks', 'team1'],
    ['Detroit Pistons - Vencedor (incluindo Prorrogação)', 'Detroit Pistons vs. Brooklyn Nets', 'team1'],
  ];
  for (const [text, event, pick] of games) {
    assert.equal(propCandidate({ type: 'single', status: 'pending', sport: 'Basquete', betType: text, event, date: new Date() }), null, text);
    const m = parseMarket(text, event)?.market;
    assert.ok(m && m.kind === '1x2' && m.pick === pick, text);
  }
});

test('textos das casas que ficavam fora do painel (Dybantssa, 3pt conseguidos, 1º tempo - 1x2)', async () => {
  const { parseMarket } = await import('../src/lib/results/market');
  const wemby = parsePropText('Victor Wembanyama (SAS) mais 1,5 3pt conseguidos (incluindo Prorrogação)');
  assert.deepEqual(wemby, { player: 'victor wembanyama', initial: null, market: 'threes', dir: 'over', line: 1.5, teamAbbr: 'SAS' });
  assert.equal(parsePropText('Jalen Brunson (NYK) mais 2,5 bolas de 3 feitas')?.player, 'jalen brunson');
  for (const [text, event, pick] of [
    ['Houston Rockets (1º tempo - 1x2)', 'Houston Rockets vs. Milwaukee Bucks', 'team1'],
    ['Oklahoma City Thunder (1º tempo - 1×2)', 'Oklahoma City Thunder vs. Sacramento Kings', 'team1'],
    ['Sacramento Kings (1º tempo - 1×2)', 'Oklahoma City Thunder vs. Sacramento Kings', 'team2'],
  ] as const) {
    assert.deepEqual(parseMarket(text, event)?.market, { kind: '1x2', pick, period: 'ht' }, text);
    assert.equal(parsePropParts(text), null, text);
  }
  assert.deepEqual(parseMarket('Placar exato 1x2', 'Flamengo x Palmeiras')?.market, { kind: 'score', team1: 1, team2: 2, period: 'ft' });

  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    const u = String(url);
    const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });
    if (u.includes('/search?')) return json({ items: [] });
    if (u.endsWith('/nba/teams')) return json({ sports: [{ leagues: [{ teams: [
      { team: { id: '27', abbreviation: 'WSH', displayName: 'Washington Wizards' } },
      { team: { id: '2', abbreviation: 'BOS', displayName: 'Boston Celtics' } }] }] }] });
    if (u.includes('/teams/27/roster')) return json({ athletes: [
      { id: '5100', displayName: 'AJ Dybantsa', jersey: '1' }, { id: '5101', displayName: 'Alex Sarr', jersey: '20' }] });
    if (u.includes('/teams/2/roster')) return json({ athletes: [{ id: '4065648', displayName: 'Jayson Tatum' }] });
    if (u.includes('/scoreboard?')) return json({ events: [{
      id: '401900', date: '2026-12-16T00:30Z',
      competitions: [{ status: { type: { state: 'pre', name: 'STATUS_SCHEDULED' } }, competitors: [
        { homeAway: 'home', team: { displayName: 'Boston Celtics', shortDisplayName: 'Celtics' } },
        { homeAway: 'away', team: { displayName: 'Washington Wizards', shortDisplayName: 'Wizards' } }] }] }] });
    return new Response('{}', { status: 404 });
  }) as typeof fetch;
  try {
    const r = await linkPropBet({ text: 'AJ Dybantssa (WAS) mais 7,5', event: 'Boston Celtics vs. Washington Wizards', day: '2026-12-15', market: 'rebounds' });
    assert.equal(r.ok, true);
    if (r.ok) { assert.equal(r.prop.athleteId, '5100'); assert.equal(r.prop.eventId, '401900'); assert.equal(r.prop.market, 'rebounds'); }
    // Nome que não bate com ninguém do elenco continua sem ligar.
    const miss = await linkPropBet({ text: 'Fulano Beltrano (WAS) mais 7,5 pontos', event: 'Boston Celtics vs. Washington Wizards', day: '2026-12-15' });
    assert.equal(miss.ok, false);
  } finally { globalThis.fetch = real; }
});
