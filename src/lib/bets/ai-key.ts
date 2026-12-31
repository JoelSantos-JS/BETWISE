import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { AiKey } from './print-reading';

/** Chave do Gemini que a pessoa salvou em Configurações. Sem ela, a leitura fica só no aparelho. */
export async function savedAiKey(uid: string | null | undefined): Promise<AiKey | null> {
  if (!uid) return null;
  try {
    const data = (await getDoc(doc(db, 'users', uid, 'settings', 'ai'))).data();
    return typeof data?.geminiApiKey === 'string' && data.geminiApiKey ? { apiKey: data.geminiApiKey, model: (data.geminiModel as string) ?? '' } : null;
  } catch { return null; }
}
