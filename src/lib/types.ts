import type { RecordedLay } from './recorded-lay';
import type { AutoCheck } from './results/auto-check';
import type { PlayerProp } from './props/model';

export interface SubBet {
    id: string;
    bookmaker: string; // Nome exibido no histórico
    bookmakerId?: string | null;
    betType: string;
    odds: number;
    stake: number;
    isFreebet?: boolean;
    lay?: RecordedLay | null;
    hasPa?: boolean;
    cashbackValue?: number | null;
    cashbackMode?: 'percent' | 'fixed' | null;
    accountName?: string | null;
    accountCpf?: string | null;
    ticketId?: string | null; // ID do bilhete na casa, como aparece no comprovante.
}

export interface Bookmaker {
    id: string;
    name: string;
    initialBankroll: number;
    url?: string | null;
    directoryActive?: boolean;
    currentBalance?: number | null;
    bankrollResetAt?: Date | string | null;
}

export interface Account {
    id: string;
    name: string;
    cpf: string;
}

export type OutcomeScenario = 'standard' | 'double_green' | 'pa_hedge';

export interface FreeSpin {
  id: string;
  bookmaker: string;
  bookmakerId?: string | null;
  bankrollTracked?: boolean;
  spinsCount: number;
  wonAmount: number;
  date: Date;
}

export interface Bet {
  id: string;
  type: 'single' | 'surebet' | 'pa_surebet';
  sport: string;
  event: string;
  date: Date;
  status: 'pending' | 'won' | 'lost' | 'cashed_out' | 'void';
  accountName?: string | null;
  accountCpf?: string | null;
  notes?: string;
  tipKickoff?: string | null; // Horário do jogo em Brasília, sem segundos (YYYY-MM-DDTHH:mm).
  autoCheck?: AutoCheck | null; // Conferência automática do resultado.
  prop?: (PlayerProp & { trackerId?: string | null }) | null; // Prop de jogador: conferida pelo box score da ESPN.
  pushPending?: boolean | null; // Conferida sozinha e ainda não avisada no celular.
  propMarket?: PlayerProp['market'] | null; // Mercado do prop escolhido no painel quando o texto não diz.
  propLink?: { reason: string; note: string; terms: string; at: string } | null; // Prop de jogador que não deu para ligar na ESPN.
  operationCoverage?: string | null; // Confirmação associada aos termos registrados.
  earnedFreebetValue?: number | null; // Valor da freebet ganha com esta aposta
  realizedProfit?: number | null; // Lucro final real inserido manualmente
  outcomeScenario?: OutcomeScenario | null; // Cenário de resolução da aposta

  bankrollTracked?: boolean;
  houseReturns?: number[] | null; // Créditos em dinheiro por perna, na ordem de subBets.
  bookmakerId?: string | null;

  // For 'single' bets
  bookmaker?: string | null; // Associated bookmaker
  betType?: string | null;
  stake?: number | null; // Sempre em reais.
  currency?: 'USD' | 'EUR' | null; // Moeda em que a aposta foi feita, quando não foi em reais.
  stakeOriginal?: number | null; // Valor na moeda original.
  fxRate?: number | null; // Reais por 1 unidade da moeda, usada na conversão.
  odds?: number | null;
  isBoostedBet?: boolean | null;
  cashbackValue?: number | null;
  cashbackMode?: 'percent' | 'fixed' | null;
  ticketId?: string | null; // ID do bilhete na casa, como aparece no comprovante.
  ticketKeys?: string[] | null; // "casa:ID" de cada bilhete, para não registrar a mesma aposta duas vezes.
  
  // For 'surebet' or 'pa_surebet'
  subBets?: SubBet[] | null;
  totalStake?: number | null;
  guaranteedProfit?: number | null;
  profitPercentage?: number | null;
}
