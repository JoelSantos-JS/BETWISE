// Quais apostas pendentes entram no painel Ao vivo, e por que as outras ficam de fora.
// Cálculo puro, usado pela conferência do app aberto.
import type { Bet } from '../types';
import { betTerms, typedKickoff, type AutoCheck } from './auto-check';
import { parseMarket, plain, splitEvent } from './market';
import { PLAYER_UNSUPPORTED } from './player-market';
import { sportKind } from './settle';
import { propCandidate } from '../props/parse';

const MIN = 60_000, HOUR = 60 * MIN;
/** Jogo que já começou há mais que isto sai do painel (já devia ter acabado). */
export const LIVE_AFTER = 4 * HOUR;
/** Jogos que aparecem como "aguardando" antes de começar. */
export const BOARD_AHEAD = 24 * HOUR;
/** Sem horário: a aposta registrada há menos que isto aparece como "procurando o jogo". */
const NO_KICKOFF_FOR = 36 * HOUR;
/** Para a lista de fora do painel: só o que é de agora (jogo de até 2 dias atrás ou registrada há até 3 dias). */
const SKIPPED_BACK = 48 * HOUR, SKIPPED_NO_KICKOFF = 72 * HOUR;

export type BoardRow = { bet: Bet; check: AutoCheck | null; kickoff: string | null; at: number };
export type Skipped = { bet: Bet; reason: string };

const legTexts = (bet: Bet) => bet.type === 'single' ? [bet.betType ?? ''] : (bet.subBets ?? []).map(l => l.betType ?? '');

/** Por que a aposta não dá para acompanhar sozinha; null quando dá. */
export function boardReason(bet: Bet, check: AutoCheck | null): string | null {
  if (!splitEvent(bet.event ?? '')) return 'Escreva o evento como "Time A x Time B" para eu achar o jogo.';
  for (const t of legTexts(bet)) {
    if (parseMarket(t, bet.event)) continue;
    if (PLAYER_UNSUPPORTED.test(plain(t))) return `Mercado "${t || '—'}" depende da ordem dos gols ou de um tempo do jogo: confira à mão.`;
    return `Não sei ler o mercado "${t || '—'}". Escreva como "Jogador mais 0,5 chutes ao gol", "Mais de 2,5 gols" ou "Vitória Time A".`;
  }
  if (!check) return null;
  if (check.state === 'manual') return check.note ?? 'Ficou para conferir à mão.';
  if (check.state === 'postponed') return check.note ?? 'Jogo adiado.';
  if (check.state === 'not_found' && !check.fixtureId) return check.note ?? 'Jogo não encontrado na fonte.';
  if (check.missed?.includes('espn') && check.provider !== 'espn')
    return 'A ESPN não tem este jogo, então não há placar ao vivo; o resultado final vem de outra fonte.';
  return null;
}

/**
 * Separa as pendentes: as que entram no painel (jogo agora, nas próximas 24 h, ou ainda sem horário achado)
 * e as que ficam de fora com o motivo. Props da NBA ficam no painel de props.
 */
export function boardPlan(pending: Bet[], now: number): { rows: BoardRow[]; skipped: Skipped[] } {
  const rows: BoardRow[] = [], skipped: Skipped[] = [];
  for (const bet of pending) {
    if (bet.status !== 'pending' || bet.prop || !sportKind(bet.sport)) continue;
    if (sportKind(bet.sport) === 'basketball' && propCandidate(bet)) continue;
    const check = bet.autoCheck && bet.autoCheck.terms === betTerms(bet) ? bet.autoCheck : null;
    const kickoff = check?.kickoff ?? typedKickoff(bet)?.toISOString() ?? null;
    const at = kickoff ? new Date(kickoff).getTime() : NaN;
    const made = new Date(bet.date as unknown as string | Date).getTime();
    const recent = Number.isFinite(at) ? at - now < BOARD_AHEAD && now - at < SKIPPED_BACK
      : Number.isFinite(made) && now - made < SKIPPED_NO_KICKOFF;
    if (!recent) continue;
    const reason = boardReason(bet, check);
    if (reason) { skipped.push({ bet, reason }); continue; }
    const show = Number.isFinite(at) ? now - at < LIVE_AFTER : Number.isFinite(made) && now - made < NO_KICKOFF_FOR;
    if (show) rows.push({ bet, check, kickoff, at });
  }
  rows.sort((a, b) => (Number.isFinite(a.at) ? a.at : Infinity) - (Number.isFinite(b.at) ? b.at : Infinity));
  return { rows, skipped };
}
