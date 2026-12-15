// Quais props aparecem na tela. Puro, para os testes.
import type { PropResult } from './model';

/** Jogo que começou há mais que isto sai da tela de hoje (o robô segue tentando fechar). */
export const STALE_AFTER = 8 * 60 * 60_000;

type Row = { day: string; gameDate: string; result?: PropResult | null };

/**
 * Na tela de hoje: o que já deu green, red ou devolvida sai (o aviso no topo já mostrou),
 * e o aberto de jogo que começou há mais de 8 h também. Outro dia: mostra tudo daquele dia.
 */
export function visibleProps<T extends Row>(rows: T[], day: string, today: string, now: number): T[] {
  if (day !== today) return rows;
  return rows.filter(r => r.result ? r.result.state !== 'settled' && r.day === today : now - new Date(r.gameDate).getTime() < STALE_AFTER);
}
