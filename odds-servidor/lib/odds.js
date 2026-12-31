'use strict';
// Regras do comparador e do painel de surebets.
const { chaveEvento, fmtOdd, fmtPct } = require('./util');
const { nomeDaLiga } = require('./ligas');

const RES = ['1', 'X', '2'];
const FORMAS = ['pa', 'sem_pa', 'pp'];
const ROI_SUSPEITO = 5;     // acima disto costuma ser jogo trocado ou odd velha
const CUSTO_MAXIMO = -6;    // duplo mais caro que isto não vale mostrar

function chance(odd) {
  return odd && odd > 1 ? 1 / odd : null;
}

// SURE % de uma linha só existe com as TRÊS odds (1, X, 2).
// Se faltar alguma, retorna null (render exibe "—").
function chanceLinha(linha) {
  const o1 = linha['1'], ox = linha.X, o2 = linha['2'];
  const p1 = chance(o1), px = chance(ox), p2 = chance(o2);
  if (p1 === null || px === null || p2 === null) {
    return { 1: p1, X: px, 2: p2, sure: null };
  }
  const soma = p1 + px + p2;
  const sure = (1 / soma - 1) * 100;
  return { 1: p1, X: px, 2: p2, sure };
}

function nomeAmigavel(evento) {
  const partes = String(evento || '').split(/\s+(?:x|vs|v|×|-)\s+/i);
  return partes.length >= 2 ? `${partes[0].trim()} x ${partes[1].trim()}` : String(evento || '');
}

// Todas as odds de um resultado, da melhor para a pior. Com o mesmo preço, a P.A. vem antes: paga em mais casos.
function oddsDoResultado(eventosDoJogo, r, formas = FORMAS) {
  const out = [];
  for (const e of eventosDoJogo) {
    for (const tipo of formas) {
      const odd = e.odds && e.odds[r] ? e.odds[r][tipo] : null;
      if (odd) out.push({ odd, casa: e.casa, tipo, eventoId: e.id, lido: e.lido || null, invertido: Boolean(e.invertido) });
    }
  }
  return out.sort((a, b) => b.odd - a.odd || (b.tipo === 'pa') - (a.tipo === 'pa'));
}

// Melhor odd de cada resultado entre TODAS as casas (e formas de mercado).
function melhoresPorResultado(eventosDoJogo) {
  return RES.map(r => {
    const m = oddsDoResultado(eventosDoJogo, r)[0];
    return { r, odd: m ? m.odd : null, casa: m ? m.casa : '', tipo: m ? m.tipo : null };
  });
}

// Verifica se o jogo tem X (futebol). Basquete/NFL não têm X.
function temX(eventosDoJogo) {
  return eventosDoJogo.some(e => e.odds && e.odds.X && Object.values(e.odds.X).some(v => v));
}

// Só aceita dois resultados quando TODAS as casas marcam "vias": 2. Sem isso, exige 1, X e 2.
function resultadosExigidos(eventosDoJogo) {
  return !temX(eventosDoJogo) && eventosDoJogo.every(e => Number(e.vias) === 2) ? ['1', '2'] : RES;
}

const mediana = v => { const o = [...v].sort((a, b) => a - b), m = o.length >> 1; return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2; };

// Fecha a conta de uma combinação já escolhida: uma odd por resultado.
function fecharConta(eventosDoJogo, legs) {
  const S = legs.reduce((acc, l) => acc + 1 / l.odd, 0);
  const roi = (1 / S - 1) * 100;
  const pernas = legs.map(l => {
    const outrosLados = S - 1 / l.odd;
    const resto = oddsDoResultado(eventosDoJogo, l.resultado, l.formas).filter(o => o.casa !== l.casa);
    const outras = [...new Map(resto.map(o => [o.casa, o.odd])).values()]; // a melhor de cada outra casa
    return {
      resultado: l.resultado,
      casa: l.casa,
      odd: l.odd,
      tipo: l.tipo,
      fracao: (1 / l.odd) / S,
      valor: ((1 / l.odd) / S) * 100,
      eventoId: l.eventoId,
      lido: l.lido,
      invertido: l.invertido,
      // Até onde esta odd pode cair, com as outras paradas, sem dar prejuízo
      minima: outrosLados < 1 ? 1 / (1 - outrosLados) : null,
      // Outras casas pagando o mesmo, para quando a primeira limitar
      iguais: [...new Set(resto.filter(o => o.odd === l.odd).map(o => o.casa))],
      // Quanto está acima do normal das outras casas: odd fora da curva é a primeira a conferir
      acima: outras.length >= 2 ? (l.odd / mediana(outras) - 1) * 100 : null
    };
  });
  const e = eventosDoJogo[0] || {};
  return {
    id: chaveEvento(e),
    jogo: nomeAmigavel(e.nome || ''),
    liga: nomeDaLiga(e.ligaId) || e.liga || '',
    inicio: e.inicio || '',
    casas: new Set(eventosDoJogo.map(x => x.casa)).size,
    roi,
    textoRoi: fmtPct(roi),
    suspeita: roi > ROI_SUSPEITO,
    pernas
  };
}

// SUREBET: futebol (tem X) exige os TRÊS resultados; mercado com "vias": 2, só 1 e 2.
// S = soma de 1/odd; ROI = (1/S - 1)*100, só se S < 1
function montarSurebetDoJogo(eventosDoJogo, minROI = 0) {
  const legs = [];
  for (const r of resultadosExigidos(eventosDoJogo)) {
    const m = oddsDoResultado(eventosDoJogo, r)[0];
    if (!m) return null; // falta um resultado exigido
    legs.push({ ...m, resultado: r });
  }
  if (!(legs.reduce((acc, l) => acc + 1 / l.odd, 0) < 1)) return null;
  // uma casa só nunca dá surebet de verdade: é sinal de dado errado
  if (new Set(legs.map(l => l.casa)).size < 2) return null;
  const s = fecharConta(eventosDoJogo, legs);
  return s.roi < minROI ? null : s;
}

