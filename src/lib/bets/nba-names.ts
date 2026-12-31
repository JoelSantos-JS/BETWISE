/** Apelidos dos times da NBA, sem acento e em minúsculas. */
const NICK = 'hawks|celtics|nets|hornets|bulls|cavaliers|cavs|mavericks|mavs|nuggets|pistons|warriors|rockets|pacers|clippers|lakers|grizzlies|heat|bucks|timberwolves|wolves|pelicans|knicks|thunder|magic|76ers|sixers|suns|blazers|kings|spurs|raptors|jazz|wizards';
/** O nome termina no apelido de um time da NBA. */
export const NBA = new RegExp(`\\b(?:${NICK})$`);
/** "Heat Haliburton": o time e o que veio depois dele. */
export const NBA_THEN = new RegExp(`^(.*?\\b(?:${NICK}))\\s+(.+)$`, 'i');
