'use strict';
// Regras do comparador e do painel de surebets.
const { chaveEvento, fmtOdd, fmtPct } = require('./util');

const RES = ['1', 'X', '2'];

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

function melhor(valores) {
  let max = null, casa = '', tipo = null;
  for (const v of valores) {
    if (v.odd !== null && v.odd !== undefined && (max === null || v.odd > max)) {
      max = v.odd; casa = v.casa; tipo = v.tipo || null;
    }
  }
  return max === null ? null : { odd: max, casa, tipo };
}

function nomeAmigavel(evento) {
  const partes = String(evento || '').split(/\s+(?:x|vs|v|×|-)\s+/i);
  return partes.length >= 2 ? `${partes[0].trim()} x ${partes[1].trim()}` : String(evento || '');
}

// Melhor odd de cada resultado entre TODAS as casas (e formas de mercado).
function melhoresPorResultado(eventosDoJogo) {
  const melhores = [];
  for (const r of RES) {
    const vals = [];
    for (const e of eventosDoJogo) {
      for (const tipo of ['pa', 'sem_pa', 'pp']) {
        const odd = e.odds && e.odds[r] ? e.odds[r][tipo] : null;
        if (odd) vals.push({ odd, casa: e.casa, tipo });
      }
    }
    const m = melhor(vals);
    melhores.push({ r, odd: m ? m.odd : null, casa: m ? m.casa : '', tipo: m ? m.tipo : null });
  }
  return melhores;
}

// Verifica se o jogo tem X (futebol). Basquete/NFL não têm X.
function temX(eventosDoJogo) {
  return eventosDoJogo.some(e => e.odds && e.odds.X && Object.values(e.odds.X).some(v => v));
}

// Só aceita dois resultados quando TODAS as casas marcam "vias": 2. Sem isso, exige 1, X e 2.
function resultadosExigidos(eventosDoJogo) {
  return !temX(eventosDoJogo) && eventosDoJogo.every(e => Number(e.vias) === 2) ? ['1', '2'] : RES;
}

// Monta combinação de SUREBET:
//  - Futebol (tem X): exige os TRÊS resultados 1, X, 2
//    S = 1/melhor1 + 1/melhorX + 1/melhor2; ROI = (1/S - 1)*100, só se S < 1
//  - Outros mercados (sem X, campo "vias": 2): apenas dois resultados (1 e 2)
function montarSurebetDoJogo(eventosDoJogo, minROI = 0) {
  const nome = nomeAmigavel((eventosDoJogo[0] || {}).nome || '');
  const liga = (eventosDoJogo[0] || {}).liga || '';
  const inicio = (eventosDoJogo[0] || {}).inicio || '';
  const casas = new Set(eventosDoJogo.map(e => e.casa));

  const resultados = resultadosExigidos(eventosDoJogo);
  const melhores = melhoresPorResultado(eventosDoJogo);
  const legPertence = r => resultados.includes(r);
  const legs = [];

  for (const r of resultados) {
    const m = melhores.find(x => x.r === r);
    if (!m || m.odd === null) return null; // falta um resultado exigido
    legs.push({ resultado: r, odd: m.odd, casa: m.casa, tipo: m.tipo });
  }
  const S = legs.reduce((acc, l) => acc + 1 / l.odd, 0);
  if (!(S < 1)) return null; // não é surebet
  const roi = (1 / S - 1) * 100;
  if (roi < minROI) return null;
  if (new Set(legs.map(l => l.casa)).size < 2) return null;
  const pernas = legs.map(l => ({
    resultado: l.resultado,
    casa: l.casa,
    odd: l.odd,
    fracao: (1 / l.odd) / S,
    valor: ((1 / l.odd) / S) * 100
  }));
  return {
    jogo: nome,
    liga,
    inicio,
    casas: casas.size,
    roi,
    textoRoi: fmtPct(roi),
    pernas,
    resultadoA: pernas[0] ? pernas[0].resultado : null,
    resultadoB: pernas[1] ? pernas[1].resultado : null,
    casaA: pernas[0] ? pernas[0].casa : null,
    casaB: pernas[1] ? pernas[1].casa : null,
    oddA: pernas[0] ? pernas[0].odd : null,
    oddB: pernas[1] ? pernas[1].odd : null,
    aqua: eventosDoJogo.some(e => e.aqua)
  };
}

// Junta os eventos por jogo e monta o comparador.
function montarComparador(jogoId, eventosDoJogo) {
  if (!eventosDoJogo.length) return null;
  const exemplo = eventosDoJogo[0];
  const nome = nomeAmigavel(exemplo.nome);
  const liga = exemplo.liga || '';
  const inicio = exemplo.inicio || '';
  const casas = new Set(eventosDoJogo.map(e => e.casa));
  const linhas = [];

  for (const e of eventosDoJogo) {
    for (const tipo of ['pa', 'sem_pa', 'pp']) {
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

  return {
    id: jogoId,
    nome,
    liga,
    inicio,
    casas: totalCasas,
    melhores,
    refSure,
    linhas,
    sureBets
  };
}

// Gera o painel de surebets a partir do cache (todos os eventos).
function montarSurebets(eventos, opcoes = {}) {
  const { minROI = 0 } = opcoes;
  const grupos = new Map();
  for (const e of eventos) {
    const k = chaveEvento(e);
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(e);
  }

  const out = [];
  for (const [k, lista] of grupos) {
    const nome = nomeAmigavel(lista[0].nome || k);
    const liga = lista[0].liga || '';
    const inicio = lista[0].inicio || '';
    const casaSet = new Set(lista.map(e => e.casa));

    // Descobre mercados possíveis
    const resultados = resultadosExigidos(lista);
    const melhores = melhoresPorResultado(lista);
    const legs = [];
    let ok = true;
    for (const r of resultados) {
      const m = melhores.find(x => x.r === r);
      if (!m || m.odd === null) { ok = false; break; }
      legs.push({ resultado: r, odd: m.odd, casa: m.casa, tipo: m.tipo });
    }
    if (!ok) continue;

    const S = legs.reduce((acc, l) => acc + 1 / l.odd, 0);
    const roi = (1 / S - 1) * 100;
    if (!(S < 1) || roi < minROI) continue;
    // uma casa só nunca dá surebet de verdade: é sinal de dado errado
    if (new Set(legs.map(l => l.casa)).size < 2) continue;

    const pernas = legs.map(l => ({
      resultado: l.resultado,
      casa: l.casa,
      odd: l.odd,
      tipo: l.tipo,
      fracao: (1 / l.odd) / S,
      valor: ((1 / l.odd) / S) * 100
    }));

    out.push({
      jogo: nome,
      liga,
      inicio,
      casas: casaSet.size,
      roi,
      textoRoi: fmtPct(roi),
      pernas,
      resultadoA: pernas[0].resultado,
      resultadoB: pernas[1].resultado,
      casaA: pernas[0].casa,
      casaB: pernas[1].casa,
      oddA: pernas[0].odd,
      oddB: pernas[1].odd,
      aqua: lista.some(e => e.aqua)
    });
  }
  out.sort((a, b) => b.roi - a.roi);
  return out;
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
  melhor,
  melhoresPorResultado,
  temX,
  montarSurebetDoJogo,
  montarComparador,
  montarSurebets,
  gruposDoCache,
  listaJogos,
  nomeAmigavel
};
