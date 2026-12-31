'use strict';
// Renderização HTML (server-side):
//  - comparador de odds (Imagem 1)
//  - painel de surebets (Imagem 2)
//  - página inicial e /casas
const { fmtOdd, fmtPct, fmtHora, fmtDur, chaveEvento, num } = require('./util');
const { RES, chanceLinha, montarComparador, montarSurebets, listaJogos, nomeAmigavel } = require('./odds');
const { lerConfig, lerRelatorio } = require('./datasource');
const { LIGAS, nomeDaLiga } = require('./ligas');
const superodds = require('./superodds');

function esc(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function tagLabel(tipo) {
  if (tipo === 'pa') return 'PA';
  if (tipo === 'sem_pa') return 'Sem PA';
  if (tipo === 'pp') return 'PP';
  return tipo || '';
}

function tagClass(tipo) {
  if (tipo === 'pa') return 'PA';
  if (tipo === 'sem_pa') return 'SemPA';
  if (tipo === 'pp') return 'PP';
  return '';
}

function casasMap() {
  const { casas } = lerConfig();
  const map = {};
  for (const c of casas) map[c.id] = c;
  return map;
}

function nomeCasaDoMap(map, id) {
  return map[id] ? map[id].nome : id;
}

function fmtAtualizado(atualizado) {
  if (!atualizado) return '';
  return fmtHora(atualizado);
}

// ------------------------------------------------------------
// Cabeçalho e página base
// ------------------------------------------------------------
function renderHeader(ativa, escuro = false) {
  return `<header class="${escuro ? 'hdrEscuro' : ''}">
  <div class="logo">BET<span>TA</span>S</div>
  <nav>
    <a href="/" class="${ativa === 'inicio' ? 'active' : ''}">Comparador de Odds</a>
    <a href="/surebets" class="${ativa === 'surebets' ? 'active' : ''}">Surebets</a>
    <a href="/superodds" class="${ativa === 'superodds' ? 'active' : ''}">Super Odds</a>
    <a href="/casas" class="${ativa === 'casas' ? 'active' : ''}">Casas</a>
  </nav>
</header>`;
}

function renderPagina(ativa, titulo, corpo, opts = {}) {
  const escuro = opts.escuro === true;
  return `<!DOCTYPE html>
<html lang="pt-BR" class="${escuro ? 'temaEscuro' : 'temaClaro'}">
<head>
<meta charset="utf-8">
${opts.semRecarga ? '' : '<meta http-equiv="refresh" content="60">'}
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titulo)} · BETTAS</title>
<link rel="stylesheet" href="/styles.css">
</head>
<body>
${renderHeader(ativa, escuro)}
<main>
${corpo}
</main>
</body>
</html>`;
}

// ------------------------------------------------------------
// Lista de jogos
// ------------------------------------------------------------
function renderListaJogos(eventos, atualizado, ligaPedida) {
  const todos = listaJogos(eventos);
  const ligas = LIGAS.map(l => ({ ...l, n: todos.filter(j => j.ligaId === l.id).length })).filter(l => l.n);
  const ligaId = ligas.some(l => l.id === ligaPedida) ? ligaPedida : (todos[0] || {}).ligaId; // sem escolha: a liga do próximo jogo
  const jogos = todos.filter(j => j.ligaId === ligaId);
  const menuLigas = `<nav class="ligas" aria-label="Ligas">${ligas.map(l => `<a href="/?liga=${l.id}" class="${l.id === ligaId ? 'on' : ''}">${esc(l.nome)} <small>${l.n}</small></a>`).join('')}</nav>`;
  const linhas = jogos.map(j => {
    const odds = {};
    for (const r of RES) {
      let m = null;
      for (const e of j.eventos) {
        for (const t of ['pa', 'sem_pa', 'pp']) {
          const o = e.odds && e.odds[r] ? e.odds[r][t] : null;
          if (o && (m === null || o > m)) m = o;
        }
      }
      odds[r] = m;
    }
    return `<a class="jogoCard" href="/jogo?id=${encodeURIComponent(j.id)}">
      <div class="cInfo">
        <div class="cNome">${esc(j.nome)}</div>
        <div class="cLiga">${esc(nomeDaLiga(j.ligaId))}</div>
      </div>
      <div class="cHora">${esc(fmtHora(j.inicio) || '—')}</div>
      <div class="cOdds">1: ${fmtOdd(odds['1'])} · X: ${fmtOdd(odds.X)} · 2: ${fmtOdd(odds['2'])}</div>
      <div class="cCasas">${j.casas} casas</div>
    </a>`;
  }).join('');

  const atualTxt = atualizado ? `Última busca: ${fmtAtualizado(atualizado)}` : 'Última busca: —';
  const corpo = `<h1>Comparador de Odds</h1>
<div class="atualizado">${esc(atualTxt)}</div>
${menuLigas}
${jogos.length ? `<div class="jogosLista">${linhas}</div>` :
  `<div class="semJogos">
    Nenhum jogo carregado no cache.<br><br>
    Execute <code>node server.js --cache todos</code> para buscar as odds das casas configuradas em <code>casas.json</code>.
  </div>`}
<div class="rodapeInfo">Fonte: cache local <code>data/odds.json</code>. Endereços e campos das API das casas são configuráveis em <code>casas.json</code>.</div>`;

  return renderPagina('inicio', 'Comparador de Odds', corpo);
}

// ------------------------------------------------------------
// Comparador (Imagem 1) - tema claro
// ------------------------------------------------------------
function renderComparador(jogoId, eventos, atualizado) {
  const jogoEventos = eventos.filter(e => chaveEvento(e) === jogoId);
  const comp = montarComparador(jogoId, jogoEventos);
  if (!comp) {
    return renderPagina('inicio', 'Jogo', `<div class="semJogos">Jogo não encontrado no cache: ${esc(jogoId)}</div>`);
  }

  const map = casasMap();
  const nomeCasa = id => nomeCasaDoMap(map, id);

  // Três caixas no topo: melhor odd de cada resultado (1, X, 2)
  const topoOdds = comp.melhores.map(m => {
    const hl = m.odd !== null ? 'hl' : '';
    return `<div class="box ${hl}">
      <div class="odd">${fmtOdd(m.odd)}</div>
      <div class="casa">${esc(nomeCasa(m.casa) || '—')}</div>
    </div>`;
  }).join('');

  const tagTopo = comp.refSure !== null
    ? (comp.refSure > 0 ? '+' : '') + comp.refSure.toFixed(2).replace('.', ',') + '%'
    : '—';
  const refCls = comp.refSure !== null && comp.refSure > 0 ? 'ok' : '';

  const topo = `<div class="topo">
    <div>
      <div class="liga">${esc(comp.liga || 'LIGA NÃO INFORMADA')}</div>
      <div class="jogadores">
        <div class="linha1">
          <span class="hora">${esc(fmtHora(comp.inicio) || '—')}</span>
        </div>
        <div class="time">${esc(comp.nome)}</div>
      </div>
    </div>
    <div>
      <div class="botoes">
        <span class="btn ghost">${esc(comp.liga || '—')}</span>
        <span class="btn">${comp.casas} casas</span>
      </div>
    </div>
    <div class="topoDireita">
      <div class="badges">
        <span class="badge ${refCls}">${esc(tagTopo)}</span>
        <span class="badge casasBadge"><span class="dots"></span> ${comp.casas} casas</span>
      </div>
      <div class="boxesTopo">${topoOdds}</div>
    </div>
  </div>`;

  // Tabela principal: CASAS DE APOSTAS | 1 | X | 2 | SURE %
  const cab = `<tr>
    <th class="casaCol">Casa de apostas</th>
    <th>1</th>
    <th>X</th>
    <th>2</th>
    <th class="sureCol">SURE %</th>
  </tr>`;

  const linhas = comp.linhas.map(l => {
    const sureTxt = l.sure === null ? '—' : fmtPct(l.sure);
    const sureCls = l.sure === null ? '' : (l.sure >= 0 ? 'sure ok' : 'sure');
    const nome = nomeCasa(l.casa);
    const marcador = `<span class="tag ${tagClass(l.tipo)}">${esc(tagLabel(l.tipo))}</span>`;
    const odd1 = l.odds['1'] ? fmtOdd(l.odds['1']) : '—';
    const oddX = l.odds.X ? fmtOdd(l.odds.X) : '—';
    const odd2 = l.odds['2'] ? fmtOdd(l.odds['2']) : '—';
    const hl1 = l.odds['1'] && comp.melhores[0] && l.odds['1'] === comp.melhores[0].odd && l.casa === comp.melhores[0].casa ? 'celulaHl' : '';
    const hlX = l.odds.X && comp.melhores[1] && l.odds.X === comp.melhores[1].odd && l.casa === comp.melhores[1].casa ? 'celulaHl' : '';
    const hl2 = l.odds['2'] && comp.melhores[2] && l.odds['2'] === comp.melhores[2].odd && l.casa === comp.melhores[2].casa ? 'celulaHl' : '';
    return `<tr>
      <td class="casaCol">${esc(nome)}${marcador}</td>
      <td class="odd ${l.odds['1'] ? hl1 : 'x'}">${odd1}</td>
      <td class="odd ${l.odds.X ? hlX : 'x'}">${oddX}</td>
      <td class="odd ${l.odds['2'] ? hl2 : 'x'}">${odd2}</td>
      <td class="${sureCls}">${sureTxt}</td>
    </tr>`;
  }).join('');

  // Pernas do surebet com a parte do valor em cada uma
  const sureLinhas = comp.sureBets.map(s => {
    const pernas = (s.pernas || []).map(p =>
      `<div class="perna">
        <span class="res">${esc(p.resultado)}</span>
        <span class="casa">${esc(nomeCasa(p.casa))}</span>
        <span class="odd">${fmtOdd(p.odd)}</span>
        <span class="valor">${(p.fracao * 100).toFixed(2).replace('.', ',')}% (${p.valor.toFixed(2).replace('.', ',')} u.m.)</span>
      </div>`).join('');
    return `<div class="foot">
      <span class="roi">${fmtPct(s.roi)}</span>
      <div class="pernas">${pernas}</div>
    </div>`;
  }).join('');

  const atualTxt = atualizado ? `Última busca: ${fmtAtualizado(atualizado)}` : 'Última busca: —';
  const corpo = `<div class="topBar">
  <h1>Comparador de odds ${esc(comp.nome)}</h1>
  <div class="atualizado">${esc(atualTxt)}</div>
</div>
<div class="comparador">
  ${topo}
  <table class="tabela">
    ${cab}
    ${linhas || `<tr><td class="vazio" colspan="5">Sem linhas de odds para este jogo.</td></tr>`}
  </table>
  ${sureLinhas || `<div class="vazio">Nenhuma combinação 1/X/2 entre casas com o mesmo jogo.</div>`}
</div>
<div class="rodapeInfo">
  <a href="/">← voltar para a lista de jogos</a> · <a href="/surebets">painel de surebets</a>
</div>`;

  return renderPagina('inicio', comp.nome, corpo, { escuro: false });
}

// ------------------------------------------------------------
// Painel de Surebets (Imagem 2) - tema escuro com menu lateral
// ------------------------------------------------------------
function menuLateral(ativa) {
  const itens = [
    { sec: 'Painel', itens: [
      { href: '/', label: 'Visão Geral', att: 'inicio' }
    ]},
    { sec: 'Operações', itens: [
      { label: 'Diário de Operações', emBreve: true },
      { label: 'Resultados & Ao Vivo', emBreve: true }
    ]},
    { sec: 'Radar & Odds', itens: [
      { href: '/', label: 'Comparador de Odds', att: 'comparador' },
      { href: '/surebets', label: 'Surebets', att: 'surebets', badge: true },
      { label: 'Valor Esperado (EV+)', emBreve: true },
      { label: 'Dropping Odds', emBreve: true },
      { label: 'Estatísticas & Prob.', emBreve: true },
      { label: 'Backtest & Closing', emBreve: true },
      { href: '/superodds', label: 'Super Odds', att: 'superodds' },
      { label: 'Bilhetes Telegram', emBreve: true },
      { label: 'Livros & Odds', emBreve: true }
    ]},
    { sec: 'Banca & Caixa', itens: [
      { label: 'Contas & Financeiro', emBreve: true },
      { label: 'Metas & Banca', emBreve: true },
      { label: 'Freebets', emBreve: true }
    ]},
    { sec: 'Ferramentas', itens: [
      { label: 'Calculadora', emBreve: true },
      { label: 'Estratégias', emBreve: true },
      { label: 'Checklist Diário', emBreve: true }
    ]},
    { sec: 'Cadastros', itens: [
      { href: '/casas', label: 'Casas de apostas', att: 'casas' },
      { label: 'Categorias', emBreve: true }
    ]}
  ];

  let html = `<aside class="sidebar">
  <div class="sbLogo">BET<span>TA</span>S</div>`;
  for (const g of itens) {
    html += `<div class="sbGroup">${esc(g.sec)}</div>`;
    for (const it of g.itens) {
      const cnt = (it.href || it.att) && ativa === it.att;
      const cls = 'sbItem' + (cnt ? ' active' : '') + (it.emBreve ? ' emBreve' : '');
      if (it.emBreve) {
        html += `<div class="${cls}" title="em breve"><span class="sbIco">◇</span><span class="sbTxt">${esc(it.label)}</span><span class="sbTag">em breve</span></div>`;
      } else {
        html += `<a class="${cls}" href="${it.href}"><span class="sbIco">${it.label === 'Surebets' ? '↗' : (it.label === 'Comparador de Odds' ? '⇄' : '▦')}</span><span class="sbTxt">${esc(it.label)}</span>${it.badge ? '<span class="sbBadge">↗</span>' : ''}</a>`;
      }
    }
  }
  html += `</aside>`;
  return html;
}

function renderSurebets(eventos, atualizado) {
  const { casas } = lerConfig();
  const mapCasas = {};
  for (const c of casas) mapCasas[c.id] = c.nome;

  const todas = montarSurebets(eventos, { minROI: 0 });
  const itens = todas.filter(s => s.roi > 0);

  const atualTxt = atualizado ? `Última busca: ${fmtAtualizado(atualizado)}` : 'Última busca: —';

  const topo = `<div class="surebetsPainel">
  <div class="faixaAzul">
    <div class="faixaIco">▦</div>
    <div class="faixaTitulo">Surebets</div>
  </div>
  <div class="tituloTopo">Surebets</div>
  <div class="filtros">
    <span class="chip on">↗ Surebets</span>
    <span class="chip">Todos os esportes</span>
    <span class="chip">Casas ativas</span>
    <span class="chip">≥ 0%</span>
  </div>
  <div class="contadores">
    <span>Encontradas <b>${itens.length}</b></span>
    <span>Casas ativas <b>${casas.length}</b></span>
    <span class="green">${itens.filter(i => i.roi > 0).length} surebets (&gt;0%)</span>
    <span class="atualizado">${esc(atualTxt)}</span>
  </div>`;

  const cabecalho = `<div class="cabecalhoLinha">
    <div class="cROI">ROI</div>
    <div class="cDATA">DATA / HORA</div>
    <div class="cEVENTO">EVENTO & LIGA</div>
  </div>`;

  const linhas = itens.map(s => {
    const tempo = s.inicio ? fmtHora(s.inicio) : '—';
    const pernas = (s.pernas || []).map(p =>
      `<div class="pernaItem">
        <span class="res">${esc(p.resultado)}</span>
        <span class="casa">${esc(mapCasas[p.casa] || p.casa)}${p.tipo === 'pa' ? ' (PA)' : ''}</span>
        <span class="odd">${fmtOdd(p.odd)}</span>
        <span class="valor">${(p.fracao * 100).toFixed(2).replace('.', ',')}%</span>
      </div>`).join('');
    return `<div class="surebetItem">
      <div class="colROI">
        <div class="roi">${esc(s.textoRoi)}</div>
        <div class="sub">${s.roi > 5 ? 'ALTA DEMAIS: CONFIRA' : 'PRÉ-JOGO'}</div>
      </div>
      <div class="colDATA">
        <div class="data">${esc(tempo)}</div>
        <div class="hora">${esc(s.liga || '—')}</div>
      </div>
      <div class="colEVENTO">
        <div class="evento">${esc(s.jogo)}</div>
        <div class="liga">${esc(s.liga || 'Liga não informada')} · ${esc(s.casas)} casas</div>
        <div class="pernas">${pernas}</div>
        <div class="acoes">
          <span class="ico" title="ver jogo">◇</span>
          <span class="ico" title="odds">⌕</span>
          <span class="ico" title="casas">🧮</span>
        </div>
      </div>
    </div>`;
  }).join('');

  const corpo = `<div class="comSidebar">
  ${menuLateral('surebets')}
  <div class="conteudo">
  ${topo}${cabecalho}
  <div class="listaSurebets">
    ${linhas || `<div class="vazio">Nenhuma surebet no cache. Importe odds em <code>data/odds.json</code> ou rode <code>node server.js --cache todos</code>.</div>`}
  </div>
  </div>
  </div>
  </div>
  <div class="rodapeInfo">
    Cálculo: S = 1/melhor1 + 1/melhorX + 1/melhor2 (ou 1/melhor1 + 1/melhor2 em mercados sem X); ROI = (1/S − 1) × 100.
  </div>`;

  return renderPagina('surebets', 'Surebets', corpo, { escuro: true });
}

// ------------------------------------------------------------
// Super Odds (a lista é desenhada por public/superodds.js)
// ------------------------------------------------------------
function renderSuperodds() {
  const corpo = `<div class="comSidebar soTela">
  ${menuLateral('superodds')}
  <div class="soPainel">
    <h1>Super Odds</h1>
    <div class="soEstado" id="estado">Lendo as casas...</div>
    <div class="soQueda" id="queda" hidden>O painel parou de responder. Abra o ABRIR.bat de novo.</div>
    <div class="soBarraTopo"><button id="avisar" type="button">🔕 Ligar aviso com som</button>
      <label>Avisar Golden Boost, surebet e turbinada a partir de <select id="minimo"><option value="15">+15%</option><option value="20">+20%</option><option value="25">+25%</option><option value="35">+35%</option><option value="50">+50%</option><option value="9999">nenhuma</option></select></label></div>
    <h2>Lançadas agora</h2><div class="soGrade" id="novas"></div>
    <h2>No ar</h2>
    <div class="soBarraTopo"><button data-f="golden" type="button">Golden Boost <b></b></button><button data-f="sure" type="button">Dá surebet <b></b></button><button data-f="novas" type="button">Lançadas desde que abriu <b></b></button><button data-f="todas" type="button">Todas <b></b></button></div>
    <div class="soBarraTopo"><button data-c="" type="button">Todas as casas</button>${superodds.CASAS.map(c => `<button data-c="${c.id}" type="button">${esc(c.nome)}</button>`).join('')}</div>
    <div class="soGrade" id="lista"></div><p class="atualizado" id="resto"></p>
  </div></div><script src="/superodds.js"></script>`;
  return renderPagina('superodds', 'Super Odds', corpo, { escuro: true, semRecarga: true });
}

// ------------------------------------------------------------
// Casas
// ------------------------------------------------------------
function renderCasas() {
  const { casas } = lerConfig();
  const relatorio = (lerRelatorio() || {}).relatorio || [];
  const jogosPorCasa = Object.fromEntries(relatorio.map(r => [r.casa, r.eventos]));
  const errosPorCasa = {};
  for (const r of relatorio) errosPorCasa[r.casa] = r.erro || null;

  const linhas = casas.map(c => {
    const erro = errosPorCasa[c.id];
    const erroTxt = erro ? `<span class="erroCasa">${esc(erro)}</span>` : '—';
    return `<tr>
      <td>${esc(c.nome)}</td>
      <td><a href="${esc(c.site)}" target="_blank" rel="noopener">${esc(c.site)}</a></td>
      <td>${esc(c.coleta ? 'Ativa' : 'Sem coleta')}</td>
      <td>${jogosPorCasa[c.id] ?? '—'}</td>
      <td>${erroTxt}</td>
    </tr>`;
  }).join('');

  const atualTxt = (lerRelatorio() || {}).atualizado ? `Última busca: ${fmtAtualizado(lerRelatorio().atualizado)}` : 'Última busca: —';

  const corpo = `<h1>Casas de apostas</h1>
<div class="atualizado">${esc(atualTxt)}</div>
<div class="aviso">
  As odds são buscadas a cada 3 minutos. Confira a odd no site da casa antes de apostar.
</div>
<div class="comparador">
  <table class="tabela">
    <tr><th class="casaCol">Casa</th><th class="casaCol">Site</th><th class="casaCol">Coleta</th><th class="casaCol">Jogos</th><th class="casaCol">Último erro</th></tr>
    ${linhas}
  </table>
</div>
<div class="rodapeInfo">As casas trocam de endereço com frequência; atualize <code>casas.json</code> quando o site mudar.</div>`;
  return renderPagina('casas', 'Casas', corpo);
}

module.exports = {
  renderPagina,
  renderListaJogos,
  renderComparador,
  renderSurebets,
  renderSuperodds,
  renderCasas
};
