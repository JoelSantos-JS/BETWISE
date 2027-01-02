// A Super Odd vale? Junta a odd justa do mercado (quando o servidor achou os dois lados) com os jogos recentes da ESPN.
// Cálculo puro: a busca fica em /api/avaliar.
import { evaluateBet, FORM_GAMES, playedGames, recentHits, type EvalData, type RecentHits } from '../bets/evaluate';
import { parseMarket } from '../results/market';
import type { SuperOdd } from './tipos';

export type Pedido = { event: string; betType: string; sport: 'Futebol' | 'Basquete'; kickoff: string; day: string; /** Quantos jogos de cada time (sem isto, 10). */ jogos?: 20 };
export type Vale = 'vale' | 'limite' | 'nao';
export type Resposta = { jogos: RecentHits[]; chance: number | null; pede: number | null; vale: Vale | null };

export const NOME_VALE: Record<Vale, string> = { vale: 'Vale', limite: 'No limite', nao: 'Não vale' };

/** Até 2% para cada lado a diferença cabe no erro da conta. */
export const valePelaJusta = (valor: number): Vale => (valor >= 2 ? 'vale' : valor > -2 ? 'limite' : 'nao');

/** O texto da oferta no formato que o avaliador entende. Mercado que ele não sabe conferir vai vazio, só para trazer os escudos. null = esporte sem dados. */
export function pedidoDaOferta(item: Pick<SuperOdd, 'jogo' | 'esporteId' | 'inicio' | 'pernas'>): Pedido | null {
  const times = item.jogo.split(' x ');
  if (times.length !== 2 || !item.pernas.length || ![66, 67].includes(item.esporteId)) return null;
  // Umas casas escrevem 0,5 e outras 0.5: igualando, é um pedido só
  const escolha = item.pernas[0].escolha.trim().replace(/(\d)\.(\d)/g, '$1,$2'), mercado = item.pernas[0].mercado.replace(/\s*\(incluindo prorrogação[^)]*\)/i, '').trim();
  const numero = /^(mais|menos)( de)? \d+([.,]\d+)?$/i.test(escolha);
  const time = (t: string) => (t === '1' ? times[0] : t === '2' ? times[1] : times.includes(t) ? t : null);
  let betType = '';

  if (item.pernas.length > 1) { /* combinada: só os escudos */ }
  else if (item.esporteId === 66) {
    const jogador = mercado.match(/^Jogador marcar ou dar assistência (.+)$/i);
    const marcador = mercado.match(/^Marcador - (.+)$/i);
    const doTime = mercado.match(/^(.+) - Total de gols$/i);
    if (jogador && numero) betType = `${jogador[1]} ${escolha} gol ou assistência`;
    else if (marcador && /^qualq/i.test(escolha)) betType = `${marcador[1]} para marcar`;
    else if (numero && /^(total de escanteios|total de gols|1º tempo - total de gols)$/i.test(mercado)) betType = `${escolha} · ${mercado}`;
    else if (numero && doTime && time(doTime[1])) betType = `${escolha} · ${time(doTime[1])} - Total de Gols`;
  } else if (item.esporteId === 67) {
    const doTime = mercado.match(/^(.+?) Pontos Totais$/i);
    if (numero && doTime && time(doTime[1])) betType = `${escolha} · ${time(doTime[1])} Pontos Totais`;
    else if (numero && /^(total de pontos|pontos totais)$/i.test(mercado)) betType = `${escolha} · Total de pontos`;
    else if (/^.+ \([A-Z]{2,4}\) (mais|menos)( de)? \d/i.test(escolha) && !/quarto|tempo|metade|\bq[1-4]\b/i.test(mercado)) betType = `${escolha} ${mercado}`;
  }
  // Horário de Brasília, como o avaliador espera
  const kickoff = new Date(item.inicio - 3 * 3600e3).toISOString().slice(0, 16);
  return { event: item.jogo, betType, sport: item.esporteId === 67 ? 'Basquete' : 'Futebol', kickoff, day: kickoff.slice(0, 10) };
}

/** Quem aparece no cartão: o jogador (com o escudo do time dele), o time da aposta ou os dois times. */
export type Rosto = { nome: string; imagem: string | null; foto: boolean; escudo?: string | null };

export function rostos(jogo: string, pedido: Pedido | null, dados: EvalData | null | undefined): Rosto[] {
  const form = !dados ? null : dados.kind === 'soccer' || dados.kind === 'nbaGame' ? dados.form : dados.compare?.form ?? null;
  const times: Rosto[] = jogo.split(' x ').slice(0, 2).map((nome, i) => ({ nome, imagem: (i ? form?.team2.logo : form?.team1.logo) ?? null, foto: false }));
  if (dados?.kind === 'nba') {
    const { prop } = dados.form, casa = form?.team1Home;
    const escudo = typeof casa === 'boolean' && times.length === 2 ? times[prop.home === casa ? 0 : 1].imagem : null;
    return [{ nome: prop.athleteName, imagem: prop.headshot ?? null, foto: true, escudo }];
  }
  const m = pedido?.betType ? parseMarket(pedido.betType, pedido.event)?.market : null;
  if (m?.kind === 'player' && dados?.kind === 'soccer') {
    const { side, played, both } = playedGames(m, dados.form.team1.games.slice(0, FORM_GAMES), dados.form.team2.games.slice(0, FORM_GAMES));
    if (both || !played.length) return times;
    const escudo = times[side === 'team1' ? 0 : 1]?.imagem ?? null, foto = played.find((p) => p.photo)?.photo ?? null;
    // Nem todo jogador de futebol tem foto na ESPN: aí vai o escudo do time dele
    return [{ nome: played[0].name, imagem: foto ?? escudo, foto: Boolean(foto), escudo: foto ? escudo : null }];
  }
  if ((m?.kind === 'total' || m?.kind === 'stat') && m.team && times.length === 2) return [times[m.team === 'team1' ? 0 : 1]];
  return times;
}

export function responder(pedido: Pedido, odd: number, dados: EvalData): Resposta {
  const e = evaluateBet({ event: pedido.event, betType: pedido.betType, odds: odd }, dados);
  const jogos = recentHits(pedido, dados);
  // Com menos de 5 jogos conferidos a estimativa não sustenta um "vale"
  const bastante = jogos.length > 0 && jogos.every((j) => j.last10[1] >= 5);
  const vale = !bastante ? null : e.verdict === 'valor' ? 'vale' : e.verdict === 'equilibrado' ? 'limite' : e.verdict === 'cara' || e.verdict === 'fora' ? 'nao' : null;
  // Linha inteira pode devolver a aposta: a chance mostrada é só entre ganhar e perder, a mesma régua do "a odd pede"
  const perde = e.chance !== null && e.ev !== null ? e.chance * (odd - 1) - e.ev : null;
  const chance = e.chance !== null && perde !== null && e.chance + perde > 0 ? e.chance / (e.chance + perde) : e.chance;
  return { jogos, chance: bastante ? chance : null, pede: bastante ? e.implied : null, vale };
}
