// Formato da API do servidor de odds (odds-servidor/lib/api.js). Fica separado dos tipos do BetWise de propósito.
export type CasaEstado = {
  id: string; nome: string; site: string; ativa: boolean; motivo: string | null; jogos: number; erro: string | null;
  superodds: { idade: number | null; erro: string | null; pronta: boolean } | null;
};
export type Estado = { agora: number; atualizado: string | null; casas: CasaEstado[]; exemplo?: boolean };

export type Perna = { escolha: string; mercado: string };
export type LadoContrario = { escolha: string; odd: number; casa: string; casaNome: string; parte: number };
export type SuperOdd = {
  id: string; chave: string; ids: string[]; casas: string[]; casaNome: string; jogo: string; liga: string; esporteId: number;
  inicio: number; selo: string; golden: boolean; novosJogadores: boolean; limite: number | null; pernas: Perna[];
  base: number; odd: number; aumento: number; novaEm: number | null; subiuDe?: number; link: string;
  apostas?: number; esgotada?: boolean;
  surebet?: { lucro: number; parte: number; lados: LadoContrario[] };
};
export type RespostaSuperOdds = {
  agora: number; itens: SuperOdd[]; exemplo?: boolean;
  casas: { id: string; nome: string; erro: string | null; pronta: boolean; atrasados: number; idade: number | null }[];
};

export type Resultado = '1' | 'X' | '2';
export type MelhorOdd = { odd: number; casa: string; casaNome: string } | null;
export type JogoResumo = { id: string; nome: string; ligaId: string; liga: string; inicio: string; casas: number; melhores: Record<Resultado, MelhorOdd>; sure: number | null };
export type RespostaJogos = { atualizado: string | null; parada?: boolean; ligas: { id: string; nome: string; total: number }[]; jogos: JogoResumo[]; exemplo?: boolean };

export type LinhaComparador = { casa: string; tipo: 'pa' | 'sem_pa' | 'pp'; tag: string; odds: Record<Resultado, number | null>; sure: number | null };
export type PernaSurebet = { resultado: Resultado; casa: string; casaNome?: string; odd: number; tipo: string; fracao: number; valor: number };
export type Surebet = { jogo: string; liga: string; inicio: string; casas: number; roi: number; pernas: PernaSurebet[] };
export type RespostaJogo = {
  atualizado: string | null; parada?: boolean; casasNomes: Record<string, string>; exemplo?: boolean;
  jogo: { id: string; nome: string; liga: string; inicio: string; casas: number; refSure: number | null; linhas: LinhaComparador[]; melhores: { r: Resultado; odd: number | null; casa: string }[]; sureBets: Surebet[] };
};
export type RespostaSurebets = { atualizado: string | null; parada?: boolean; surebets: Surebet[]; exemplo?: boolean };

export type RotaOdds = 'estado' | 'superodds' | 'surebets' | 'jogos' | 'jogo';
/** Por que as odds não vieram. A tela mostra um aviso diferente para cada um. */
export type FalhaOdds = 'nao_configurado' | 'sem_login' | 'fora_do_ar' | 'nao_encontrado';
