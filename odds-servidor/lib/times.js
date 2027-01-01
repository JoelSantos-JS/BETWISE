'use strict';

// Unifica o mesmo jogo entre casas para que o agrupamento por nome funcione.
// REGRA DE OURO: só junta quando tem certeza. Na dúvida, não junta.

const { classificar } = require('./ligas');
const { virar } = require('./mercados');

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
  'jong': 'reservas', 'castilla': 'reservas', 'primavera': 'base',
  'srl': 'simulado', 'esoccer': 'simulado', 'esports': 'simulado', 'cyber': 'simulado', 'virtual': 'simulado', 'simulated': 'simulado', 'simulado': 'simulado',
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
const NEUTROS = new Set([
  'fc', 'sc', 'afc', 'cf', 'rfc', 'club', 'clube', 'futebol', 'futbol', 'football',
  'ac', 'as', 'cd', 'cs', 'gd', 'sl', 'ssc', 'ud', 'rcd', 'ogc', 'cp', 'calcio', 'vfb', 'tsg'
]);

// Nomes diferentes do MESMO time nas ligas que o painel lê. A chave é o nome já sem acento e sem sigla.
// Só entra aqui o que não deixa dúvida: "Vitória" (BA) e "Vitória de Guimarães", por exemplo, ficam separados.
const APELIDOS = {
  psg: ['paris saint germain', 'paris st germain', 'paris sg'],
  inter: ['inter milan', 'internazionale', 'internazionale milano', 'inter de milao'],
  milan: ['milan ac'],
  'sporting lisboa': ['sporting', 'sporting lisbon', 'sporting de portugal', 'sporting portugal'],
  'sporting braga': ['braga'],
  estoril: ['estoril praia'],
  lyon: ['olympique lyonnais', 'olympique lyon', 'olympique de lyon'],
  marseille: ['olympique marseille', 'olympique de marseille', 'marselha'],
  brest: ['stade brestois', 'stade brestois brest', 'stade brestois 29'],
  rennes: ['stade rennais', 'stade rennes'],
  monza: ['monza brianza'],
  verona: ['hellas verona'],
  celta: ['celta de vigo', 'celta vigo'],
  alaves: ['deportivo alaves'],
  betis: ['real betis', 'real betis balompie'],
  'athletic bilbao': ['atletico de bilbao', 'atletico bilbao', 'athletic de bilbao'],
  'atletico madrid': ['atletico de madrid'],
  'atletico mg': ['atletico mineiro'],
  'athletico pr': ['athletico paranaense', 'atletico paranaense', 'atletico pr'],
  'america mg': ['america mineiro'],
  bragantino: ['red bull bragantino', 'rb bragantino'],
  vasco: ['vasco da gama'],
  'bayern munich': ['bayern', 'bayern munchen', 'bayern munique', 'bayern de munique'],
  leverkusen: ['bayer leverkusen', 'bayer 04 leverkusen'],
  dortmund: ['borussia dortmund'],
  monchengladbach: ['borussia monchengladbach', 'gladbach', 'm gladbach'],
  cologne: ['koln', 'colonia', '1 koln'],
  hamburg: ['hamburgo', 'hamburger sv', 'hamburger'],
  leipzig: ['rb leipzig'],
  mainz: ['mainz 05'],
  schalke: ['schalke 04'],
  psv: ['psv eindhoven'],
  nijmegen: ['nec nijmegen', 'nec'],
  'den haag': ['ado den haag'],
  wolverhampton: ['wolves', 'wolverhampton wanderers'],
  nottingham: ['nottingham forest', 'nottm forest'],
  tijuana: ['xolos de tijuana', 'xolos tijuana', 'xolos'],
  tigres: ['tigres uanl'],
  pumas: ['pumas unam'],
  guadalajara: ['chivas guadalajara', 'chivas'],
  toluca: ['deportivo toluca'],
  'la galaxy': ['los angeles galaxy'],
  lafc: ['los angeles']
};
const DE_APELIDO = new Map(Object.entries(APELIDOS).flatMap(([certo, outros]) => outros.map(o => [o, certo])));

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
  const texto = String(nome || '')
    .replace(/(?<![\p{L}\d])(?:\p{L}\.\s*){2,}/gu, m => m.replace(/[.\s]/g, '') + ' ') // "F.C." é FC, não feminino
    .replace(/\b(?:sub|under|u)[\s-]*(\d{2})\b/gi, 'sub$1');                               // "Sub 20", "Sub-20", "U-20"
  const tokens = normalizar(texto).split(' ').filter(Boolean);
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

  const apelido = DE_APELIDO.get(expandido.join(' '));
  if (apelido) expandido.splice(0, expandido.length, ...apelido.split(' '));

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

