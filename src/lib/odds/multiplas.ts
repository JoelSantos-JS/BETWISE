// Duplas e triplas da aba Sugestões: odds baixas que batem bastante, juntas num bilhete só. Cálculo puro, sem rede.
//
// - Cada perna passou na régua das simples (7 de cada 10 em 20 jogos) e tem odd de 1,30 a 1,65.
// - Um jogo por perna: no mesmo jogo uma aposta puxa a outra, e multiplicar as chances daria errado.
// - Todas na mesma casa: bilhete múltiplo não junta casas diferentes.
// - A chance é a das pernas multiplicadas. Medido em docs/DUPLAS_E_TRIPLAS.md: multiplicar os "x de 20" promete demais.
import { AVISO_PRORROGACAO, FOLGA_JUSTA, VALOR_MINIMO, type Sugestao } from './sugestoes';

export const ODD_PERNA = { de: 1.3, ate: 1.65 } as const;
/** Perna mais de 5% abaixo da odd justa não entra nem como "odd baixa": na múltipla o desconto das pernas se acumula. */
const PIOR_ODD = 0.95;
/** Com 40 pernas são no máximo 9.880 triplas por casa. */
const MAXIMO_DE_PERNAS = 40;

export type Perna = { sugestao: Sugestao; /** A odd na casa do bilhete. */ odd: number; /** Só quando a casa do bilhete é a da melhor odd. */ link: string | null; semProrrogacaoDita: boolean };
export type Multipla = {
  id: string; casa: string; pernas: Perna[]; odd: number;
  /** De todas baterem. */ chance: number;
  /** O que a odd pede para empatar. */ pede: number;
  /** Lucro esperado por real. */ valor: number;
  vale: boolean;
};

type PernaNaCasa = Perna & { razao: number };

/** As casas em que a perna serve, com a odd de cada uma. */
function casasDaPerna(s: Sugestao): [string, PernaNaCasa][] {
  const e = s.entrada, justa = e.justa;
  if (!justa || s.avisos.some(a => a !== AVISO_PRORROGACAO)) return [];
  // Servidor antigo não manda a odd de cada casa: sobra a da melhor
  const casas: [string, number, boolean][] = e.porCasa ?? (e.emPausa ? [] : [[e.casaNome, e.odd, Boolean(e.semProrrogacaoDita)]]);
  return casas.filter(([casa, odd]) => odd >= ODD_PERNA.de && odd <= ODD_PERNA.ate && odd / justa.odd >= PIOR_ODD)
    .map(([casa, odd, semProrrogacaoDita]) => [casa, { sugestao: s, odd, link: casa === e.casaNome ? e.link : null, semProrrogacaoDita, razao: odd / justa.odd }]);
}

const valorDaPerna = (p: Perna) => p.sugestao.chance * p.odd;

function fechar(casa: string, pernas: PernaNaCasa[]): Multipla {
  const odd = pernas.reduce((a, p) => a * p.odd, 1), chance = pernas.reduce((a, p) => a * p.sugestao.chance, 1), valor = chance * odd - 1;
  return {
    id: [casa, ...pernas.map(p => `${p.sugestao.jogo.id}|${p.sugestao.entrada.id}`).sort()].join('||'), casa, odd, chance, pede: 1 / odd, valor,
    pernas: pernas.map(({ razao: _, ...p }) => p).sort((a, b) => a.sugestao.jogo.inicio.localeCompare(b.sugestao.jogo.inicio)),
    vale: valor >= VALOR_MINIMO && pernas.every(p => p.razao >= FOLGA_JUSTA),
  };
}

/**
 * As melhores múltiplas de n pernas. Um jogo entra numa só: se ele der errado, derruba um bilhete, não todos.
 * "Vale" na frente; depois a que mais paga para a chance.
 */
export function montarMultiplas(sugestoes: Sugestao[], n: 2 | 3, maximo = 4): Multipla[] {
  const porCasa = new Map<string, PernaNaCasa[]>();
  for (const s of sugestoes) for (const [casa, p] of casasDaPerna(s)) porCasa.set(casa, [...(porCasa.get(casa) ?? []), p]);
  const todas: Multipla[] = [];
  for (const [casa, lista] of porCasa) {
    // De cada jogo ficam a melhor perna e a melhor com odd boa: um jogo cheio de opções não tira os outros, e nenhum "Vale" some
    const vistos = new Set<string>();
    const pernas = lista.sort((a, b) => valorDaPerna(b) - valorDaPerna(a)).filter(p => {
      const jogo = p.sugestao.jogo.id, novas = [jogo, ...(p.razao >= FOLGA_JUSTA ? [`${jogo}|boa`] : [])].filter(k => !vistos.has(k));
      novas.forEach(k => vistos.add(k));
      return novas.length > 0;
    }).slice(0, MAXIMO_DE_PERNAS);
    const descer = (de: number, juntas: PernaNaCasa[]) => {
      if (juntas.length === n) { todas.push(fechar(casa, juntas)); return; }
      for (let i = de; i < pernas.length; i++) if (!juntas.some(p => p.sugestao.jogo.id === pernas[i].sugestao.jogo.id)) descer(i + 1, [...juntas, pernas[i]]);
    };
    descer(0, []);
  }
  todas.sort((a, b) => Number(b.vale) - Number(a.vale) || b.valor - a.valor || b.chance - a.chance);
  const usados = new Set<string>(), boas: Multipla[] = [];
  for (const m of todas) {
    const jogos = m.pernas.map(p => p.sugestao.jogo.id);
    if (jogos.some(j => usados.has(j))) continue;
    boas.push(m); jogos.forEach(j => usados.add(j));
    if (boas.length === maximo) break;
  }
  return boas;
}
