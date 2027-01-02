'use strict';
// Tudo aqui é INVENTADO, só para a aba Sugestões ter o que mostrar na área de exemplo:
// linhas de jogador, últimos jogos (no lugar da ESPN) e apostas do mês passado (no lugar do histórico de quem está logado).

// Sorteio que dá sempre o mesmo resultado para o mesmo nome
function sorteio(texto) {
  let h = 2166136261;
  for (const c of String(texto)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507) + 0x9e3779b9 | 0; const t = Math.imul(h ^ (h >>> 13), 3266489909); return ((t ^ (t >>> 16)) >>> 0) / 4294967296; };
}
const perto = (r, media, folga) => Math.max(0, Math.round(media + (r() + r() + r() - 1.5) * folga));

const JOGADORES = {
  'LA Lakers': [['Luka Doncic', 'LAL', 33, 8, 9], ['Austin Reaves', 'LAL', 24, 5, 6]],
  'Dallas Mavericks': [['Cooper Flagg', 'DAL', 22, 7, 4]],
  'Indiana Pacers': [['Tyrese Haliburton', 'IND', 19, 4, 10]]
};
const MEDIA = { points: 2, rebounds: 3, assists: 4 }, PARTE = { points: 'pts', rebounds: 'reb', assists: 'ast' };
const jogadoresDe = mandante => JOGADORES[mandante] || [];

/** Como comJogadores().jogadores, para os jogos inventados da NBA. */
function jogadoresDeExemplo(eventos, agora) {
  const por = new Map(eventos.map(e => [e.id, e]));
  return id => {
    const e = por.get(id), linhas = [];
    if (!e) return null;
    for (const j of jogadoresDe(e.mandante)) for (const conta of Object.keys(MEDIA)) {
      const linha = Math.floor(j[MEDIA[conta]] * 0.88) + 0.5, r = sorteio(`${e.casa}${j[0]}${conta}`), a = Math.round((1.72 + r() * 0.3) * 100) / 100;
      for (const [lado, odd] of [['acima', a], ['abaixo', Math.round(100 / (1.06 - 1 / a)) / 100]]) linhas.push({ jogador: j[0], sigla: j[1], conta, linha, lado, odd, nome: 'Inventado', rotulo: `${lado === 'acima' ? 'mais' : 'menos'} ${linha}` });
    }
    return linhas.length ? { lido: agora - 60e3, linhas } : null;
  };
}

const dia = (agora, n) => new Date(agora - n * 86400e3).toISOString();

function timeDeExemplo(nome, esporte, agora) {
  const r = sorteio(nome), ataque = esporte === 'basquete' ? 111 + r() * 12 : 1 + r() * 1.5, defesa = esporte === 'basquete' ? 110 + r() * 10 : 0.6 + r() * 1.2, cantos = 4 + r() * 3.5;
  return { name: nome, logo: null, games: Array.from({ length: 10 }, (_, n) => {
    const gf = perto(r, ataque, esporte === 'basquete' ? 16 : 2), ga = perto(r, defesa, esporte === 'basquete' ? 16 : 1.8);
    const jogo = { date: dia(agora, 4 + n * 4), opponent: 'Inventado', home: n % 2 === 0, gf, ga };
    if (esporte === 'basquete') return jogo;
    return { ...jogo, ht: { gf: Math.floor(gf / 2), ga: Math.floor(ga / 2) }, stats: { for: { corners: perto(r, cantos, 4) }, against: { corners: perto(r, 4.6, 4) } } };
  }) };
}

function ultimosJogos(jogos, agora) {
  const dados = {};
  for (const j of jogos) {
    const form = { team1: timeDeExemplo(j.mandante, j.esporte, agora), team2: timeDeExemplo(j.visitante, j.esporte, agora), team1Home: true };
    dados[j.id] = j.esporte === 'basquete' ? { kind: 'nbaGame', form } : { kind: 'soccer', form };
    if (j.esporte !== 'basquete') continue;
    for (const [nome, sigla, pts, reb, ast] of jogadoresDe(j.mandante)) {
      const r = sorteio(nome), games = Array.from({ length: 12 }, (_, n) => ({ eventId: String(n), date: dia(agora, 2 + n * 2), home: n % 2 === 0, opponent: 'INV', min: 34, pts: perto(r, pts, 11), reb: perto(r, reb, 5), ast: perto(r, ast, 5), season: 'current' }));
      dados[`${j.id}|${nome}`] = { kind: 'nba', form: { prop: { league: 'nba', athleteId: '1', athleteName: nome, teamId: '1', teamAbbr: sigla, teamName: j.mandante, opponentName: j.visitante, home: true, eventId: '1', gameDate: j.inicio, market: 'points', dir: 'over', line: 0.5 }, games, status: null } };
    }
  }
  return dados;
}

/** tipo de aposta, greens, reds e odd média. */
const MES = [['Futebol', 'Time A x Time B', 'Mais de 8,5 escanteios', 11, 5, 1.72], ['Futebol', 'Time A x Time B', 'Mais de 2,5 gols', 6, 8, 1.85], ['Futebol', 'Time A x Time B', 'Mais de 1,5 gols Time A', 3, 1, 1.66],
  ['Basquete', 'Time A x Time B', 'Jogador Inventado mais de 20,5 pontos', 13, 8, 1.8], ['Basquete', 'Time A x Time B', 'Jogador Inventado mais de 7,5 assistências', 2, 4, 1.9]];
function apostasDoMes(agora) {
  const [ano, mes] = new Date(agora).toISOString().split('-').map(Number);
  return MES.flatMap(([sport, event, betType, greens, reds, odds]) => Array.from({ length: greens + reds }, (_, n) => ({
    type: 'single', sport, event, betType, odds, status: n < greens ? 'won' : 'lost', date: new Date(Date.UTC(ano, mes - 2, 3 + (n % 24), 18)).toISOString()
  })));
}

const completarExemplo = (corpo, agora = Date.now()) => ({ ...corpo, inventado: { dados: ultimosJogos(corpo.jogos, agora), apostas: apostasDoMes(agora) } });

module.exports = { jogadoresDeExemplo, completarExemplo };
