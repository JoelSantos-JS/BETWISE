'use strict';
// Entende os mercados que cada casa escreve do seu jeito e põe todos na mesma forma.
//
// Tudo vira "acima" ou "abaixo" de uma linha:
//   total de gols, escanteios, pontos...   Mais de 2,5 = acima 2,5      Menos de 2,5 = abaixo 2,5
//   saldo (mandante menos visitante)       mandante (-1,5) = acima 1,5  visitante (+1,5) = abaixo 1,5
//   resultado: 1 = acima 0,5 do saldo, X2 = abaixo 0,5, 2 = abaixo -0,5, 1X = acima -0,5
//   ambas marcam e empate: sim = acima 0,5, não = abaixo 0,5
//
// REGRA DE OURO: nome de mercado que não está aqui, inteiro, fica de fora. Na dúvida, não entra.

const plano = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[º°ª]/g, 'o').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();
const preco = v => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) && n > 1 ? n : null; };
const numero = v => { if (v === null || v === undefined || v === '') return null; const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };

// O que se conta. Cartão amarelo, cartão e ponto de cartão são contas diferentes: nunca se misturam.
const CONTAS = {
  futebol: [
    ['gols', 'gols?'], ['escanteios', 'escanteios?|cantos'], ['faltas', 'faltas(?: cometidas)?'],
    ['amarelos', 'cartoes amarelos?'], ['pontos_cartao', 'pontos (?:de|por|em) cartoes'], ['cartoes', 'cartoes'],
    ['chutes_gol', '(?:chutes|finalizacoes|remates) (?:a|ao|no) (?:gol|alvo)'], ['chutes', 'chutes|finalizacoes|remates'], ['impedimentos', 'impedimentos']
  ],
  basquete: [['pontos', 'pontos']]
};
const NOMES = {
  gols: 'gols', escanteios: 'escanteios', faltas: 'faltas', amarelos: 'cartões amarelos', pontos_cartao: 'pontos de cartão', cartoes: 'cartões',
  chutes_gol: 'chutes ao gol', chutes: 'chutes', impedimentos: 'impedimentos', pontos: 'pontos'
};
const PERIODOS = { jogo: '', '1t': '1º tempo', '2t': '2º tempo', '1q': '1º quarto', '2q': '2º quarto', '3q': '3º quarto', '4q': '4º quarto' };
// Cada fornecedor conta do seu jeito (segundo amarelo, bola na trave...): entre fornecedores diferentes, a regra precisa ser conferida.
const CONTA_VARIA = new Set(['faltas', 'amarelos', 'pontos_cartao', 'cartoes', 'chutes_gol', 'chutes', 'impedimentos']);

function trocarTimes(n, times) {
  const [casa, fora] = times.map(plano);
  if (!casa || !fora || casa === fora) return n;
  const pares = [[casa, '@casa'], [fora, '@fora']].sort((a, b) => b[0].length - a[0].length);
  for (const [nome, marca] of pares) {
    const i = n.indexOf(nome), antes = n[i - 1], depois = n[i + nome.length];
    if (i >= 0 && (!antes || !/[a-z0-9]/.test(antes)) && (!depois || !/[a-z0-9]/.test(depois))) return n.slice(0, i) + marca + n.slice(i + nome.length);
  }
  return n;
}

