'use strict';

// Unifica o mesmo jogo entre casas para que o agrupamento por nome funcione.
// REGRA DE OURO: só junta quando tem certeza. Na dúvida, não junta.

const JANELA_MS = 5 * 60 * 1000;

const SUFIXOS_SUAVE = new Set([
  'fc', 'sc', 'afc', 'cf', 'ac', 'club', 'clube', 'futebol', 'futbol', 'football',
  'sporting', 'sport', 'united', 'city', 'town', 'rovers', 'athletic', 'ath',
  'nacional', 'rfc', 'ssl', 'and', 'de', 'do', 'da', 'e', 'of', 'the'
]);

const MARCADORES = {
  'f': 'fem', 'fem': 'fem', 'feminino': 'fem', 'feminina': 'fem', 'women': 'fem',
  'womens': 'fem', 'woman': 'fem', 'ladies': 'fem', 'girls': 'fem',
  'u15': 'sub15', 'sub15': 'sub15', 'sub-15': 'sub15', 'sub 15': 'sub15',
  'u17': 'sub17', 'sub17': 'sub17', 'sub-17': 'sub17', 'sub 17': 'sub17',
  'u20': 'sub20', 'sub20': 'sub20', 'sub-20': 'sub20', 'sub 20': 'sub20',
  'u21': 'sub21', 'sub21': 'sub21', 'sub-21': 'sub21', 'sub 21': 'sub21',
  'u23': 'sub23', 'sub23': 'sub23', 'sub-23': 'sub23', 'sub 23': 'sub23',
  'w': 'fem', 'fem.': 'fem', 'u16': 'sub16', 'u18': 'sub18', 'u19': 'sub19', 'sub16': 'sub16', 'sub18': 'sub18', 'sub19': 'sub19',
  'reserves': 'reservas', 'reserve': 'reservas', 'reservas': 'reservas', 'youth': 'base',
  'b': 'b', 'ii': 'ii', '2': 'ii'
};

const EXPANSOES = {
  'man': 'manchester',
  'utd': 'united',
  'tottenham': 'tottenham hotspur',
  'hull': 'hull city',
  'brighton': 'brighton and hove albion'
};

// Palavras que separam clubes da mesma cidade (New York City x New York United)
const DISTINTIVOS = new Set(['city', 'united', 'town', 'rovers', 'athletic', 'sporting', 'sport', 'nacional']);

// Siglas que não mudam o time: FC Penafiel = Penafiel
const NEUTROS = new Set(['fc', 'sc', 'afc', 'cf', 'rfc', 'club', 'clube', 'futebol', 'futbol', 'football']);

