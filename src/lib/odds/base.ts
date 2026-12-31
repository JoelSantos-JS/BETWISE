/** As telas de Odds existem em dois lugares: a área de verdade e a de exemplo, que lê odds salvas. */
export const BASE_ODDS = "/dashboard/odds";
export const BASE_EXEMPLO = "/odds-exemplo";

export const ehExemplo = (caminho: string | null | undefined) =>
  caminho === BASE_EXEMPLO || Boolean(caminho?.startsWith(`${BASE_EXEMPLO}/`));

export const baseDoCaminho = (caminho: string | null | undefined) => (ehExemplo(caminho) ? BASE_EXEMPLO : BASE_ODDS);
