// Relógio da ESPN nos esportes de cronômetro regressivo: "5:23" com minutos e, no último minuto, só segundos ("38.9").

/** Segundos que faltam no período; null quando a fonte não trouxe o relógio. */
export function secondsLeft(clock: string): number | null {
  const text = clock.trim();
  const parts = /^(?:(\d*):)?(\d{1,2}(?:\.\d+)?)$/.exec(text);
  return parts ? Number(parts[1] || 0) * 60 + Number(parts[2]) : null;
}

/** "5:23" ou "39 s" (arredonda para cima: com 0,4 s ainda há jogo). Vazio sem relógio ou zerado. */
export function clockText(clock: string): string {
  const left = secondsLeft(clock);
  if (!left) return '';
  const s = Math.ceil(left);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Relógio da NBA em português: "2º quarto, faltam 39 s", "Intervalo", "Fim do 1º quarto", "Prorrogação, faltam 4:10". */
export function nbaClock(box: { period: number; clock: string; detail: string }, short = false): string {
  if (/half\s?time|intervalo/i.test(box.detail)) return 'Intervalo';
  const p = Math.max(1, box.period), over = p > 4;
  const name = over ? `${p > 5 ? `${p - 4}ª ` : ''}${short ? 'prorr.' : 'prorrogação'}` : `${p}º ${short ? 'Q' : 'quarto'}`;
  const title = name[0].toUpperCase() + name.slice(1);
  if (/\bend of\b|\bfim d[oa]\b/i.test(box.detail) || secondsLeft(box.clock) === 0) return `Fim ${over ? 'da' : 'do'} ${name}`;
  const left = clockText(box.clock);
  if (!left) return title;
  return short ? `${title} · ${left}` : `${title}, ${left === '1 s' ? 'falta' : 'faltam'} ${left}`;
}
