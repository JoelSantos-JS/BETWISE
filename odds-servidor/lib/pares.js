'use strict';
// Surebets e intervalos de todos os mercados: cruza "acima" de uma casa com "abaixo" de outra.
//
// Cada par é conferido resultado por resultado (219, 220, 221...), com o que cada aposta devolve em cada um.
// O lucro mostrado é sempre o do PIOR resultado. Nada aqui usa estimativa, a não ser a ordem dos intervalos.
const { fmtPct } = require('./util');
const { NOMES, PERIODOS, CONTA_VARIA } = require('./mercados');

const CUSTO_MAXIMO = -8;     // duas odds de 1,85 já custam 7,5%: mais caro que isto não vale mostrar
const ROI_SUSPEITO = 5;
const VALOR_SUSPEITO = 15;   // intervalo bom demais: quase sempre é linha de outro mercado ou odd velha

const VALOR_MINIMO = 1;      // intervalo só aparece se, na média de muitos jogos, o meio pagar a perda de fora com esta folga (%)

// Quanto cada conta costuma variar em volta da linha. Escolhe e ordena os intervalos; a tela não mostra esta estimativa.
const VARIA = { gols: 1.6, escanteios: 3.4, faltas: 4.5, amarelos: 2, cartoes: 2.1, pontos_cartao: 20, chutes: 5, chutes_gol: 2.8, impedimentos: 1.8, pontos: 17 };

const UM = { gols: 'gol', escanteios: 'escanteio', faltas: 'falta', amarelos: 'cartão amarelo', pontos_cartao: 'ponto de cartão', cartoes: 'cartão', chutes_gol: 'chute ao gol', chutes: 'chute', impedimentos: 'impedimento', pontos: 'ponto' };
const nLinha = l => String(Math.abs(l)).replace('.', ',');
const nOdd = o => o.toFixed(2).replace('.', ',');
const sinal = l => (l > 0 ? '+' : l < 0 ? '-' : '') + nLinha(l);

/** Quanto volta por real apostado se a conta der n: a odd (ganhou), 1 (devolveu), 0 (perdeu), ou metade de cada nas linhas de ,25 e ,75. */
function retorno({ lado, linha, odd }, n) {
  const resto = Math.abs(linha % 0.5);
  if (resto > 0.001) return (retorno({ lado, linha: linha - 0.25, odd }, n) + retorno({ lado, linha: linha + 0.25, odd }, n)) / 2;
  const d = lado === 'acima' ? n - linha : linha - n;
  return d > 0 ? odd : d === 0 ? 1 : 0;
}

/** Lucro (%) em cada resultado possível, com as partes dadas. Junta os vizinhos iguais: de/ate null = sem limite. */
function cenarios(legs, partes, { minimo = -Infinity, semZero = false } = {}) {
  const linhas = legs.map(l => l.linha), de = Math.floor(Math.min(...linhas)) - 1, ate = Math.ceil(Math.max(...linhas)) + 1, out = [];
  for (let n = de; n <= ate; n++) {
    if (n < minimo || (semZero && n === 0)) continue;
    const r = legs.map(l => retorno(l, n)), antes = out[out.length - 1];
    if (antes && antes.retornos.every((x, i) => x === r[i])) antes.ate = n;
    else {
      const lucro = (r.reduce((a, x, i) => a + x * partes[i], 0) - 1) * 100;
      out.push({ de: n, ate: n, retornos: r, lucro: Math.abs(lucro) < 1e-9 ? 0 : lucro }); // sem "-0,0%" na tela
    }
  }
  if (out.length) { out[0].de = null; out[out.length - 1].ate = null; }
  return out;
}

