import test from 'node:test';
import assert from 'node:assert/strict';
import { readEntries } from '../src/lib/bets/entry-text';
import { joinSpeech, spokenNumbers } from '../src/lib/bets/entry-numbers';
import { fromAi, fromSlip, joinDrafts, missingOf, needsForm, numberOf, repeatedIds, splitDraft, surebetGroups, toBet, toDraft, withGame } from '../src/lib/bets/entry-draft';
import { readSlip, type SlipWord } from '../src/lib/bets/slip-text';
import { parseMarket } from '../src/lib/results/market';
import type { Fixture } from '../src/lib/results/fixtures';
import type { Bookmaker } from '../src/lib/types';

const NOW = new Date('2026-12-24T15:00:00Z');
const NAMES = ['Betano', 'bet365', 'Superbet', 'Stake', 'KTO', 'Betano João'];
const HOUSES: Bookmaker[] = NAMES.map((name, i) => ({ id: `h${i}`, name, initialBankroll: 0, directoryActive: true }));
/** "evento | mercado | odd | valor | casa" de cada aposta (pernas juntas por " + "). */
const read = (text: string) => readEntries(text, NAMES, NOW).map(e => `${e.type === 'single' ? '' : e.type + ': '}${e.event ?? `(${e.team})`} | ${e.legs.map(l => [l.betType, l.odds, l.stake, l.bookmaker].join(' | ')).join(' + ')}`);
const drafts = (text: string) => readEntries(text, NAMES, NOW).map(e => toDraft(e, HOUSES, 'fala'));

test('spoken numbers become digits only where the bet needs them', () => {
  const cases: [string, string][] = [
    ['odd um e oitenta e cinco', 'odd 1,85'], ['odd 1 85 50 reais', 'odd 1,85 50 reais'], ['odd dois e dez', 'odd 2,10'], ['odd dois ponto zero cinco', 'odd 2,05'], ['odd 2 e meio', 'odd 2,5'],
    ['odd 2 50 reais', 'odd 2 50 reais'], ['odd dois e cinco', 'odd ?'], ['mais de dois e meio gols', 'mais de 2,5 gols'], ['mais de um gol e meio', 'mais de 1,5 gol'],
    ['cento e cinquenta reais', '150 reais'], ['mil e quinhentos reais', '1500 reais'], ['50 reais e 50 centavos', '50,50 reais'], ['Onze Caldas x Sete de Setembro', 'Onze Caldas x Sete de Setembro'],
  ];
  for (const [said, want] of cases) assert.equal(spokenNumbers(said), want);
});

test('Android speech that repeats the whole sentence is not doubled', () => {
  assert.equal(joinSpeech(['flamengo', 'flamengo vence', 'Flamengo vence odd 1,80', '50 reais']), 'Flamengo vence odd 1,80 50 reais');
});

test('one spoken bet fills every field', () => {
  assert.deepEqual(read('Flamengo x Palmeiras mais de 2,5 gols odd 1,85 50 reais na Betano'), ['Flamengo x Palmeiras | Mais de 2,5 gols | 1.85 | 50 | Betano']);
  assert.deepEqual(read('vitória do Flamengo contra o Palmeiras odd 1,85 stake 50 na Stake'), ['Flamengo x Palmeiras | Vitória Flamengo | 1.85 | 50 | Stake']);
  assert.deepEqual(read('quero registrar uma aposta de 100 reais no Fluminense para vencer o Vasco com odd 2,30 na Betano'), ['Fluminense x Vasco | Vitória Fluminense | 2.3 | 100 | Betano']);
  assert.deepEqual(read('Schalke 04 x Mainz 05 handicap asiático Schalke 04 -0,25 odd 1,95 40 reais kto'), ['Schalke 04 x Mainz 05 | Handicap asiático Schalke 04 -0,25 | 1.95 | 40 | KTO']);
  assert.deepEqual(read('mais de 2,5 gols no Flamengo x Palmeiras odd 1,85 retorno 92,50 reais valor 50 betano'), ['Flamengo x Palmeiras | Mais de 2,5 gols | 1.85 | 50 | Betano']);
  assert.deepEqual(read('Vitória x Bahia Vitória vence odd 3,1 20 reais'), ['Vitória x Bahia | Vitória vence | 3.1 | 20 | ']);
  assert.deepEqual(read('Real Sociedad x Real Madrid Real Madrid vence odd 1,50 R$ 1.250,50 Betano João'), ['Real Sociedad x Real Madrid | Real Madrid vence | 1.5 | 1250.5 | Betano João']);
});