// O nome que mais casas usam; no empate, o mais longo.
function nomeCanonico(nomes) {
  const vezes = new Map();
  for (const n of nomes) vezes.set(n, (vezes.get(n) || 0) + 1);
  return [...vezes].sort((a, b) => b[1] - a[1] || String(b[0] || '').length - String(a[0] || '').length || (a[0] < b[0] ? -1 : 1))[0][0];
}

// Feminino, base, reservas e jogo simulado às vezes só aparecem no nome da liga.
const comLiga = (time, daLiga) => (daLiga.size ? { ...time, categoria: new Set([...time.categoria, ...daLiga]) } : time);
const DA_LIGA = new Set(['fem', 'reservas', 'base', 'simulado', 'sub15', 'sub16', 'sub17', 'sub18', 'sub19', 'sub20', 'sub21', 'sub23']);

// Duas ligas conhecidas e diferentes nunca são o mesmo jogo. Se uma é desconhecida, só vale nome idêntico
// dos dois lados, ou a mesma liga escrita mais curta ("Premier League" sem o país).
function ligasCombinam(a, b, nota) {
  if (a.liga && b.liga) return a.liga === b.liga;
  if (nota >= 4) return true;
  const [menor, maior] = a.palavras.length <= b.palavras.length ? [a, b] : [b, a];
  return menor.palavras.every(p => maior.palavras.includes(p));
}

const trocar = odds => ({ ...odds, 1: odds['2'], 2: odds['1'] });
// Total de um time, handicap e resultado dos outros mercados trocam de lado junto com o 1/X/2
const trocarJogo = e => ({ odds: trocar(e.odds || {}), ...(e.mercados && { mercados: virar(e.mercados) }) });

