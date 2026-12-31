'use strict';
// Coleta real das casas + unificação + cache.
const fs = require('node:fs');
const path = require('node:path');
const { readJSON, writeJSON, ROOT } = require('./util');
const { buscarCasa } = require('./adaptadores');
const { unificar } = require('./times');
const { soPrincipais } = require('./ligas');

function lerConfig() {
  return readJSON(path.join(ROOT, 'casas.json'), { casas: [] });
}

function lerOddsFabrica() {
  const arquivo = path.join(ROOT, 'data', 'odds.json');
  const data = readJSON(arquivo, { eventos: [] });
  const casas = lerConfig().casas.map(c => c.id);
  const porCasa = {};
  for (const c of casas) porCasa[c] = [];
  for (const e of (data.eventos || [])) {
    const casa = e.casa;
    if (!casa) continue;
    if (!porCasa[casa]) porCasa[casa] = [];
    porCasa[casa].push(e);
  }
  return { eventos: data.eventos || [], porCasa, atualizado: data.atualizado || null, relatorio: data.relatorio || [] };
}

function lerRelatorio() {
  try {
    return readJSON(path.join(ROOT, 'data', 'odds.json'), { relatorio: [], atualizado: null });
  } catch (e) {
    return { relatorio: [], atualizado: null };
  }
}

async function buscarTodas(casas) {
  const resultados = await Promise.all(casas.map(async c => {
    try {
      const r = await buscarCasa(c);
      return { casa: c.id, nome: c.nome, eventos: r.eventos || [], erro: r.erro || null };
    } catch (e) {
      return { casa: c.id, nome: c.nome, eventos: [], erro: String(e && e.message ? e.message : e) };
    }
  }));

  const todos = soPrincipais(unificar(resultados.flatMap(r => r.eventos)));
  const rel = resultados.map(r => ({
    casa: r.casa,
    nome: r.nome,
    eventos: todos.filter(e => e.casa === r.casa).length,
    obtido: r.eventos.length > 0,
    erro: r.erro || null
  }));

  return { eventos: todos, relatorio: rel };
}

async function atualizarCacheDeOdds() {
  const { casas } = lerConfig();
  const { eventos, relatorio } = await buscarTodas(casas);
  writeJSON(path.join(ROOT, 'data', 'odds.json'), {
    atualizado: new Date().toISOString(),
    relatorio,
    eventos
  });
  return { quantidade: eventos.length, relatorio };
}

const VALIDADE_MS = 6 * 60 * 1000; // duas buscas perdidas

// Só odds recentes e de jogo que ainda não começou.
function eventosValidos(agora = Date.now()) {
  const { eventos, atualizado } = lerOddsFabrica();
  const idade = agora - Date.parse(atualizado);
  if (!(idade <= VALIDADE_MS)) return [];
  return eventos.filter(e => Date.parse(e.inicio) > agora);
}

module.exports = {
  VALIDADE_MS,
  eventosValidos,
  buscarTodas,
  lerConfig,
  lerOddsFabrica,
  lerRelatorio,
  atualizarCacheDeOdds
};