/** Nome do mercado -> { conta, alvo, periodo, prorrogacao, forma }, ou null se não for um dos conhecidos. */
function entenderNome(nome, esporte, times) {
  let n = trocarTimes(plano(nome), times), prorrogacao = null, periodo = 'jogo';
  n = n.replace(/\(?\b(?:incluindo|inclui|inc\.?|com)(?: a)? prorrogacao\)?/, () => { prorrogacao = 'com'; return ''; })
    .replace(/\(?\b(?:sem|excluindo|exclui)(?: a)? prorrogacao\)?|\(?\btempo regulamentar\)?/, () => { prorrogacao = 'sem'; return ''; });
  if (/prorrogac/.test(n)) return null;
  // SuperScore e irmãs escrevem "Team 1" e "Team 2" no lugar do time
  if (!/@(casa|fora)/.test(n)) n = n.replace(/\bteam ([12])\b/, (_, x) => (x === '1' ? '@casa' : '@fora'));
  n = n.replace(/(?:\bno )?\(?\b([12])o? (?:tempo|metade)\)?|(?:\bno )?\(?\b(primeiro|segundo) tempo\)?/, (_, a, b) => { periodo = `${a || (b === 'primeiro' ? 1 : 2)}t`; return ''; })
    .replace(/\(?\b([1-4])o? quarto\)?/, (_, q) => { if (periodo !== 'jogo') return 'dois periodos'; periodo = `${q}q`; return ''; });
  if (esporte === 'futebol' && /q$/.test(periodo)) return null;
  n = n.replace(/\(?\b(?:mais|acima)(?: de)? ?\/ ?(?:menos|abaixo)(?: de)?\)?/, '').replace(/\basiatic[oa]s?\b/, '')
    .replace(/\b(?:no|do|na|da) (?:jogo|partida|encontro)\b/, '').replace(/\s+/g, ' ').replace(/^[\s\-:]+|[\s\-:]+$/g, '').trim();
  const base = { periodo, prorrogacao };
  // A Betaro e as irmãs escrevem "1" e "2" no lugar do time
  const t = n.replace(/^([12])(?: - | )(?=pontos|total|gols|escanteios|cartoes|faltas|chutes)/, (_, x) => (x === '1' ? '@casa ' : '@fora '));
  for (const [conta, re] of CONTAS[esporte]) {
    const c = `(?:${re})`, total = `(?:(?:total(?: de)?|totais) )?${c}(?: totais|: total)?`;
    if (new RegExp(`^${total}$`).test(t)) return { ...base, conta, alvo: 'jogo', forma: 'total' };
    const m = t.match(new RegExp(`^@(casa|fora)(?: ?[-:])? ${total}$`)) || t.match(new RegExp(`^${total}(?: ?[-:])?(?: d[aeo])? @(casa|fora)$`));
    if (m) return { ...base, conta, alvo: m[1], forma: 'total' };
    const padrao = conta === 'gols' || conta === 'pontos';
    const time = t.match(new RegExp(`^${c}: @(casa|fora) \\(total\\)$`)) || (conta === 'gols' && periodo !== 'jogo' && t.match(/^@(casa|fora) total$/));
    if (time) return { ...base, conta, alvo: time[1], forma: 'total' };
    const numerado = t.match(new RegExp(`^total ${c} ([12])$`));
    if (numerado) return { ...base, conta, alvo: numerado[1] === '1' ? 'casa' : 'fora', forma: 'total' };
    if (new RegExp(`^handicap (?:de |em |- )?${c}$|^${c}:? ?-? handicap$`).test(t) || (padrao && /^handicap$/.test(t))) return { ...base, conta, alvo: 'saldo', forma: 'handicap' };
    if (new RegExp(`^1x2 (?:de |- |totais )?${c}$|^${c} ?1x2$|^resultado de ${c}$|^${c}: resultado$`).test(t) || (padrao && /^(?:vencedor|resultado(?: final)?|1x2|ganhador)$/.test(t))) return { ...base, conta, alvo: 'saldo', forma: 'vencedor' };
  }
  if (esporte === 'futebol') {
    if (/^dupla (?:chance|hipotese)$/.test(t)) return { ...base, conta: 'gols', alvo: 'saldo', forma: 'dupla' };
    if (/^empate (?:anula|devolve)(?: a)?(?: aposta)?$/.test(t)) return { ...base, conta: 'gols', alvo: 'saldo', forma: 'anula' };
    if (/^amb[ao]s(?: [ao]s)?(?: equipes| times)? (?:marcam|marcar|marcarem|para marcar)$/.test(t)) return { ...base, conta: 'gols', alvo: 'ambas', forma: 'simnao' };
  }
  return null;
}