function unificar(eventos) {
  const lista = Array.isArray(eventos) ? eventos.filter(Boolean) : [];
  const parent = lista.map((_, i) => i);
  const membros = lista.map((_, i) => [i]);
  function find(x) {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  }
  // Junta dois grupos, a não ser que uma casa fique com duas linhas no mesmo jogo
  function union(a, b) {
    const ra = find(a), rb = find(b);
    if (ra === rb) return false;
    const casas = new Set(membros[ra].map(i => lista[i].casa));
    if (membros[rb].some(i => casas.has(lista[i].casa))) return false;
    parent[rb] = ra;
    membros[ra].push(...membros[rb]);
    membros[rb] = [];
    return true;
  }

  const cache = new Map();
  const analise = nome => {
    const s = String(nome || '');
    if (!cache.has(s)) cache.set(s, analisar(s));
    return cache.get(s);
  };
  const dados = lista.map(e => {
    // Sem letras soltas: "Grupo F" não é feminino
    const daLiga = new Set([...analise(String(e.liga || '').replace(/(?<![\p{L}\d])\p{L}(?![\p{L}\d])/gu, ' ')).categoria].filter(c => DA_LIGA.has(c)));
    return {
      t: Date.parse(e.inicio), liga: classificar(e.liga, e.casa), palavras: normalizar(e.liga).split(' ').filter(Boolean),
      m: comLiga(analise(e.mandante), daLiga), v: comLiga(analise(e.visitante), daLiga)
    };
  });

  // Só compara jogos dentro da janela de horário. Os pares mais certos juntam primeiro.
  const ordem = lista.map((_, i) => i).filter(i => Number.isFinite(dados[i].t)).sort((a, b) => dados[a].t - dados[b].t || a - b);
  const pares = [], invertidos = [];
  for (let x = 0; x < ordem.length; x++) {
    for (let y = x + 1; y < ordem.length; y++) {
      const i = Math.min(ordem[x], ordem[y]), j = Math.max(ordem[x], ordem[y]), a = dados[i], b = dados[j];
      if (Math.abs(b.t - a.t) > JANELA_MS) break;
      if (lista[i].casa === lista[j].casa) continue; // casas diferentes: não junta duas linhas da mesma casa
      const m = semelhanca(a.m, b.m), v = m && semelhanca(a.v, b.v), nota = m && v ? m + v : 0;
      if (nota >= 3 && ligasCombinam(a, b, nota)) pares.push({ i, j, nota: nota * 2 + (a.liga && a.liga === b.liga ? 1 : 0) });
      // Campo neutro: a outra casa pode pôr os times na ordem contrária. Só com os dois nomes idênticos.
      else if (!nota && semelhanca(a.m, b.v) === 2 && semelhanca(a.v, b.m) === 2 && ligasCombinam(a, b, 4)) invertidos.push({ i, j });
    }
  }
  pares.sort((p, q) => q.nota - p.nota || p.i - q.i || p.j - q.j);
  for (const { i, j } of pares) union(i, j);

  // O grupo menor vira para a ordem do maior: a odd do "1" de uma casa é a do "2" da outra
  const virado = new Set();
  for (const { i, j } of invertidos) {
    const ri = find(i), rj = find(j);
    if (ri === rj || virado.has(i) !== virado.has(j)) continue;
    const [maior, menor] = membros[ri].length >= membros[rj].length ? [ri, rj] : [rj, ri];
    const vira = [...membros[menor]];
    if (union(maior, menor)) for (const k of vira) { if (virado.has(k)) virado.delete(k); else virado.add(k); }
  }

  const grupos = new Map();
  for (let i = 0; i < lista.length; i++) {
    const r = find(i);
    if (!grupos.has(r)) grupos.set(r, []);
    const e = lista[i];
    grupos.get(r).push(virado.has(i) ? { ...e, mandante: e.visitante, visitante: e.mandante, ...trocarJogo(e), invertido: true } : e);
  }

  const out = [], usadas = new Map();
  for (const grupo of grupos.values()) {
    const mandante = nomeCanonico(grupo.map(e => e.mandante)), visitante = nomeCanonico(grupo.map(e => e.visitante));
    const nome = `${mandante} x ${visitante}`;
    // mandante, visitante e horário na chave: ida e volta são jogos diferentes
    let chave = `${normalizar(mandante)} x ${normalizar(visitante)} ${grupo.map(e => e.inicio).sort()[0]}`;
    // Dois jogos separados com nome e horário iguais (feminino sem aviso, linha repetida) não podem dividir a chave
    const n = (usadas.get(chave) || 0) + 1;
    usadas.set(chave, n);
    if (n > 1) chave += ` #${n}`;
    for (const e of grupo) out.push({ ...e, mandante, visitante, nome, chave });
  }
  return out;
}

// Desfaz a junção: devolve o jogo como a casa manda, para juntar de novo com uma leitura nova.
function comoNaCasa({ chave, ligaId, invertido, ...e }) {
  if (!invertido) return e;
  return { ...e, mandante: e.visitante, visitante: e.mandante, nome: `${e.visitante} x ${e.mandante}`, ...trocarJogo(e) };
}

// O nome de um jogo pode mudar de uma leitura para a outra: acha de novo pelo horário e pelos times.
function reencontrar(id, jogos) {
  const m = String(id || '').match(/^(.+?) x (.+) (\d{4}-\d\d-\d\dT[\d:.]+Z)(?: #\d+)?$/);
  if (!m) return null;
  const a = analisar(m[1]), b = analisar(m[2]);
  const iguais = jogos.filter(j => tempoIgual(j.inicio, m[3]) && mesmoJogo(a, analisar(j.mandante), b, analisar(j.visitante)));
  return iguais.length === 1 ? iguais[0] : null;
}

module.exports = { comoNaCasa, unificar, reencontrar, mesmoTime, analisar, normalizar };
