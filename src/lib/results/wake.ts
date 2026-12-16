'use client';
// Acorda a conferência do servidor: ela só roda de novo quando há jogo a conferir ou algo novo.
import { doc, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export function wakeServer(uid: string) {
  void setDoc(doc(db, 'users', uid, 'settings', 'cron'), { nextAt: null, wokeAt: new Date().toISOString() }, { merge: true }).catch(() => undefined);
}
