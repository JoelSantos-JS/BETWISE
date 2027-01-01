import type { RespostaSuperOdds, SuperOdd } from './tipos';

/** A oferta vista pela casa escolhida no filtro: o botão, as apostas feitas e o "esgotada" passam a ser dela. */
export function naCasa(item: SuperOdd, casa: string): SuperOdd {
  const onde = item.ids.indexOf(casa), dela = item.porCasa?.[casa];
  if (!casa || casa === item.casa || onde < 0 || !dela?.link) return item;
  return {
    ...item, casa, casaNome: item.casas[onde] ?? item.casaNome, link: dela.link,
    apostas: dela.apostas ?? item.apostas, esgotada: dela.esgotada ?? item.esgotada,
  };
}

/**
 * Quanto passou (ms) entre o servidor ver a oferta e esta resposta chegar aqui. Não depende do relógio do aparelho:
 * soma o que passou no servidor, o tempo guardada na ponte e o pedido inteiro (ida e volta), então é o máximo possível.
 */
export function atrasoDoAviso(item: SuperOdd, dados: RespostaSuperOdds): number | null {
  if (item.novaEm == null || dados.enviado == null || dados.trajeto == null) return null;
  return Math.max(0, dados.enviado - item.novaEm) + (dados.guardada ?? 0) + dados.trajeto;
}

export function mediana(valores: number[]): number {
  const v = [...valores].sort((a, b) => a - b), meio = v.length >> 1;
  return v.length % 2 ? v[meio] : (v[meio - 1] + v[meio]) / 2;
}
