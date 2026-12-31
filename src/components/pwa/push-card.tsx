'use client';

import { useEffect, useState } from 'react';
import { Download, Loader2, Smartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { currentSubscription, disablePush, enablePush, isStandalone, pushSupport, testPush, type PushSupport } from '@/lib/pwa/push-client';

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

/** Liga os avisos no celular neste aparelho e oferece instalar o webapp. */
export function PushCard({ uid, compact = false, className }: { uid: string; compact?: boolean; className?: string }) {
  const [support, setSupport] = useState<PushSupport | null>(null);
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [install, setInstall] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    setSupport(pushSupport());
    setInstalled(isStandalone());
    currentSubscription().then(s => setOn(Boolean(s))).catch(() => setOn(false));
    const onPrompt = (e: Event) => { e.preventDefault(); setInstall(e as InstallEvent); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  async function toggle() {
    setBusy(true); setMessage('');
    try {
      if (on) { await disablePush(uid); setOn(false); setMessage('Avisos desligados neste aparelho.'); }
      else {
        const error = await enablePush(uid);
        if (error) setMessage(error);
        else { setOn(true); setMessage('Pronto: este aparelho recebe o resultado quando o jogo acabar.'); }
      }
    } catch { setMessage('Não consegui ligar os avisos agora.'); }
    finally { setBusy(false); setSupport(pushSupport()); }
  }
  async function test() { setBusy(true); setMessage(await testPush().catch(() => 'Não consegui testar agora.')); setBusy(false); }
  async function doInstall() {
    if (!install) return;
    await install.prompt();
    const choice = await install.userChoice.catch(() => null);
    if (choice?.outcome === 'accepted') setInstalled(true);
    setInstall(null);
  }

  if (support === null) return null;
  if (compact && on) return null;
  return (
    <section
      aria-labelledby="push-title"
      className={cn('min-w-0', compact ? 'py-1' : 'superficie px-4 py-5 sm:px-6', className)}
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <div className="min-w-0 flex-1 basis-64">
          <h2 id="push-title" className={cn('font-medium leading-5 tracking-tight', compact ? 'text-sm' : 'text-base font-semibold')}>
            Aviso no celular quando o jogo acabar
          </h2>
          <p className={cn('mt-1 max-w-2xl leading-5 text-muted-foreground', compact ? 'text-xs sm:text-sm' : 'text-sm')}>
            {on ? 'Ligado neste aparelho. O resultado das pendentes e dos props chega mesmo com o app fechado.'
              : support === 'ios_needs_install' ? 'No iPhone: toque em Compartilhar e depois em "Adicionar à Tela de Início". Abra o BetWise pelo ícone e ligue aqui.'
              : support === 'denied' ? 'As notificações deste site estão bloqueadas. Libere nas configurações do navegador e tente de novo.'
              : support === 'unsupported' ? 'Este navegador não recebe avisos. No Android use o Chrome; no iPhone, o app pela Tela de Início (iOS 16.4 ou mais novo).'
              : 'Funciona como app, sem loja: instale pelo navegador e ligue os avisos.'}
          </p>
        </div>

        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5">
          {install && !installed && <Button type="button" variant="ghost" size="sm" className="min-h-10 gap-2 px-3 text-muted-foreground hover:bg-muted hover:text-foreground" onClick={() => void doInstall()}>
            <Download className="size-4" aria-hidden="true" />
            Instalar app
          </Button>}
          {support !== 'ios_needs_install' && support !== 'unsupported' && (
            <Button
              type="button"
              size="sm"
              variant={on || compact ? 'ghost' : 'secondary'}
              className="min-h-10 gap-2 px-3 text-sm font-medium hover:bg-muted hover:text-foreground"
              disabled={busy || on === null}
              onClick={() => void toggle()}
            >
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Smartphone className="size-4" aria-hidden="true" />}
              {on ? 'Desligar aqui' : 'Ligar avisos'}
            </Button>
          )}
          {on && <Button type="button" size="sm" variant="ghost" className="min-h-10 px-3 text-muted-foreground hover:bg-muted hover:text-foreground" disabled={busy} onClick={() => void test()}>Testar</Button>}
        </div>
      </div>
      <p role="status" aria-live="polite" className={message ? 'mt-3 text-sm leading-5 text-foreground' : 'sr-only'}>{message}</p>
    </section>
  );
}
