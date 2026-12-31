'use strict';
// Endereço para abrir na casa. Direto no jogo quando o site dela tem esse endereço; senão, a página da casa.
const { TODAS } = require('./superodds');

const DIRETO = new Map(TODAS.filter(c => c.id !== 'velvet').map(c => [c.id, c.site]));

function linkDaCasa(casa, eventoId) {
  if (!casa) return { link: null, noJogo: false };
  const numero = String(eventoId || '').match(/:(\d+)$/);
  if (DIRETO.has(casa.id) && numero) return { link: `${DIRETO.get(casa.id)}#/sport/66/event/${numero[1]}`, noJogo: true };
  return { link: casa.site || null, noJogo: false };
}

module.exports = { linkDaCasa };
