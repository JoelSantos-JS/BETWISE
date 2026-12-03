import { initializeApp, getApps, getApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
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

const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();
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

export { app, db, auth };
