'use client';

import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import type { Account, Bet, Bookmaker, FreeSpin } from '@/lib/types';
import { useAuth } from './auth-context';
import { db } from '@/lib/firebase';
import { collection, getDocs, doc, setDoc, deleteDoc, addDoc, Timestamp } from 'firebase/firestore';
import { markAllRowsDirty } from '@/lib/all-rows-cache';

interface BetContextType {
  bets: Bet[];
  bookmakers: Bookmaker[];
  freeSpins: FreeSpin[];
  accounts: Account[];
  isLoading: boolean;
  addBet: (bet: Omit<Bet, 'id'>) => Promise<void>;
  updateBet: (id: string, bet: Partial<Bet>) => Promise<void>;
  deleteBet: (id: string) => Promise<void>;
  addAccount: (account: Omit<Account, 'id'>) => Promise<Account | null>;
  addBookmaker: (bookmaker: Omit<Bookmaker, 'id'>) => Promise<void>;
  updateBookmaker: (id: string, bookmaker: Partial<Bookmaker>) => Promise<void>;
  deleteBookmaker: (id: string) => Promise<void>;
  addFreeSpin: (freeSpin: Omit<FreeSpin, 'id'>) => Promise<void>;
  updateFreeSpin: (id: string, freeSpin: Partial<FreeSpin>) => Promise<void>;
  deleteFreeSpin: (id: string) => Promise<void>;
  refreshData: () => Promise<void>;
}

const BetContext = createContext<BetContextType | undefined>(undefined);

interface BetProviderProps {
  children: ReactNode;
  loadHistory?: boolean;
}

