'use client';
// Ditado pelo próprio navegador (Web Speech API): grátis e sem chave. O Batchwise não recebe nem guarda o áudio;
// quem transcreve é o navegador (no Chrome, um serviço do Google; no Safari, a Apple).
import { useCallback, useEffect, useRef, useState } from 'react';
import { joinSpeech } from '@/lib/bets/entry-numbers';

type Recognition = {
  lang: string; continuous: boolean; interimResults: boolean; maxAlternatives: number;
  start(): void; stop(): void; abort(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null;
};
type Ctor = new () => Recognition;
const ctor = (): Ctor | null => typeof window === 'undefined' ? null
  : (window as unknown as { SpeechRecognition?: Ctor }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: Ctor }).webkitSpeechRecognition ?? null;

const ERRORS: Record<string, string> = {
  'not-allowed': 'O microfone está bloqueado para este site. Libere a permissão no navegador e tente de novo.',
  'service-not-allowed': 'Este navegador não deixou usar o ditado. Use o microfone do teclado do celular ou digite.',
  'audio-capture': 'Não achei um microfone neste aparelho.',
  network: 'O ditado precisa de internet e não respondeu. Tente de novo ou digite.',
  'language-not-supported': 'O ditado deste navegador não tem português. Digite a entrada.',
};
/** Tempo máximo de uma fala, para o microfone não ficar ligado esquecido. */
const LIMIT = 90_000;

/** `onText`: o texto até agora. `onDone`: a pessoa parou de falar (ou tocou para parar). */
export function useSpeech(onText: (text: string) => void, onDone: (text: string) => void) {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = useRef<{ rec: Recognition; stop: () => void } | null>(null);
  const handlers = useRef({ onText, onDone });
  handlers.current = { onText, onDone };

  useEffect(() => { setSupported(ctor() !== null); return () => { const c = current.current; current.current = null; c?.rec.abort(); }; }, []);

  const stop = useCallback(() => current.current?.stop(), []);
  const start = useCallback(() => {
    const Rec = ctor();
    if (!Rec || current.current) return;
    setError(null);
    const rec = new Rec(), began = Date.now();
    // No Android o modo contínuo repete frases: lá é uma frase por vez, religando sozinho.
    const android = /Android/i.test(navigator.userAgent);
    let before: string[] = [], now: string[] = [], stopping = false, quiet = 0;
    rec.lang = 'pt-BR'; rec.continuous = !android; rec.interimResults = true; rec.maxAlternatives = 1;
    const text = () => joinSpeech([...before, ...now]);
    rec.onresult = e => {
      now = Array.from({ length: e.results.length }, (_, i) => e.results[i][0].transcript);
      quiet = 0;
      handlers.current.onText(text());
    };
    rec.onerror = e => {
      if (e.error === 'no-speech') { stopping = true; if (!text()) setError('Não ouvi nada. Toque no microfone e fale de novo.'); return; }
      if (e.error === 'aborted') { stopping = true; return; }
      stopping = true;
      setError(ERRORS[e.error] ?? 'O ditado parou. Tente de novo ou digite.');
    };
    rec.onend = () => {
      if (current.current?.rec !== rec) return;
      before = [...before, ...now];
      if (!now.length) quiet++;
      now = [];
      if (!stopping && quiet < 2 && Date.now() - began < LIMIT) {
        try { rec.start(); return; } catch { /* o navegador não religou: termina aqui */ }
      }
      current.current = null;
      setListening(false);
      handlers.current.onDone(text());
    };
    current.current = { rec, stop: () => { stopping = true; rec.stop(); } };
    try { rec.start(); setListening(true); }
    catch { current.current = null; setError('Não consegui ligar o microfone. Tente de novo.'); }
  }, []);

  return { supported, listening, error, start, stop };
}