const ladoDoTime = (s, times) => {
  const p = plano(s), [casa, fora] = times.map(plano);
  if (p === '1' || p === casa) return 'casa';
  if (p === '2' || p === fora) return 'fora';
  return /^(x|empate)$/.test(p) ? 'x' : null;
};

// Os dois lados da MESMA linha na MESMA casa somam um pouco mais de 100%. Fora disso, entendemos errado.
const fecha = (a, b) => { const s = 1 / a + 1 / b; return s >= 0.99 && s <= 1.35; };
const meia = linha => Math.abs(linha % 1) === 0.5;
// Linha de aposta anda de 0,25 em 0,25. Fora disso, ou gigante, é dado errado: não entra na conta (que passa resultado por resultado).
const LINHA_MAXIMA = 400;
const linhaValida = l => Number.isInteger(l * 4) && Math.abs(l) <= LINHA_MAXIMA;

/** Junta os lados por linha e tira o que não passa na conferência. exigeDois: só vale linha com os dois lados abertos. */
function conferir(escolhas, exigeDois) {
  const linhas = new Map();
  for (const e of escolhas) {
    const l = linhas.get(e.linha) || { acima: [], abaixo: [] };
    l[e.lado].push(e); linhas.set(e.linha, l);
  }
  const boas = [];
  for (const [linha, l] of linhas) {
    if (l.acima.length > 1 || l.abaixo.length > 1) continue; // duas odds para a mesma coisa: não dá para saber qual vale
    const a = l.acima[0], b = l.abaixo[0];
    if (a && b ? !fecha(a.odd, b.odd) : exigeDois || !meia(linha)) continue;
    // Linha inteira ou de ,25/,75 devolve a aposta: só com os dois lados, para não confundir com "exatamente"
    if (a) boas.push(a);
    if (b) boas.push(b);
  }
  // Linha maior paga mais no "acima" e menos no "abaixo". Se não for assim, há dois mercados misturados.
  for (const [lado, sinal] of [['acima', 1], ['abaixo', -1]]) {
    const v = boas.filter(e => e.lado === lado).sort((x, y) => x.linha - y.linha);
    if (v.some((e, i) => i && (e.odd - v[i - 1].odd) * sinal < -0.02 * e.odd)) return [];
  }
  return boas;
}

/**
 * Um mercado de uma casa. selecoes: [{ rotulo, linha?, odd, aberta }]
 * Devolve { chave, conta, alvo, periodo, prorrogacao, nome, escolhas: [{ lado, linha, odd, rotulo }] } ou null.
 */
