'use client';

import { useEffect, useState } from 'react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { CheckCircle2, Loader2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import { db } from '@/lib/firebase';
import { brDay } from '@/lib/results/auto-check';
import type { DailyProviderId } from '@/lib/results/fixtures';
import { RESULTS_SETTINGS_EVENT, readResultsSettings } from '@/lib/results/settings';

const PROVIDERS: Record<DailyProviderId, { label: string; help: string; link: string; linkText: string }> = {
  'football-data': {
    label: 'football-data.org (grátis)',
    help: 'Grátis com cadastro. Cobre 12 competições: Brasileirão Série A, Premier League, La Liga, Serie A, Bundesliga, Ligue 1, Eredivisie, Primeira Liga, Championship, Champions League, Copa do Mundo e Euro. Placar com alguns minutos de atraso.',
    link: 'https://www.football-data.org/client/register', linkText: 'football-data.org/client/register',
  },
  'api-football': {
    label: 'API-Football (plano pago)',
    help: 'Cobre quase todas as ligas do mundo. O plano grátis não mostra a temporada atual, então só serve com plano pago. Uma consulta por dia cobre todos os jogos.',
    link: 'https://dashboard.api-football.com/register', linkText: 'dashboard.api-football.com',
  },
};

export function ResultsSettingsCard({ uid }: { uid: string }) {
  const { toast } = useToast();
  const ref = doc(db, 'users', uid, 'settings', 'results');
  const [enabled, setEnabled] = useState(false);
  const [espn, setEspn] = useState(true);
  const [provider, setProvider] = useState<DailyProviderId>('football-data');
  const [token, setToken] = useState('');
  const [savedToken, setSavedToken] = useState('');
  const [serp, setSerp] = useState('');
  const [savedSerp, setSavedSerp] = useState('');
  const [busy, setBusy] = useState<'save' | 'test' | 'serp' | null>(null);
  const [test, setTest] = useState<string | null>(null);

  useEffect(() => {
    getDoc(doc(db, 'users', uid, 'settings', 'results')).then(snap => {
      const s = readResultsSettings(snap.data());
      setEnabled(s.enabled); setEspn(s.espn); setProvider(s.provider); setSavedToken(s.token); setSavedSerp(s.serpToken);
    }).catch(() => undefined);
  }, [uid]);

  const tokenToUse = token.trim() || savedToken;
  const serpToUse = serp.trim() || savedSerp;
  const anySource = Boolean(espn || tokenToUse || serpToUse);

  const save = async (next = { enabled, provider, espn }) => {
    setBusy('save');
    try {
      await setDoc(ref, { enabled: next.enabled, espn: next.espn, provider: next.provider, token: tokenToUse, serpToken: serpToUse }, { merge: true });
      setSavedToken(tokenToUse); setToken(''); setSavedSerp(serpToUse); setSerp('');
      window.dispatchEvent(new Event(RESULTS_SETTINGS_EVENT));
      toast({ title: next.enabled ? 'Conferência automática ligada' : 'Conferência automática salva',
        description: next.enabled ? 'As pendentes serão acompanhadas ao vivo e conferidas no fim de cada jogo, com o app aberto.' : undefined });
    } catch {
      toast({ variant: 'destructive', title: 'Não foi possível salvar.' });
    } finally { setBusy(null); }
  };

  const runTest = async () => {
    setBusy('test'); setTest(null);
    try {
      const res = await fetch('/api/resultados', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider, token: tokenToUse, day: brDay(new Date()) }) });
      const body = await res.json().catch(() => ({}));
      setTest(res.ok ? `Funcionou: ${body.fixtures?.length ?? 0} jogos hoje nas ligas cobertas.` : body.error ?? 'A fonte não respondeu.');
    } catch { setTest('Não consegui falar com a fonte agora.'); }
    finally { setBusy(null); }
  };

  const testSerp = async () => {
    setBusy('serp'); setTest(null);
    try {
      const res = await fetch('/api/resultados', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: 'serpapi', token: serpToUse, test: true }) });
      const body = await res.json().catch(() => ({}));
      setTest(res.ok ? `SerpApi funcionou: ${body.searchesLeft ?? '?'} buscas sobrando${body.usedThisMonth != null ? `, ${body.usedThisMonth} usadas este mês` : ''}. O teste não gasta busca.`
        : body.error ?? 'A SerpApi não respondeu.');
    } catch { setTest('Não consegui falar com a SerpApi agora.'); }
    finally { setBusy(null); }
  };

  const info = PROVIDERS[provider];
  return (
    <section
      aria-labelledby="results-settings-title"
      className="grid min-w-0 items-start gap-6 border-t pt-8 sm:pt-10 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.65fr)] xl:gap-14"
    >
      <div className="min-w-0 space-y-2">
        <h2 id="results-settings-title" className="text-lg font-semibold tracking-[-0.025em]">
          Conferência automática
        </h2>
        <p className="max-w-prose text-sm leading-6 text-muted-foreground">
          As apostas pendentes são acompanhadas ao vivo e conferidas sozinhas: o app acha o jogo, mostra placar e estatística na tela e, no fim, marca green, red ou devolvida (inclusive meio green e meio red em asiático).
        </p>
      </div>

      <div className="min-w-0 space-y-7">
        <div className="min-w-0 divide-y">
          <div className="flex min-w-0 items-center justify-between gap-4 pb-4">
            <Label htmlFor="results-enabled" className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center text-[15px] font-medium leading-6">
              Conferir pendentes sozinho
            </Label>
            <Switch id="results-enabled" checked={enabled} disabled={busy !== null || (!anySource && !enabled)}
              className="relative shrink-0 after:absolute after:-inset-y-2.5 after:inset-x-0 after:content-['']"
              onCheckedChange={v => { setEnabled(v); void save({ enabled: v, provider, espn }); }} />
          </div>
          <div className="flex min-w-0 items-start justify-between gap-4 pt-4">
            <div className="min-w-0 flex-1 space-y-1">
              <Label htmlFor="results-espn" className="flex min-h-11 cursor-pointer items-center text-sm font-medium leading-5">
                Placar ao vivo da ESPN (grátis, sem chave)
              </Label>
              <p id="results-espn-help" className="text-sm leading-6 text-muted-foreground">
                Primeira fonte: placar, minuto, escanteios, faltas, chutes e cartões ao vivo de mais de 50 ligas e da NBA. Não é uma API oficial e pode mudar sem aviso; se falhar ou não tiver o jogo, o app passa para as fontes abaixo.
              </p>
            </div>
            <Switch id="results-espn" checked={espn} disabled={busy !== null}
              aria-describedby="results-espn-help"
              className="relative mt-2.5 shrink-0 after:absolute after:-inset-y-2.5 after:inset-x-0 after:content-['']"
              onCheckedChange={v => { setEspn(v); void save({ enabled, provider, espn: v }); }} />
          </div>
        </div>

        <div className="min-w-0 space-y-5 border-t pt-6">
          <div className="min-w-0 space-y-2">
            <Label htmlFor="results-provider" className="block text-sm font-medium leading-5">Fonte 2: placares do dia (futebol, opcional)</Label>
            <Select value={provider} onValueChange={v => setProvider(v as DailyProviderId)}>
              <SelectTrigger id="results-provider" aria-describedby="results-provider-help" className="h-auto min-h-12 w-full min-w-0 gap-2 bg-card px-3.5 py-3 text-left text-base shadow-none sm:min-h-11 sm:text-sm [&>span]:line-clamp-none [&>span]:min-w-0 [&>span]:whitespace-normal">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="max-w-[calc(100vw-2rem)]">
                {(Object.keys(PROVIDERS) as DailyProviderId[]).map(p => <SelectItem key={p} value={p} className="min-h-11 whitespace-normal py-2.5">{PROVIDERS[p].label}</SelectItem>)}
              </SelectContent>
            </Select>
            <p id="results-provider-help" className="text-sm leading-6 text-muted-foreground">{info.help}</p>
          </div>

          <div className="min-w-0 space-y-2">
            <Label htmlFor="results-token" className="block text-sm leading-5">Chave da fonte 2</Label>
            <Input id="results-token" type="password" autoComplete="off" value={token} onChange={e => setToken(e.target.value)}
              aria-describedby="results-token-help"
              className="h-12 min-w-0 bg-card px-3.5 text-base shadow-none sm:h-11 sm:text-sm"
              placeholder={savedToken ? '•••••••••••• (chave já configurada)' : 'Cole a chave aqui'} />
            <p id="results-token-help" className="text-sm leading-6 text-muted-foreground">
              Crie em <a href={info.link} target="_blank" rel="noopener noreferrer" className="rounded-sm font-medium text-foreground underline decoration-muted-foreground underline-offset-4 [overflow-wrap:anywhere] hover:text-primary">{info.linkText}</a>. A chave fica só na sua conta.
            </p>
            <Button type="button" variant="ghost" onClick={() => void runTest()} disabled={busy !== null || !tokenToUse} className="-ml-2 min-h-10 gap-2 px-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground">
              {busy === 'test' ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : <CheckCircle2 aria-hidden="true" className="size-4" />}Testar fonte 2
            </Button>
          </div>
        </div>

        <div className="min-w-0 space-y-2 border-t pt-6">
          <Label htmlFor="results-serp" className="block text-sm font-medium leading-5">Fonte 3: SerpApi (busca do Google, opcional)</Label>
          <Input id="results-serp" type="password" autoComplete="off" value={serp} onChange={e => setSerp(e.target.value)}
            aria-describedby="results-serp-help"
            className="h-12 min-w-0 bg-card px-3.5 text-base shadow-none sm:h-11 sm:text-sm"
            placeholder={savedSerp ? '•••••••••••• (chave já configurada)' : 'Cole a chave da SerpApi aqui'} />
          <p id="results-serp-help" className="text-sm leading-6 text-muted-foreground">
            Grátis com 250 buscas por mês. O app gasta no máximo 3 buscas por aposta, só depois do horário de fim do jogo.
            Ela só entra quando a ESPN e a fonte 2 não têm o jogo.
            Crie em <a href="https://serpapi.com/users/sign_up" target="_blank" rel="noopener noreferrer" className="rounded-sm font-medium text-foreground underline decoration-muted-foreground underline-offset-4 hover:text-primary">serpapi.com</a>.
          </p>
          <Button type="button" variant="ghost" size="sm" onClick={() => void testSerp()} disabled={busy !== null || !serpToUse} className="-ml-2 min-h-10 gap-2 px-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground">
            {busy === 'serp' ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : <CheckCircle2 aria-hidden="true" className="size-4" />}Testar SerpApi
          </Button>
        </div>

        <div className="min-w-0 space-y-4">
          {test && <p role="status" className="rounded-lg bg-muted px-4 py-3 text-sm leading-6 text-foreground [overflow-wrap:anywhere]">{test}</p>}
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <Button type="button" onClick={() => void save()} disabled={busy !== null} className="min-h-11 gap-2 px-6 shadow-none">
              {busy === 'save' && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}Salvar
            </Button>
          </div>
        </div>

        <details className="min-w-0">
          <summary className="min-h-10 w-fit max-w-full cursor-pointer rounded-sm py-2.5 text-sm font-medium text-muted-foreground hover:text-foreground">
            Funcionamento e mercados cobertos
          </summary>
          <ul className="mt-3 list-disc space-y-3 pl-5 text-sm leading-6 text-muted-foreground">
            <li>Com o site fechado, o servidor confere a cada poucos minutos (precisa das chaves do servidor configuradas). Com o app aberto, também confere na hora.</li>
            <li>O evento precisa estar como &quot;Time A x Time B&quot;. Informe o horário do jogo no registro para achar mais rápido.</li>
            <li><span className="font-medium text-foreground">Futebol:</span> resultado, dupla chance, empate anula, handicap asiático, gols (total e por time), ambas marcam e placar exato, no jogo e no 1º tempo.</li>
            <li>Pela ESPN, também totais de escanteios, faltas, chutes, chutes no gol e cartões (jogo ou time, 90 minutos). Com prorrogação ou cartão vermelho, esses ficam para você. 1º tempo e jogador também.</li>
            <li><span className="font-medium text-foreground">Basquete (NBA):</span> vencedor, handicap e total de pontos (jogo, time e 1º tempo), com a prorrogação incluída. Quartos e jogador ficam para você.</li>
            <li><span className="font-medium text-foreground">Futebol americano (NFL e universitário), hóquei (NHL) e beisebol (MLB):</span> vencedor, handicap e total, com prorrogação incluída. Mercado de tempo normal fica para você.</li>
            <li><span className="font-medium text-foreground">Surebet e P.A.</span> Surebet fecham sozinhas com o retorno na casa que bateu. No P.A., conta como pago quando o time abriu 2 gols de vantagem: se ele abriu e não venceu, ou se mais de uma perna pagou, fica para você finalizar.</li>
          </ul>
        </details>
      </div>
    </section>
  );
}
