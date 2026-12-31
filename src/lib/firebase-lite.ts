import type { FirebaseApp } from 'firebase/app';
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore/lite';
import { teste } from './firebase';

let db: Firestore | null = null;
/** O mesmo banco e o mesmo login do pacote completo. */
export function liteDb(app: FirebaseApp): Firestore {
  if (!db) {
    db = getFirestore(app);
    if (teste) connectFirestoreEmulator(db, '127.0.0.1', 8085);
  }
  return db;
}