function lerMercado({ esporte, nome, selecoes, times }) {
  const q = CONTAS[esporte] && entenderNome(nome, esporte, times);
  if (!q || !Array.isArray(selecoes) || !selecoes.length) return null;
  const linhaDe = (s, texto) => {
    const a = numero(texto), b = numero(s.linha);
    if (a !== null && b !== null && Math.abs(Math.abs(a) - Math.abs(b)) > 0.001) return null;
    const l = a ?? b;
    return l !== null && linhaValida(l) ? l : null;
  };
  const sel = (s, lado, linha) => ({ lado, linha: linha === 0 ? 0 : linha, odd: preco(s.odd), rotulo: String(s.rotulo || '').trim(), aberta: s.aberta !== false });
  const out = []; let alvo = q.alvo, escolhas = null;
  const abertas = lista => lista.filter(e => e.aberta && e.odd).map(({ aberta, ...e }) => e);

  if (q.forma === 'total') {
    for (const s of selecoes) {
      const m = plano(s.rotulo).match(/^(mais|menos|acima|abaixo)(?: de)?(?: (\d+(?:[.,]\d+)?))?$/), linha = m && linhaDe(s, m[2]);
      if (!m || linha === null || linha < 0) return null;
      out.push(sel(s, /^(mais|acima)$/.test(m[1]) ? 'acima' : 'abaixo', linha));
    }
    escolhas = conferir(abertas(out), false);
  } else if (q.forma === 'handicap') {
    const lidas = [];
    for (const s of selecoes) {
      const m = String(s.rotulo || '').trim().match(/^(.*?) ?\(([+-]?\d+(?:[.,]\d+)?)\)$/), time = ladoDoTime(m ? m[1] : s.rotulo, times);
      const linha = linhaDe(s, m && m[2]);
      if (time !== 'casa' && time !== 'fora') return null; // tem empate ou é outra coisa
      if (linha === null) return null;
      lidas.push({ s, time, linha });
    }
    // O sinal do visitante pode vir do ponto de vista dele ou do mandante: vale o jeito em que as contas fecham
    const montar = sinal => conferir(abertas(lidas.map(x => (x.time === 'casa' ? sel(x.s, 'acima', -x.linha) : sel(x.s, 'abaixo', sinal * x.linha)))), true);
    const a = montar(1), b = montar(-1);
    const so0 = lista => lista.every(e => e.linha === 0);
    if (a.length && b.length && !(so0(a) && so0(b)) && Math.abs(a.length - b.length) < Math.max(a.length, b.length) / 2) return null;
    escolhas = a.length >= b.length ? a : b;
  } else if (q.forma === 'vencedor') {
    const por = {};
    for (const s of selecoes) { const t = ladoDoTime(s.rotulo, times); if (!t || por[t]) return null; por[t] = s; }
    if (!por.casa || !por.fora) return null;
    if (por.x) {
      // No basquete, resultado com empate só existe no tempo normal
      if (esporte === 'basquete') { if (q.prorrogacao === 'com') return null; q.prorrogacao = 'sem'; }
      const tres = ['casa', 'x', 'fora'].map(t => preco(por[t].odd));
      if (tres.every(Boolean) && tres.reduce((x, o) => x + 1 / o, 0) < 0.99) return null;
      escolhas = abertas([sel(por.casa, 'acima', 0.5), sel(por.fora, 'abaixo', -0.5)]);
      const x = abertas([sel(por.x, 'acima', 0.5)]);
      return final([...escolhas], x);
    }
    // Sem empate só no basquete: no futebol, vencedor de dois lados é "empate anula" com outro nome, e não dá para saber
    if (esporte !== 'basquete') return null;
    escolhas = conferir(abertas([sel(por.casa, 'acima', 0), sel(por.fora, 'abaixo', 0)]), true);
  } else if (q.forma === 'dupla') {
    const feitas = [], empate = [];
    for (const s of selecoes) {
      const lados = plano(s.rotulo) === '12' ? ['casa', 'fora'] : /^(1x|x2)$/.test(plano(s.rotulo)) ? (plano(s.rotulo) === '1x' ? ['casa', 'x'] : ['x', 'fora']) : String(s.rotulo).split(/ ou | \/ /i).map(x => ladoDoTime(x, times));
      const k = lados.length === 2 && lados.every(Boolean) ? [...lados].sort().join('+') : '';
      if (k === 'casa+x') feitas.push(sel(s, 'acima', -0.5));
      else if (k === 'fora+x') feitas.push(sel(s, 'abaixo', 0.5));
      else if (k === 'casa+fora') empate.push(sel(s, 'abaixo', 0.5));
      else return null;
    }
    return final(abertas(feitas), abertas(empate));
  } else if (q.forma === 'anula') {
    const por = selecoes.map(s => ({ s, t: ladoDoTime(s.rotulo, times) }));
    if (por.length !== 2 || por.some(x => x.t !== 'casa' && x.t !== 'fora')) return null;
    escolhas = conferir(abertas(por.map(x => sel(x.s, x.t === 'casa' ? 'acima' : 'abaixo', 0))), true);
  } else if (q.forma === 'simnao') {
    for (const s of selecoes) { const p = plano(s.rotulo); if (p !== 'sim' && p !== 'nao') return null; out.push(sel(s, p === 'sim' ? 'acima' : 'abaixo', 0.5)); }
    escolhas = conferir(abertas(out), false);
  }
  return final(escolhas || [], []);

  function final(principais, empate) {
    const um = (onde, lista) => lista.length ? [{ chave: `${q.conta}|${onde}|${q.periodo}`, conta: q.conta, alvo: onde, periodo: q.periodo, prorrogacao: q.prorrogacao, forma: q.forma, nome: String(nome).trim(), escolhas: lista }] : [];
    const r = [...um(alvo, principais), ...um('empate', empate)];
    return r.length ? r : null;
  }
}