export function BetProvider({ children, loadHistory = true }: BetProviderProps) {
  const { user } = useAuth();
  const [bets, setBets] = useState<Bet[]>([]);
  const [bookmakers, setBookmakers] = useState<Bookmaker[]>([]);
  const [freeSpins, setFreeSpins] = useState<FreeSpin[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Remove campos undefined (o Firestore não aceita undefined)
  const deepStripUndefined = (input: any): any => {
    if (Array.isArray(input)) {
      return input.map((v) => deepStripUndefined(v));
    }
    if (input && typeof input === 'object' && !(input instanceof Date)) {
      const out: Record<string, any> = {};
      Object.keys(input).forEach((k) => {
        const v = deepStripUndefined((input as any)[k]);
        if (v !== undefined) out[k] = v;
      });
      return out;
    }
    return input;
  };

  const fetchUserData = async (userId: string) => {
    setIsLoading(true);
    try {
      const betsCollectionRef = collection(db, 'users', userId, 'bets');
      const bookmakersCollectionRef = collection(db, 'users', userId, 'bookmakers');
      const freeSpinsCollectionRef = collection(db, 'users', userId, 'freeSpins');
      const accountsCollectionRef = collection(db, 'users', userId, 'accounts');

      const [betsSnapshot, bookmakersSnapshot, freeSpinsSnapshot, accountsSnapshot] = await Promise.all([
        loadHistory ? getDocs(betsCollectionRef) : null,
        loadHistory ? getDocs(bookmakersCollectionRef) : null,
        loadHistory ? getDocs(freeSpinsCollectionRef) : null,
        getDocs(accountsCollectionRef),
      ]);

      const betsData = (betsSnapshot?.docs ?? []).map(doc => {
        const data = doc.data();
        return {
          ...data,
          id: doc.id,
          date: data.date instanceof Timestamp ? data.date.toDate() : new Date(data.date),
        } as Bet;
      });

      const bookmakersData = (bookmakersSnapshot?.docs ?? []).map(doc => ({
        ...doc.data(),
        id: doc.id,
      })) as Bookmaker[];

      const freeSpinsData = (freeSpinsSnapshot?.docs ?? []).map(doc => {
        const data = doc.data();
        return {
          ...data,
          id: doc.id,
          date: data.date instanceof Timestamp ? data.date.toDate() : new Date(data.date),
        } as FreeSpin;
      });

      const accountsData = accountsSnapshot.docs.map(doc => ({
        ...doc.data(),
        id: doc.id,
      })) as Account[];

      setBets(betsData);
      setBookmakers(bookmakersData);
      setFreeSpins(freeSpinsData);
      setAccounts(accountsData);
    } catch (error) {
      console.error('Error fetching user data:', error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (user?.uid) {
      fetchUserData(user.uid);
    } else {
      setBets([]);
      setBookmakers([]);
      setFreeSpins([]);
      setAccounts([]);
      setIsLoading(false);
    }
  }, [user, loadHistory]);

  const addAccount = async (accountData: Omit<Account, 'id'>): Promise<Account | null> => {
    if (!user?.uid) return null;

    try {
      const accountsCollectionRef = collection(db, 'users', user.uid, 'accounts');
      const docRef = await addDoc(accountsCollectionRef, accountData);

      const newAccount: Account = { ...accountData, id: docRef.id };
      setAccounts(prev => [...prev, newAccount]);
      return newAccount;
    } catch (error) {
      console.error('Error adding account:', error);
      throw error;
    }
  };

  const addBet = async (betData: Omit<Bet, 'id'>) => {
    if (!user?.uid) return;

    try {
      const betsCollectionRef = collection(db, 'users', user.uid, 'bets');
      const toSave = deepStripUndefined({
        ...betData,
        date: Timestamp.fromDate(betData.date),
      });
      const docRef = await addDoc(betsCollectionRef, toSave);

      const newBet = { ...betData, id: docRef.id };
      setBets(prev => [...prev, newBet]);
    } catch (error) {
      console.error('Error adding bet:', error);
      throw error;
    }
  };

  const updateBet = async (id: string, betData: Partial<Bet>) => {
    if (!user?.uid) return;

    try {
      const betDocRef = doc(db, 'users', user.uid, 'bets', id);
      const updateData = deepStripUndefined({
        ...betData,
        ...(betData.date && { date: Timestamp.fromDate(betData.date) }),
      });
      
      await setDoc(betDocRef, updateData, { merge: true });
      markAllRowsDirty(user.uid);
      
      setBets(prev => prev.map(bet => 
        bet.id === id ? { ...bet, ...betData } : bet
      ));
    } catch (error) {
      console.error('Error updating bet:', error);
      throw error;
    }
  };

  const deleteBet = async (id: string) => {
    if (!user?.uid) return;

    try {
      const betDocRef = doc(db, 'users', user.uid, 'bets', id);
      await deleteDoc(betDocRef);
      markAllRowsDirty(user.uid);
      
      setBets(prev => prev.filter(bet => bet.id !== id));
    } catch (error) {
      console.error('Error deleting bet:', error);
      throw error;
    }
  };

  const addBookmaker = async (bookmakerData: Omit<Bookmaker, 'id'>) => {
    if (!user?.uid) return;

    try {
      const bookmakersCollectionRef = collection(db, 'users', user.uid, 'bookmakers');
      const toSave = {
        ...bookmakerData,
        currentBalance: bookmakerData.currentBalance ?? bookmakerData.initialBankroll ?? 0,
      };
      const docRef = await addDoc(bookmakersCollectionRef, toSave);

      const newBookmaker = { ...toSave, id: docRef.id };
      setBookmakers(prev => [...prev, newBookmaker]);
    } catch (error) {
      console.error('Error adding bookmaker:', error);
      throw error;
    }
  };

  const updateBookmaker = async (id: string, bookmakerData: Partial<Bookmaker>) => {
    if (!user?.uid) return;

    try {
      const bookmakerDocRef = doc(db, 'users', user.uid, 'bookmakers', id);
      await setDoc(bookmakerDocRef, bookmakerData, { merge: true });
      
      setBookmakers(prev => prev.map(bookmaker => 
        bookmaker.id === id ? { ...bookmaker, ...bookmakerData } : bookmaker
      ));
    } catch (error) {
      console.error('Error updating bookmaker:', error);
      throw error;
    }
  };

  const deleteBookmaker = async (id: string) => {
    if (!user?.uid) return;

    try {
      const bookmakerDocRef = doc(db, 'users', user.uid, 'bookmakers', id);
      await deleteDoc(bookmakerDocRef);
      
      setBookmakers(prev => prev.filter(bookmaker => bookmaker.id !== id));
    } catch (error) {
      console.error('Error deleting bookmaker:', error);
      throw error;
    }
  };

  const addFreeSpin = async (freeSpinData: Omit<FreeSpin, 'id'>) => {
    if (!user?.uid) return;

    try {
      const freeSpinsCollectionRef = collection(db, 'users', user.uid, 'freeSpins');
      const docRef = await addDoc(freeSpinsCollectionRef, {
        ...freeSpinData,
        date: Timestamp.fromDate(freeSpinData.date),
      });

      const newFreeSpin = { ...freeSpinData, id: docRef.id };
      setFreeSpins(prev => [...prev, newFreeSpin]);
    } catch (error) {
      console.error('Error adding free spin:', error);
      throw error;
    }
  };

  const updateFreeSpin = async (id: string, freeSpinData: Partial<FreeSpin>) => {
    if (!user?.uid) return;

    try {
      const freeSpinDocRef = doc(db, 'users', user.uid, 'freeSpins', id);
      const updateData = {
        ...freeSpinData,
        ...(freeSpinData.date && { date: Timestamp.fromDate(freeSpinData.date) }),
      };

      await setDoc(freeSpinDocRef, updateData, { merge: true });
      markAllRowsDirty(user.uid);

      setFreeSpins(prev => prev.map(fs =>
        fs.id === id ? { ...fs, ...freeSpinData } : fs
      ));
    } catch (error) {
      console.error('Error updating free spin:', error);
      throw error;
    }
  };

  const deleteFreeSpin = async (id: string) => {
    if (!user?.uid) return;

    try {
      const freeSpinDocRef = doc(db, 'users', user.uid, 'freeSpins', id);
      await deleteDoc(freeSpinDocRef);
      markAllRowsDirty(user.uid);

      setFreeSpins(prev => prev.filter(fs => fs.id !== id));
    } catch (error) {
      console.error('Error deleting free spin:', error);
      throw error;
    }
  };

  const refreshData = async () => {
    if (user?.uid) {
      await fetchUserData(user.uid);
    }
  };

  const value: BetContextType = {
    bets,
    bookmakers,
    freeSpins,
    accounts,
    isLoading,
    addBet,
    updateBet,
    deleteBet,
    addAccount,
    addBookmaker,
    updateBookmaker,
    deleteBookmaker,
    addFreeSpin,
    updateFreeSpin,
    deleteFreeSpin,
    refreshData,
  };

  return (
    <BetContext.Provider value={value}>
      {children}
    </BetContext.Provider>
  );
}

export function useBets() {
  const context = useContext(BetContext);
  if (context === undefined) {
    throw new Error('useBets must be used within a BetProvider');
  }
  return context;
}
