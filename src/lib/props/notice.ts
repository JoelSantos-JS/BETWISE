// Texto dos avisos no celular. Puro: usado no servidor e nos testes.
import type { Bet } from '../types';
import { propText, type PlayerProp, type PropResult } from './model';
import { propResultText } from './settle-bet';

export type Notice = { title: string; body: string; url: string; tag: string };
const brl = (n: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(n);
const LABEL = { won: 'Deu green!', lost: 'Deu red!', void: 'Aposta devolvida' } as const;

/** Mercado da aposta como o usuário registrou. */
export function betMarket(bet: Bet): string {
  return bet.type === 'single' ? bet.betType ?? '' : bet.type === 'pa_surebet' ? 'P.A. Surebet' : 'Surebet';
}

export type SettledCard = { id: string; tone: 'green' | 'red' | 'void'; headline: string; amount: string | null; market: string; event: string; score: string | null; settledAt: string };

/** Cartão de uma aposta que o robô fechou (green, red ou devolvida). null se o robô não fechou. */
export function settledCard(bet: Bet): SettledCard | null {
  const c = bet.autoCheck;
  if (c?.state !== 'settled' || !c.settledAt) return null;
  if (bet.status !== 'won' && bet.status !== 'lost' && bet.status !== 'void') return null;
  const tone = bet.status === 'won' ? 'green' : bet.status === 'lost' ? 'red' : 'void';
  const p = bet.realizedProfit;
  const amount = tone === 'void' || p == null ? null : `${p > 0 ? '+' : p < 0 ? '−' : ''}${brl(Math.abs(p))}`;
  return { id: bet.id, tone, headline: LABEL[bet.status], amount, market: betMarket(bet), event: bet.event ?? '', score: c.score ?? null, settledAt: c.settledAt };
}

/** Aviso de uma aposta que a conferência levou a um fim. null se não há o que avisar. */
export function betNotice(bet: Bet): Notice | null {
  const c = bet.autoCheck;
  const url = bet.prop ? '/dashboard/ao-vivo' : '/dashboard/operacao', tag = `bet-${bet.id}`;
  const what = betMarket(bet);
  if (bet.status === 'won' || bet.status === 'lost' || bet.status === 'void') {
    const p = bet.realizedProfit;
    const amount = bet.status === 'void' || p == null ? '' : ` ${p > 0 ? '+' : p < 0 ? '−' : ''}${brl(Math.abs(p))}`;
    return { title: `${LABEL[bet.status]}${amount}`, body: [what, bet.event, c?.score, 'conferido pelo robô'].filter(Boolean).join(' · '), url, tag };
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
