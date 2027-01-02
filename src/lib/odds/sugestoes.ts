// Aba Sugestões: entradas simples em odd comum que bateram bastante nos últimos jogos E que a odd ainda paga.
// O servidor de odds manda a melhor odd e a odd justa (odds-servidor/lib/sugestoes.js); os últimos jogos vêm da ESPN por /api/avaliar.
// Cálculo puro, sem rede. É estimativa, não promessa.
//
// PARA INCLUIR OUTRO ESPORTE: acrescente a linha em ESPORTES (como escrever a aposta para o avaliador) e em NOME_ESPORTE.
// O esporte que não estiver aqui não aparece, mesmo que o servidor mande.
import { evaluateBet, marketFamily, recentHits, type EvalData, type GameForm, type RecentHits } from '../bets/evaluate';
import { PROP_MARKETS, isPropMarket, type PropMarket } from '../props/model';
import { parsePropText } from '../props/parse';
import { nameTokens, parseMarket, type Market, type Period } from '../results/market';
import { sportKind } from '../results/settle';
import type { Bet } from '../types';
import type { Pedido } from './vale';

export type EsporteSugestao = 'futebol' | 'basquete';
export const NOME_ESPORTE: Record<EsporteSugestao, string> = { futebol: 'Futebol', basquete: 'NBA' };

export type EntradaOdd = {
  id: string; conta: string; alvo: string; periodo: string; lado: 'acima' | 'abaixo'; linha: number; odd: number; jogador?: string; sigla?: string;
  casa: string; casaNome: string; iguais: string[]; naCasa: string; link: string | null; noJogo?: boolean; lido: number | null; emPausa?: boolean;
  /** Resultado com pagamento antecipado. */ pa?: boolean;
  /** A odd sem a margem, pela mais exigente das outras casas que têm os dois lados. */ justa: { odd: number; fonte: string } | null;
  semProrrogacaoDita?: boolean;
};
export type JogoSugestao = { id: string; esporte: string; jogo: string; mandante: string; visitante: string; liga: string; inicio: string; casas: number; entradas: EntradaOdd[] };
type ApostaLida = Partial<Pick<Bet, 'type' | 'sport' | 'event' | 'betType' | 'prop' | 'propMarket' | 'status' | 'odds'>> & { date?: Date | string | null };
export type RespostaSugestoes = {
  agora: number; atualizado: string | null; parada?: boolean; exemplo?: boolean; jogos: JogoSugestao[];
  /** Só na área de exemplo: jogos e apostas inventados, no lugar da ESPN e do histórico. */
  inventado?: { dados: Record<string, EvalData>; apostas: ApostaLida[] };
};

// ---- A aposta escrita para o avaliador ----

// O avaliador só usa o evento para saber de quem é a aposta. Com nomes fixos, nome de time com número ou parecido não confunde.
const EVENTO = 'Mandante x Visitante';
const numero = (n: number) => String(Math.abs(n)).replace('.', ',');
const comSinal = (n: number) => `${n > 0 ? '+' : n < 0 ? '-' : ''}${numero(n)}`;
const PERIODO: Record<string, { period: Period; texto: string }> = { jogo: { period: 'ft', texto: '' }, '1t': { period: 'ht', texto: ' 1º tempo' }, '2t': { period: '2h', texto: ' 2º tempo' } };

type Traducao = { texto: string; mercado: Market };
type Regra = { /** Nome do esporte em /api/avaliar. */ pedido: Pedido['sport']; traduzir: (e: EntradaOdd) => Traducao | null; dados: (form: GameForm) => EvalData };

const lados = (e: EntradaOdd) => ({ dir: e.lado === 'acima' ? 'over' as const : 'under' as const, mais: e.lado === 'acima' ? 'Mais de' : 'Menos de' });
const timeDe = (alvo: string) => alvo === 'casa' ? { team: 'team1' as const, nome: ' Mandante' } : alvo === 'fora' ? { team: 'team2' as const, nome: ' Visitante' } : { team: null, nome: '' };
/** Saldo acima de 1,5 = mandante -1,5. Saldo abaixo de 1,5 = visitante +1,5. */
function handicap(e: EntradaOdd): Traducao {
  const casa = e.lado === 'acima', line = casa ? -e.linha : e.linha;
  return { texto: `Handicap ${casa ? 'Mandante' : 'Visitante'} ${comSinal(line)}`, mercado: { kind: 'ah', pick: casa ? 'team1' : 'team2', line, period: 'ft' } };
}
const vitoria = (casa: boolean): Traducao => ({ texto: `Vitória ${casa ? 'Mandante' : 'Visitante'}`, mercado: { kind: '1x2', pick: casa ? 'team1' : 'team2', period: 'ft' } });