// Duas apostas só se cobrem com a mesma regra. Devolve null (igual), texto (falta conferir) ou false (regras diferentes).
function compararRegras(m, a, b, casas) {
  const ca = casas[a.casa] || {}, cb = casas[b.casa] || {};
  const mesmoFornecedor = Boolean(ca.formato) && ca.formato === cb.formato;
  const faltam = [];
  if (m.esporte === 'basquete' && !['1t', '1q', '2q', '3q'].includes(m.periodo)) {
    const de = (s, c) => s.prorrogacao || (c.regras || {}).prorrogacao || null, pa = de(a, ca), pb = de(b, cb);
    if (pa && pb ? pa !== pb : !mesmoFornecedor || pa !== pb) { if (pa && pb) return false; faltam.push('se a prorrogação conta nas duas casas'); }
  } else if (m.esporte === 'futebol' && (a.prorrogacao || 'sem') !== (b.prorrogacao || 'sem')) return false;
  if (CONTA_VARIA.has(m.conta)) {
    const ra = (ca.regras || {})[m.conta], rb = (cb.regras || {})[m.conta];
    if (ra && rb && ra !== rb) return false;
    if ((!ra || !rb) && !mesmoFornecedor) faltam.push(`se as duas casas contam ${NOMES[m.conta]} do mesmo jeito`);
  }
  return faltam.length ? `Confira ${faltam.join(' e ')}.` : null;
}

// A mesma aposta, na mesma casa, com outro nome e pagando bem menos ("Lecce vence" a 1,96 e "Lecce (-0,5)" a 1,50): uma das duas está errada
const DESENCONTRO = 1.12;
function desencontro(m, legs) {
  for (const l of legs) {
    const outra = m.escolhas.find(x => x.casa === l.casa && x.lado === l.lado && x.linha === l.linha && x.forma !== l.forma && !x.pa && !l.pa && l.odd / x.odd > DESENCONTRO);
    if (outra) return `A própria casa paga ${nOdd(l.odd)} e ${nOdd(outra.odd)} pela mesma aposta: pode ser odd errada, que a casa anula.`;
  }
  return null;
}

function textoDaEscolha(m, e, jogo) {
  if (m.alvo === 'ambas') return e.lado === 'acima' ? 'Ambas marcam: sim' : 'Ambas marcam: não';
  if (m.alvo === 'empate') return e.lado === 'acima' ? 'Empate' : 'Sem empate (1 ou 2)';
  if (m.alvo === 'saldo') {
    const time = e.lado === 'acima' ? jogo.mandante : jogo.visitante, h = e.lado === 'acima' ? -e.linha : e.linha;
    if (e.forma === 'vencedor') return `${time} vence`;
    if (e.forma === 'dupla') return `${time} ou empate`;
    if (e.forma === 'anula') return `${time}, empate devolve`;
    return `${time} (${sinal(h)})`;
  }
  return `${e.lado === 'acima' ? 'Mais de' : 'Menos de'} ${nLinha(e.linha)}`;
}

function tituloDoMercado(m, jogo) {
  const p = PERIODOS[m.periodo] ? ` · ${PERIODOS[m.periodo]}` : '';
  const conta = NOMES[m.conta], Conta = conta[0].toUpperCase() + conta.slice(1);
  if (m.alvo === 'ambas') return `Ambas marcam${p}`;
  if (m.alvo === 'empate') return (m.conta === 'gols' ? 'Empate' : `Empate em ${conta}`) + p;
  if (m.alvo === 'saldo') return (m.conta === 'gols' || m.conta === 'pontos' ? 'Resultado e handicap' : `Handicap de ${conta}`) + p;
  if (m.alvo === 'casa' || m.alvo === 'fora') return `${Conta} · ${m.alvo === 'casa' ? jogo.mandante : jogo.visitante}${p}`;
  return `${Conta}${p}`;
}
// Os botões de filtro da tela
const FILTRO = { gols: 'gols', escanteios: 'escanteios', faltas: 'faltas', amarelos: 'cartoes', cartoes: 'cartoes', pontos_cartao: 'cartoes', chutes: 'chutes', chutes_gol: 'chutes', impedimentos: 'chutes', pontos: 'pontos' };
const filtroDe = m => (m.alvo === 'saldo' || m.alvo === 'empate' ? (m.conta === 'gols' || m.conta === 'pontos' ? 'handicap' : FILTRO[m.conta]) : FILTRO[m.conta]);

