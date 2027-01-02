'use strict';
// Entradas simples para a aba Sugestões: a melhor odd de cada aposta e a odd justa dela, jogo por jogo.
// Aqui não entra estatística: quantas vezes bateu e a chance são contadas no BetWise (src/lib/odds/sugestoes.ts).
// Tudo sai do que o servidor já leu. Nenhum pedido às casas.
//
// PARA INCLUIR OUTRO ESPORTE: ensine os nomes dele em mercados.js, acrescente a linha em ESPORTES
// e a regra de conferência em src/lib/odds/sugestoes.ts. O resto (melhor odd, odd justa, tela) já serve.
const { semMargem } = require('./justo');

// Só o que dá para conferir nos jogos passados sem dúvida. Faltas, cartões e chutes cada casa conta de um jeito: ficam de fora.
const ESPORTES = {
  futebol: m => (m.conta === 'gols' && (m.alvo === 'jogo' ? ['jogo', '1t', '2t'].includes(m.periodo) : m.periodo === 'jogo' && ['casa', 'fora', 'ambas', 'saldo'].includes(m.alvo)))
    || (m.conta === 'escanteios' && m.periodo === 'jogo' && ['jogo', 'casa', 'fora'].includes(m.alvo)),
  // O resultado passado da NBA conta a prorrogação: aposta que vale só o tempo normal é outra coisa
  basquete: m => m.conta === 'pontos' && m.periodo === 'jogo' && m.prorrogacao !== 'sem' && ['jogo', 'casa', 'fora', 'saldo'].includes(m.alvo)
};

const ODD_MINIMA = 1.3, ODD_MAXIMA = 3.5;
// Perna de dupla ou tripla: a múltipla é feita numa casa só, então a odd de cada casa importa (src/lib/odds/multiplas.ts)
const PERNA = { de: 1.3, ate: 1.65, piorOdd: 0.95 };
const HORAS = 36;
const MAXIMO_POR_JOGO = 60;
const meia = l => Math.abs(l % 1) === 0.5;
const oposto = l => (l === 'acima' ? 'abaixo' : 'acima');

/** O 1/X/2 das odds comuns: mandante vence = acima de 0,5 no saldo; visitante vence = abaixo de -0,5. */
function doResultado(e) {
  const o = e.odds || {}, melhor = r => { const x = o[r] || {}; return Math.max(x.pa || 0, x.sem_pa || 0); };
  const [um, x, dois] = ['1', 'X', '2'].map(melhor);
  return [['acima', 0.5, um, [x, dois], '1'], ['abaixo', -0.5, dois, [um, x], '2']].filter(([, , odd]) => odd > 1).map(([lado, linha, odd, lados, r]) => ({
    conta: 'gols', alvo: 'saldo', periodo: 'jogo', lado, linha, odd, lados: lados.every(v => v > 1) ? lados : null,
    naCasa: 'Resultado final', pa: (o[r].pa || 0) >= (o[r].sem_pa || 0), lido: e.lido || null, resultado: true
  }));
}

function escolhasDoEvento(e, esporte, jogadores) {
  const serve = ESPORTES[esporte], out = esporte === 'futebol' ? doResultado(e) : [];
  for (const m of e.mercados || []) {
    // Resultado do futebol já entrou pelas odds comuns, com os três lados para a odd justa
    if (!serve(m) || (esporte === 'futebol' && m.forma === 'vencedor')) continue;
    for (const x of m.escolhas) {
      if (!meia(x.linha)) continue; // linha que devolve a aposta muda a conta: por enquanto só meia linha
      const outro = m.escolhas.find(y => y.linha === x.linha && y.lado !== x.lado);
      out.push({ conta: m.conta, alvo: m.alvo, periodo: m.periodo, lado: x.lado, linha: x.linha, odd: x.odd, lados: outro ? [outro.odd] : null, naCasa: `${x.nome || m.nome} · ${x.rotulo}`, lido: m.lido || e.lido || null, semProrrogacaoDita: esporte === 'basquete' && m.prorrogacao !== 'com' });
    }
  }
  const j = esporte === 'basquete' && jogadores ? jogadores(e.id) : null;
  for (const x of j ? j.linhas : []) {
    const outro = j.linhas.find(y => y.jogador === x.jogador && y.conta === x.conta && y.linha === x.linha && y.lado === oposto(x.lado));
    out.push({ conta: x.conta, alvo: 'jogador', periodo: 'jogo', jogador: x.jogador, sigla: x.sigla, lado: x.lado, linha: x.linha, odd: x.odd, lados: outro ? [outro.odd] : null, naCasa: `${x.nome} · ${x.rotulo}`, lido: j.lido });
  }
  return out.map(x => ({ ...x, casa: e.casa, eventoId: e.id }));
}

