import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePropText, propCandidate, shouldRetryLink } from '../src/lib/props/parse';
import { cleanName, linkPropBet, playerScore } from '../src/lib/props/link';
import { trackerForBet } from '../src/lib/props/settle-bet';

test('lê o texto de apostas de jogador já registradas', () => {
  assert.deepEqual(parsePropText('Kevin Durant mais de 17,5 pontos'), { player: 'kevin durant', initial: null, market: 'points', dir: 'over', line: 17.5 });
  assert.deepEqual(parsePropText('S. Barnes 20+ pontos'), { player: 'barnes', initial: 's', market: 'points', dir: 'over', line: 19.5 });
  assert.equal(parsePropText('Buddy Hield Mais de 1,5 cestas de 3')?.market, 'threes');
  assert.equal(parsePropText('Tatum 3 pontos convertidos mais de 2.5')?.market, 'threes');
  assert.equal(parsePropText('Luka Doncic Pontos, Rebotes e Assistências Mais de 45.5')?.market, 'pra');
  assert.deepEqual(parsePropText('Jokic menos de 11,5 rebotes'), { player: 'jokic', initial: null, market: 'rebounds', dir: 'under', line: 11.5 });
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
    }] : [] });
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