// Jogo de basquete não acaba empatado, a não ser para a aposta que vale só o tempo normal
const semEmpate = (m, legs, casas) => m.esporte === 'basquete' && m.alvo === 'saldo' && m.periodo === 'jogo' &&
  !legs.some(l => (l.prorrogacao || ((casas[l.casa] || {}).regras || {}).prorrogacao) === 'sem');

/** "221 a 226 pontos", "Hull vence por 1": o que precisa acontecer para cair neste resultado. */
function quandoDa(m, jogo, { de, ate }, semZero = false) {
  if (m.alvo === 'ambas') return de === null ? 'Uma não marca' : 'As duas marcam';
  if (m.alvo === 'empate') return de === null ? 'Sem empate' : 'Empate';
  const nome = NOMES[m.conta];
  const qtd = n => `${n} ${n === 1 ? UM[m.conta] : nome}`;
  if (m.alvo !== 'saldo') return de === null && ate === null ? 'Qualquer resultado' : de === null ? (ate <= 0 ? `Sem ${nome}` : `Até ${qtd(ate)}`) : ate === null ? `${qtd(de)} ou mais` : de === ate ? `${de === 1 ? 'Exato' : 'Exatos'} ${qtd(de)}` : `${de} a ${ate} ${nome}`;
  const vence = m.conta === 'gols' || m.conta === 'pontos' ? 'vence por' : 'faz a mais:', de1 = (t, a, b) => `${t} ${vence} ${a === b ? a : b === null ? `${a} ou mais` : `${a} a ${b}`}`;
  const { mandante: c, visitante: f } = jogo;
  if (de === null && ate === null) return 'Qualquer resultado';
  if (de === ate && de === 0) return 'Empate';
  if (de !== null && de > 0) return de1(c, de, ate);
  if (ate !== null && ate < 0) return de1(f, -ate, de === null ? null : -de);
  // Passa pelo empate
  const ladoC = ate === null ? `${c} vence` : ate > 0 ? de1(c, 1, ate) : null, ladoF = de === null ? `${f} vence` : de < 0 ? de1(f, 1, -de) : null;
  return [ladoC, semZero ? null : 'empate', ladoF].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' ou $1').replace(/^e/, 'E');
}

const mediana = v => { const o = [...v].sort((a, b) => a - b), k = o.length >> 1; return o.length % 2 ? o[k] : (o[k - 1] + o[k]) / 2; };

/** O 1/X/2 das odds comuns também é mercado: cruza com dupla chance, empate anula e handicap. */
function doResultado(e) {
  const o = e.odds || {}, feito = (r, lado, linha) => ['sem_pa', 'pa'].filter(t => o[r] && o[r][t]).map(t => ({ lado, linha, odd: o[r][t], rotulo: r, pa: t === 'pa' }));
  const um = (alvo, escolhas) => ({ chave: `gols|${alvo}|jogo`, conta: 'gols', alvo, periodo: 'jogo', prorrogacao: null, forma: 'vencedor', nome: 'Resultado final', escolhas });
  return [um('saldo', [...feito('1', 'acima', 0.5), ...feito('2', 'abaixo', -0.5)]), um('empate', feito('X', 'acima', 0.5))].filter(m => m.escolhas.length);
}

/** Junta as escolhas de todas as casas do jogo por mercado. */
function agrupar(eventos, esporte) {
  const porChave = new Map();
  for (const e of eventos) for (const m of [...(e.mercados || []), ...(esporte === 'futebol' ? doResultado(e) : [])]) {
    if (!porChave.has(m.chave)) porChave.set(m.chave, { esporte, conta: m.conta, alvo: m.alvo, periodo: m.periodo, chave: m.chave, escolhas: [] });
    for (const x of m.escolhas) porChave.get(m.chave).escolhas.push({
      ...x, casa: e.casa, eventoId: e.id, lido: m.lido || e.lido || null, invertido: Boolean(e.invertido), prorrogacao: m.prorrogacao, forma: m.forma, naCasa: x.nome || m.nome
    });
  }
  return [...porChave.values()];
}