const plano = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const chaveDe = x => [x.conta, x.alvo, x.periodo, x.jogador ? plano(x.jogador) : '', x.lado, x.linha].join('|');

/**
 * grupos: [{ esporte, eventos }], um por jogo, como em pares.js. jogadores(idDoEvento) -> { lido, linhas } ou null.
 * Devolve um item por jogo, o que começa antes na frente, com a melhor odd de cada aposta.
 */
function montarSugestoes(grupos, { agora = Date.now(), jogadores = null, ligaDe = e => e.liga || '' } = {}) {
  const jogos = [];
  for (const g of grupos) {
    const e0 = g.eventos[0], falta = e0 && Date.parse(e0.inicio) - agora;
    if (!ESPORTES[g.esporte] || !(falta > 0 && falta <= HORAS * 3600e3)) continue;
    const por = new Map();
    for (const e of g.eventos) for (const x of escolhasDoEvento(e, g.esporte, jogadores)) por.set(chaveDe(x), [...(por.get(chaveDe(x)) || []), x]);
    const entradas = [];
    for (const [chave, lista] of por) {
      const melhor = lista.reduce((a, b) => (b.odd > a.odd || (b.odd === a.odd && b.pa && !a.pa) ? b : a));
      if (melhor.odd < ODD_MINIMA || melhor.odd > ODD_MAXIMA) continue;
      // A referência são as OUTRAS casas que têm os dois lados: contra ela mesma, nenhuma odd teria valor.
      // Entre elas vale a odd justa mais exigente. Sem outra, fica a da própria casa.
      const todas = lista.map(x => ({ odd: x.lados && semMargem(x.odd, x.lados), casa: x.casa, propria: x.odd === melhor.odd })).filter(x => x.odd);
      const outras = todas.filter(x => !x.propria), justas = outras.length ? outras : todas;
      const justa = justas.length ? justas.reduce((a, b) => (b.odd > a.odd ? b : a)) : null;
      const { lados, ...x } = melhor;
      const porCasa = new Map();
      if (justa) for (const y of lista) if (y.odd >= PERNA.de && y.odd <= PERNA.ate && y.odd / justa.odd >= PERNA.piorOdd && y.odd > (porCasa.get(y.casa)?.[1] || 0)) porCasa.set(y.casa, [y.casa, y.odd, Boolean(y.semProrrogacaoDita)]);
      entradas.push({ ...x, id: chave, justa, porCasa: [...porCasa.values()], iguais: [...new Set(lista.filter(y => y.odd === melhor.odd && y.casa !== melhor.casa).map(y => y.casa))] });
    }
    if (!entradas.length) continue;
    const valor = x => (x.justa ? x.odd / x.justa.odd : 0.9);
    jogos.push({
      id: `${g.esporte}|${e0.chave || e0.nome}`, esporte: g.esporte, jogo: e0.nome, mandante: e0.mandante, visitante: e0.visitante, liga: ligaDe(e0), inicio: new Date(e0.inicio).toISOString(),
      casas: new Set(g.eventos.map(e => e.casa)).size, entradas: entradas.sort((a, b) => valor(b) - valor(a)).slice(0, MAXIMO_POR_JOGO)
    });
  }
  return jogos.sort((a, b) => a.inicio.localeCompare(b.inicio) || b.entradas.length - a.entradas.length);
}

module.exports = { montarSugestoes, ESPORTES };
