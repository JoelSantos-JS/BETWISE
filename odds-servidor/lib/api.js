'use strict';
// API que o BetWise lê. Só leitura, sempre JSON.
const { createHash, timingSafeEqual } = require('node:crypto');
const { chaveEvento } = require('./util');
const { listaJogos, montarComparador, montarSurebets, melhoresPorResultado } = require('./odds');
const { LIGAS, nomeDaLiga } = require('./ligas');
const { VALIDADE_MS } = require('./datasource');

const hash = s => createHash('sha256').update(String(s)).digest();
function autorizado(cabecalho, token) {
  const m = /^Bearer (.+)$/.exec(cabecalho || '');
  return Boolean(m) && timingSafeEqual(hash(m[1]), hash(token));
}

function responder(rota, q, fonte) {
  const ok = corpo => ({ status: 200, corpo });
  const eventos = () => fonte.eventos();
  const atualizado = () => fonte.relatorio().atualizado || null;
  // A coleta parou: as odds velhas já foram descartadas, e a tela precisa dizer isso em vez de "nenhuma"
  const parada = () => !(Date.now() - Date.parse(atualizado()) <= VALIDADE_MS);

  if (rota === '/api/v1/estado') {
    const rel = Object.fromEntries((fonte.relatorio().relatorio || []).map(r => [r.casa, r]));
    const sup = Object.fromEntries((fonte.superodds().casas || []).map(c => [c.id, c]));
    return ok({
      agora: Date.now(), atualizado: atualizado(),
      casas: fonte.casas().map(c => ({
        id: c.id, nome: c.nome, site: c.site, ativa: Boolean(c.coleta), motivo: c.motivo || null,
        jogos: (rel[c.id] || {}).eventos || 0, erro: c.coleta ? (rel[c.id] || {}).erro || null : null,
        superodds: sup[c.id] ? { idade: sup[c.id].idade, erro: sup[c.id].erro, pronta: sup[c.id].pronta } : null
      }))
    });
  }
  if (rota === '/api/v1/superodds') return ok(fonte.superodds());
  if (rota === '/api/v1/surebets') {
    const nomes = Object.fromEntries(fonte.casas().map(c => [c.id, c.nome]));
    const surebets = montarSurebets(eventos(), { minROI: 0 }).map(s => ({ ...s, pernas: s.pernas.map(p => ({ ...p, casaNome: nomes[p.casa] || p.casa })) }));
    return ok({ atualizado: atualizado(), parada: parada(), surebets });
  }
  if (rota === '/api/v1/jogos') {
    const nomes = Object.fromEntries(fonte.casas().map(c => [c.id, c.nome]));
    const todos = listaJogos(eventos());
    const ligas = LIGAS.map(l => ({ id: l.id, nome: l.nome, total: todos.filter(j => j.ligaId === l.id).length }));
    const liga = q.get('liga');
    return ok({
      atualizado: atualizado(), parada: parada(), ligas,
      jogos: todos.filter(j => !liga || j.ligaId === liga).map(j => {
        const m = melhoresPorResultado(j.eventos);
        const S = m.every(x => x.odd) ? m.reduce((a, x) => a + 1 / x.odd, 0) : null;
        return {
          id: j.id, nome: j.nome, ligaId: j.ligaId, liga: nomeDaLiga(j.ligaId), inicio: j.inicio, casas: j.casas,
          melhores: Object.fromEntries(m.map(x => [x.r, x.odd ? { odd: x.odd, casa: x.casa, casaNome: nomes[x.casa] || x.casa } : null])),
          sure: S ? (1 / S - 1) * 100 : null
        };
      })
    });
  }
  if (rota === '/api/v1/jogo') {
    const id = q.get('id') || '';
    if (parada()) return ok({ atualizado: atualizado(), parada: true, casasNomes: {}, jogo: null });
    const comp = montarComparador(id, eventos().filter(e => chaveEvento(e) === id));
    if (!comp) return { status: 404, corpo: { erro: 'jogo_nao_encontrado' } };
    const nomes = Object.fromEntries(fonte.casas().map(c => [c.id, c.nome]));
    return ok({ atualizado: atualizado(), parada: false, casasNomes: nomes, jogo: comp });
  }
  return { status: 404, corpo: { erro: 'nao_encontrado' } };
}

module.exports = { responder, autorizado };