const ESPORTES: Record<EsporteSugestao, Regra> = {
  futebol: {
    pedido: 'Futebol',
    dados: form => ({ kind: 'soccer', form }),
    traduzir: e => {
      const p = PERIODO[e.periodo], { dir, mais } = lados(e), { team, nome } = timeDe(e.alvo);
      if (!p) return null;
      if (e.conta === 'escanteios' && e.periodo === 'jogo') return { texto: `${mais} ${numero(e.linha)} escanteios${nome}`, mercado: { kind: 'stat', stat: 'corners', dir, line: e.linha, team, period: 'ft' } };
      if (e.conta !== 'gols') return null;
      if (e.alvo === 'ambas') return { texto: `Ambas marcam: ${e.lado === 'acima' ? 'sim' : 'não'}`, mercado: { kind: 'btts', yes: e.lado === 'acima', period: p.period } };
      if (e.alvo !== 'saldo') return { texto: `${mais} ${numero(e.linha)} gols${nome}${p.texto}`, mercado: { kind: 'total', dir, line: e.linha, team, period: p.period } };
      if (e.linha === (e.lado === 'acima' ? 0.5 : -0.5)) return vitoria(e.lado === 'acima');
      return handicap(e);
    },
  },
  basquete: {
    pedido: 'Basquete',
    dados: form => ({ kind: 'nbaGame', form }),
    traduzir: e => {
      const { dir, mais } = lados(e), { team, nome } = timeDe(e.alvo);
      if (e.conta !== 'pontos' || e.periodo !== 'jogo') return null;
      // Não há empate na NBA: meio ponto para qualquer lado é só vencer
      if (e.alvo === 'saldo') return Math.abs(e.linha) === 0.5 ? vitoria(e.lado === 'acima') : handicap(e);
      return { texto: `${mais} ${numero(e.linha)} pontos${nome}`, mercado: { kind: 'total', dir, line: e.linha, team, period: 'ft' } };
    },
  },
};
export const ehEsporte = (e: string): e is EsporteSugestao => Object.hasOwn(ESPORTES, e);

const igual = (a: object, b: object) => { const o = (x: object) => JSON.stringify(Object.entries(x).sort(([p], [q]) => p.localeCompare(q))); return o(a) === o(b); };
/** A aposta no formato do avaliador, só quando ele entende exatamente a mesma coisa. */
export function traduzir(esporte: string, e: EntradaOdd): Traducao | null {
  const t = ehEsporte(esporte) ? ESPORTES[esporte].traduzir(e) : null;
  const lido = t && parseMarket(t.texto, EVENTO);
  return t && lido && !lido.lay && igual(lido.market, t.mercado) ? t : null;
}

const CONTA: Record<string, string> = { gols: 'gols', escanteios: 'escanteios', pontos: 'pontos' };
/** O que marcar na casa. */
export function textoDaEntrada(j: Pick<JogoSugestao, 'esporte' | 'mandante' | 'visitante'>, e: EntradaOdd): string {
  const { mais } = lados(e), linha = `${mais.toLowerCase()} ${numero(e.linha)}`;
  if (e.alvo === 'jogador') return `${e.jogador}: ${linha} ${isPropMarket(e.conta) ? PROP_MARKETS[e.conta].many : e.conta}`;
  if (e.alvo === 'ambas') return `Ambas marcam: ${e.lado === 'acima' ? 'sim' : 'não'}`;
  if (e.alvo === 'saldo') {
    const time = e.lado === 'acima' ? j.mandante : j.visitante, line = e.lado === 'acima' ? -e.linha : e.linha;
    if (line === -0.5 || (j.esporte === 'basquete' && line === 0.5)) return `${time} vence`;
    return line === 0.5 ? `${time} ou empate` : `${time} ${comSinal(line)}`;
  }
  const o = `${linha} ${CONTA[e.conta] ?? e.conta}${PERIODO[e.periodo]?.texto ? ` no${PERIODO[e.periodo].texto}` : ''}`;
  return e.alvo === 'casa' || e.alvo === 'fora' ? `${e.alvo === 'casa' ? j.mandante : j.visitante}: ${o}` : o[0].toUpperCase() + o.slice(1);
}

