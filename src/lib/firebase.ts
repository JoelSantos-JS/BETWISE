import { initializeApp, getApps, getApp } from "firebase/app";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  connectAuthEmulator,
  getAuth,
  indexedDBLocalPersistence,
  initializeAuth,
} from "firebase/auth";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_API_KEY || "AIzaSyBTpEZ2WYDQgm-SEnRcGzVATKvTwFe3PsI",
  authDomain: "betwise-dashboard-19l16.firebaseapp.com",
  projectId: "betwise-dashboard-19l16",
  storageBucket: "betwise-dashboard-19l16.firebasestorage.app",
  messagingSenderId: "143438143634",
  appId: "1:143438143634:web:059e047733024da340c64b"
};

// Teste local: com NEXT_PUBLIC_FIREBASE_TESTE=1 usa o Firebase de mentira (emulador), nunca o projeto de verdade.
const teste = process.env.NEXT_PUBLIC_FIREBASE_TESTE === '1' && process.env.NODE_ENV !== 'production';
const novo = !getApps().length;
const app = novo ? initializeApp(teste ? { apiKey: 'demo', projectId: 'demo-betwise' } : firebaseConfig) : getApp();
const db = getFirestore(app);
const auth = typeof window === "undefined"
  ? getAuth(app)
  : initializeAuth(app, {
      popupRedirectResolver: browserPopupRedirectResolver,
      // Use the same first choice on login and on cold reload. Firebase can
      // still restore and migrate existing IndexedDB sessions.
      persistence: [
        browserLocalPersistence,
        indexedDBLocalPersistence,
        browserSessionPersistence,
      ],
    });

if (teste && novo) {
  connectFirestoreEmulator(db, '127.0.0.1', 8085);
  connectAuthEmulator(auth, 'http://127.0.0.1:9095', { disableWarnings: true });
}

export { app, db, auth };
