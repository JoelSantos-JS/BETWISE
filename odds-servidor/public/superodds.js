'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const odd = n => Number(n).toFixed(2).replace('.', ',');
  const pct = n => (n >= 0 ? '+' : '') + n.toFixed(1).replace('.', ',') + '%';
  const guardar = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
  const ler = (k, p) => { try { return localStorage.getItem(k) ?? p; } catch { return p; } };
  const avisadas = new Set();
  let dados = null, filtro = ler('so_filtro', 'golden'), casa = '', ligado = false, som = null, primeira = true, tituloAntigo = document.title;
  $('minimo').value = ler('so_minimo', '25');

  function bip() {
    if (!som) return;
    [0, .18, .36].forEach((t, i) => {
      const o = som.createOscillator(), g = som.createGain();
      o.frequency.value = 740 + i * 220; g.gain.setValueAtTime(.25, som.currentTime + t); g.gain.exponentialRampToValueAtTime(.001, som.currentTime + t + .16);
      o.connect(g).connect(som.destination); o.start(som.currentTime + t); o.stop(som.currentTime + t + .17);
    });
  }
  const ha = ms => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? s + ' s' : s < 3600 ? Math.floor(s / 60) + ' min' : Math.floor(s / 3600) + ' h'; };
  const quando = ms => new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const interessa = i => !i.esgotada && (i.golden || (i.surebet && i.surebet.lucro > 0) || i.aumento >= Number($('minimo').value));

  function cartao(i, agora) {
    const nova = i.novaEm && agora - i.novaEm < 10 * 60e3;
    const sb = i.surebet && i.surebet.lucro > 0 && !i.esgotada ? i.surebet : null;
    const barra = i.golden && i.limite && i.apostas != null
      ? `<div class="soBarra" title="${i.apostas} de ${i.limite} apostas"><i style="width:${Math.min(100, i.apostas / i.limite * 100)}%"></i></div><small>${i.esgotada ? 'ESGOTADA' : `${i.apostas} de ${i.limite} apostas feitas`}</small>` : '';
    return `<article class="soCard${nova ? ' nova' : ''}${i.esgotada ? ' fim' : ''}">
      <div class="soTopo"><b class="soCasa">${esc(i.casas.join(' + '))}</b><span class="soSelo${i.golden ? ' ouro' : ''}">${esc(i.selo)}</span>${nova ? `<span class="soNova">${i.subiuDe ? 'SUBIU' : 'LANÇADA'} há ${ha(agora - i.novaEm)}</span>` : ''}<span class="soHora">${esc(quando(i.inicio))}</span></div>
      <div class="soJogo">${esc(i.jogo)} <small>${esc(i.liga)}</small></div>
      <div class="soPernas">${i.pernas.map(p => `<div><b>${esc(p.escolha)}</b> · ${esc(p.mercado)}</div>`).join('')}</div>
      <div class="soPreco"><s>${odd(i.base)}</s><strong>${odd(i.odd)}</strong><em>${pct(i.aumento)}</em><a href="${esc(i.link)}" target="_blank" rel="noopener">Abrir na casa</a></div>
      ${barra}
      ${sb ? `<div class="soSure"><b>SUREBET ${pct(sb.lucro)}</b>${sb.lucro > 12 ? ' · alta demais, confira' : ''}<div>${(sb.parte * 100).toFixed(1).replace('.', ',')}% na superodd (${esc(i.casaNome)} ${odd(i.odd)})</div>${sb.lados.map(l => `<div>${(l.parte * 100).toFixed(1).replace('.', ',')}% em ${esc(l.escolha)} (${esc(l.casaNome)} ${odd(l.odd)})</div>`).join('')}</div>` : ''}
    </article>`;
  }

  function desenhar() {
    if (!dados) return;
    const { agora } = dados, todas = dados.itens.filter(i => !casa || i.ids.includes(casa));
    const f = { novas: i => i.novaEm, golden: i => i.golden, sure: i => i.surebet && i.surebet.lucro > 0 && !i.esgotada, todas: () => true };
    document.querySelectorAll('[data-f]').forEach(b => { b.classList.toggle('on', b.dataset.f === filtro); b.querySelector('b').textContent = todas.filter(f[b.dataset.f]).length; });
    document.querySelectorAll('[data-c]').forEach(b => b.classList.toggle('on', b.dataset.c === casa));
    const novas = todas.filter(i => i.novaEm && agora - i.novaEm < 10 * 60e3 && interessa(i)).sort((a, b) => b.novaEm - a.novaEm);
    $('novas').innerHTML = novas.length ? novas.map(i => cartao(i, agora)).join('') : '<div class="vazio">Nenhuma lançada nos últimos 10 minutos. Deixe esta aba aberta que ela avisa.</div>';
    const lista = todas.filter(f[filtro]).sort((a, b) => (a.esgotada === true) - (b.esgotada === true) || (filtro === 'novas' ? b.novaEm - a.novaEm : filtro === 'sure' ? b.surebet.lucro - a.surebet.lucro : b.aumento - a.aumento));
    $('lista').innerHTML = lista.slice(0, 60).map(i => cartao(i, agora)).join('') || '<div class="vazio">Nada aqui agora.</div>';
    $('resto').textContent = lista.length > 60 ? `Mostrando as 60 maiores de ${lista.length}.` : '';
    $('estado').innerHTML = dados.casas.map(c => `<span class="${c.erro || c.idade == null || c.idade > 60e3 ? 'ruim' : 'bom'}">${esc(c.nome)}: ${c.idade == null ? (c.erro ? esc(c.erro) : 'lendo...') : c.erro ? `sem resposta (${esc(c.erro)})` : `lida há ${ha(c.idade)}${c.pronta ? '' : ', preparando'}${c.atrasados ? `, ${c.atrasados} jogos sem resposta` : ''}`}</span>`).join('');
  }

  function avisar() {
    const novas = dados.itens.filter(i => i.novaEm && interessa(i) && dados.agora - i.novaEm < 5 * 60e3 && !avisadas.has(i.chave + i.odd));
    novas.forEach(i => avisadas.add(i.chave + i.odd));
    if (!novas.length || primeira) return;
    document.title = `(${novas.length}) SUPERODD! · BETTAS`;
    if (!ligado) return;
    bip();
    if ('Notification' in window && Notification.permission === 'granted') for (const i of novas.slice(0, 3)) {
      const n = new Notification(`${i.casas.join(' + ')}: ${odd(i.base)} → ${odd(i.odd)}`, { body: `${i.jogo}\n${i.pernas.map(p => p.escolha).join(' + ')}`, tag: i.chave });
      n.onclick = () => { window.open(i.link, '_blank', 'noopener'); n.close(); };
    }
    if ('Notification' in window && Notification.permission === 'granted' && novas.length > 3) new Notification(`Mais ${novas.length - 3} superodds lançadas`, { body: novas.slice(3, 8).map(i => `${i.jogo}: ${odd(i.odd)}`).join('\n') });
  }

  async function buscar() {
    try {
      const r = await fetch('/api/superodds', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      dados = await r.json(); avisar(); primeira = false; desenhar(); $('queda').hidden = true;
    } catch {
      $('queda').hidden = false;
      if (dados && Date.now() - dados.agora > 30e3) { dados = null; $('novas').innerHTML = $('lista').innerHTML = ''; } // odd velha não fica na tela
    }
    setTimeout(buscar, 4000);
  }
  $('avisar').onclick = () => {
    ligado = !ligado;
    if (ligado) { som = som || new AudioContext(); som.resume(); bip(); if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); }
    $('avisar').textContent = ligado ? '🔔 Aviso ligado' : '🔕 Ligar aviso com som'; $('avisar').classList.toggle('on', ligado);
  };
  $('minimo').onchange = () => { guardar('so_minimo', $('minimo').value); desenhar(); };
  document.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { filtro = b.dataset.f; guardar('so_filtro', filtro); desenhar(); });
  document.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { casa = b.dataset.c; desenhar(); });
  addEventListener('focus', () => { document.title = tituloAntigo; });
  buscar();
})();
