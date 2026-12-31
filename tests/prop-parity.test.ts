// O botão "Novo prop" saiu da Operação: a aposta de jogador feita em Registrar aposta tem que entrar no painel igual.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fromSlip, toBet, toDraft } from '../src/lib/bets/entry-draft';
import { readEntries } from '../src/lib/bets/entry-text';
import { propCandidate, parsePropText } from '../src/lib/props/parse';
import { propText, PROP_MARKETS, type PropMarket } from '../src/lib/props/model';
import type { Bookmaker } from '../src/lib/types';

const houses = [{ id: 'h1', name: 'Superbet' }] as Bookmaker[];
/** Como cada mercado costuma vir escrito no bilhete. */
const PRINTED: Record<PropMarket, string[]> = {
  points: ['Pontos (incluindo Prorrogação)', 'Pontos'], rebounds: ['Rebotes (incluindo Prorrogação)', 'Total de Rebotes'], assists: ['Assistências (incluindo Prorrogação)', 'Assistências'],
  threes: ['Cestas de 3 pontos', 'Arremessos de 3 pontos convertidos'], steals: ['Roubos de bola', 'Roubadas'], blocks: ['Tocos', 'Bloqueios'], turnovers: ['Turnovers', 'Perdas de bola'],
  pra: ['Pontos + Rebotes + Assistências', 'Pts+Reb+Ast'], pr: ['Pontos + Rebotes'], pa: ['Pontos + Assistências'], ra: ['Rebotes + Assistências'], dd: ['Duplo-duplo'], td: ['Triplo-duplo'],
};
const single = (betType: string, sport = 'Basquete') => {
  const slip = { event: 'Indiana Pacers x Miami Heat', betType, bookmaker: 'Superbet', stake: 30, odds: 1.85, ticketId: null, status: 'pending' as const, oddsPrinted: true, checked: true,
    isBoostedBet: false, isFreebet: false, hasPa: false, sport, multiple: false, doubts: [], unknownHouse: null };
  return toBet(toDraft(fromSlip({ type: 'single', bets: [slip], others: [], otherBets: 0, missing: [] })[0], houses, 'print'), houses)!;
};

for (const market of Object.keys(PROP_MARKETS) as PropMarket[]) test(`registered ${market} bet goes to the props panel by itself`, () => {
  const whole = market === 'dd' || market === 'td';
  const line = whole ? (market === 'dd' ? 1.5 : 2.5) : 4.5;
  // O mesmo texto que o "Novo prop" gravava.
  const mine = single(propText({ athleteName: 'Tyrese Haliburton', market, dir: 'over', line } as Parameters<typeof propText>[0]));
  const c = propCandidate(mine);
  assert.equal(c?.market, market, mine.betType!);
  for (const name of PRINTED[market]) for (const pick of whole ? ['Tyrese Haliburton - Sim'] : ['Tyrese Haliburton (IND) mais 4,5', 'Tyrese Haliburton mais de 4,5', 'Tyrese Haliburton menos de 4,5']) {
    const bet = single(`${name} - ${pick}`), got = propCandidate(bet), p = parsePropText(bet.betType!);
    assert.equal(got?.market, market, bet.betType!);
    assert.equal(p?.player, 'tyrese haliburton', bet.betType!);
    assert.deepEqual([p?.line, p?.dir], [line, pick.includes('menos') ? 'under' : 'over'], bet.betType!);
  }
});

test('spoken player bet also becomes a candidate', () => {
  const e = readEntries('Pacers x Heat Haliburton mais de 9,5 assistências odd 1,85 30 reais na Superbet', ['Superbet'])[0];
  const bet = toBet(toDraft({ ...e, sport: 'Basquete' }, houses, 'texto'), houses)!;
  assert.equal(propCandidate(bet)?.market, 'assists', bet.betType!);
});
