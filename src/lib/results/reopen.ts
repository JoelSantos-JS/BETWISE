// Apostas que a conferência automática ligou a um jogo que não parece ser o delas, e como voltar para pendente.
import type { Bet } from '../types';
import { brKickoff, GAME_LENGTH } from './auto-check';
import { otherTeam, teamScore } from './fixtures';
import { splitEvent } from './market';
import { sportKind } from './settle';

/** O que faz desconfiar: o jogo acabou antes do registro, ou foi de outro time. null quando está tudo certo ou a pessoa já conferiu. */
export function wrongGame(bet: Bet): 'antigo' | 'outro' | null {
  const c = bet.autoCheck;
  if (!c || c.gameOk || !c.kickoff) return null;
  const closed = c.state === 'settled' && ['won', 'lost', 'void'].includes(bet.status);
  if (!closed && !(bet.status === 'pending' && c.state === 'manual' && c.score)) return null;
  const teams = splitEvent(bet.event ?? ''), game = splitEvent((c.fixture ?? '').split(' · ')[0]);
  if (teams && game) {
    const direct = teamScore(teams[0], [game[0]]) + teamScore(teams[1], [game[1]]), swapped = teamScore(teams[0], [game[1]]) + teamScore(teams[1], [game[0]]);
    const [first, second] = swapped > direct ? [game[1], game[0]] : game;
    if (otherTeam(teams[0], [first]) || otherTeam(teams[1], [second])) return 'outro';
  }
  const made = new Date(bet.date).getTime(), length = GAME_LENGTH[bet.prop ? 'basketball' : sportKind(bet.sport) ?? 'football'];
  return Date.parse(c.kickoff) + length < made ? 'antigo' : null;
}

/** O que gravar para a aposta voltar a pendente e procurar o jogo de novo, sem o horário que veio do jogo errado. */
export function reopenFields(bet: Bet): Partial<Bet> {
  const c = bet.autoCheck;
  const fromGame = !!c?.kickoff && bet.tipKickoff === brKickoff(new Date(c.kickoff));
  return { status: 'pending', realizedProfit: null, outcomeScenario: null, houseReturns: null, bankrollTracked: false, autoCheck: null,
    prop: null, propLink: null, pushPending: false, tipKickoff: fromGame ? null : bet.tipKickoff ?? null };
}
