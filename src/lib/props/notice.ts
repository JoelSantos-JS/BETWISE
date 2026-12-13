// Texto dos avisos no celular. Puro: usado no servidor e nos testes.
import type { Bet } from '../types';
import { propText, type PlayerProp, type PropResult } from './model';
import { propResultText } from './settle-bet';

export type Notice = { title: string; body: string; url: string; tag: string };
const brl = (n: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(n);
const LABEL = { won: 'Green ✅', lost: 'Red ❌', void: 'Devolvida ↩️' } as const;

/** Aviso de uma aposta que a conferência levou a um fim. null se não há o que avisar. */
export function betNotice(bet: Bet): Notice | null {
  const c = bet.autoCheck;
  const url = bet.prop ? '/dashboard/ao-vivo' : '/dashboard/operacao', tag = `bet-${bet.id}`;
  const what = bet.type === 'single' ? bet.betType ?? '' : bet.type === 'pa_surebet' ? 'P.A. Surebet' : 'Surebet';
  if (bet.status === 'won' || bet.status === 'lost' || bet.status === 'void') {
    const profit = bet.realizedProfit != null && bet.status !== 'void' ? ` · ${bet.realizedProfit > 0 ? '+' : ''}${brl(bet.realizedProfit)}` : '';
    return { title: `${LABEL[bet.status]} · ${bet.event}`, body: [what, c?.score].filter(Boolean).join(' · ') + profit, url, tag };
  }
  if (c?.state === 'manual') return { title: `Jogo acabou: conferir à mão · ${bet.event}`, body: [what, c.score ? 'placar ' + c.score : '', c.note].filter(Boolean).join(' · '), url, tag };
  if (c?.state === 'postponed') return { title: `Jogo adiado · ${bet.event}`, body: c.note ?? 'Confira a regra da casa.', url, tag };
  return null;
}

export function propNotice(p: PlayerProp & { id?: string }, r: PropResult): Notice {
  const title = r.state !== 'settled' || !r.outcome ? 'Conferir à mão' : r.outcome === 'win' ? LABEL.won : r.outcome === 'loss' ? LABEL.lost : LABEL.void;
  const game = p.home ? `${p.teamAbbr} x ${p.opponentAbbr || p.opponentName}` : `${p.opponentAbbr || p.opponentName} x ${p.teamAbbr}`;
  return {
    title: `${title} · ${p.athleteName}`,
    body: `${propText(p).replace(p.athleteName + ' · ', '')} · ${r.value !== null ? 'fez ' : ''}${propResultText(p, r)} · ${game}`,
    url: '/dashboard/ao-vivo', tag: `prop-${p.id ?? p.eventId + p.athleteId}`,
  };
}
