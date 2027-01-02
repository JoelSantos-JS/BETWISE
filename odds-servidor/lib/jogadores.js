'use strict';
// Linhas de jogador da NBA ("Norman Powell mais de 17,5 pontos"), tiradas das MESMAS páginas que a estante já recebe: nenhum pedido a mais.
// Fica separado de mercados.js de propósito: nas surebets, linha de jogador não entra.
//
// REGRA DE OURO (a mesma): mercado com qualquer pedaço desconhecido fica de fora. "1º Quarto - Pontos" não é "Pontos".
const { brutosV2, brutosMatches, plano } = require('./mercados');

const VALIDADE_MS = 6 * 60e3; // a mesma das odds comuns
const MAXIMO = 200;

const PARTES = [
  ['pts', /^(pts|pontos)$/], ['reb', /^(reb|rebotes|ressaltos)$/], ['ast', /^(ast|assistencias)$/],
  ['tres', /^(?:(?:cestas|arremessos|bolas) de (?:3|tres)(?: pontos)?|3pt|3pts)(?: (?:convertid[ao]s|conseguid[ao]s))?$/],
  ['blk', /^(blocks|bloqueios|tocos)$/], ['stl', /^(steals|roubos)(?: de bola)?$/]
];
// Como o BetWise chama cada conta (src/lib/props/model.ts)
const CONTAS = { pts: 'points', reb: 'rebounds', ast: 'assists', tres: 'threes', blk: 'blocks', stl: 'steals', 'pts+reb': 'pr', 'pts+ast': 'pa', 'reb+ast': 'ra', 'pts+reb+ast': 'pra' };

/** "Pts-Reb (incluindo Prorrogação)" -> "pr". null quando não é a conta do jogo inteiro. */
function contaDe(texto) {
  const t = plano(texto).replace(/\((?:incluindo|inclui|com)(?: a)? prorrogacao\)|\(?\bmais(?: de)? ?\/ ?menos(?: de)?\)?/g, ' ').replace(/\./g, '').replace(/\s+/g, ' ').trim();
  const achadas = t.split(/\s*(?:,|\+|-|\be\b)\s*/).filter(Boolean).map(p => (PARTES.find(([, re]) => re.test(p)) || [])[0]);
  if (!achadas.length || !achadas.every(Boolean) || new Set(achadas).size !== achadas.length) return null;
  return CONTAS[PARTES.map(([p]) => p).filter(p => achadas.includes(p)).join('+')] || null;
}

const numero = v => { if (v === null || v === undefined || v === '') return null; const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };
const JOGADOR = /^(.+?) \(([A-Z]{2,4})\)/;
// "J. Williams" pode ser mais de um: só nome completo
const completo = nome => !/^\S\.? /.test(nome) && / /.test(nome.trim());

/** brutos (o formato de mercados.js) -> [{ jogador, sigla, conta, linha, lado, odd, nome, rotulo }] */
function lerJogadores(brutos) {
  const por = new Map(), ruins = new Set();
  for (const b of brutos || []) {
    if (!b || !b.nome || !Array.isArray(b.selecoes)) continue;
    const noMercado = String(b.nome).trim().match(JOGADOR); // "Norman Powell (CHI) Pontos", com "Mais de" em cada lado
    const conta = contaDe(noMercado ? String(b.nome).trim().slice(noMercado[0].length) : b.nome);
    if (!conta) continue;
    for (const s of b.selecoes) {
      const rotulo = String((s && s.rotulo) || '').trim(), quem = noMercado || rotulo.match(JOGADOR);
      if (!quem || !completo(quem[1])) continue;
      const m = plano(noMercado ? rotulo : rotulo.slice(quem[0].length)).match(/^(mais|menos)(?: de)?(?: (\d+(?:[.,]\d+)?))?$/);
      const a = m && numero(m[2]), c = m && numero(s.linha), linha = a ?? c, odd = numero(s.odd);
      if (!m || linha === null || (a !== null && c !== null && a !== c) || Math.abs(linha % 1) !== 0.5) continue; // só meia linha: sem devolução
      if (s.aberta === false || !(odd > 1)) continue;
      const lado = m[1] === 'mais' ? 'acima' : 'abaixo', k = `${plano(quem[1])}|${conta}|${linha}|${lado}`, ja = por.get(k);
      if (ja && ja.odd !== odd) ruins.add(k); // dois preços para a mesma aposta
      else if (!ja) por.set(k, { jogador: quem[1].trim(), sigla: quem[2], conta, linha, lado, odd, nome: String(b.nome).trim(), rotulo });
    }
  }
  // Os dois lados da mesma linha somam um pouco mais de 100%. Fora disso, entendemos errado.
  const bom = (e, k) => {
    if (ruins.has(k)) return false;
    const outro = por.get(k.replace(/\|[a-z]+$/, e.lado === 'acima' ? '|abaixo' : '|acima'));
    if (!outro) return true;
    const s = 1 / e.odd + 1 / outro.odd;
    return s >= 0.99 && s <= 1.35;
  };
  return [...por].filter(([k, e]) => bom(e, k)).map(([, e]) => e);
}

/** A mesma estante, que também guarda as linhas de jogador das páginas que passam por ela. */
function comJogadores(estante, { agora = Date.now } = {}) {
  const guardados = new Map(); // casa:id -> { lido, linhas }
  const guardar = (pagina, brutos) => {
    if (!pagina || pagina.esporte !== 'basquete') return pagina;
    const linhas = lerJogadores(brutos);
    guardados.delete(pagina.id);
    if (linhas.length) guardados.set(pagina.id, { lido: agora(), linhas });
    for (const [k, v] of guardados) if (agora() - v.lido > VALIDADE_MS) guardados.delete(k);
    while (guardados.size > MAXIMO) guardados.delete(guardados.keys().next().value);
    return pagina;
  };
  return {
    ...estante,
    // parcial = item da lista, que não traz jogador: não apaga o que veio da página
    doV2: (casa, id, evento, oferta, parcial) => { const p = estante.doV2(casa, id, evento, oferta, parcial); return parcial ? p : guardar(p, brutosV2(evento && evento.markets)); },
    doMatches: (casa, id, d, extra, parcial) => { const p = estante.doMatches(casa, id, d, extra, parcial); return parcial ? p : guardar(p, brutosMatches(d && d.odds)); },
    /** As linhas de jogador de um jogo numa casa, ou null. */
    jogadores: id => { const g = guardados.get(id); return g && agora() - g.lido <= VALIDADE_MS ? g : null; }
  };
}

module.exports = { lerJogadores, contaDe, comJogadores };
