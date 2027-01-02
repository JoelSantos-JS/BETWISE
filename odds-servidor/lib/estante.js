'use strict';
// Mercados completos dos jogos, guardados só na memória e por pouco tempo.
//
// De onde vêm, SEM pedido a mais: as páginas de jogo que as Super Odds e o valor justo já leem.
// Com a autorização do Joel (casas.json, "mercados"), o leitor abaixo também lê a página dos outros jogos.
const { lerMercados, brutosV2, brutosMatches, ESPORTE_V2, plano, virar } = require('./mercados');
const { unificar } = require('./times');
const { LIGAS_BASQUETE, ligaBasquete } = require('./ligas');

const VALIDADE_MS = 6 * 60e3; // a mesma das odds comuns
const MAXIMO = 400;           // páginas guardadas

// Cada casa escreve o time da NBA de um jeito ("LA Lakers"): o apelido não repete na liga
const NBA = ['Atlanta Hawks', 'Boston Celtics', 'Brooklyn Nets', 'Charlotte Hornets', 'Chicago Bulls', 'Cleveland Cavaliers', 'Dallas Mavericks', 'Denver Nuggets', 'Detroit Pistons', 'Golden State Warriors',
  'Houston Rockets', 'Indiana Pacers', 'Los Angeles Clippers', 'Los Angeles Lakers', 'Memphis Grizzlies', 'Miami Heat', 'Milwaukee Bucks', 'Minnesota Timberwolves', 'New Orleans Pelicans', 'New York Knicks',
  'Oklahoma City Thunder', 'Orlando Magic', 'Philadelphia 76ers', 'Phoenix Suns', 'Portland Trail Blazers', 'Sacramento Kings', 'San Antonio Spurs', 'Toronto Raptors', 'Utah Jazz', 'Washington Wizards'];
const APELIDO_NBA = new Map(NBA.map(t => [plano(t).split(' ').pop(), t]));
function timeDaNba(nome) {
  const certo = APELIDO_NBA.get(plano(nome).split(' ').pop());
  if (!certo) return null;
  const cidade = plano(certo).split(' ').slice(0, -1), dele = plano(nome).split(' ').slice(0, -1);
  // "LA Lakers", "Lakers" e "Los Angeles Lakers" valem; "Perth Kings" não
  const sigla = cidade.map(p => p[0]).join('');
  return !dele.length || dele.every(p => cidade.includes(p) || p === sigla || (p === 'okc' && sigla === 'oc')) ? certo : null;
}

const quem = m => `${m.chave}|${m.prorrogacao}|${m.forma}`;