test('several bets in one go, with and without pauses', () => {
  assert.deepEqual(read('Flamengo x Palmeiras mais de dois e meio gols odd 1 85 R$ 50 Betano Real Madrid x Barcelona vitória do Real Madrid odd 2 e 10 cem reais Superbet'),
    ['Flamengo x Palmeiras | Mais de 2,5 gols | 1.85 | 50 | Betano', 'Real Madrid x Barcelona | Vitória do Real Madrid | 2.1 | 100 | Superbet']);
  assert.deepEqual(read('aposta 1 Flamengo x Palmeiras empate odd 3,20 10 reais aposta 2 Santos x Corinthians Santos odd 2,5 20 reais'),
    ['Flamengo x Palmeiras | Empate | 3.2 | 10 | ', 'Santos x Corinthians | Santos | 2.5 | 20 | ']);
  assert.deepEqual(read('Flamengo vence odd 1,80, Santos vence odd 2, 50 reais em cada, tudo na Betano'), ['(Flamengo) | Flamengo vence | 1.8 | 50 | Betano', '(Santos) | Santos vence | 2 | 50 | Betano']);
  assert.deepEqual(read('Flamengo x Palmeiras: mais de 2,5 gols odd 1,80 50 reais; ambas marcam odd 1,70 30 reais'),
    ['Flamengo x Palmeiras | Mais de 2,5 gols | 1.8 | 50 | ', 'Flamengo x Palmeiras | Ambas marcam | 1.7 | 30 | ']);
});

test('a pasted tip loses the header, emojis and link; units are never read as reais', () => {
  const tip = '🔥 TIP DO DIA 🔥\n\n🏆 Brasileirão Série A\n⚽ Flamengo x Palmeiras\n🎯 Mais de 9,5 escanteios\n💰 Odd: 1.90\n📊 Stake: 1u\n🏠 Betano\nhttps://x.com/abc';
  assert.deepEqual(read(tip), ['Flamengo x Palmeiras | Mais de 9,5 escanteios | 1.9 |  | Betano']);
  assert.match(readEntries(tip, NAMES, NOW)[0].notes.join(), /unidades/);
});

test('surebet legs stay together, and the next bet stays out of it', () => {
  assert.deepEqual(read('surebet Arsenal x Chelsea mais de 2,5 gols 2,10 na Betano 100 reais e menos de 2,5 gols 2,05 na bet365 102,44 reais próxima aposta Santos x Bahia Santos vence odd 1,8 50 reais kto'),
    ['surebet: Arsenal x Chelsea | Mais de 2,5 gols | 2.1 | 100 | Betano + Menos de 2,5 gols | 2.05 | 102.44 | bet365', 'Santos x Bahia | Santos vence | 1.8 | 50 | KTO']);
});

test('small talk is not a bet, and odd texts do not freeze the reader', () => {
  assert.deepEqual(read('oi tudo bem'), []);
  const started = Date.now();
  for (const t of ['de hoje '.repeat(700) + 'z', 'a '.repeat(3000) + '!', '-'.repeat(6000), '1,'.repeat(3000), 'x x '.repeat(1500), 'mais de '.repeat(800), 'Flamengo x Palmeiras odd 1,80 '.repeat(200)]) read(t);
  assert.ok(Date.now() - started < 4000, `demorou ${Date.now() - started} ms`);
});

test('kickoff, result and what is missing', () => {
  const [e] = readEntries('Pedro para marcar Flamengo x Palmeiras odd 2,40 20 reais bet365 amanhã às 21h30', NAMES, NOW);
  assert.equal(e.kickoff, '2026-12-25T21:30');
  assert.equal(readEntries('Santos x Vasco Santos vence odd 2 10 reais deu red', NAMES, NOW)[0].status, 'lost');
  const [d] = drafts('Flamengo x Vasco mais de 2,5 odd 1,80 50 reais');
  assert.deepEqual(missingOf(d, HOUSES), ['de que é o mercado (gols, cartões…)', 'casa']);
  assert.equal(toBet(d, HOUSES, NOW), null);
  assert.ok(needsForm(drafts('Flamengo x Vasco lay Flamengo odd 1,80 50 reais betano')[0]));
});

test('the saved record matches the form: lost and won singles carry the profit', () => {
  const won = toBet(drafts('Santos x Vasco Santos vence odd 2,5 10 reais betano deu green')[0], HOUSES, NOW)!;
  assert.deepEqual([won.type, won.status, won.stake, won.odds, won.bookmaker, won.bookmakerId, won.realizedProfit, won.betType], ['single', 'won', 10, 2.5, 'Betano', 'h0', 15, 'Santos vence']);
  assert.ok(parseMarket(won.betType!, won.event));
  assert.ok(!Object.values(won).includes(undefined as never));
  assert.deepEqual([numberOf('1.250,50'), numberOf('1,85'), numberOf('1.85'), numberOf('abc')], [1250.5, 1.85, 1.85, null]);
});

