// Formato da API do servidor de odds (odds-servidor/lib/api.js). Fica separado dos tipos do BetWise de propósito.
export type CasaEstado = {
  id: string; nome: string; site: string; ativa: boolean; motivo: string | null; jogos: number; erro: string | null;
  /** Leitura das odds normais. Tempo em ms desde a última resposta boa; pausaAte = a casa recusou e o servidor espera até lá. */
  leitura?: { idade: number | null; lidos: number | null; emComum: number | null; comPA: number | null; aviso: string | null; pausaAte: number | null;
    /** Jogos da leitura anterior que ainda valem (menos de 6 min), porque a casa não mandou agora; maisVelha = idade da odd mais antiga. */
    guardados?: number; maisVelha?: number | null } | null;
  superodds: { idade: number | null; erro: string | null; pronta: boolean } | null;
};
export type Estado = { agora: number; atualizado: string | null; coletaParada?: boolean; casas: CasaEstado[]; exemplo?: boolean };

export type Perna = { escolha: string; mercado: string };
export type LadoContrario = { escolha: string; odd: number; casa: string; casaNome: string; parte: number; link?: string | null; lido?: number | null; emPausa?: boolean };
export type SuperOdd = {
  id: string; chave: string; ids: string[]; casa?: string; casas: string[]; casaNome: string; jogo: string; liga: string; esporteId: number;
  inicio: number; selo: string; golden: boolean; novosJogadores: boolean; limite: number | null; pernas: Perna[];
  base: number; odd: number; aumento: number; novaEm: number | null; subiuDe?: number; link: string;
  apostas?: number; esgotada?: boolean;
  /** O jogo em cada casa da oferta: endereço, apostas feitas e se esgotou nela. */
  porCasa?: Record<string, { link?: string | null; apostas?: number; esgotada?: boolean }>;
  surebet?: { lucro: number; parte: number; lados: LadoContrario[] };
  /** A odd sem a margem da casa, pela mesma linha com os dois lados abertos; valor = quanto (%) a oferta paga acima dela. */
  justo?: { odd: number; valor: number; fonte: string; fontes: number; lido: number } | null;
};
export type RespostaSuperOdds = {
  agora: number; itens: SuperOdd[]; exemplo?: boolean;
  /** Para medir o atraso do aviso: hora do envio pelo servidor, tempo guardada na ponte e duração do pedido (ms). */
  enviado?: number; guardada?: number; trajeto?: number;
  casas: { id: string; nome: string; erro: string | null; pronta: boolean; atrasados: number; idade: number | null }[];
};

export type Resultado = '1' | 'X' | '2';
export type MelhorOdd = { odd: number; casa: string; casaNome: string } | null;
export type JogoResumo = { id: string; nome: string; ligaId: string; liga: string; inicio: string; casas: number; melhores: Record<Resultado, MelhorOdd>; sure: number | null };
export type RespostaJogos = { atualizado: string | null; parada?: boolean; ligas: { id: string; nome: string; total: number }[]; jogos: JogoResumo[]; exemplo?: boolean };

export type LinhaComparador = { casa: string; tipo: 'pa' | 'sem_pa' | 'pp'; tag: string; odds: Record<Resultado, number | null>; sure: number | null; lido?: number | null; link?: string | null; noJogo?: boolean; invertido?: boolean; emPausa?: boolean };
export type PernaSurebet = {
  resultado: Resultado; casa: string; casaNome?: string; odd: number; tipo: string; fracao: number; valor: number;
  /** Hora (ms) em que a casa mandou esta odd. */
  lido?: number | null;
  /** Até onde a odd pode cair, com as outras paradas, sem dar prejuízo. */
  minima?: number | null;
  iguais?: string[]; acima?: number | null; link?: string | null; noJogo?: boolean;
  /** Na casa, os times aparecem na ordem contrária. */
  invertido?: boolean;
  /** A casa pediu calma: esta é a última odd que ela mandou, e some com 6 minutos. */
  emPausa?: boolean;
  /** Nos outros mercados: o que marcar ("Mais de 220,5") e como a casa escreve. */
  escolha?: string; naCasa?: string; pa?: boolean;
};
export type Esporte = 'futebol' | 'basquete';
/** O que acontece em cada faixa de resultado. retornos: quanto cada perna devolve por real (odd, 1 = devolve, 0 = perde). */
export type Cenario = { quando: string; lucro: number; retornos: number[] };
export type Surebet = {
  id?: string; jogo: string; liga: string; inicio: string; casas: number; roi: number; suspeita?: boolean; desde?: number | null; pernas: PernaSurebet[];
  /** Só no duplo green: lucro (%) quando duas pernas pagam. */
  duplo?: number;
  /** Só nos outros mercados. No intervalo, roi é o pior caso (fora do meio) e melhor é o lucro no meio. */
  jogoId?: string; esporte?: Esporte; mercado?: string; filtro?: string; tipo?: 'surebet' | 'intervalo';
  melhor?: number; empata?: number | null; conferir?: string | null; devolve?: boolean; cenarios?: Cenario[] | null;
};
export type MercadosLidos = { casa: string; nome: string; esporte: Esporte; jogos: number; tipos: string[] };
export type RespostaJogo = {
  agora?: number;
  atualizado: string | null; parada?: boolean; casasNomes: Record<string, string>; exemplo?: boolean;
  jogo: { id: string; nome: string; liga: string; inicio: string; casas: number; refSure: number | null; linhas: LinhaComparador[]; melhores: { r: Resultado; odd: number | null; casa: string }[]; sureBets: Surebet[]; duplos?: Surebet[] };
};
export type RespostaSurebets = {
  agora?: number; atualizado: string | null; parada?: boolean; surebets: Surebet[]; duplos?: Surebet[]; exemplo?: boolean;
  /** O servidor antigo não manda. */
  mercados?: { surebets: Surebet[]; intervalos: Surebet[]; conferir: Surebet[]; lidos: MercadosLidos[] };
  casas?: { id: string; nome: string; jogos: number }[];
};

export type RotaOdds = 'estado' | 'superodds' | 'surebets' | 'sugestoes' | 'jogos' | 'jogo';
/** Por que as odds não vieram. A tela mostra um aviso diferente para cada um. */
export type FalhaOdds = 'nao_configurado' | 'sem_login' | 'fora_do_ar' | 'nao_encontrado';