function criarEstante({ agora = Date.now } = {}) {
  const paginas = new Map(); // casa:id -> { id, casa, esporte, mandante, visitante, liga, inicio, lido, mercados }

  function limpar() {
    const t = agora();
    for (const [k, p] of paginas) {
      p.mercados = p.mercados.filter(m => t - m.lido <= VALIDADE_MS);
      if (!p.mercados.length || Date.parse(p.inicio) <= t) paginas.delete(k);
    }
    while (paginas.size > MAXIMO) paginas.delete(paginas.keys().next().value);
  }

  function guardar(p, parcial = false) {
    if (!p || !p.mandante || !p.visitante || !p.esporte || !Number.isFinite(Date.parse(p.inicio))) return null;
    const antes = paginas.get(p.id), novos = p.mercados.map(m => ({ ...m, lido: p.lido }));
    // A lista traz só os mercados principais: os da página lida há pouco continuam, com a hora deles
    const tem = new Set(novos.map(quem)), guardados = parcial && antes ? antes.mercados.filter(m => !tem.has(quem(m))) : [];
    paginas.delete(p.id);
    if (novos.length || guardados.length) paginas.set(p.id, { ...p, mercados: [...novos, ...guardados] });
    limpar();
    return p;
  }

  /** Página de jogo do formato v2. evento = o que a casa mandou; oferta = a Super Odd que levou a ela, para o que faltar. */
  function doV2(casa, eventoId, evento, oferta = {}, parcial = false) {
    if (!evento || evento.live || !Array.isArray(evento.markets)) return null;
    const nomes = (evento.competitors || []).map(c => c && c.name && String(c.name).trim()).filter(Boolean);
    const [mandante, visitante] = nomes.length >= 2 ? nomes : String(oferta.jogo || '').split(' x ');
    const esporte = ESPORTE_V2[Number(evento.sportId) || oferta.esporteId];
    const inicio = evento.startDate || oferta.inicio;
    if (!esporte || !mandante || !visitante || !inicio) return null;
    return guardar({
      id: `${casa}:${eventoId}`, casa, esporte, mandante, visitante, inicio: new Date(inicio).toISOString(), lido: agora(),
      liga: [evento.category, evento.championship].filter(Boolean).join(' ').trim() || oferta.liga || '',
      mercados: lerMercados(brutosV2(evento.markets), { esporte, mandante, visitante })
    }, parcial);
  }

  /** Página de jogo (ou item da lista) do formato "matches". */
  function doMatches(casa, id, d, { esporte, inicio, liga } = {}, parcial = false) {
    const t = d && d.teams, mandante = t && t.home && String(t.home.name || '').trim(), visitante = t && t.away && String(t.away.name || '').trim();
    const e = { soccer: 'futebol', basketball: 'basquete' }[String(d && d.sport || '').toLowerCase()] || esporte, quando = (d && d.start) || inicio;
    if (!mandante || !visitante || !e || !quando || d.live === true || (d.status && String(d.status).toLowerCase() !== 'scheduled')) return null;
    const data = new Date(quando); if (Number.isNaN(data.getTime())) return null;
    return guardar({
      id: `${casa}:${id}`, casa, esporte: e, mandante, visitante, inicio: data.toISOString(), lido: agora(),
      liga: `${d.country || ''} ${d.competition || ''}`.trim() || liga || '', mercados: lerMercados(brutosMatches(d.odds), { esporte: e, mandante, visitante })
    }, parcial);
  }

  const validas = () => { limpar(); return [...paginas.values()]; };

  /** Os jogos prontos para cruzar: futebol (odds comuns + páginas) e basquete (só páginas). futebol = eventos já unificados. */
  function grupos(futebol, { fora = new Set() } = {}) {
    const paginasAgora = validas().filter(p => !fora.has(p.casa)), porId = new Map(paginasAgora.map(p => [p.id, p])), jogos = new Map();
    for (const e of futebol) {
      if (fora.has(e.casa)) continue;
      const p = porId.get(e.id);
      let mercados = (e.mercados || []).map(m => ({ ...m, lido: e.lido }));
      if (p && p.esporte === 'futebol') {
        // O evento já pode ter vindo na ordem contrária: a página entra do mesmo jeito. Mercado lido na página vale mais que o da lista, se for mais novo.
        const daPagina = e.invertido ? virar(p.mercados) : p.mercados, daLista = new Map(mercados.map(m => [quem(m), m]));
        for (const m of daPagina) if (!daLista.has(quem(m)) || m.lido >= (daLista.get(quem(m)).lido || 0)) daLista.set(quem(m), m);
        mercados = [...daLista.values()];
      }
      if (!jogos.has(e.chave)) jogos.set(e.chave, { esporte: 'futebol', eventos: [] });
      jogos.get(e.chave).eventos.push({ ...e, mercados });
    }
    const basquete = paginasAgora.filter(p => p.esporte === 'basquete').map(p => {
      const liga = ligaBasquete(p.liga); if (!liga) return null;
      const m = liga.id === 'nba' ? timeDaNba(p.mandante) : p.mandante, v = liga.id === 'nba' ? timeDaNba(p.visitante) : p.visitante;
      // A liga vai com o mesmo nome em todas as casas, para a junção comparar só os times e o horário
      return m && v ? { ...p, mandante: m, visitante: v, liga: liga.nome, nome: `${m} x ${v}`, odds: {} } : null;
    }).filter(Boolean);
    for (const e of unificar(basquete)) {
      if (!jogos.has(e.chave)) jogos.set(e.chave, { esporte: 'basquete', eventos: [] });
      jogos.get(e.chave).eventos.push(e);
    }
    return [...jogos.values()];
  }

  return { doV2, doMatches, guardar, grupos, validas };
}

// ---------- leitor das páginas (desligado até o Joel autorizar) ----------
const RELER_MS = 5 * 60e3;       // a mesma página na mesma casa, no máximo a cada 5 min: a odd não chega a vencer
const RELER_PERTO_MS = 2 * 60e3; // jogo que começa logo pode voltar antes, dentro do mesmo teto por minuto
const PERTO_MS = 2 * 3600e3;
const ADIANTE_MS = 24 * 3600e3;  // só jogos das próximas 24 horas
const LISTA_MS = 5 * 60e3;       // lista de jogos de basquete
const MENU_MS = 30 * 60e3;       // campeonatos de basquete

