'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

function readJSON(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    if (fallback !== undefined) return fallback;
    throw err;
  }
}

function writeJSON(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // Grava ao lado e troca: se o servidor cair no meio, o arquivo bom continua lá
  fs.writeFileSync(file + '.novo', JSON.stringify(value), 'utf8');
  fs.renameSync(file + '.novo', file);
}

// Lê um arquivo de odds e devolve sempre no formato internal:
// { eventos: [ { id, casa, nome, liga, inicio, aqua, odds: {1:{pa, sem_pa, pp}, X:{...}, 2:{...}} } ] }
function lerOdds(casa, arquivo) {
  const raw = readJSON(arquivo, { eventos: [] });
  const eventos = Array.isArray(raw) ? raw : (raw.eventos || []);
  const out = [];
  for (const e of eventos) {
    if (!e || !e.odds) continue;
    const odds = {};
    for (const k of ['1', 'X', '2']) {
      const v = e.odds[k];
      if (!v) continue;
      odds[k] = {
        pa: num(v.pa),
        sem_pa: num(v.sem_pa),
        pp: num(v.pp)
      };
    }
    out.push({
      id: String(e.id || e.evento || e.match_id || `${casa}:${e.nome || e.evento || ''}`),
      casa,
      nome: String(e.nome || e.evento || e.match || '').trim(),
      liga: String(e.liga || e.league || e.esporte || '').trim(),
      inicio: e.inicio || e.date || e.comeca || '',
      aqua: Boolean(e.aqua || e.live || e.ao_vivo),
      odds
    });
  }
  return out;
}

function num(x) {
  if (x === null || x === undefined || x === '') return null;
  const n = Number(x);
  return Number.isFinite(n) && n > 1 ? n : null;
}

function fmtOdd(x) {
  if (x === null || x === undefined) return '—';
  return Number(x).toFixed(2).replace('.', ',');
}

function fmtPct(x) {
  if (x === null || x === undefined) return '—';
  const v = Number(x);
  if (!Number.isFinite(v)) return '—';
  const p = v >= 0 ? '+' : '';
  return `${p}${v.toFixed(2).replace('.', ',')}%`;
}

function fmtHora(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm} ${hh}:${mi}`;
}

function fmtDur(ms) {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '';
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}h/${m} min`;
  return `${m} min`;
}

function agoraISO() {
  return new Date().toISOString();
}

// chave de jogo para agrupar entre casas: remove acentos/pontuação e ordena tokens
function chaveJogo(nome) {
  const s = String(nome || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return s.split(/\s+/).filter(Boolean).sort().join(' ');
}

function chaveEvento(e) {
  // sem ordenar as palavras: A x B e B x A são jogos diferentes
  const nome = String(e.nome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return e.chave || `${nome} ${e.inicio || ''}`.trim();
}

module.exports = {
  chaveEvento,
  ROOT,
  readJSON,
  writeJSON,
  lerOdds,
  num,
  fmtOdd,
  fmtPct,
  fmtHora,
  fmtDur,
  agoraISO,
  chaveJogo
};
