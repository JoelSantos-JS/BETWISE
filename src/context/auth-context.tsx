"use client";

import React, { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { browserLocalPersistence, onAuthStateChanged, setPersistence, User, signOut, createUserWithEmailAndPassword, signInWithEmailAndPassword } from 'firebase/auth';
import { auth, db } from '@/lib/firebase';
import { doc, setDoc } from 'firebase/firestore';
import { maintainSession } from '@/lib/auth-session';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  signup: (email: string, pass: string) => Promise<any>;
  login: (email: string, pass: string) => Promise<any>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  signup: async () => {},
  login: async () => {},
  logout: async () => {},
});

async function configurePersistentSignIn() {
  // Use durable same-origin storage when available. Leave Firebase's normal
  // fallback hierarchy in place if the browser blocks local storage.
  try {
    const probe = `betwise:auth-storage:${crypto.randomUUID()}`;
    localStorage.setItem(probe, '1');
    localStorage.removeItem(probe);
    await setPersistence(auth, browserLocalPersistence);
  } catch {
    // Persistence may be restricted in private browsing or managed profiles.
  }
}

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setUser(user);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);
  
  useEffect(() => {
    if (!user) return;
    const session = maintainSession({
      getAuthTime: async () => (await user.getIdTokenResult()).authTime,
      isCurrent: () => auth.currentUser === user,
      signOut: () => signOut(auth),
    });
    const onReturn = () => {
      if (document.visibilityState === 'visible') void session.resume();
    };
    void session.resume();
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('focus', onReturn);
    window.addEventListener('online', onReturn);
    return () => {
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('focus', onReturn);
      window.removeEventListener('online', onReturn);
      session.stop();
    };
  }, [user]);

  const signup = async (email: string, password: string) => {
    await configurePersistentSignIn();
    const userCredential = await createUserWithEmailAndPassword(auth, email, password);
    // Create a user document in Firestore
    const userDocRef = doc(db, 'users', userCredential.user.uid);
    await setDoc(userDocRef, {
      email: userCredential.user.email,
      createdAt: new Date(),
      initialBankroll: 1000 // Default initial bankroll
    });
    return userCredential;
  }

  const login = async (email: string, password: string) => {
    await configurePersistentSignIn();
    return signInWithEmailAndPassword(auth, email, password);
  }

  const logout = () => {
    return signOut(auth);
  }

  const value = {
    user,
    loading,
    signup,
    login,
    logout
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  return useContext(AuthContext);
};