/** As melhores de cada linha: duas casas por regra, porque a melhor pode estar na mesma casa do outro lado. */
function melhores(escolhas, lado, casas = {}) {
  const por = new Map();
  for (const e of escolhas) {
    if (e.lado !== lado) continue;
    const k = `${e.linha}|${e.casa}|${e.prorrogacao}`, j = por.get(k);
    // Com o mesmo preço fica a P.A., que paga em mais casos
    if (!j || e.odd > j.odd || (e.odd === j.odd && e.pa && !j.pa)) por.set(k, e);
  }
  const quantas = new Map();
  return [...por.values()].sort((a, b) => b.odd - a.odd).filter(e => {
    // Da terceira casa em diante, com a mesma regra e a mesma linha, a entrada seria sempre pior
    const c = casas[e.casa] || {}, k = `${e.linha}|${e.prorrogacao}|${c.formato || e.casa}|${c.regras ? JSON.stringify(c.regras) : ''}`, n = (quantas.get(k) || 0) + 1;
    quantas.set(k, n); return n <= 2;
  });
}

function fecharPar(m, legs, jogo, casas, conferir) {
  const S = legs.reduce((a, l) => a + 1 / l.odd, 0), partes = legs.map(l => 1 / l.odd / S);
  const opcoes = { minimo: m.alvo === 'saldo' ? -Infinity : 0, semZero: semEmpate(m, legs, casas) };
  const cen = cenarios(legs, partes, opcoes);
  const lucros = cen.map(c => c.lucro), pior = Math.min(...lucros), melhor = Math.max(...lucros);
  const fora = Math.min(lucros[0], lucros[lucros.length - 1]);
  const [a, b] = legs, igual = a.linha === b.linha;
  let tipo = null;
  if (pior > -1e-9 && fora > 1e-9) tipo = 'surebet';
  else if (!igual && pior >= CUSTO_MAXIMO && melhor > 1e-9) tipo = 'intervalo';
  if (!tipo) return null;
  const roi = tipo === 'surebet' ? fora : pior;
  // Em quantos de 100 jogos parecidos o resultado precisa cair no meio para empatar: conta exata, sem estimativa
  const empata = tipo === 'intervalo' && pior < 0 ? (-pior / (melhor - pior)) * 100 : null;
  const p = Math.min(0.9, Math.max(0.1, (partes[0] + 1 - partes[1]) / 2));
  const periodo = m.periodo === 'jogo' ? 1 : /q$/.test(m.periodo) ? 0.5 : 0.7, time = m.alvo === 'casa' || m.alvo === 'fora' || m.alvo === 'saldo' ? 0.75 : 1;
  // Chance de sair um número exato do meio (219, 220...); cada um entra com o que ele paga de verdade, inteiro ou só metade
  const cada = (0.4 * 4 * p * (1 - p)) / (VARIA[m.conta] * periodo * time);
  const dentro = igual ? [] : cen.slice(1, -1).map(c => ({ n: c.ate - c.de + 1, lucro: c.lucro })), total = dentro.reduce((x, c) => x + c.n * cada, 0), ajuste = total > 0.9 ? 0.9 / total : 1;
  const valor = pior + dentro.reduce((x, c) => x + c.n * cada * ajuste * (c.lucro - pior), 0);
  // Espaço aberto de verdade: algum resultado paga as duas apostas inteiras (-4,5 com +5 só devolve uma delas)
  const aberto = cen.some(c => c.retornos.every((r, i) => r === legs[i].odd));
  if (tipo === 'intervalo' && (!aberto || valor < VALOR_MINIMO)) return null;
  return {
    id: `${jogo.id}|${m.chave}|${legs.map(l => `${l.casa}:${l.lado}${l.linha}${l.forma}`).join('|')}`,
    jogoId: jogo.id, esporte: m.esporte, mercado: tituloDoMercado(m, jogo), filtro: filtroDe(m), tipo,
    jogo: jogo.nome, liga: jogo.liga, inicio: jogo.inicio, casas: jogo.casas,
    roi, textoRoi: fmtPct(roi), melhor, empata, conferir,
    suspeita: fora > ROI_SUSPEITO || (!igual && valor > VALOR_SUSPEITO),
    // Linha inteira: se der o número exato, a aposta volta e não há lucro
    devolve: tipo === 'surebet' && pior < fora - 1e-9,
    cenarios: cen.map(c => ({ quando: quandoDa(m, jogo, c, opcoes.semZero), lucro: c.lucro, retornos: c.retornos })), ordem: tipo === 'surebet' ? roi : valor,
    pernas: legs.map((l, i) => {
      const outras = m.escolhas.filter(x => x.lado === l.lado && x.linha === l.linha && x.casa !== l.casa), porCasa = new Map();
      for (const x of outras) porCasa.set(x.casa, Math.max(x.odd, porCasa.get(x.casa) || 0));
      const ladoB = S - 1 / l.odd;
      return {
        resultado: i === 0 ? '1' : '2', escolha: textoDaEscolha(m, l, jogo), naCasa: `${l.naCasa} · ${l.rotulo}`, pa: Boolean(l.pa),
        casa: l.casa, odd: l.odd, tipo: '', fracao: partes[i], valor: partes[i] * 100, eventoId: l.eventoId, lido: l.lido, invertido: l.invertido,
        minima: tipo === 'surebet' && ladoB < 1 ? 1 / (1 - ladoB) : null,
        iguais: [...porCasa].filter(([, o]) => o === l.odd).map(([c]) => c),
        acima: porCasa.size >= 2 ? (l.odd / mediana([...porCasa.values()]) - 1) * 100 : null
      };
    })
  };
}

