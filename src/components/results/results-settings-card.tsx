'use client';

import { useEffect, useState } from 'react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { CheckCircle2, Loader2, Radar, Save } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Radar className="h-5 w-5 text-primary" />Conferência automática</CardTitle>
        <CardDescription>
          As apostas pendentes são acompanhadas ao vivo e conferidas sozinhas: o app acha o jogo, mostra placar e estatística na tela e, no fim, marca green, red ou devolvida (inclusive meio green e meio red em asiático).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between gap-3 rounded-md border p-3">
          <Label htmlFor="results-enabled" className="text-sm">Conferir pendentes sozinho</Label>
          <Switch id="results-enabled" checked={enabled} disabled={busy !== null || (!anySource && !enabled)}
            onCheckedChange={v => { setEnabled(v); void save({ enabled: v, provider, espn }); }} />
        </div>
        <div className="flex items-start justify-between gap-3 rounded-md border p-3">
          <div className="space-y-1">
            <Label htmlFor="results-espn" className="text-sm">Placar ao vivo da ESPN (grátis, sem chave)</Label>
            <p className="text-xs text-muted-foreground">
              Primeira fonte: placar, minuto, escanteios, faltas, chutes e cartões ao vivo de mais de 50 ligas e da NBA. Não é uma API oficial e pode mudar sem aviso; se falhar ou não tiver o jogo, o app passa para as fontes abaixo.
            </p>
          </div>
          <Switch id="results-espn" checked={espn} disabled={busy !== null}
            onCheckedChange={v => { setEspn(v); void save({ enabled, provider, espn: v }); }} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="results-provider">Fonte 2: placares do dia (futebol, opcional)</Label>
          <Select value={provider} onValueChange={v => setProvider(v as DailyProviderId)}>
            <SelectTrigger id="results-provider" className="min-h-11"><SelectValue /></SelectTrigger>
            <SelectContent>
              {(Object.keys(PROVIDERS) as DailyProviderId[]).map(p => <SelectItem key={p} value={p}>{PROVIDERS[p].label}</SelectItem>)}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">{info.help}</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="results-token">Chave da fonte 2</Label>
          <Input id="results-token" type="password" autoComplete="off" value={token} onChange={e => setToken(e.target.value)}
            placeholder={savedToken ? '•••••••••••• (chave já configurada)' : 'Cole a chave aqui'} />
          <p className="text-xs text-muted-foreground">
            Crie em <a href={info.link} target="_blank" rel="noopener noreferrer" className="text-primary underline">{info.linkText}</a>. A chave fica só na sua conta.
          </p>
        </div>
        <div className="space-y-2 rounded-md border p-3">
          <Label htmlFor="results-serp">Fonte 3: SerpApi (busca do Google, opcional)</Label>
          <Input id="results-serp" type="password" autoComplete="off" value={serp} onChange={e => setSerp(e.target.value)}
            placeholder={savedSerp ? '•••••••••••• (chave já configurada)' : 'Cole a chave da SerpApi aqui'} />
          <p className="text-xs text-muted-foreground">
            Grátis com 250 buscas por mês. O app gasta no máximo 3 buscas por aposta, só depois do horário de fim do jogo.
            Ela só entra quando a ESPN e a fonte 2 não têm o jogo.
            Crie em <a href="https://serpapi.com/users/sign_up" target="_blank" rel="noopener noreferrer" className="text-primary underline">serpapi.com</a>.
          </p>
          <Button type="button" variant="outline" size="sm" onClick={() => void testSerp()} disabled={busy !== null || !serpToUse}>
            {busy === 'serp' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}Testar SerpApi
          </Button>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => void save()} disabled={busy !== null}>
            {busy === 'save' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Salvar
          </Button>
          <Button type="button" variant="outline" onClick={() => void runTest()} disabled={busy !== null || !tokenToUse}>
            {busy === 'test' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}Testar fonte 2
          </Button>
        </div>
        {test && <p role="status" className="text-sm text-muted-foreground">{test}</p>}
        <ul className="list-inside list-disc space-y-1 rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground">
          <li>Com o site fechado, o servidor confere a cada poucos minutos (precisa das chaves do servidor configuradas). Com o app aberto, também confere na hora.</li>
          <li>O evento precisa estar como &quot;Time A x Time B&quot;. Informe o horário do jogo no registro para achar mais rápido.</li>
          <li>Futebol: resultado, dupla chance, empate anula, handicap asiático, gols (total e por time), ambas marcam e placar exato, no jogo e no 1º tempo.</li>
          <li>Pela ESPN, também totais de escanteios, faltas, chutes, chutes no gol e cartões (jogo ou time, 90 minutos). Com prorrogação ou cartão vermelho, esses ficam para você. 1º tempo e jogador também.</li>
          <li>Basquete (NBA): vencedor, handicap e total de pontos (jogo, time e 1º tempo), com a prorrogação incluída. Quartos e jogador ficam para você.</li>
          <li>Futebol americano (NFL e universitário), hóquei (NHL) e beisebol (MLB): vencedor, handicap e total, com prorrogação incluída. Mercado de tempo normal fica para você.</li>
          <li>Surebet e P.A. Surebet fecham sozinhas com o retorno na casa que bateu. No P.A., conta como pago quando o time abriu 2 gols de vantagem: se ele abriu e não venceu, ou se mais de uma perna pagou, fica para você finalizar.</li>
        </ul>
      </CardContent>
    </Card>
  );
}
