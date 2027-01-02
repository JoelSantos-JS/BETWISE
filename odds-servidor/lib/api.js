'use strict';
// API que o BetWise lê. Só leitura, sempre JSON.
const { createHash, timingSafeEqual } = require('node:crypto');
const { chaveEvento } = require('./util');
const { listaJogos, gruposDoCache, montarComparador, montarSurebets, montarDuplos, melhoresPorResultado } = require('./odds');
const { reencontrar } = require('./times');
const { linkDaCasa } = require('./links');
const { LIGAS, nomeDaLiga } = require('./ligas');
const { VALIDADE_MS } = require('./datasource');
const { montarPares } = require('./pares');
const { NOMES } = require('./mercados');
const { montarSugestoes } = require('./sugestoes');

const hash = s => createHash('sha256').update(String(s)).digest();
function autorizado(cabecalho, token) {
  const m = /^Bearer (.+)$/.exec(cabecalho || '');
  return Boolean(m) && timingSafeEqual(hash(m[1]), hash(token));
}

const contas = new WeakMap(); // fonte -> { casas de fora -> { em, valor } }
function lembrar(fonte, chave, fazer) {
  const dela = contas.get(fonte) || new Map(), agora = Date.now(), j = dela.get(chave);
  if (j && agora - j.em < 5000) return j.valor;
  for (const [k, v] of dela) if (agora - v.em >= 5000) dela.delete(k);
  const valor = fazer(); dela.set(chave, { em: Date.now(), valor }); contas.set(fonte, dela);
  return valor;
}