// ---- Os pedidos à ESPN ----

/** Um pedido por jogo serve para todos os mercados de time dele. */
export function pedidoDoJogo(j: JogoSugestao): Pedido | null {
  if (!ehEsporte(j.esporte)) return null;
  const kickoff = new Date(Date.parse(j.inicio) - 3 * 3600e3).toISOString().slice(0, 16); // Brasília
  return { event: `${j.mandante} x ${j.visitante}`, betType: '', sport: ESPORTES[j.esporte].pedido, kickoff, day: kickoff.slice(0, 10) };
}
export const JOGADORES_POR_JOGO = 3;
/** Um pedido por jogador serve para todas as linhas dele. Vão os que têm mais linhas abertas: a ordem não muda com a odd, e o pedido não se repete. */
export function pedidosDeJogador(j: JogoSugestao): { jogador: string; pedido: Pedido }[] {
  const base = pedidoDoJogo(j), linhas = new Map<string, { n: number; sigla: string }>();
  if (!base) return [];
  for (const e of j.entradas) if (e.jogador) linhas.set(e.jogador, { n: (linhas.get(e.jogador)?.n ?? 0) + 1, sigla: e.sigla ?? '' });
  return [...linhas].sort(([a, x], [b, y]) => y.n - x.n || a.localeCompare(b)).slice(0, JOGADORES_POR_JOGO)
    .map(([jogador, { sigla }]) => ({ jogador, pedido: { ...base, betType: `${jogador} (${sigla}) mais 0,5 Pontos` } }));
}

export const formaDe = (d: EvalData | null | undefined): GameForm | null =>
  !d ? null : d.kind === 'soccer' || d.kind === 'nbaGame' ? d.form : d.compare?.form ?? null;

// ---- A conta ----

/** Lucro esperado mínimo para virar sugestão. */
export const VALOR_MINIMO = 0.03;
/** Bateu em 7 de cada 10... */
const TAXA = 0.7;
/** ...sem nenhum dos times abaixo da metade. */
const TAXA_PIOR = 0.5;
/** Jogos conferidos de cada time (ou do jogador) para o "7 de 10" valer. */
const JOGOS_MINIMOS = 8;
/** Com 20 jogos conferidos, a estatística e o mercado pesam igual. Com 10 jogos de um jogador, o mercado pesa o dobro. */
const PESO_MERCADO = 20;
/** Margem média da casa, quando nenhuma tem os dois lados para calcular. */
const MARGEM = 1.06;
/** Odd muito acima da justa quase sempre é notícia que eu não vi ou linha trocada. */
const ALTA_DEMAIS = 1.12;

export type Conferida = {
  entrada: EntradaOdd; familia: Familia; jogos: RecentHits[]; bateu: [number, number];
  /** Só pelos jogos. */ chanceJogos: number;
  /** Pelos jogos e pela odd justa juntas: é a que decide. */ chance: number;
  /** O que a odd pede para empatar. */ pede: number;
  /** Lucro esperado por real. */ valor: number;
  vale: boolean; avisos: string[];
};

/** Os últimos jogos batem com a aposta? 7 de 10 (somando os dois times) ou 5 de 5. */
export function bateBem(jogos: RecentHits[]): boolean {
  if (!jogos.length) return false;
  const soma = (k: 'last5' | 'last10') => jogos.reduce(([a, b], j) => [a + j[k][0], b + j[k][1]], [0, 0]);
  const taxa = ([a, b]: number[]) => (b ? a / b : 0);
  const cinco = jogos.every(j => j.last5[1] === 5 && j.last5[0] === 5) && taxa(soma('last10')) >= 0.6;
  return cinco || (jogos.every(j => j.last10[1] >= JOGOS_MINIMOS && taxa(j.last10) >= TAXA_PIOR) && taxa(soma('last10')) >= TAXA);
}