test('prints of the same game in different houses can be joined into a surebet and split again', () => {
  const list = drafts('Arsenal x Chelsea mais de 2,5 gols odd 2,10 100 reais betano; Arsenal x Chelsea menos de 2,5 gols odd 2,05 102 reais bet365; Milan x Inter empate odd 3 10 reais kto');
  const [g] = surebetGroups(list);
  assert.equal(g.ids.length, 2);
  assert.ok(Math.abs(g.profit! - 7.1) < 0.01);
  const joined = joinDrafts(list, g.ids);
  assert.deepEqual(joined.map(d => d.type), ['surebet', 'single']);
  const bet = toBet(joined[0], HOUSES, NOW)!;
  assert.deepEqual([bet.subBets!.length, bet.totalStake, bet.status], [2, 202, 'pending']);
  assert.deepEqual(splitDraft(joined[0]).map(d => d.type), ['single', 'single']);
  // Mesma casa: são só duas apostas do mesmo jogo.
  assert.deepEqual(surebetGroups(drafts('Arsenal x Chelsea mais de 2,5 gols odd 2,10 100 reais betano; Arsenal x Chelsea ambas marcam odd 2,05 102 reais betano')), []);
});

test('the same print sent twice is flagged', () => {
  const list = drafts('Milan x Inter empate odd 3 10 reais kto; Milan x Inter empate odd 3 10 reais kto; Milan x Inter empate odd 3 15 reais kto');
  assert.deepEqual([...repeatedIds(list, HOUSES)], [list[1].id]);
});

const game = (home: string, away: string, kickoff = '2026-12-24T23:30:00Z'): Fixture => ({ id: `espn:bra.1:${home}`, provider: 'espn', kickoff, competition: 'Brasileirão', home, away,
  homeNames: [home], awayNames: [away], status: 'scheduled', ft: null, ht: null });

test('one team is enough when only one game of the day fits', () => {
  const [d] = drafts('Flamengo vence odd 1,80 50 reais betano');
  const found = withGame(d, [game('Flamengo', 'Palmeiras'), game('Santos', 'Bahia')], NOW);
  assert.deepEqual([found.event, found.kickoff], ['Flamengo x Palmeiras', '2026-12-24T20:30']);
  assert.equal(withGame(d, [game('Flamengo', 'Palmeiras'), game('Vasco', 'Flamengo')], NOW).event, '');
  assert.equal(withGame(d, [game('Santos', 'Bahia')], NOW).event, '');
});

test('a player said right after the team goes to the market', () => {
  const [d] = drafts('Flamengo x Palmeiras Pedro mais de 1,5 chutes ao gol odd 2,10 25 reais betano');
  assert.match(d.notes.join(), /Palmeiras Pedro/);
  const found = withGame(d, [game('Flamengo', 'Palmeiras')], NOW);
  assert.deepEqual([found.event, found.legs[0].betType], ['Flamengo x Palmeiras', 'Pedro mais de 1,5 chutes ao gol']);
});

test('every slip of one image enters the queue', () => {
  const words = (rows: string[][], x: number): SlipWord[] => rows.flatMap((r, i) => r.flatMap((cell, c) => { let at = x + c * 260; return cell.split(' ').map(text => { const w = { text, conf: 95, x0: at, x1: at + text.length * 9, y0: i * 40, y1: i * 40 + 20 }; at = w.x1 + 6; return w; }); }));
  const slip = (home: string, away: string, stake: string, odd: string, ret: string) => [['Resultado final'], [home, odd], [`${home} x ${away}`], ['Valor da aposta', `R$ ${stake}`], ['Retorno', `R$ ${ret}`]];
  const entries = fromSlip(readSlip([...words(slip('Santos', 'Bahia', '10,00', '2,00', '20,00'), 0), ...words(slip('Milan', 'Lecce', '30,00', '1,50', '45,00'), 900)], NAMES));
  assert.deepEqual(entries.map(e => [e.event, e.legs[0].stake, e.legs[0].odds]), [['Santos x Bahia', 10, 2], ['Milan x Lecce', 30, 1.5]]);
});

test('Gemini answers: "null" as text, legs and a lone team', () => {
  const out = fromAi([
    { type: 'single', event: 'Flamengo', betType: 'Vitória Flamengo', odds: 1.8, stake: 50, bookmaker: 'null', status: 'pending', subBets: [] },
    { type: 'surebet', event: 'A x B', subBets: [{ bookmaker: 'Betano', betType: 'A', odds: 2.1, stake: 10 }, { bookmaker: 'KTO', betType: 'B', odds: 2.1, stake: 10 }] },
    { type: 'single', event: 'null', betType: null, odds: null, stake: null, subBets: [] },
  ]);
  assert.deepEqual(out.map(e => [e.type, e.event, e.team, e.legs.length, e.legs[0].bookmaker]), [['single', null, 'Flamengo', 1, null], ['surebet', 'A x B', null, 2, 'Betano']]);
});