/** Todos os mercados de um jogo. vistos (opcional) recebe o que foi e o que não foi entendido, para o relatório de amostras. */
function lerMercados(brutos, { esporte, mandante, visitante }, vistos) {
  const porChave = new Map(), repetidas = new Set();
  for (const b of brutos || []) {
    if (!b || !b.nome) continue;
    const lidos = lerMercado({ esporte, nome: b.nome, selecoes: b.selecoes, times: [mandante, visitante] });
    if (vistos) vistos.push({ ...b, lidos });
    for (const m of lidos || []) {
      const k = `${m.chave}|${m.prorrogacao}|${m.forma}`;
      if (porChave.has(k)) { // a casa repete o mercado (linha principal e lista completa): junta só as linhas que faltam
        const ja = porChave.get(k);
        for (const e of m.escolhas) {
          const igual = ja.escolhas.find(x => x.lado === e.lado && x.linha === e.linha);
          if (!igual) ja.escolhas.push({ ...e, nome: m.nome });
          else if (igual.odd !== e.odd) repetidas.add(igual); // dois preços para a mesma aposta
        }
      } else porChave.set(k, { ...m, escolhas: [...m.escolhas] });
    }
  }
  return [...porChave.values()].map(m => ({ ...m, escolhas: m.escolhas.filter(e => !repetidas.has(e)) })).filter(m => m.escolhas.length);
}

// ---------- de cada formato de casa ----------
const ESPORTE_V2 = { 66: 'futebol', 67: 'basquete' };
const brutosV2 = markets => (Array.isArray(markets) ? markets : []).map(m => m && ({
  nome: m.name, selecoes: (m.odds || []).map(o => ({ rotulo: o.label, linha: null, odd: o.price, aberta: o.status === undefined || Number(o.status) === 0 }))
}));

const fechado = x => x && (x.suspended === true || x.blocked === true || x.locked === true || x.disabled === true || x.active === false);
// A lista manda { odds: { main: [...] } } e a página do jogo { odds: { grupo: [...] } }: a forma do mercado é a mesma
const brutosMatches = odds => Object.values(odds && typeof odds === 'object' ? odds : {}).flatMap(g => (Array.isArray(g) ? g : [])).filter(Boolean).map(m => ({
  nome: m.name, selecoes: (Array.isArray(m.selections) ? m.selections : []).filter(Boolean).map(s => ({ rotulo: s.name, linha: s.line, odd: s.price, aberta: !fechado(m) && !fechado(s) }))
}));

// ---------- jogo com os times na ordem contrária ----------
const VIRA = { casa: 'fora', fora: 'casa' };
function virar(mercados) {
  return mercados && mercados.map(m => {
    const alvo = VIRA[m.alvo] || m.alvo;
    return {
      ...m, alvo, chave: `${m.conta}|${alvo}|${m.periodo}`,
      escolhas: m.alvo !== 'saldo' ? m.escolhas : m.escolhas.map(e => ({ ...e, lado: e.lado === 'acima' ? 'abaixo' : 'acima', linha: e.linha === 0 ? 0 : -e.linha }))
    };
  });
}

module.exports = { lerMercado, lerMercados, entenderNome, brutosV2, brutosMatches, virar, plano, NOMES, PERIODOS, CONTA_VARIA, ESPORTE_V2 };