function normalizar(txt) {
  return String(txt || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function analisar(nome) {
  const tokens = normalizar(nome).split(' ').filter(Boolean);
  const categoria = new Set();
  const base = [];

  for (const t of tokens) {
    if (MARCADORES[t]) {
      categoria.add(MARCADORES[t]);
      continue;
    }
    base.push(t);
  }

  // Expansões de abreviações (uma palavra isolada ou tokens conhecidos).
  const expandido = [];
  for (const t of base) {
    if (EXPANSOES[t]) {
      for (const p of EXPANSOES[t].split(' ')) expandido.push(p);
    } else {
      expandido.push(t);
    }
  }

  const semSigla = expandido.filter(t => !NEUTROS.has(t));
  if (semSigla.length) expandido.splice(0, expandido.length, ...semSigla);

  const suave = expandido.filter(t => !SUFIXOS_SUAVE.has(t));
  const finalBase = suave.length >= 2 ? suave : expandido;

  return {
    base: finalBase.join(' '),
    tokens: new Set(finalBase),
    distintivos: new Set(expandido.filter(t => DISTINTIVOS.has(t))),
    categoria
  };
}

function categoriasIguais(a, b) {
  if (a.categoria.size === 0 && b.categoria.size === 0) return true;
  if (a.categoria.size !== b.categoria.size) return false;
  for (const c of a.categoria) if (!b.categoria.has(c)) return false;
  return true;
}

function conjuntoIgual(a, b) {
  if (a.tokens.size !== b.tokens.size) return false;
  for (const t of a.tokens) if (!b.tokens.has(t)) return false;
  return true;
}

function contido(a, b) {
  const menor = a.tokens.size <= b.tokens.size ? a : b;
  const maior = menor === a ? b : a;
  for (const t of menor.tokens) if (!maior.tokens.has(t)) return false;
  return true;
}

// 2 = mesmo nome; 1 = um nome é a versão curta do outro; 0 = diferentes
function semelhanca(a, b) {
  const A = typeof a === 'string' ? analisar(a) : a;
  const B = typeof b === 'string' ? analisar(b) : b;
  if (!A || !B || !A.base || !B.base) return 0;
  if (!categoriasIguais(A, B)) return 0;

  // nunca misturar Manchester United com Manchester City
  const temUnitedA = A.tokens.has('united');
  const temCityA = A.tokens.has('city');
  const temUnitedB = B.tokens.has('united');
  const temCityB = B.tokens.has('city');
  if ((temUnitedA && temCityB) || (temCityA && temUnitedB)) return 0;

  const soA = [...A.distintivos].filter(t => !B.distintivos.has(t));
  const soB = [...B.distintivos].filter(t => !A.distintivos.has(t));
  if (soA.length && soB.length) return 0;

  if (conjuntoIgual(A, B)) return soA.length || soB.length ? 1 : 2;

  // um contido no outro, somente se o menor tiver ao menos 2 tokens (evita "sao paulo" x "sao paulo f")
  if (contido(A, B)) {
    const menor = A.tokens.size <= B.tokens.size ? A : B;
    const maior = menor === A ? B : A;
    const sobra = [...maior.tokens].filter(t => !menor.tokens.has(t));
    // "Leeds" = "Leeds United": com uma palavra só, o que sobra tem que ser genérico
    if (menor.tokens.size >= 2 || sobra.every(t => SUFIXOS_SUAVE.has(t))) return 1;
  }

  return 0;
}

function mesmoTime(a, b) {
  return semelhanca(a, b) > 0;
}

// Pelo menos um dos times tem que ser idêntico: um time não joga dois jogos no mesmo horário.
function mesmoJogo(ma, mb, va, vb) {
  const m = semelhanca(ma, mb), v = semelhanca(va, vb);
  return m > 0 && v > 0 && m + v >= 3;
}

function tempoIgual(a, b) {
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  if (!Number.isFinite(ta) || !Number.isFinite(tb)) return false;
  return Math.abs(ta - tb) <= JANELA_MS;
}

function nomeCanonico(a, b) {
  return String(a || '').length >= String(b || '').length ? a : b;
}

function unificar(eventos) {
  const lista = Array.isArray(eventos) ? eventos.filter(Boolean) : [];
  // agrupa por mandato + visitante + horário; união via DSU
  const parent = lista.map((_, i) => i);
  function find(x) {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  }
  function union(a, b) {
    const ra = find(a), rb = find(b);
    if (ra === rb) return;
    parent[rb] = ra;
  }

  const cache = new Map();
  const analise = (nome) => {
    const s = String(nome || '');
    if (!cache.has(s)) cache.set(s, analisar(s));
    return cache.get(s);
  };

  for (let i = 0; i < lista.length; i++) {
    for (let j = i + 1; j < lista.length; j++) {
      const a = lista[i], b = lista[j];
      if (!tempoIgual(a.inicio, b.inicio)) continue;
      if (find(i) === find(j)) continue;
      const ma = analise(a.mandante); const mb = analise(b.mandante);
      const va = analise(a.visitante); const vb = analise(b.visitante);
      // casas diferentes (não junta duas linhas da mesma casa no mesmo jogo)
      const casasA = a.casa, casasB = b.casa;
      if (casasA === casasB) continue;
      // verifica orientação: mandante com mandante e visitante com visitante
      const okDireto = mesmoJogo(ma, mb, va, vb);
      if (!okDireto) continue;
      // garante que as casas do grupo não repetem
      const grupoI = [];
      for (let k = 0; k < lista.length; k++) if (find(k) === find(i)) grupoI.push(lista[k]);
      const grupoJ = [];
      for (let k = 0; k < lista.length; k++) if (find(k) === find(j)) grupoJ.push(lista[k]);
      const casasI = new Set(grupoI.map(e => e.casa));
      const casasJ = new Set(grupoJ.map(e => e.casa));
      let conflito = false;
      for (const c of casasJ) if (casasI.has(c)) { conflito = true; break; }
      if (conflito) continue;
      union(i, j);
    }
  }

  // agrupa por raiz
  const grupos = new Map();
  for (let i = 0; i < lista.length; i++) {
    const r = find(i);
    if (!grupos.has(r)) grupos.set(r, []);
    grupos.get(r).push(lista[i]);
  }

  const out = [];
  for (const grupo of grupos.values()) {
    // nome canônico = o mais longo entre todos os nomes (mandante e visitante)
    let mandante = grupo[0].mandante;
    let visitante = grupo[0].visitante;
    for (const e of grupo) {
      if (String(e.mandante || '').length > String(mandante || '').length) mandante = e.mandante;
      if (String(e.visitante || '').length > String(visitante || '').length) visitante = e.visitante;
    }
    const nome = `${mandante} x ${visitante}`;
    // mandante, visitante e horário na chave: ida e volta são jogos diferentes
    const chave = `${normalizar(mandante)} x ${normalizar(visitante)} ${grupo.map(e => e.inicio).sort()[0]}`;
    for (const e of grupo) {
      out.push({ ...e, mandante, visitante, nome, chave });
    }
  }

  return out;
}

module.exports = { unificar, mesmoTime, analisar, normalizar };
