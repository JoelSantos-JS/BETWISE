import { unstable_cache } from 'next/cache';
import { NextRequest } from 'next/server';
import { parseMarket } from '@/lib/results/market';
import { sportKind } from '@/lib/results/settle';
import { gameForm, oldDetail } from '@/lib/results/espn-form';
import { FORM_GAMES, formNeeds, type EvalData } from '@/lib/bets/evaluate';
import { linkPropBet } from '@/lib/props/link';
import { playerInsight } from '@/lib/props/espn-nba';

// Dados para avaliar uma aposta antes de salvar: últimos jogos, desfalques e jogadores importantes dos dois times
// (futebol e NBA, ESPN) e os jogos do jogador (prop da NBA). Sem mercado, vem só a comparação dos times. O cálculo do veredito fica no navegador (src/lib/bets/evaluate.ts).
export const maxDuration = 30;

// Jogo encerrado não muda: cada um é aberto na ESPN uma vez e fica guardado para todo mundo. Falha não é guardada.
const oldDetailSaved = unstable_cache(oldDetail, ['espn-jogo-antigo'], { revalidate: 30 * 86_400 });

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const KICKOFF = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const shift = (day: string, n: number) => new Date(Date.parse(day + 'T12:00:00Z') + n * 86_400_000).toISOString().slice(0, 10);
const json = (data: EvalData, status = 200) => Response.json(data, { status });

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const event = String(body?.event ?? '').trim(), betType = String(body?.betType ?? '').trim();
  const kickoff = typeof body?.kickoff === 'string' && KICKOFF.test(body.kickoff) ? body.kickoff : null;
  const day = kickoff ? kickoff.slice(0, 10) : String(body?.day ?? '');
  if (!event || event.length > 200 || betType.length > 300 || !DAY.test(day)) return json({ kind: 'error', error: 'Preencha o evento e a data antes de avaliar.' }, 400);
  const odds = Number(body?.odds);
  // A aba Sugestões confere 20 jogos: vêm 4 de sobra, porque às vezes falta o escanteio de um deles
  const jogos = body?.jogos === 20 ? 24 : FORM_GAMES;
  const sport = sportKind(typeof body?.sport === 'string' ? body.sport : null);

  if (sport !== 'football' && sport !== 'basketball') return json({ kind: 'error', error: 'Por enquanto avalio futebol e NBA.' });

  // Sem horário: o jogo pode ser hoje ou amanhã.
  const days = kickoff ? [day] : [day, shift(day, 1)];
  const near = kickoff ? new Date(kickoff + ':00-03:00') : undefined;
  const parsed = betType ? parseMarket(betType, event) : null;
  const NO_MARKET = 'Escolha o mercado e a odd para eu dizer se a aposta vale.';
  try {
    if (sport === 'football') {
      const form = await gameForm('football', event, days, parsed ? formNeeds(parsed.market).players : false, near, jogos, oldDetailSaved);
      if (!('error' in form)) {
        return parsed ? json({ kind: 'soccer', form }) : json({ kind: 'error', compare: { sport, form },
          error: betType ? 'Não entendi o mercado da aposta para avaliar. Confira se o evento está como "Time A x Time B".' : NO_MARKET });
      }
      // O cadastro já vem em Futebol: se os times são da NBA, segue como basquete.
      const nba = await basketball();
      return nba.kind === 'error' && !nba.compare ? json({ kind: 'error', error: form.error }) : json(nba);
    }
    return json(await basketball());
  } catch {
    return json({ kind: 'error', error: 'Não consegui consultar a ESPN agora.' }, 502);
  }

  async function basketball(): Promise<EvalData> {
    const [form, link] = await Promise.all([
      gameForm('basketball', event, days, false, near, jogos, oldDetailSaved).catch(() => ({ error: 'Não consegui consultar a ESPN agora.' })),
      betType ? linkPropBet({ strict: sport === 'football', text: betType, event, day, odds: Number.isFinite(odds) && odds > 1 ? odds : null }).catch(() => null) : null,
    ]);
    const compare = 'error' in form ? null : { sport: 'basketball' as const, form };
    if (link?.ok) {
      const insight = await playerInsight(link.prop.athleteId, link.prop.teamId, jogos).catch(() => null);
      if (insight) return { kind: 'nba', form: { prop: link.prop, games: insight.games, status: insight.status }, compare };
      return { kind: 'error', error: 'Não consegui buscar os jogos do jogador na ESPN agora.', compare };
    }
    if (!betType) return { kind: 'error', error: 'error' in form ? form.error : NO_MARKET, compare };
    if (parsed && parsed.market.kind !== 'player' && !('error' in form)) return { kind: 'nbaGame', form };
    if (link && link.reason !== 'mercado') return { kind: 'error', error: link.note, compare };
    return { kind: 'error', error: 'error' in form ? form.error : 'Não entendi o mercado. No basquete eu avalio vitória, handicap, total de pontos e aposta de jogador da NBA.', compare };
  }
}