// 1/X/2 de um tempo ou de outra conta (mais escanteios): três casas, três resultados. O do jogo inteiro já está em odds.js.
function trio(grupos, jogo, casas) {
  const out = [];
  for (const m of grupos) {
    if (m.alvo !== 'saldo' || (m.conta === 'gols' && m.periodo === 'jogo')) continue;
    const x = grupos.find(g => g.conta === m.conta && g.periodo === m.periodo && g.alvo === 'empate');
    if (!x) continue;
    const um = (lista, lado, linha) => melhores(lista.filter(e => e.linha === linha), lado, casas).slice(0, 4);
    // A maior odd dos três lados pode estar toda na mesma casa, ou numa casa de regra diferente: testa as seguintes também
    let achado = null;
    for (const a of um(m.escolhas, 'acima', 0.5)) for (const b of um(x.escolhas, 'acima', 0.5)) for (const c of um(m.escolhas, 'abaixo', -0.5)) {
      const legs = [a, b, c], S = legs.reduce((t, l) => t + 1 / l.odd, 0), roi = (1 / S - 1) * 100;
      if (!(roi > 1e-9) || new Set(legs.map(l => l.casa)).size < 2) continue;
      const regras = [[0, 1], [0, 2], [1, 2]].filter(([i, j]) => legs[i].casa !== legs[j].casa).map(([i, j]) => compararRegras(m, legs[i], legs[j], casas));
      if (regras.includes(false)) continue;
      const falta = [desencontro(m, [a, c]), desencontro(x, [b]), regras.find(Boolean)].filter(Boolean).join(' ') || null;
      // Sem nada a conferir vem antes; depois, o maior lucro
      if (!achado || (!falta && achado.falta) || (Boolean(falta) === Boolean(achado.falta) && roi > achado.roi)) achado = { legs, S, roi, falta };
    }
    if (!achado) continue;
    const { legs, S, roi, falta } = achado;
    const res = ['1', 'X', '2'], p = PERIODOS[m.periodo];
    out.push({
      id: `${jogo.id}|${m.chave}|trio|${legs.map(l => l.casa).join('|')}`, jogoId: jogo.id, esporte: m.esporte, filtro: filtroDe(m), tipo: 'surebet',
      mercado: `${m.conta === 'gols' ? 'Resultado' : `Quem tem mais ${NOMES[m.conta]}`}${p ? ` · ${p}` : ''}`,
      jogo: jogo.nome, liga: jogo.liga, inicio: jogo.inicio, casas: jogo.casas, roi, textoRoi: fmtPct(roi), melhor: roi, empata: null, conferir: falta,
      suspeita: roi > ROI_SUSPEITO, devolve: false, ordem: roi, cenarios: null,
      pernas: legs.map((l, i) => ({
        resultado: res[i], escolha: i === 1 ? 'Empate' : `${i ? jogo.visitante : jogo.mandante} ${m.conta === 'gols' ? 'vence' : 'tem mais'}`, naCasa: `${l.naCasa} · ${l.rotulo}`, pa: false,
        casa: l.casa, odd: l.odd, tipo: '', fracao: 1 / l.odd / S, valor: 100 / l.odd / S, eventoId: l.eventoId, lido: l.lido, invertido: l.invertido,
        minima: S - 1 / l.odd < 1 ? 1 / (1 - (S - 1 / l.odd)) : null, iguais: [], acima: null
      }))
    });
  }
  return out;
}

