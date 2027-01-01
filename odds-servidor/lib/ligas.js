'use strict';
// Ligas que o painel coleta e mostra. Para incluir outra, acrescente uma linha aqui.
// O teste roda sobre "país + liga", sem acento e em minúsculas.
const LIGAS = [
  { id: 'brasileirao-a', nome: 'Brasileirão A', re: /^brasil (brasileirao|campeonato brasileiro)?( ?serie)?( ?a)( betano)?$/ },
  { id: 'brasileirao-b', nome: 'Brasileirão B', re: /^brasil (brasileirao|campeonato brasileiro)?( ?serie)?( ?b)$/ },
  { id: 'brasileirao-c', nome: 'Brasileirão C', re: /^brasil (brasileirao|campeonato brasileiro)?( ?serie)?( ?c)$/ },
  { id: 'premier-league', nome: 'Premier League', re: /^(inglaterra|england) (english )?premier league$/ },
  { id: 'laliga', nome: 'LaLiga', re: /^(espanha|spain) la ?liga( ea sports)?$|^la ?liga espanha$/ },
  { id: 'serie-a', nome: 'Série A (Itália)', re: /^(italia|italy) serie a( da italia)?$|^serie a italia$/ },
  { id: 'bundesliga', nome: 'Bundesliga', re: /^(alemanha|germany) (1 )?bundesliga$/ },
  { id: 'ligue-1', nome: 'Ligue 1', re: /^(franca|france) ligue 1$/ },
  { id: 'portugal', nome: 'Liga Portugal', re: /^portugal (primeira liga|liga portugal|liga portugal betclic)$/ },
  { id: 'eredivisie', nome: 'Eredivisie', re: /^(holanda|paises baixos|netherlands) eredivisie$/ },
  { id: 'champions', nome: 'Champions League', re: /^(europa|europe|mundo|internacional|clubes internacionais) (uefa )?(champions league|liga dos campeoes)( uefa| da uefa)?$/ },
  { id: 'europa-league', nome: 'Europa League', re: /^(europa|europe|mundo|internacional|clubes internacionais) (uefa )?(europa league|liga europa)( uefa| da uefa)?$/ },
  { id: 'mls', nome: 'MLS', re: /^(eua|usa|estados unidos|united states|america do norte)( da america)? (mls|major league soccer|liga principal de futebol)$/ },
  { id: 'liga-mx', nome: 'Liga MX', re: /^mexico (liga mx|primera division)( apertura| clausura)?$/ },
  { id: 'australia', nome: 'A-League (Austrália)', re: /^australia a league( men)?$/ }
];

function limpar(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

// A BotaFicha não escreve o país, mas só tem a liga principal com esses nomes.
const DA_BOTA = { 'premier league': 'premier-league', 'la liga': 'laliga', 'ligue 1': 'ligue-1', bundesliga: 'bundesliga', 'liga portugal': 'portugal' };

function classificar(liga, casa) {
  const s = limpar(liga);
  if (casa === 'bota' && DA_BOTA[s]) return DA_BOTA[s];
  const achada = LIGAS.find(l => l.re.test(s));
  return achada ? achada.id : null;
}

// Marca cada evento com a liga. Se uma casa escreve só "Premier League", sem país,
// vale a liga das outras casas para o mesmo jogo. O que sobrar sem liga é descartado.
function soPrincipais(eventos) {
  const porJogo = new Map();
  for (const e of eventos) {
    const id = classificar(e.liga, e.casa);
    if (id) porJogo.set(e.chave, id);
  }
  return eventos.filter(e => porJogo.has(e.chave)).map(e => ({ ...e, ligaId: porJogo.get(e.chave) }));
}

const nomeDaLiga = id => (LIGAS.find(l => l.id === id) || {}).nome || '';

// Basquete: só entra nas surebets de todos os mercados. Jogo simulado e liga de verão ficam de fora.
const LIGAS_BASQUETE = [{ id: 'nba', nome: 'NBA', re: /^(?:(?:eua|usa|estados unidos|united states|america do norte|internacional)(?: da america)? )?(?:basquete )?nba(?: temporada regular)?$/ }];
const ligaBasquete = liga => LIGAS_BASQUETE.find(l => l.re.test(limpar(liga))) || null;

module.exports = { LIGAS_BASQUETE, ligaBasquete, LIGAS, classificar, soPrincipais, nomeDaLiga };
