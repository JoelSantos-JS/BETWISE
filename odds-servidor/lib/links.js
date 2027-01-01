'use strict';
// Endereço para abrir na casa. Direto no jogo quando o site dela tem esse endereço; senão, a página da casa.
const { TODAS } = require('./superodds');

// Endereços conferidos no site de cada casa em 01/01/2027, com o mesmo jogo
const DIRETO = new Map(TODAS.map(c => [c.id, (n, esporte) => `${c.site}#/sport/${esporte === 'basquete' ? 67 : 66}/event/${n}`]));
const POR_LEITOR = { matches: (site, n) => `${site}/matches/${n}`, recsports: (site, n) => `${site}/partida/${n}`, bota: (site, n) => `${site}/esportes/odds/jogo/${n}` };

function linkDaCasa(casa, eventoId, esporte) {
  if (!casa) return { link: null, noJogo: false };
  const numero = String(eventoId || '').match(/:(\d+)$/);
  if (numero && DIRETO.has(casa.id)) return { link: DIRETO.get(casa.id)(numero[1], esporte), noJogo: true };
  if (numero && casa.site && POR_LEITOR[casa.coleta]) return { link: POR_LEITOR[casa.coleta](casa.site.replace(/\/+$/, ''), numero[1]), noJogo: true };
  return { link: casa.site || null, noJogo: false };
}

module.exports = { linkDaCasa };