const mesmoJogador = (casa: string, espn: string) => { const a = nameTokens(casa), b = new Set(nameTokens(espn)); return a.length >= 2 && a.every(x => b.has(x)); };

/** Confere uma entrada com os dados da ESPN. null quando não dá para conferir ou quando não bateu o bastante. */
export function conferir(j: JogoSugestao, e: EntradaOdd, dados: EvalData | null | undefined): Conferida | null {
  if (!dados || !ehEsporte(j.esporte)) return null;
  const avisos: string[] = [];
  let hits: RecentHits[], chanceJogos: number | null, familia: Familia;
  if (e.alvo === 'jogador') {
    if (dados.kind !== 'nba' || !isPropMarket(e.conta) || !mesmoJogador(e.jogador ?? '', dados.form.prop.athleteName)) return null;
    const d: EvalData = { ...dados, form: { ...dados.form, prop: { ...dados.form.prop, market: e.conta, dir: e.lado === 'acima' ? 'over' : 'under', line: e.linha } } };
    const a = evaluateBet({ event: EVENTO, betType: '', odds: e.odd }, d);
    if (a.verdict === 'fora') return null;
    if (a.thin.some(t => /status:/.test(t))) avisos.push('Jogador em dúvida: confira se ele joga.');
    hits = recentHits({ event: EVENTO, betType: '' }, d); chanceJogos = a.chance; familia = familiaDoJogador(e.conta);
  } else {
    const t = traduzir(j.esporte, e), form = formaDe(dados);
    if (!t || !form) return null;
    const d = ESPORTES[j.esporte].dados(form), aposta = { event: EVENTO, betType: t.texto };
    hits = recentHits(aposta, d); familia = familiaDoMercado(j.esporte, t.mercado);
    if (e.alvo !== 'casa' && e.alvo !== 'fora' && hits.length < 2) return null; // faltou um dos times
    chanceJogos = evaluateBet(aposta, d).chance;
  }
  if (chanceJogos === null || !bateBem(hits)) return null;
  const bateu = hits.reduce<[number, number]>(([a, b], h) => [a + h.last10[0], b + h.last10[1]], [0, 0]);
  const mercado = 1 / (e.justa?.odd ?? e.odd * MARGEM), peso = bateu[1] / (bateu[1] + PESO_MERCADO);
  const chance = peso * chanceJogos + (1 - peso) * mercado, valor = chance * e.odd - 1;
  if (e.justa && e.odd / e.justa.odd > ALTA_DEMAIS) avisos.push('Odd alta demais perto das outras: confira a linha e as notícias.');
  if (e.semProrrogacaoDita) avisos.push('Confira se a prorrogação conta nesta casa.');
  return { entrada: e, familia, jogos: hits, bateu, chanceJogos, chance, pede: 1 / e.odd, valor, vale: valor >= VALOR_MINIMO, avisos };
}

// ---- O histórico do mês passado ----

export type Familia = { chave: string; nome: string };
const familiaDoJogador = (m: PropMarket): Familia => ({ chave: `basquete:jogador:${m}`, nome: `${PROP_MARKETS[m].label.toLowerCase()} de jogador` });
function familiaDoMercado(esporte: EsporteSugestao, m: Market): Familia {
  // Handicap e vitória da NBA ficam separados, como no futebol
  const f = marketFamily(m), nba = esporte === 'basquete' ? { total: 'total de pontos', teamTotal: 'pontos de um time' }[f.key] : null;
  return { chave: `${esporte}:${f.key}`, nome: `${nba ?? f.label}${esporte === 'basquete' ? ' na NBA' : ''}` };
}

/** Abaixo disto o resultado aparece, mas não muda a ordem: um mês com poucas apostas é sorte. */
export const APOSTAS_PARA_PESAR = 10;
const PESO_MAXIMO = 0.03;
export type NoMes = Familia & { greens: number; apostas: number; /** Lucro médio por aposta, como se todas tivessem o mesmo valor. */ retorno: number };
export type Historico = { mes: string; total: number; tipos: Map<string, NoMes> };