function responder(rota, q, fonte) {
  const ok = corpo => ({ status: 200, corpo: { agora: Date.now(), ...corpo } });
  const eventos = () => fonte.eventos();
  const atualizado = () => fonte.relatorio().atualizado || null;
  const relatorio = () => fonte.relatorio().relatorio || [];
  // A coleta parou: as odds velhas já foram descartadas, e a tela precisa dizer isso em vez de "nenhuma".
  // A busca pode ter rodado agora mesmo com todas as casas falhando: isso também é coleta parada.
  const parada = () => {
    if (!(Date.now() - Date.parse(atualizado()) <= VALIDADE_MS)) return true;
    const rel = relatorio().filter(r => r.ultimaBoa !== undefined);
    return rel.length > 0 && !rel.some(r => Date.now() - r.ultimaBoa <= VALIDADE_MS);
  };
  // Casas em pausa agora: a odd delas é a última que mandaram
  const pausaAte = Object.fromEntries(relatorio().filter(r => r.pausaAte > Date.now()).map(r => [r.casa, r.pausaAte]));
  const emPausa = id => Boolean(pausaAte[id]);
  const casaPor = Object.fromEntries(fonte.casas().map(c => [c.id, c]));
  const nome = id => (casaPor[id] || {}).nome || id;
  const completar = desde => s => ({
    ...s, desde: desde[s.id] || null,
    pernas: s.pernas.map(p => ({ ...p, casaNome: nome(p.casa), iguais: p.iguais.map(nome), emPausa: emPausa(p.casa), ...linkDaCasa(casaPor[p.casa], fonte.semJogo ? null : p.eventoId) }))
  });

  // O que cada casa mandou além do resultado: quantos jogos e quais contas
  const mercadosLidos = grupos => {
    const por = new Map();
    for (const g of grupos) for (const e of g.eventos) if ((e.mercados || []).length) {
      const k = `${e.casa}|${g.esporte}`, x = por.get(k) || { casa: e.casa, nome: nome(e.casa), esporte: g.esporte, jogos: 0, tipos: new Set() };
      x.jogos++; for (const m of e.mercados) x.tipos.add(m.alvo === 'saldo' ? 'handicap' : m.alvo === 'ambas' ? 'ambas marcam' : m.alvo === 'empate' ? 'dupla chance' : NOMES[m.conta]);
      por.set(k, x);
    }
    return [...por.values()].map(x => ({ ...x, tipos: [...x.tipos].sort() })).sort((a, b) => a.esporte.localeCompare(b.esporte) * -1 || b.jogos - a.jogos);
  };

  if (rota === '/api/v1/estado') {
    const rel = Object.fromEntries(relatorio().map(r => [r.casa, r]));
    const agora = Date.now(), valendo = {}, velhas = {};
    for (const e of eventos()) { valendo[e.casa] = (valendo[e.casa] || 0) + 1; if (e.lido) velhas[e.casa] = Math.max(velhas[e.casa] || 0, agora - e.lido); }
    const sup = Object.fromEntries((fonte.superodds().casas || []).map(c => [c.id, c]));
    return ok({
      atualizado: atualizado(), coletaParada: parada(),
      casas: fonte.casas().map(c => {
        const r = rel[c.id];
        return {
          id: c.id, nome: c.nome, site: c.site, ativa: Boolean(c.coleta), motivo: c.motivo || null,
          // Com odds guardadas, conta só as que ainda valem neste momento
          jogos: r && r.guardados ? valendo[c.id] || 0 : (r || {}).eventos || 0, erro: c.coleta ? (r || {}).erro || null : null,
          leitura: c.coleta && r ? {
            idade: r.ultimaBoa ? Date.now() - r.ultimaBoa : null, lidos: r.lidos ?? null, emComum: r.emComum ?? null, comPA: r.comPA ?? null,
            aviso: r.aviso || null, pausaAte: r.pausaAte || null, guardados: r.guardados ? valendo[c.id] || 0 : 0, maisVelha: r.guardados ? velhas[c.id] || null : null
          } : null,
          superodds: sup[c.id] ? { idade: sup[c.id].idade, erro: sup[c.id].erro, pronta: sup[c.id].pronta } : null
        };
      })
    });
  }
  if (rota === '/api/v1/superodds') return { status: 200, corpo: { ...fonte.superodds(), enviado: Date.now() } };
  if (rota === '/api/v1/surebets') {
    // fora=id,id: casas em que a pessoa não aposta. A conta é refeita com as que sobram.
    const fora = new Set((q.get('fora') || '').split(',').filter(Boolean));
    const todos = eventos(), usados = todos.filter(e => !fora.has(e.casa));
    const jogos = {};
    for (const e of todos) jogos[e.casa] = (jogos[e.casa] || 0) + 1;
    const completa = completar(fonte.relatorio().desde || {});
    const grupos = fonte.grupos ? fonte.grupos(usados, { fora }) : [];
    // A conta pesa quando há muitas páginas lidas: pedidos iguais em 5 s usam a mesma
    const pares = lembrar(fonte, [...fora].sort().join(), () => montarPares(grupos.map(g => ({ ...g, eventos: g.eventos.map(e => ({ ...e, ligaNome: nomeDaLiga(e.ligaId) })) })), casaPor));
    const par = p => ({ ...completa(p), pernas: completa(p).pernas.map(l => ({ ...l, ...linkDaCasa(casaPor[l.casa], fonte.semJogo ? null : l.eventoId, p.esporte) })) });
    return ok({
      mercados: { surebets: pares.surebets.map(par), intervalos: pares.intervalos.map(par), conferir: pares.conferir.map(par), lidos: mercadosLidos(grupos) },
      atualizado: atualizado(), parada: parada(),
      casas: fonte.casas().filter(c => c.coleta).map(c => ({ id: c.id, nome: c.nome, jogos: jogos[c.id] || 0 })),
      surebets: montarSurebets(usados).map(completa),
      duplos: montarDuplos(usados).slice(0, 40).map(completa)
    });
  }
  if (rota === '/api/v1/sugestoes') {
    const jogos = lembrar(fonte, 'sugestoes', () => montarSugestoes(fonte.grupos ? fonte.grupos(eventos(), {}) : [], { jogadores: fonte.jogadores, ligaDe: e => nomeDaLiga(e.ligaId) || e.liga || '' }));
    return ok({
      atualizado: atualizado(), parada: parada(),
      jogos: jogos.map(j => ({ ...j, entradas: j.entradas.map(({ eventoId, ...x }) => ({ ...x, casaNome: nome(x.casa), iguais: x.iguais.map(nome), porCasa: x.porCasa.filter(([c]) => !emPausa(c)).map(([c, ...resto]) => [nome(c), ...resto]), emPausa: emPausa(x.casa), justa: x.justa && { odd: x.justa.odd, fonte: nome(x.justa.casa) }, ...linkDaCasa(casaPor[x.casa], fonte.semJogo ? null : eventoId, j.esporte) })) }))
    });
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
    const todos = eventos();
    let lista = todos.filter(e => chaveEvento(e) === id);
    if (!lista.length) {
      const j = reencontrar(id, [...gruposDoCache(todos).values()].map(l => l[0]));
      if (j) lista = todos.filter(e => chaveEvento(e) === chaveEvento(j));
    }
    const comp = montarComparador(lista.length ? chaveEvento(lista[0]) : id, lista);
    if (!comp) return { status: 404, corpo: { erro: 'jogo_nao_encontrado' } };
    const completa = completar(fonte.relatorio().desde || {});
    const jogo = {
      ...comp, sureBets: comp.sureBets.map(completa), duplos: comp.duplos.map(completa),
      linhas: comp.linhas.map(l => ({ ...l, emPausa: emPausa(l.casa), ...linkDaCasa(casaPor[l.casa], fonte.semJogo ? null : l.eventoId) }))
    };
    return ok({ atualizado: atualizado(), parada: false, casasNomes: Object.fromEntries(fonte.casas().map(c => [c.id, c.nome])), jogo });
  }
  return { status: 404, corpo: { erro: 'nao_encontrado' } };
}

module.exports = { responder, autorizado };