// O dia do apostador vira às 5h de Brasília: o jogo da NBA da madrugada ainda é de hoje
const diaDoJogo = t => Math.floor((t - 8 * 3600e3) / 86400e3);
/** De quanto em quanto tempo este jogo merece uma leitura nova. Não aumenta os pedidos: só decide quem vai na frente. */
function alvoDeLeitura(inicio, t) {
  if (inicio - t <= PERTO_MS) return 2 * 60e3;
  return diaDoJogo(inicio) === diaDoJogo(t) ? 4 * 60e3 : 15 * 60e3;
}

/**
 * casas.json, por casa: "mercados": { "porMinuto": 4, "basquete": true }. Sem isso, nenhum pedido.
 * porMinuto é o teto de TODOS os pedidos deste leitor à casa, listas incluídas. Um pedido por vez.
 * eventos(): futebol já unificado. parada(id): a casa pediu calma ou negou acesso em qualquer outra leitura.
 */
function criarLeitor({ casas, estante, eventos = () => [], buscar, parada = () => false, agora = Date.now, integracao = {} }) {
  const estado = new Map(), lidas = new Map();
  // Casas do mesmo fornecedor mandam o mesmo jogo, com o mesmo número e quase sempre a mesma odd: elas se revezam, e cada jogo se renova antes
  const lidasNoGrupo = new Map(), noGrupo = (c, id) => `${c.coleta}|${id.split(':').pop()}`;
  const de = id => { if (!estado.has(id)) estado.set(id, { pausa: 0, dura: 0, proximo: 0, lendo: false, pedidos: [], listaEm: 0, menuEm: 0, ligas: [], jogos: [] }); return estado.get(id); };
  const ligadas = () => casas().filter(c => c.coleta && /^(v2|matches)$/.test(c.coleta) && c.mercados && Number(c.mercados.porMinuto) > 0);
  const limpa = c => String(c.base || c.site).replace(/\/+$/, '');
  const pagina = (c, n) => (c.coleta === 'v2' ? `${limpa(c)}/events/${n}${integracao[c.id] ? `?integration=${integracao[c.id]}` : ''}` : `${limpa(c)}/api/matches/${n}`);

  /** O próximo pedido desta casa, ou null se nada venceu. */
  function escolher(c, e, t) {
    if (c.mercados.basquete) {
      if (c.coleta === 'v2' && t - e.menuEm >= MENU_MS) return { tipo: 'menu', url: `${limpa(c)}/menu/championships?sportId=67` };
      if (t - e.listaEm >= LISTA_MS && (c.coleta !== 'v2' || e.ligas.length)) return { tipo: 'lista', url: c.coleta === 'v2' ? `${limpa(c)}/events?championshipId=${encodeURIComponent(e.ligas[0])}&pageSize=40&page=1` : `${limpa(c)}/api/matches?status=prematch&esporte=basketball` };
    }
    const todos = eventos(), grupos = new Map(), coleta = Object.fromEntries(casas().map(x => [x.id, x.coleta])), fornecedores = new Map();
    for (const x of todos) fornecedores.set(x.chave, (fornecedores.get(x.chave) || new Set()).add(coleta[x.casa]));
    for (const x of todos) grupos.set(x.chave, (grupos.get(x.chave) || new Set()).add(x.casa));
    const jogos = [...todos.filter(x => x.casa === c.id && grupos.get(x.chave).size > 1), ...e.jogos].filter(x => {
      const falta = Date.parse(x.inicio) - t; return falta > 0 && falta <= ADIANTE_MS && /:\d+$/.test(x.id) && t - (lidas.get(x.id) || 0) >= (falta <= PERTO_MS ? RELER_PERTO_MS : RELER_MS);
    });
    // Vai na frente o jogo mais atrasado para o que ele merece: os de hoje antes dos de amanhã, e os que começam logo mais vezes.
    // Jogo que só um fornecedor com página tem espera o dobro: surebet de escanteio e cartão sai dos dois.
    const soUm = x => x.chave && !(fornecedores.get(x.chave).has('v2') && fornecedores.get(x.chave).has('matches'));
    const fila = jogos.map(x => {
      const inicio = Date.parse(x.inicio), vez = lidasNoGrupo.get(noGrupo(c, x.id)), alvo = alvoDeLeitura(inicio, t) * (soUm(x) ? 2 : 1);
      // Nunca lido conta como uma hora de atraso
      return { x, inicio, so: Number(soUm(x)), atraso: Math.min(t - (vez || 0), 3600e3) / alvo, naCasa: lidas.get(x.id) || 0 };
    });
    fila.sort((a, b) => b.atraso - a.atraso || a.so - b.so || a.naCasa - b.naCasa || a.inicio - b.inicio);
    return fila.length ? { tipo: 'jogo', jogo: fila[0].x, url: pagina(c, fila[0].x.id.split(':').pop()) } : null;
  }

  function interpretar(c, e, p, j, t) {
    if (p.tipo === 'menu') {
      e.menuEm = t;
      e.ligas = (Array.isArray(j && j.data) ? j.data : []).filter(x => x && Number(x.count) > 0 && ligaBasquete(`${x.category || ''} ${x.name || ''}`)).map(x => x.id).slice(0, 1);
    } else if (p.tipo === 'lista') {
      e.listaEm = t;
      const lista = c.coleta === 'v2' ? (j && j.data && (j.data.events || j.data.items || j.data.data || j.data)) : j && (j.matches || j);
      e.jogos = (Array.isArray(lista) ? lista : []).map(x => (x && x.id !== undefined ? (c.coleta === 'v2' ? estante.doV2(c.id, x.id, { ...x, sportId: 67 }, {}, true) : estante.doMatches(c.id, x.id, x, { esporte: 'basquete' }, true)) : null))
        .filter(x => x && ligaBasquete(x.liga)).map(({ id, inicio }) => ({ id, inicio }));
    } else if (c.coleta === 'v2') {
      const d = (j && j.data) || {}; estante.doV2(c.id, p.jogo.id.split(':').pop(), d.event || d, p.jogo.mandante ? { jogo: `${p.jogo.mandante} x ${p.jogo.visitante}`, inicio: p.jogo.inicio } : {});
    } else estante.doMatches(c.id, p.jogo.id.split(':').pop(), j && (j.match || j), { inicio: p.jogo.inicio });
  }

  /** Uma volta: no máximo um pedido por casa. Chame a cada poucos segundos. */
  async function volta() {
    for (const m of [lidas, lidasNoGrupo]) for (const [k, t] of m) if (agora() - t > 3600e3) m.delete(k);
    await Promise.all(ligadas().map(async c => {
      const e = de(c.id), t = agora();
      if (e.lendo || t < e.pausa || t < e.proximo || parada(c.id)) return;
      const p = escolher(c, e, t); if (!p) return;
      e.lendo = true; e.proximo = t + 60e3 / Math.min(20, Number(c.mercados.porMinuto));
      e.pedidos = [...e.pedidos.filter(x => t - x < 60e3), t];
      if (p.jogo) { lidas.set(p.jogo.id, t); lidasNoGrupo.set(noGrupo(c, p.jogo.id), t); } // mesmo se falhar: não insiste no mesmo jogo
      try { interpretar(c, e, p, await buscar(p.url), agora()); e.dura = 0; } catch (erro) {
        if (p.tipo === 'menu') e.menuEm = t; if (p.tipo === 'lista') e.listaEm = t;
        const r = /HTTP (401|403|429|503)/.exec(erro.message);
        if (r) { // recusou: fica em paz por um tempo cada vez maior, como nas outras leituras
          const negou = r[1] === '401' || r[1] === '403', [min, max] = negou ? [30 * 60e3, 6 * 3600e3] : [10 * 60e3, 3600e3];
          e.dura = Math.min(max, Math.max(min, e.dura * 2)); e.pausa = agora() + e.dura;
        }
      } finally { e.lendo = false; }
    }));
  }
  const situacao = () => Object.fromEntries([...estado].map(([id, e]) => [id, { porMinuto: e.pedidos.filter(x => agora() - x < 60e3).length, pausaAte: e.pausa > agora() ? e.pausa : null }]));
  return { volta, situacao };
}

module.exports = { criarEstante, criarLeitor, timeDaNba, VALIDADE_MS, LIGAS_BASQUETE };