/**
 * eventos: os do MESMO jogo, um por casa, com { mercados, odds }. casas: id -> { formato, regras }.
 * Devolve a melhor surebet e o melhor intervalo de cada mercado, e à parte os que dependem de conferir a regra.
 */
function paresDoJogo(eventos, casas, esporte = 'futebol') {
  if (new Set(eventos.map(e => e.casa)).size < 2) return [];
  const e0 = eventos[0], grupos = agrupar(eventos, esporte);
  const jogo = { id: e0.chave || e0.nome, nome: e0.nome, mandante: e0.mandante, visitante: e0.visitante, liga: e0.ligaNome || e0.liga || '', inicio: e0.inicio, casas: new Set(eventos.map(e => e.casa)).size };
  const out = trio(grupos, jogo, casas);
  for (const m of grupos) {
    const acima = melhores(m.escolhas, 'acima', casas), abaixo = melhores(m.escolhas, 'abaixo', casas), melhor = new Map();
    for (const a of acima) for (const b of abaixo) {
      // Linha de cima menor ou igual à de baixo. Ao contrário existe um buraco em que as duas perdem.
      if (a.casa === b.casa || a.linha > b.linha) continue;
      if ((1 / (1 / a.odd + 1 / b.odd) - 1) * 100 < CUSTO_MAXIMO) continue;
      const regra = compararRegras(m, a, b, casas);
      if (regra === false) continue;
      const aviso = [desencontro(m, [a, b]), regra].filter(Boolean).join(' ') || null;
      const par = fecharPar(m, [a, b], jogo, casas, aviso);
      if (!par) continue;
      const k = `${par.tipo}|${aviso ? 1 : 0}`, j = melhor.get(k);
      if (!j || j.suspeita - par.suspeita > 0 || (j.suspeita === par.suspeita && par.ordem > j.ordem)) melhor.set(k, par);
    }
    out.push(...melhor.values());
  }
  return out;
}

const ordenar = lista => lista.sort((a, b) => a.suspeita - b.suspeita || b.ordem - a.ordem);
const MAXIMO = 60;

/** grupos: [{ esporte, eventos }], um por jogo. */
function montarPares(grupos, casas) {
  const todos = grupos.flatMap(g => paresDoJogo(g.eventos, casas, g.esporte));
  const sair = f => ordenar(todos.filter(f)).slice(0, MAXIMO).map(({ ordem, ...p }) => p);
  return {
    surebets: sair(p => !p.conferir && p.tipo === 'surebet'),
    intervalos: sair(p => !p.conferir && p.tipo === 'intervalo'),
    conferir: sair(p => p.conferir)
  };
}

module.exports = { retorno, cenarios, compararRegras, paresDoJogo, montarPares, CUSTO_MAXIMO };
