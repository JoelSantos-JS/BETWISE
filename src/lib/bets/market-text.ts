// O comprovante mostra o mercado ("Total de Cartões") e a seleção ("Mais de 3,5") em linhas separadas.
// Só a seleção vira aposta de gols na conferência; por isso o nome do mercado volta para o texto.

/** Só a linha, sem dizer de quê: "Mais de 3,5", "Over 2.5", "+9.5", "Menos 10". */
const BARE_LINE = /^(?:(?:mais|menos|acima|abaixo)(?: de)?|over|under|[ou])?\s*[+-]?\s*\d+(?:[.,]\d+)?$/i;

/** O texto é só a linha, sem dizer se é de gols, cartões, escanteios... */
export const bareLine = (text: string) => BARE_LINE.test(text.trim());

/** Seleção que é só a linha ganha o nome do mercado na frente ("Total de cartões - Mais de 3,5"). O resto fica como veio. */
export function withMarketName(selection: string | null | undefined, market: string | null | undefined): string | null {
  const sel = (selection ?? '').trim(), name = (market ?? '').replace(/\s+/g, ' ').trim();
  if (!sel) return selection ?? null;
  if (!name || !BARE_LINE.test(sel) || BARE_LINE.test(name)) return selection!;
  return `${name} - ${sel}`;
}