const diaEmBrasilia = (d: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(d);

function familiaDaAposta(b: ApostaLida): Familia | null {
  const kind = sportKind(b.sport);
  if (kind === 'basketball') {
    const m = b.prop?.market ?? b.propMarket ?? parsePropText(b.betType)?.market;
    if (m && isPropMarket(m)) return familiaDoJogador(m);
  } else if (kind !== 'football') return null;
  const lido = b.betType && b.event ? parseMarket(b.betType, b.event) : null;
  return lido && !lido.lay ? familiaDoMercado(kind === 'basketball' ? 'basquete' : 'futebol', lido.market) : null;
}

/** As apostas simples resolvidas do mês passado (futebol e NBA), juntas por tipo de mercado. */
export function historicoDoMes(apostas: ApostaLida[], agora = new Date()): Historico {
  const [ano, mes] = diaEmBrasilia(agora).split('-').map(Number), antes = new Date(Date.UTC(ano, mes - 2, 1));
  const alvo = antes.toISOString().slice(0, 7), tipos = new Map<string, NoMes>();
  let total = 0;
  for (const b of apostas) {
    const d = b.date instanceof Date ? b.date : new Date(b.date ?? NaN), odds = Number(b.odds);
    if (b.type !== 'single' || (b.status !== 'won' && b.status !== 'lost') || !(odds > 1) || Number.isNaN(d.getTime()) || diaEmBrasilia(d).slice(0, 7) !== alvo) continue;
    const f = familiaDaAposta(b);
    if (!f) continue;
    const t = tipos.get(f.chave) ?? { ...f, greens: 0, apostas: 0, retorno: 0 }, ganhou = b.status === 'won';
    t.retorno = (t.retorno * t.apostas + (ganhou ? odds - 1 : -1)) / (t.apostas + 1);
    t.apostas++; total++;
    if (ganhou) t.greens++;
    tipos.set(f.chave, t);
  }
  return { mes: new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' }).format(antes), total, tipos };
}

/** Quanto o seu mês empurra a sugestão para cima ou para baixo na lista. Nunca cria nem esconde uma sugestão. */
export function pesoDoHistorico(t: NoMes | undefined): number {
  if (!t || t.apostas < APOSTAS_PARA_PESAR) return 0;
  return Math.max(-PESO_MAXIMO, Math.min(PESO_MAXIMO, (t.retorno * t.apostas) / (t.apostas + 30)));
}

// ---- A lista ----

export type Sugestao = Conferida & { jogo: JogoSugestao; historico: NoMes | null };
const POR_JOGO = 3;

/**
 * boas: bateram bastante e a odd paga. caras: bateram bastante, mas a odd é baixa para a chance.
 * Linhas vizinhas da mesma aposta são quase a mesma aposta: fica só a melhor, e no máximo 3 por jogo.
 */
export function montarLista(jogos: JogoSugestao[], dadosDe: (j: JogoSugestao, jogador?: string) => EvalData | null | undefined, historico: Historico | null): { boas: Sugestao[]; caras: Sugestao[] } {
  const ordem = (s: Sugestao) => s.valor + pesoDoHistorico(s.historico ?? undefined);
  const todas = jogos.flatMap(jogo => {
    const melhor = new Map<string, Sugestao>();
    for (const e of jogo.entradas) {
      const c = conferir(jogo, e, dadosDe(jogo, e.jogador));
      if (!c) continue;
      const s: Sugestao = { ...c, jogo, historico: historico?.tipos.get(c.familia.chave) ?? null };
      const k = [e.conta, e.alvo, e.periodo, e.jogador ?? '', e.lado].join('|'), ja = melhor.get(k);
      if (!ja || s.valor > ja.valor) melhor.set(k, s);
    }
    const lista = [...melhor.values()].sort((a, b) => ordem(b) - ordem(a));
    return [...lista.filter(s => s.vale).slice(0, POR_JOGO), ...lista.filter(s => !s.vale).slice(0, POR_JOGO)];
  });
  const suspeita = (s: Sugestao) => Number(s.avisos.some(a => a.startsWith('Odd alta')));
  todas.sort((a, b) => suspeita(a) - suspeita(b) || ordem(b) - ordem(a));
  return { boas: todas.filter(s => s.vale), caras: todas.filter(s => !s.vale) };
}
