"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Trash2 } from "lucide-react";

import { Cabecalho, Carregando } from "@/components/base";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/context/auth-context";
import { ResultsSettingsCard } from "@/components/results/results-settings-card";
import { PushCard } from "@/components/pwa/push-card";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/firebase";
import { doc, getDoc, setDoc, deleteField } from "firebase/firestore";

const SETTINGS_PATH = (uid: string) => doc(db, "users", uid, "settings", "ai");

const MODEL_OPTIONS = [
  { value: "googleai/gemini-2.5-flash-lite", label: "Gemini 2.5 Flash-Lite (recomendado)", description: "Mais barato e rápido. Cota free: ~1000/dia" },
  { value: "googleai/gemini-2.5-flash", label: "Gemini 2.5 Flash", description: "Mais preciso em prints difíceis. Cota free: ~250/dia" },
  { value: "googleai/gemini-2.5-pro", label: "Gemini 2.5 Pro", description: "Mais preciso, cota menor (~100/dia)" },
  { value: "googleai/gemini-2.0-flash-lite", label: "Gemini 2.0 Flash-Lite", description: "Legado, barato (atenção: deprecado)" },
] as const;

export default function ConfiguracoesPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const { toast } = useToast();

  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState<string>("googleai/gemini-2.5-flash-lite");
  const [hasSavedKey, setHasSavedKey] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) router.replace("/login");
  }, [authLoading, user, router]);

  useEffect(() => {
    if (!user) return;
    (async () => {
      try {
        const snap = await getDoc(SETTINGS_PATH(user.uid));
        const data = snap.data();
        const saved = (data?.geminiApiKey as string) ?? "";
        setHasSavedKey(Boolean(saved));
        if (data?.geminiModel) setModel(data.geminiModel as string);
      } catch {
        setHasSavedKey(false);
      } finally {
        setLoading(false);
      }
    })();
  }, [user]);

  const handleSave = async () => {
    if (!user) return;
    const key = apiKey.trim();
    if (!key.startsWith("AIza")) {
      toast({ variant: "destructive", title: "Chave inválida", description: "A chave do Gemini começa com 'AIza'." });
      return;
    }
    setSaving(true);
    try {
      await setDoc(
        SETTINGS_PATH(user.uid),
        { geminiApiKey: key, geminiModel: model },
        { merge: true }
      );
      setHasSavedKey(true);
      setApiKey("");
      toast({ title: "Chave salva!", description: "A extração por IA já pode ser usada no formulário." });
    } catch {
      toast({ variant: "destructive", title: "Erro ao salvar", description: "Não foi possível salvar a chave." });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveModel = async () => {
    if (!user) return;
    setSaving(true);
    try {
      await setDoc(SETTINGS_PATH(user.uid), { geminiModel: model }, { merge: true });
      toast({ title: "Modelo salvo!", description: "O novo modelo será usado nas próximas extrações." });
    } catch {
      toast({ variant: "destructive", title: "Erro ao salvar", description: "Não foi possível salvar o modelo." });
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    if (!user) return;
    setSaving(true);
    try {
      await setDoc(SETTINGS_PATH(user.uid), { geminiApiKey: deleteField() }, { merge: true });
      setHasSavedKey(false);
      toast({ title: "Chave removida", description: "Agora os prints são lidos no seu aparelho, sem chave." });
    } catch {
      toast({ variant: "destructive", title: "Erro ao remover", description: "Não foi possível remover a chave." });
    } finally {
      setSaving(false);
    }
  };

  if (authLoading || !user) {
    return (
      <Carregando rotulo="Carregando configurações…" linhas={3} className="w-full max-w-5xl" />
    );
  }

  return (
    <div className="pagina w-full max-w-[1160px]">
      <Cabecalho
        titulo="Configurações"
        descricao="Conferência automática dos resultados e a chave do Google Gemini usada na leitura de prints."
      />

      <div className="min-w-0 [&>div]:rounded-xl [&>div]:border-0 [&>div]:shadow-none [&_button]:min-h-10 [&_button]:whitespace-normal">
        <PushCard uid={user.uid} />
      </div>

      <ResultsSettingsCard uid={user.uid} />

      {loading ? (
        <Carregando rotulo="Carregando configurações do Gemini…" linhas={2} className="border-t pt-8" />
      ) : (
        <div className="min-w-0 divide-y border-t">
          <section
            aria-labelledby="gemini-key-title"
            className="grid min-w-0 items-start gap-5 py-8 sm:py-10 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.65fr)] xl:gap-14"
          >
            <div className="min-w-0 space-y-2">
              <h2 id="gemini-key-title" className="text-lg font-semibold tracking-[-0.025em]">
                Chave da API do Gemini
              </h2>
              <p className="max-w-prose text-sm leading-6 text-muted-foreground">
                Opcional. O print, o texto e a fala são lidos de graça no seu aparelho. Com a chave, o Gemini confere só quando falta algo ou ficou dúvida.
              </p>
            </div>
            <div className="min-w-0 space-y-5">
              <div className="min-w-0 space-y-2">
                <Label htmlFor="gemini-api-key" className="block text-sm leading-5">
                  Chave de API (Google AI Studio)
                </Label>
                <Input
                  id="gemini-api-key"
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={hasSavedKey ? "•••••••••••••• (chave já configurada)" : "Cole sua chave AIza..."}
                  autoComplete="off"
                  aria-describedby="gemini-key-help"
                  className="h-12 min-w-0 bg-card px-3.5 text-base shadow-none sm:h-11 sm:text-sm"
                />
                <p id="gemini-key-help" className="text-sm leading-6 text-muted-foreground">
                  Crie em{" "}
                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-sm font-medium text-foreground underline decoration-muted-foreground underline-offset-4 [overflow-wrap:anywhere] hover:text-primary"
                  >
                    aistudio.google.com/apikey
                  </a>
                  . Gere uma chave restrita ao &quot;Gemini API&quot; (não use chave irrestrita).
                </p>
              </div>

              <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-6 gap-y-2">
                <Button type="button" variant="secondary" onClick={handleSave} disabled={saving || !apiKey.trim()} className="min-h-11 gap-2 px-5 shadow-none">
                  {saving && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}
                  Salvar chave
                </Button>
                {hasSavedKey && (
                  <Button type="button" variant="ghost" onClick={handleClear} disabled={saving} className="min-h-11 gap-2 px-3 text-perda hover:bg-perda/10 hover:text-perda">
                    <Trash2 aria-hidden="true" className="size-4" />
                    Remover
                  </Button>
                )}
              </div>

              <details className="min-w-0">
                <summary className="min-h-10 w-fit max-w-full cursor-pointer rounded-sm py-2.5 text-sm font-medium text-muted-foreground hover:text-foreground">
                  Como funciona
                </summary>
                <ul className="mt-2 list-disc space-y-2.5 pl-5 text-sm leading-6 text-muted-foreground marker:text-muted-foreground">
                  <li>Na aba &quot;Adicionar Nova Aposta&quot;, envie um print do comprovante.</li>
                  <li>Sem chave: a leitura é feita no seu aparelho e a imagem não é enviada. O que não der para confirmar fica em branco para você preencher.</li>
                  <li>Com chave: se o aparelho leu tudo, o Gemini não é chamado. Se faltou algo ou ficou dúvida, a imagem ou o texto vai para o Gemini, do Google. Se ele falhar ou a cota acabar, fica a leitura do aparelho.</li>
                  <li>A chave fica armazenada apenas na sua conta (Firestore) e só atende você.</li>
                </ul>
              </details>
            </div>
          </section>

          <section
            aria-labelledby="gemini-model-title"
            className="grid min-w-0 items-start gap-5 py-8 sm:py-10 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.65fr)] xl:gap-14"
          >
            <div className="min-w-0 space-y-2">
              <h2 id="gemini-model-title" className="text-lg font-semibold tracking-[-0.025em]">
                Modelo de IA
              </h2>
              <p className="max-w-prose text-sm leading-6 text-muted-foreground">
                Se estourar a cota gratuita do Gemini 2.5 Flash, troque para o Flash-Lite (cota muito maior).
              </p>
            </div>
            <div className="min-w-0 space-y-5">
              <div className="min-w-0 space-y-2">
                <Label htmlFor="gemini-model" className="block text-sm leading-5">Modelo usado na extração</Label>
                <Select value={model} onValueChange={(v) => setModel(v)}>
                  <SelectTrigger id="gemini-model" aria-describedby="gemini-model-help" className="h-auto min-h-12 w-full min-w-0 gap-2 bg-card px-3.5 py-3 text-left text-base shadow-none sm:min-h-11 sm:text-sm [&>span]:line-clamp-none [&>span]:min-w-0 [&>span]:whitespace-normal [&>span]:break-words">
                    <SelectValue placeholder="Selecione o modelo" />
                  </SelectTrigger>
                  <SelectContent className="max-w-[calc(100vw-2rem)]">
                    {MODEL_OPTIONS.map((m) => (
                      <SelectItem key={m.value} value={m.value} className="min-h-11 whitespace-normal py-2.5">
                        {m.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p id="gemini-model-help" className="text-sm leading-6 text-muted-foreground">
                  {MODEL_OPTIONS.find((m) => m.value === model)?.description}
                </p>
              </div>
              <Button type="button" variant="secondary" onClick={handleSaveModel} disabled={saving} className="min-h-11 px-5 shadow-none">
                Salvar modelo
              </Button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
