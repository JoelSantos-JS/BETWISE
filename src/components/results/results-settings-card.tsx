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
import type { ProviderId } from '@/lib/results/fixtures';
import { RESULTS_SETTINGS_EVENT, readResultsSettings } from '@/lib/results/settings';

const PROVIDERS: Record<ProviderId, { label: string; help: string; link: string; linkText: string }> = {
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
  const [provider, setProvider] = useState<ProviderId>('football-data');
  const [token, setToken] = useState('');
  const [savedToken, setSavedToken] = useState('');
  const [busy, setBusy] = useState<'save' | 'test' | null>(null);
  const [test, setTest] = useState<string | null>(null);

  useEffect(() => {
    getDoc(doc(db, 'users', uid, 'settings', 'results')).then(snap => {
      const s = readResultsSettings(snap.data());
      setEnabled(s.enabled); setProvider(s.provider); setSavedToken(s.token);
    }).catch(() => undefined);
  }, [uid]);

  const tokenToUse = token.trim() || savedToken;

  const save = async (next = { enabled, provider }) => {
    setBusy('save');
    try {
      await setDoc(ref, { enabled: next.enabled, provider: next.provider, token: tokenToUse }, { merge: true });
      setSavedToken(tokenToUse); setToken('');
      window.dispatchEvent(new Event(RESULTS_SETTINGS_EVENT));
      toast({ title: next.enabled ? 'Conferência automática ligada' : 'Conferência automática salva',
        description: next.enabled ? 'As pendentes de futebol serão conferidas depois de cada jogo, com o app aberto.' : undefined });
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

  const info = PROVIDERS[provider];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Radar className="h-5 w-5 text-primary" />Conferência automática</CardTitle>
        <CardDescription>
          As apostas pendentes de futebol são conferidas sozinhas: o app acha o jogo, espera o fim e marca green, red ou devolvida (inclusive meio green e meio red em asiático).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between gap-3 rounded-md border p-3">
          <Label htmlFor="results-enabled" className="text-sm">Conferir pendentes sozinho</Label>
          <Switch id="results-enabled" checked={enabled} disabled={busy !== null || (!tokenToUse && !enabled)}
            onCheckedChange={v => { setEnabled(v); void save({ enabled: v, provider }); }} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="results-provider">Fonte dos resultados</Label>
          <Select value={provider} onValueChange={v => setProvider(v as ProviderId)}>
            <SelectTrigger id="results-provider" className="min-h-11"><SelectValue /></SelectTrigger>
            <SelectContent>
              {(Object.keys(PROVIDERS) as ProviderId[]).map(p => <SelectItem key={p} value={p}>{PROVIDERS[p].label}</SelectItem>)}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">{info.help}</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="results-token">Chave da fonte</Label>
          <Input id="results-token" type="password" autoComplete="off" value={token} onChange={e => setToken(e.target.value)}
            placeholder={savedToken ? '•••••••••••• (chave já configurada)' : 'Cole a chave aqui'} />
          <p className="text-xs text-muted-foreground">
            Crie em <a href={info.link} target="_blank" rel="noopener noreferrer" className="text-primary underline">{info.linkText}</a>. A chave fica só na sua conta.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => void save()} disabled={busy !== null}>
            {busy === 'save' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Salvar
          </Button>
          <Button type="button" variant="outline" onClick={() => void runTest()} disabled={busy !== null || !tokenToUse}>
            {busy === 'test' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}Testar chave
          </Button>
        </div>
        {test && <p role="status" className="text-sm text-muted-foreground">{test}</p>}
        <ul className="list-inside list-disc space-y-1 rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground">
          <li>Funciona com o app aberto em alguma aba (computador ou celular). Fechado, confere quando você abrir.</li>
          <li>O evento precisa estar como &quot;Time A x Time B&quot;. Informe o horário do jogo no registro para achar mais rápido.</li>
          <li>Mercados conferidos: resultado, dupla chance, empate anula, handicap asiático, gols (total e por time), ambas marcam e placar exato, no jogo e no 1º tempo. Escanteios, cartões e jogador ficam para você.</li>
          <li>Perna com P.A. que perdeu no placar fica para conferir à mão.</li>
        </ul>
      </CardContent>
    </Card>
  );
}