// DUPLO GREEN: P.A. no 1 numa casa, P.A. no 2 em outra e o melhor X. O ROI é o custo da entrada (quase sempre
// negativo). Se um time abre a vantagem da P.A. e não ganha, duas pernas pagam: "duplo" é o lucro nesse caso.
function montarDuploDoJogo(eventosDoJogo, minROI = CUSTO_MAXIMO) {
  const x = oddsDoResultado(eventosDoJogo, 'X')[0];
  if (!x) return null;
  const dois = oddsDoResultado(eventosDoJogo, '2', ['pa']);
  let par = null;
  for (const a of oddsDoResultado(eventosDoJogo, '1', ['pa'])) {
    const b = dois.find(o => o.casa !== a.casa);
    if (b && (!par || 1 / a.odd + 1 / b.odd < par.soma)) par = { a, b, soma: 1 / a.odd + 1 / b.odd };
  }
  if (!par) return null;
  const s = fecharConta(eventosDoJogo, [
    { ...par.a, resultado: '1', formas: ['pa'] }, { ...x, resultado: 'X' }, { ...par.b, resultado: '2', formas: ['pa'] }
  ]);
  if (s.roi < minROI) return null;
  return { ...s, duplo: 2 * (100 + s.roi) - 100 };
}

// Junta os eventos por jogo e monta o comparador.
function montarComparador(jogoId, eventosDoJogo) {
  if (!eventosDoJogo.length) return null;
  const exemplo = eventosDoJogo[0];
  const nome = nomeAmigavel(exemplo.nome);
  const liga = nomeDaLiga(exemplo.ligaId) || exemplo.liga || '';
  const inicio = exemplo.inicio || '';
  const casas = new Set(eventosDoJogo.map(e => e.casa));
  const linhas = [];

  for (const e of eventosDoJogo) {
    for (const tipo of FORMAS) {
      const linha = {};
      let tem = false;
      for (const r of RES) {
        const v = e.odds && e.odds[r] ? e.odds[r][tipo] : null;
        linha[r] = v;
        if (v) tem = true;
      }
      if (!tem) continue;
      const tag = tipo === 'pa' ? 'PA' : (tipo === 'sem_pa' ? 'Sem PA' : 'PP');
      const c = chanceLinha(linha);
      linhas.push({
        casa: e.casa,
        tipo,
        tag,
        odds: linha,
        sure: c.sure,
        eventoId: e.id,
        lido: e.lido || null,
        invertido: Boolean(e.invertido),
        oddsFmt: { 1: fmtOdd(linha[1]), X: fmtOdd(linha.X), 2: fmtOdd(linha[2]) }
      });
    }
  }

  const melhores = melhoresPorResultado(eventosDoJogo);
  const totalCasas = casas.size;

  // refSure (selo do topo): usa a MELHOR odd de cada resultado entre TODAS as casas
  const refSure = (() => {
    const requeridos = resultadosExigidos(eventosDoJogo);
    let soma = 0;
    for (const r of requeridos) {
      const m = melhores.find(x => x.r === r);
      if (!m || m.odd === null) return null;
      soma += 1 / m.odd;
    }
    return soma > 0 ? (1 / soma - 1) * 100 : null;
  })();

  // Combinação de surebet do próprio jogo (exige os três resultados no futebol)
  const sure = montarSurebetDoJogo(eventosDoJogo, 0);
  const sureBets = sure ? [sure] : [];
  const duplo = montarDuploDoJogo(eventosDoJogo);

  return {
    id: jogoId,
    nome,
    liga,
    inicio,
    casas: totalCasas,
    melhores,
    refSure,
    linhas,
    sureBets,
    duplos: duplo ? [duplo] : []
  };
}

// Maior retorno primeiro; as altas demais ficam no fim, porque quase sempre são erro.
const ordenar = lista => lista.sort((a, b) => a.suspeita - b.suspeita || b.roi - a.roi);

// Gera o painel de surebets a partir do cache (todos os eventos).
function montarSurebets(eventos, { minROI = 0 } = {}) {
  return ordenar([...gruposDoCache(eventos).values()].map(l => montarSurebetDoJogo(l, minROI)).filter(Boolean));
}

function montarDuplos(eventos, { minROI = CUSTO_MAXIMO } = {}) {
  return ordenar([...gruposDoCache(eventos).values()].map(l => montarDuploDoJogo(l, minROI)).filter(Boolean));
}

function gruposDoCache(eventos) {
  const grupos = new Map();
  for (const e of eventos) {
    if (!e || !e.nome) continue;
    const k = chaveEvento(e);
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(e);
  }
  return grupos;
}

function listaJogos(eventos) {
  const grupos = gruposDoCache(eventos);
  const jogos = [];
  for (const [k, lista] of grupos) {
    jogos.push({
      id: k,
      nome: nomeAmigavel(lista[0].nome || k),
      liga: lista[0].liga || '',
      ligaId: lista[0].ligaId || '',
      inicio: lista[0].inicio || '',
      casas: new Set(lista.map(e => e.casa)).size,
      eventos: lista
    });
  }
  jogos.sort((a, b) => (a.inicio > b.inicio ? 1 : -1));
  return jogos;
}

module.exports = {
  RES,
  chance,
  chanceLinha,
  melhoresPorResultado,
  temX,
  montarSurebetDoJogo,
  montarComparador,
  montarSurebets,
  montarDuploDoJogo,
  montarDuplos,
  gruposDoCache,
  listaJogos,
  nomeAmigavel
};
