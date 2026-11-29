
"use client";

import { useState, useEffect, useMemo, useCallback } from 'react';
import type { Bet, Bookmaker as BookmakerType, FreeSpin } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { PlusCircle, BarChart, AlertTriangle, TrendingUp, TrendingDown, Calculator, Wallet, Landmark, Building, FileDown, Loader2, Calendar, Filter, Zap } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Skeleton } from '@/components/ui/skeleton';
import { BetCard } from '@/components/bets/bet-card';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { BetForm } from '@/components/bets/bet-form';
import { SummaryCard } from '@/components/dashboard/summary-card';
import { normalizedHouse, recordedLegs, settledHouseProfit } from '@/lib/bankroll';
import { conditionalProfit, buildDailyResults } from '@/lib/daily-results';
import { DailyMonthResultChart } from '@/components/bets/daily-month-result-chart';
import { BetStatusChart } from '@/components/bets/bet-status-chart';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { startOfDay, startOfWeek, startOfMonth, endOfDay, endOfWeek, endOfMonth, isWithinInterval, format } from 'date-fns';
import { db } from '@/lib/firebase';
import { collection, getDocs, getDoc, doc, setDoc, deleteDoc, addDoc, Timestamp } from 'firebase/firestore';
import { useAuth } from '@/context/auth-context';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { safeHouseUrl } from "@/lib/bankroll";
import { BookmakerForm } from '@/components/bookmakers/bookmaker-form';
import * as XLSX from 'xlsx';
import { calculateSurebet } from '@/lib/surebet-calculator';
import { formatDateSafe, toValidDate } from '@/lib/utils';
import { DailyGoalCard } from '@/components/dashboard/daily-goal-card';
import { QuickResolveDialog } from '@/components/bets/quick-resolve-dialog';

const isSurebetType = (type: Bet['type'] | string | null | undefined) => {
    if (!type) return false;
    if (type === 'surebet' || type === 'pa_surebet') return true;
    if (typeof type === 'string') return type.toLowerCase().includes('surebet');
    return false;
};

const calcBetNet = (bet: Bet) => {
    if (bet.status === 'pending' || bet.status === 'void') return 0;
    if (bet.realizedProfit !== null && bet.realizedProfit !== undefined) return bet.realizedProfit;

    if (bet.type === 'single') {
        const stake = bet.stake ?? 0;
        const odds = bet.odds ?? 0;
        if (bet.status === 'won') return (stake * odds) - stake;
        if (bet.status === 'lost') return -stake;
        return 0;
    }

    if (isSurebetType(bet.type)) {
        const recalculated = bet.subBets ? calculateSurebet(bet.subBets) : null;
        const guaranteedProfit = bet.guaranteedProfit ?? recalculated?.guaranteedProfit ?? 0;
        const combinedPaidStake = recalculated?.totalStake ?? (bet.subBets
            ? (bet.subBets.reduce((s, sb) => s + ((sb.isFreebet ? 0 : (sb.stake ?? 0))), 0) ?? 0)
            : (bet.totalStake ?? 0));

        if (bet.status === 'lost') return -combinedPaidStake;

        if (bet.status === 'won') return guaranteedProfit;
        return 0;
    }

    return 0;
};

const calcBetStake = (bet: Bet) => {
    if (bet.type === 'single') return bet.stake ?? 0;
    if (isSurebetType(bet.type)) {
        // Use recalculated stake to ensure consistency
        const recalculated = bet.subBets ? calculateSurebet(bet.subBets) : null;
        const combinedPaidStake = recalculated?.totalStake ?? (bet.subBets
            ? (bet.subBets.reduce((s, sb) => s + ((sb.isFreebet ? 0 : (sb.stake ?? 0))), 0) ?? 0)
            : (bet.totalStake ?? 0));
        return combinedPaidStake;
    }
    return 0;
};

export default function BetsPage() {
    const { user, loading: authLoading } = useAuth();
    const router = useRouter();
    
    // States
    const [bets, setBets] = useState<Bet[]>([]);
    const [bookmakers, setBookmakers] = useState<BookmakerType[]>([]);
    const [freeSpins, setFreeSpins] = useState<FreeSpin[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isExporting, setIsExporting] = useState(false);
    
    // Dialog/Modal states
    const [isBetFormOpen, setIsBetFormOpen] = useState(false);
    const [betToEdit, setBetToEdit] = useState<Bet | null>(null);
    const [betToDelete, setBetToDelete] = useState<Bet | null>(null);
    const [betToResolve, setBetToResolve] = useState<Bet | null>(null);
    const [dailyGoal, setDailyGoal] = useState<number>(0);
    const [showForecast, setShowForecast] = useState(false);
    const [savingForecast, setSavingForecast] = useState(false);
    const [historyQuery, setHistoryQuery] = useState('');
    const [historyLayout, setHistoryLayout] = useState<'grid' | 'list'>('grid');
    const [isBookmakerFormOpen, setIsBookmakerFormOpen] = useState(false);
    const [bookmakerToEdit, setBookmakerToEdit] = useState<BookmakerType | null>(null);
    // Filter states
    const [filterStatus, setFilterStatus] = useState<string>("all");
    const [dateFilter, setDateFilter] = useState<string>("today");
    const [dayFilter, setDayFilter] = useState<number[]>([]); // 0=Dom, 6=Sáb
    const [customDateStart, setCustomDateStart] = useState<string>("");
    const [customDateEnd, setCustomDateEnd] = useState<string>("");
    const [selectedMonth, setSelectedMonth] = useState<string>(() => {
        const now = new Date();
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    });
    const [profitFilter, setProfitFilter] = useState<string>("all");
    const [minProfit, setMinProfit] = useState<string>("");
    const [maxProfit, setMaxProfit] = useState<string>("");
    const [statsTypeFilter, setStatsTypeFilter] = useState<string>("all");
    const [statsStatusFilter, setStatsStatusFilter] = useState<string>("all");
    const [statsSportFilter, setStatsSportFilter] = useState<string>("all");
    const [statsBookmakerFilter, setStatsBookmakerFilter] = useState<string>("all");
    const [statsRoiMin, setStatsRoiMin] = useState<string>("");
    const [statsRoiMax, setStatsRoiMax] = useState<string>("");
    const [statsSort, setStatsSort] = useState<string>("date_desc");
    const [showAllRaw, setShowAllRaw] = useState<boolean>(false);
    const [lastSavedId, setLastSavedId] = useState<string | null>(null);
    const [lastSavedPresent, setLastSavedPresent] = useState<boolean | null>(null);
    const [isHouseRegistryOpen, setIsHouseRegistryOpen] = useState(false);
    
    const { toast } = useToast();

    // Data fetching
    const parseStoredDate = (raw: unknown): Date | null => {
        if (!raw) return null;
        if (raw instanceof Date) return Number.isFinite(raw.getTime()) ? raw : null;
        if (raw instanceof Timestamp) return raw.toDate();
        if (typeof raw === 'number') {
            const d = new Date(raw);
            return Number.isFinite(d.getTime()) ? d : null;
        }
        if (typeof raw === 'string') {
            const s = raw.trim();
            const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
            if (br) {
                const day = Number(br[1]);
                const month = Number(br[2]);
                const year = Number(br[3]);
                const d = new Date(year, month - 1, day);
                return Number.isFinite(d.getTime()) ? d : null;
            }
            const isoDateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
            if (isoDateOnly) {
                const year = Number(isoDateOnly[1]);
                const month = Number(isoDateOnly[2]);
                const day = Number(isoDateOnly[3]);
                const d = new Date(year, month - 1, day);
                return Number.isFinite(d.getTime()) ? d : null;
            }
            const d = new Date(s);
            return Number.isFinite(d.getTime()) ? d : null;
        }
        if (typeof raw === 'object') {
            const seconds = (raw as any)?.seconds;
            if (typeof seconds === 'number') {
                const d = new Date(seconds * 1000);
                return Number.isFinite(d.getTime()) ? d : null;
            }
        }
        return null;
    };

    const fetchUserData = useCallback(async (userId: string) => {
        setIsLoading(true);
        try {
            const betsCollectionRef = collection(db, 'users', userId, 'bets');
            const bookmakersCollectionRef = collection(db, 'users', userId, 'bookmakers');
            const freeSpinsCollectionRef = collection(db, 'users', userId, 'freeSpins');

            const [betsSnapshot, bookmakersSnapshot, freeSpinsSnapshot] = await Promise.all([
                getDocs(betsCollectionRef),
                getDocs(bookmakersCollectionRef),
                getDocs(freeSpinsCollectionRef),
            ]);

            const betsData = betsSnapshot.docs.map(doc => {
                const data = doc.data();
                const rawDate = (data as any).date;
                const parsedDate = parseStoredDate(rawDate) ?? new Date(0);
                return {
                    ...data,
                    id: doc.id,
                    date: parsedDate
                } as Bet;
            }).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
            setBets(betsData);
            if (lastSavedId) {
                setLastSavedPresent(betsData.some(b => b.id === lastSavedId));
            } else {
                setLastSavedPresent(null);
            }
            
            const bookmakersData = bookmakersSnapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }) as BookmakerType);
            setBookmakers(bookmakersData);

            const freeSpinsData = freeSpinsSnapshot.docs.map(doc => {
                const data = doc.data() as any;
                const parsedDate = parseStoredDate(data.date) ?? new Date(0);
                return {
                    ...data,
                    id: doc.id,
                    date: parsedDate,
                } as FreeSpin;
            });
            setFreeSpins(freeSpinsData.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()));

            // Carregar overrides de totais (configuração do dashboard)
            try {
                const settingsDocRef = doc(db, 'users', userId, 'settings', 'dashboard');
                const settingsSnap = await getDoc(settingsDocRef);
                if (settingsSnap.exists()) {
                    const data = settingsSnap.data() as any;
                    setShowForecast(data?.showDailyForecast === true);
                    setDailyGoal(typeof data?.dailyProfitGoal === 'number' ? data.dailyProfitGoal : 0);
                } else {
                    setDailyGoal(0);
                    setShowForecast(false);
                }
            } catch (e) {
                console.warn('Falha ao carregar configurações do dashboard.', e);
            }

        } catch (error) {
            console.error("Error fetching user data:", error);
            toast({
                variant: 'destructive',
                title: 'Erro ao carregar dados',
                description: 'Não foi possível buscar seus dados do Firestore.'
            });
        } finally {
            setIsLoading(false);
        }
    }, [toast, lastSavedId]);

    useEffect(() => {
        if (user) {
            fetchUserData(user.uid);
        } else if (!authLoading) {
            setIsLoading(false);
            router.replace('/login');
        }
    }, [user, authLoading, fetchUserData, router]);

    const betTypeLabels: Record<Bet['type'], string> = {
        single: 'Simples',
        surebet: 'Surebet',
        pa_surebet: 'P.A. Surebet'
    };

    const getBetTypeLabel = (type: Bet['type'] | string | null | undefined) => {
        if (!type) return '—';
        if (type === 'single' || type === 'surebet' || type === 'pa_surebet') {
            return betTypeLabels[type];
        }
        if (typeof type === 'string') {
            if (type.toLowerCase().includes('surebet')) return 'Surebet';
        }
        return String(type);
    };

    const betStatusLabels: Record<Bet['status'], string> = {
        pending: 'Pendente',
        won: 'Ganha',
        lost: 'Perdida',
        cashed_out: 'Cash Out',
        void: 'Anulada'
    };

    const betTypeLabel = (type: Bet['type']) => {
        if (type === 'single') return 'Simples';
        if (type === 'surebet') return 'Surebet';
        if (type === 'pa_surebet') return 'P.A. Surebet';
        return type;
    };

    const formatCurrency = (v: number | null | undefined) =>
        v == null ? '' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

    const betToRow = (bet: Bet) => {
        const net = calcBetNet(bet);
        const calc = (bet.type === 'surebet' || bet.type === 'pa_surebet') && bet.subBets
            ? calculateSurebet(bet.subBets) : null;
        const bookmakers = bet.type === 'single'
            ? (bet.bookmaker ?? '')
            : (bet.subBets?.map(s => s.bookmaker).join(' / ') ?? '');
        const stakes = bet.type === 'single'
            ? formatCurrency(bet.stake)
            : (bet.subBets?.map(s => `${s.bookmaker}: ${formatCurrency(s.stake)}`).join(' | ') ?? '');
        const odds = bet.type === 'single'
            ? (bet.odds?.toFixed(2) ?? '')
            : (bet.subBets?.map(s => `${s.bookmaker}: @${s.odds?.toFixed(2)}`).join(' | ') ?? '');
        const hasPa = bet.type === 'single'
            ? ''
            : (bet.subBets?.map(s => `${s.bookmaker}: ${s.hasPa === false ? 'Não' : s.hasPa === true ? 'Sim' : '?'}`).join(' | ') ?? '');
        const profit = net ?? (calc?.guaranteedProfit ?? null);
        const roi = calc?.profitPercentage ?? (
            bet.type === 'single' && bet.stake && bet.stake > 0 && profit != null
                ? (profit / bet.stake) * 100 : null
        );
        return {
            'Data': new Date(bet.date).toLocaleDateString('pt-BR'),
            'Evento': bet.event,
            'Tipo': betTypeLabel(bet.type),
            'Aposta Aumentada': bet.type === 'single' && bet.isBoostedBet ? 'Sim' : 'Nao',
            'Esporte': bet.sport,
            'Status': betStatusLabels[bet.status],
            'Casa(s)': bookmakers,
            'Conta': bet.accountName ?? '',
            'Stake(s)': stakes,
            'Odds': odds,
            'Total Apostado': calc ? formatCurrency(calc.totalStake) : formatCurrency(bet.stake),
            'Lucro / Resultado': formatCurrency(profit),
            'ROI (%)': roi != null ? `${roi.toFixed(2)}%` : '',
            'P.A. por Casa': hasPa,
            'Notas': bet.notes ?? '',
        };
    };

    const exportBets = (scope: 'all' | 'filtered' | 'month') => {
        const wb = XLSX.utils.book_new();
        const monthNames = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];

        if (scope === 'month') {
            // One sheet per month, sorted chronologically
            const byMonth: Record<string, Bet[]> = {};
            for (const bet of [...bets].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())) {
                const d = new Date(bet.date);
                const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
                if (!byMonth[key]) byMonth[key] = [];
                byMonth[key].push(bet);
            }
            for (const [key, monthBets] of Object.entries(byMonth).sort()) {
                const [year, month] = key.split('-');
                const sheetName = `${monthNames[parseInt(month) - 1]} ${year}`.slice(0, 31);
                const rows = monthBets.map(betToRow);
                const ws = XLSX.utils.json_to_sheet(rows);
                ws['!cols'] = [8,30,12,12,10,25,15,35,30,14,18,10,30,40].map(w => ({ wch: w }));
                XLSX.utils.book_append_sheet(wb, ws, sheetName);
            }
        } else {
            const source = scope === 'filtered' ? filteredBets : bets;
            const rows = [...source]
                .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
                .map(betToRow);
            const ws = XLSX.utils.json_to_sheet(rows);
            ws['!cols'] = [8,30,12,12,10,25,15,35,30,14,18,10,30,40].map(w => ({ wch: w }));
            const label = scope === 'filtered' ? 'Apostas Filtradas' : 'Todas as Apostas';
            XLSX.utils.book_append_sheet(wb, ws, label);
        }

        const filename = scope === 'month'
            ? 'betwise_por_mes.xlsx'
            : scope === 'filtered'
            ? 'betwise_filtradas.xlsx'
            : 'betwise_todas_apostas.xlsx';
        XLSX.writeFile(wb, filename);
    };
    
    const monthlyProfitSummary = useMemo(() => {
        const calcProfit = (bet: Bet) => {
            if (bet.status === 'pending' || bet.status === 'void') return 0;
            if (bet.realizedProfit !== null && bet.realizedProfit !== undefined) return bet.realizedProfit;
            if (bet.type === 'single') {
                const stake = bet.stake ?? 0;
                const odds = bet.odds ?? 0;
                if (bet.status === 'won') return (stake * odds) - stake;
                if (bet.status === 'lost') return -stake;
                return 0;
            } else if (bet.type === 'surebet' || bet.type === 'pa_surebet') {
                if (bet.status === 'won') return (bet.guaranteedProfit ?? 0);
                if (bet.status === 'lost') {
                    const combinedPaidStake = bet.subBets
                        ? (bet.subBets.reduce((s, sb) => s + ((sb.isFreebet ? 0 : (sb.stake ?? 0))), 0) ?? 0)
                        : (bet.totalStake ?? 0);
                    return -combinedPaidStake;
                }
                return 0;
            }
            return 0;
        };

        const now = new Date();
        const currentYear = now.getFullYear();
        const currentMonth = now.getMonth();
        const prevDate = new Date(currentYear, currentMonth - 1, 1);
        const prevYear = prevDate.getFullYear();
        const prevMonth = prevDate.getMonth();

        const currentMonthProfit = bets.reduce((sum, bet) => {
            const d = new Date(bet.date);
            return d.getFullYear() === currentYear && d.getMonth() === currentMonth
                ? sum + calcProfit(bet)
                : sum;
        }, 0);

        const prevMonthProfit = bets.reduce((sum, bet) => {
            const d = new Date(bet.date);
            return d.getFullYear() === prevYear && d.getMonth() === prevMonth
                ? sum + calcProfit(bet)
                : sum;
        }, 0);

        const fsCurrentMonthProfit = freeSpins.reduce((sum, fs) => {
            const d = new Date(fs.date);
            return d.getFullYear() === currentYear && d.getMonth() === currentMonth
                ? sum + (fs.wonAmount ?? 0)
                : sum;
        }, 0);

        const fsPrevMonthProfit = freeSpins.reduce((sum, fs) => {
            const d = new Date(fs.date);
            return d.getFullYear() === prevYear && d.getMonth() === prevMonth
                ? sum + (fs.wonAmount ?? 0)
                : sum;
        }, 0);

        const monthNames = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
        const prevMonthLabel = `${monthNames[prevMonth]} ${prevYear}`;

        return { currentMonthProfit: currentMonthProfit + fsCurrentMonthProfit, prevMonthProfit: prevMonthProfit + fsPrevMonthProfit, prevMonthLabel };
    }, [bets, freeSpins]);

    // Lucro do dia, usado pela meta diária.
    const todayProfit = useMemo(() => {
        const start = startOfDay(new Date());
        const end = endOfDay(new Date());
        return bets.reduce((sum, bet) => {
            const d = toValidDate(bet.date);
            if (!d || !isWithinInterval(d, { start, end })) return sum;
            return sum + calcBetNet(bet);
        }, 0) + freeSpins.reduce((sum, spin) => {
            const date = toValidDate(spin.date);
            return date && isWithinInterval(date, { start, end }) ? sum + (spin.wonAmount ?? 0) : sum;
        }, 0);
    }, [bets, freeSpins]);

    const todayForecast = useMemo(() => {
        const start = startOfDay(new Date());
        const end = endOfDay(start);
        return bets.reduce((sum, bet) => {
            const date = toValidDate(bet.date);
            return date && isWithinInterval(date, { start, end }) ? sum + (conditionalProfit(bet) ?? 0) : sum;
        }, 0);
    }, [bets]);

    // Avisa quando a meta do dia é batida, uma vez por dia (localStorage evita
    // repetir o toast a cada refresh/recarregamento de dados).
    useEffect(() => {
        if (!user || dailyGoal <= 0 || todayProfit < dailyGoal) return;
        const todayKey = format(new Date(), 'yyyy-MM-dd');
        const storageKey = `betwise_goal_hit_${user.uid}_${todayKey}`;
        try {
            if (localStorage.getItem(storageKey) === 'true') return;
            localStorage.setItem(storageKey, 'true');
        } catch {}
        toast({
            title: '🎯 Meta do dia batida!',
            description: `Lucro de ${todayProfit.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} hoje (meta: ${dailyGoal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}).`,
        });
    }, [user, dailyGoal, todayProfit, toast]);

    const monthFilterOptions = useMemo(() => {
        const monthNames = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
        const existingYears = Array.from(
            new Set(
                bets
                    .map((bet) => new Date(bet.date).getFullYear())
                    .filter((year) => Number.isFinite(year))
            )
        );
        const currentYear = new Date().getFullYear();
        const years = Array.from(new Set([currentYear, ...existingYears]))
            .sort((a, b) => b - a)
            .map(String);

        return {
            months: monthNames.map((label, index) => ({
                value: String(index + 1).padStart(2, '0'),
                label,
            })),
            years,
        };
    }, [bets]);

    const [selectedMonthYear, selectedMonthNumber] = selectedMonth.split('-');
    const setSpecificMonthPart = (part: 'year' | 'month', value: string) => {
        const fallbackYear = selectedMonthYear || String(new Date().getFullYear());
        const fallbackMonth = selectedMonthNumber || String(new Date().getMonth() + 1).padStart(2, '0');
        setSelectedMonth(part === 'year' ? `${value}-${fallbackMonth}` : `${fallbackYear}-${value}`);
    };

    const filteredBets = useMemo(() => {
        let filtered = bets;

        // Filter by status
        const otherStatuses: Bet['status'][] = ['cashed_out', 'void'];
        if (filterStatus !== 'all') {
            if (filterStatus === 'other') {
                filtered = filtered.filter(bet => otherStatuses.includes(bet.status));
            } else {
                filtered = filtered.filter(bet => bet.status === filterStatus);
            }
        }

        // Filter by date
        if (dateFilter !== 'all') {
            const now = new Date();
            let startDate: Date;
            let endDate: Date;

            switch (dateFilter) {
                case 'today':
                    startDate = startOfDay(now);
                    endDate = endOfDay(now);
                    break;
                case 'week':
                    startDate = startOfWeek(now);
                    endDate = endOfWeek(now);
                    break;
                case 'month':
                    startDate = startOfMonth(now);
                    endDate = endOfMonth(now);
                    break;
                case 'previous_month': {
                    const previousMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
                    startDate = startOfMonth(previousMonth);
                    endDate = endOfMonth(previousMonth);
                    break;
                }
                case 'specific_month':
                    if (selectedMonth) {
                        const base = new Date(`${selectedMonth}-01T00:00:00`);
                        startDate = startOfMonth(base);
                        endDate = endOfMonth(base);
                    } else {
                        return filtered;
                    }
                    break;
                case 'custom':
                    if (customDateStart && customDateEnd) {
                        startDate = startOfDay(new Date(customDateStart));
                        endDate = endOfDay(new Date(customDateEnd));
                    } else {
                        return filtered; // Return without date filter if custom dates are not set
                    }
                    break;
                default:
                    return filtered;
            }

            filtered = filtered.filter(bet => {
                const betDate = new Date(bet.date);
                return isWithinInterval(betDate, { start: startDate, end: endDate });
            });
        }

        // Filter by day of week (multi-select): if none selected, keep all
        if (dayFilter.length > 0) {
            filtered = filtered.filter(bet => {
                const d = new Date(bet.date).getDay(); // 0=Dom
                return dayFilter.includes(d);
            });
        }

        // Filter by profit
        if (profitFilter !== 'all') {
            filtered = filtered.filter(bet => {
                let profit: number = 0;

                if (bet.realizedProfit != null) {
                    profit = bet.realizedProfit;
                } else if (bet.status === 'won') {
                    if (bet.type === 'single') {
                        const stake = bet.stake ?? 0;
                        const odds = bet.odds ?? 0;
                        profit = (stake * odds) - stake;
                    } else {
                        profit = bet.guaranteedProfit ?? 0;
                    }
                } else if (bet.status === 'lost') {
                    if (bet.type === 'single') {
                        profit = -(bet.stake ?? 0);
                    } else {
                        profit = -(bet.totalStake ?? 0);
                    }
                }

                switch (profitFilter) {
                    case 'positive':
                        return profit > 0;
                    case 'negative':
                        return profit < 0;
                    case 'range':
                        const min = minProfit ? parseFloat(minProfit) : -Infinity;
                        const max = maxProfit ? parseFloat(maxProfit) : Infinity;
                        return profit >= min && profit <= max;
                    default:
                        return true;
                }
            });
        }

        return filtered;
    }, [bets, filterStatus, dateFilter, selectedMonth, customDateStart, customDateEnd, profitFilter, minProfit, maxProfit, dayFilter]);

    const filteredFreeSpins = useMemo(() => {
        let filtered = freeSpins;

        if (dateFilter !== 'all') {
            const now = new Date();
            let startDate: Date;
            let endDate: Date;

            switch (dateFilter) {
                case 'today':
                    startDate = startOfDay(now);
                    endDate = endOfDay(now);
                    break;
                case 'week':
                    startDate = startOfWeek(now);
                    endDate = endOfWeek(now);
                    break;
                case 'month':
                    startDate = startOfMonth(now);
                    endDate = endOfMonth(now);
                    break;
                case 'previous_month': {
                    const previousMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
                    startDate = startOfMonth(previousMonth);
                    endDate = endOfMonth(previousMonth);
                    break;
                }
                case 'specific_month':
                    if (selectedMonth) {
                        const base = new Date(`${selectedMonth}-01T00:00:00`);
                        startDate = startOfMonth(base);
                        endDate = endOfMonth(base);
                    } else {
                        return filtered;
                    }
                    break;
                case 'custom':
                    if (customDateStart && customDateEnd) {
                        startDate = startOfDay(new Date(customDateStart));
                        endDate = endOfDay(new Date(customDateEnd));
                    } else {
                        return filtered;
                    }
                    break;
                default:
                    return filtered;
            }

            filtered = filtered.filter((fs) => {
                const fsDate = new Date(fs.date);
                return isWithinInterval(fsDate, { start: startDate, end: endDate });
            });
        }

        if (dayFilter.length > 0) {
            filtered = filtered.filter((fs) => dayFilter.includes(new Date(fs.date).getDay()));
        }

        if (profitFilter !== 'all') {
            filtered = filtered.filter((fs) => {
                const profit = fs.wonAmount ?? 0;
                switch (profitFilter) {
                    case 'positive':
                        return profit > 0;
                    case 'negative':
                        return profit < 0;
                    case 'range': {
                        const min = minProfit ? parseFloat(minProfit) : -Infinity;
                        const max = maxProfit ? parseFloat(maxProfit) : Infinity;
                        return profit >= min && profit <= max;
                    }
                    default:
                        return true;
                }
            });
        }

        return filtered;
    }, [freeSpins, dateFilter, selectedMonth, customDateStart, customDateEnd, profitFilter, minProfit, maxProfit, dayFilter]);

    // Filtered statistics
    const filteredStats = useMemo(() => {
        const filteredFreeSpinsProfit = filteredFreeSpins.reduce((acc, fs) => acc + (fs.wonAmount ?? 0), 0);
        const filteredProfit = filteredBets.reduce((acc, bet) => acc + calcBetNet(bet), 0) + filteredFreeSpinsProfit;

        // Total apostado no período filtrado (somando stakes de singles e surebets)
        const totalStaked = filteredBets.reduce((sum, bet) => {
            if (bet.type === 'single') {
                return sum + (bet.stake ?? 0);
            }
            if (bet.type === 'surebet' || bet.type === 'pa_surebet') {
                const combinedPaidStake = bet.subBets
                    ? (bet.subBets.reduce((s, sb) => s + ((sb.isFreebet ? 0 : (sb.stake ?? 0))), 0) ?? 0)
                    : (bet.totalStake ?? 0);
                return sum + combinedPaidStake;
            }
            return sum;
        }, 0);

        // Possível ganho do período (lucro potencial):
        // - Se houver realizedProfit, usa-se este valor
        // Ganho realizado: apostas pendentes/cashout sem lucro final nao entram.
        const potentialGain = filteredBets.reduce((sum, bet) => {
            const net = calcBetNet(bet);
            return net > 0 ? sum + net : sum;
        }, 0) + Math.max(filteredFreeSpinsProfit, 0);

        // Retorno potencial (payout total creditado):
        const potentialPayout = filteredBets.reduce((sum, bet) => {
            if (bet.realizedProfit !== null && bet.realizedProfit !== undefined) {
                // sem perder fidelidade: payout ≈ lucro + custo
                if (bet.type === 'single') {
                    const stake = bet.stake ?? 0;
                    return sum + (bet.realizedProfit + stake);
                }
                const combinedPaidStake = bet.subBets
                    ? (bet.subBets.reduce((s, sb) => s + ((sb.isFreebet ? 0 : (sb.stake ?? 0))), 0) ?? 0)
                    : (bet.totalStake ?? 0);
                return sum + (bet.realizedProfit + combinedPaidStake);
            }

            if (bet.type === 'single') {
                const stake = bet.stake ?? 0;
                const odds = bet.odds ?? 0;
                if (bet.status === 'won') {
                    return sum + (stake * odds);
                }
                return sum;
            }

            if (bet.type === 'surebet' || bet.type === 'pa_surebet') {
                const combinedPaidStake = bet.subBets
                    ? (bet.subBets.reduce((s, sb) => s + ((sb.isFreebet ? 0 : (sb.stake ?? 0))), 0) ?? 0)
                    : (bet.totalStake ?? 0);
                if (bet.status === 'won') {
                    const profitToUse = bet.guaranteedProfit ?? 0;
                    return sum + (profitToUse + combinedPaidStake);
                }
                return sum;
            }
            return sum;
        }, 0) + Math.max(filteredFreeSpinsProfit, 0);

        const filteredWinRate = filteredBets.length > 0 ? 
            (filteredBets.filter(b => b.status === 'won').length / filteredBets.filter(b => ['won', 'lost'].includes(b.status)).length) * 100 : 0;

        const lossAmount = filteredBets.reduce((sum, bet) => {
            const net = calcBetNet(bet);
            return net < 0 ? sum + (-net) : sum;
        }, 0);

        const finalBalance = filteredProfit;

        return {
            totalBets: filteredBets.length,
            profit: filteredProfit,
            winRate: filteredWinRate,
            wonBets: filteredBets.filter(b => b.status === 'won').length,
            lostBets: filteredBets.filter(b => b.status === 'lost').length,
            pendingBets: filteredBets.filter(b => b.status === 'pending').length,
            totalStaked,
            potentialGain,
            potentialPayout,
            lossAmount,
            finalBalance
        };
    }, [filteredBets, filteredFreeSpins]);

    const boostedBetStats = useMemo(() => {
        const boostedBets = filteredBets.filter((bet) => bet.type === 'single' && bet.isBoostedBet);
        const totalStaked = boostedBets.reduce((sum, bet) => sum + (bet.stake ?? 0), 0);
        const totalNet = boostedBets.reduce((sum, bet) => sum + calcBetNet(bet), 0);
        const totalProfit = boostedBets.reduce((sum, bet) => {
            const net = calcBetNet(bet);
            return net > 0 ? sum + net : sum;
        }, 0);
        const totalLoss = boostedBets.reduce((sum, bet) => {
            const net = calcBetNet(bet);
            return net < 0 ? sum + (-net) : sum;
        }, 0);
        const wonBets = boostedBets.filter((bet) => bet.status === 'won').length;
        const lostBets = boostedBets.filter((bet) => bet.status === 'lost').length;
        const settledCount = wonBets + lostBets;
        const winRate = settledCount > 0 ? (wonBets / settledCount) * 100 : 0;
        const roi = totalStaked > 0 ? (totalNet / totalStaked) * 100 : 0;
        const recent = boostedBets
            .slice()
            .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
            .slice(0, 5);

        return {
            bets: boostedBets,
            count: boostedBets.length,
            totalStaked,
            totalNet,
            totalProfit,
            totalLoss,
            wonBets,
            lostBets,
            winRate,
            roi,
            recent,
        };
    }, [filteredBets]);

    const allBetsStats = useMemo(() => {
        const rows = bets.map(bet => {
            const staked = calcBetStake(bet);
            const net = calcBetNet(bet);
            const roi = staked > 0 ? (net / staked) * 100 : 0;
            return { bet, staked, net, roi };
        });

        const totalStaked = rows.reduce((sum, row) => sum + row.staked, 0);
        const totalNet = rows.reduce((sum, row) => sum + row.net, 0);
        const totalProfit = rows.reduce((sum, row) => sum + (row.net > 0 ? row.net : 0), 0);
        const totalLoss = rows.reduce((sum, row) => sum + (row.net < 0 ? -row.net : 0), 0);
        const profitPercent = totalStaked > 0 ? (totalProfit / totalStaked) * 100 : 0;
        const lossPercent = totalStaked > 0 ? (totalLoss / totalStaked) * 100 : 0;
        const positiveCount = rows.filter(row => row.net > 0).length;
        const negativeCount = rows.filter(row => row.net < 0).length;
        const negativeRoiProfitCount = rows.filter(row => row.roi < 0 && row.net > 0).length;
        const negativeRoiProfitRate = rows.length > 0 ? (negativeRoiProfitCount / rows.length) * 100 : 0;

        const bucketDefs = [
            { key: 'lt-10', label: '≤ -10%', min: -Infinity, max: -10 },
            { key: 'btw-10-5', label: '-10% a -5%', min: -10, max: -5 },
            { key: 'btw-5-0', label: '-5% a 0%', min: -5, max: 0 },
            { key: 'btw-0-5', label: '0% a 5%', min: 0, max: 5 },
            { key: 'btw-5-10', label: '5% a 10%', min: 5, max: 10 },
            { key: 'gt-10', label: '> 10%', min: 10, max: Infinity },
        ];

        const roiBuckets = bucketDefs.map(bucket => {
            const count = rows.filter(row => {
                if (bucket.max === Infinity) return row.roi >= bucket.min;
                if (bucket.min === -Infinity) return row.roi <= bucket.max;
                return row.roi >= bucket.min && row.roi < bucket.max;
            }).length;
            const percent = rows.length > 0 ? (count / rows.length) * 100 : 0;
            return { ...bucket, count, percent };
        });

        return {
            rows,
            totalStaked,
            totalNet,
            totalProfit,
            totalLoss,
            profitPercent,
            lossPercent,
            positiveCount,
            negativeCount,
            negativeRoiProfitCount,
            negativeRoiProfitRate,
            roiBuckets
        };
    }, [bets]);

    const statsOptions = useMemo(() => {
        const sports = Array.from(new Set(bets.map(b => b.sport).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'pt-BR'));
        const bookmakerSet = new Set<string>();
        for (const bet of bets) {
            if (bet.bookmaker) bookmakerSet.add(bet.bookmaker);
            for (const sb of bet.subBets ?? []) {
                if (sb.bookmaker) bookmakerSet.add(sb.bookmaker);
            }
        }
        const bookmakersList = Array.from(bookmakerSet).sort((a, b) => a.localeCompare(b, 'pt-BR'));
        return { sports, bookmakers: bookmakersList };
    }, [bets]);

    const statsRowsFiltered = useMemo(() => {
        const normalizedType = (value: string) => value.trim().toLowerCase();
        let rows = allBetsStats.rows.slice();

        if (statsTypeFilter !== 'all') {
            rows = rows.filter(({ bet }) => {
                const t = normalizedType(String(bet.type ?? ''));
                return t === normalizedType(statsTypeFilter);
            });
        }

        if (statsStatusFilter !== 'all') {
            rows = rows.filter(({ bet }) => bet.status === statsStatusFilter);
        }

        if (statsSportFilter !== 'all') {
            rows = rows.filter(({ bet }) => bet.sport === statsSportFilter);
        }

        if (statsBookmakerFilter !== 'all') {
            rows = rows.filter(({ bet }) => {
                if (bet.type === 'single') return bet.bookmaker === statsBookmakerFilter;
                return (bet.subBets ?? []).some(sb => sb.bookmaker === statsBookmakerFilter);
            });
        }

        const roiMin = statsRoiMin ? Number(statsRoiMin) : undefined;
        const roiMax = statsRoiMax ? Number(statsRoiMax) : undefined;
        if (roiMin !== undefined && !Number.isNaN(roiMin)) {
            rows = rows.filter(({ roi }) => roi >= roiMin);
        }
        if (roiMax !== undefined && !Number.isNaN(roiMax)) {
            rows = rows.filter(({ roi }) => roi <= roiMax);
        }

        const sorters: Record<string, (a: typeof rows[number], b: typeof rows[number]) => number> = {
            date_desc: (a, b) => new Date(b.bet.date).getTime() - new Date(a.bet.date).getTime(),
            date_asc: (a, b) => new Date(a.bet.date).getTime() - new Date(b.bet.date).getTime(),
            roi_desc: (a, b) => b.roi - a.roi,
            roi_asc: (a, b) => a.roi - b.roi,
            net_desc: (a, b) => b.net - a.net,
            net_asc: (a, b) => a.net - b.net,
            stake_desc: (a, b) => b.staked - a.staked,
            stake_asc: (a, b) => a.staked - b.staked,
        };

        rows.sort(sorters[statsSort] ?? sorters.date_desc);
        return rows;
    }, [allBetsStats.rows, statsTypeFilter, statsStatusFilter, statsSportFilter, statsBookmakerFilter, statsRoiMin, statsRoiMax, statsSort]);

    const statsSummary = useMemo(() => {
        const rows = statsRowsFiltered;
        const totalStaked = rows.reduce((sum, row) => sum + row.staked, 0);
        const totalNet = rows.reduce((sum, row) => sum + row.net, 0);
        const totalProfit = rows.reduce((sum, row) => sum + (row.net > 0 ? row.net : 0), 0);
        const totalLoss = rows.reduce((sum, row) => sum + (row.net < 0 ? -row.net : 0), 0);
        const profitPercent = totalStaked > 0 ? (totalProfit / totalStaked) * 100 : 0;
        const lossPercent = totalStaked > 0 ? (totalLoss / totalStaked) * 100 : 0;
        const positiveCount = rows.filter(row => row.net > 0).length;
        const negativeCount = rows.filter(row => row.net < 0).length;
        const negativeRoiProfitCount = rows.filter(row => row.roi < 0 && row.net > 0).length;
        const negativeRoiProfitRate = rows.length > 0 ? (negativeRoiProfitCount / rows.length) * 100 : 0;

        const bucketDefs = [
            { key: 'lt-10', label: '≤ -10%', min: -Infinity, max: -10 },
            { key: 'btw-10-5', label: '-10% a -5%', min: -10, max: -5 },
            { key: 'btw-5-0', label: '-5% a 0%', min: -5, max: 0 },
            { key: 'btw-0-5', label: '0% a 5%', min: 0, max: 5 },
            { key: 'btw-5-10', label: '5% a 10%', min: 5, max: 10 },
            { key: 'gt-10', label: '> 10%', min: 10, max: Infinity },
        ];

        const roiBuckets = bucketDefs.map(bucket => {
            const count = rows.filter(row => {
                if (bucket.max === Infinity) return row.roi >= bucket.min;
                if (bucket.min === -Infinity) return row.roi <= bucket.max;
                return row.roi >= bucket.min && row.roi < bucket.max;
            }).length;
            const percent = rows.length > 0 ? (count / rows.length) * 100 : 0;
            return { ...bucket, count, percent };
        });

        return {
            totalStaked,
            totalNet,
            totalProfit,
            totalLoss,
            profitPercent,
            lossPercent,
            positiveCount,
            negativeCount,
            negativeRoiProfitCount,
            negativeRoiProfitRate,
            roiBuckets
        };
    }, [statsRowsFiltered]);

    const cpfStats = useMemo(() => {
        const ensureBucket = (byCpf: Record<string, { key: string; cpf: string; accountName: string; profit: number; betsCount: number }>, rawCpf: string, rawAccountName: string) => {
            const cleanCpf = rawCpf.trim();
            const key = cleanCpf || 'SEM_CPF';
            const cpf = cleanCpf || 'Sem CPF';
            const accountName = rawAccountName.trim();

            if (!byCpf[key]) {
                byCpf[key] = { key, cpf, accountName, profit: 0, betsCount: 0 };
            } else if (!byCpf[key].accountName && accountName) {
                byCpf[key].accountName = accountName;
            }

            return byCpf[key];
        };

        const calcSingleProfit = (bet: Bet) => {
            if (bet.status === 'pending' || bet.status === 'void') return 0;
            if (bet.realizedProfit !== null && bet.realizedProfit !== undefined) return bet.realizedProfit;
            const stake = bet.stake ?? 0;
            const odds = bet.odds ?? 0;
            if (bet.status === 'won') return (stake * odds) - stake;
            if (bet.status === 'lost') return -stake;
            return 0;
        };

        const calcSurebetTotalProfit = (bet: Bet) => {
            if (bet.realizedProfit !== null && bet.realizedProfit !== undefined) return bet.realizedProfit;
            if (bet.status === 'won') return (bet.guaranteedProfit ?? 0);
            if (bet.status === 'lost') {
                const combinedPaidStake = (bet.subBets ?? []).reduce((s, sb) => s + (sb.isFreebet ? 0 : (sb.stake ?? 0)), 0);
                return -combinedPaidStake;
            }
            return 0;
        };

        const byCpf: Record<string, { key: string; cpf: string; accountName: string; profit: number; betsCount: number }> = {};

        for (const bet of filteredBets) {
            if (bet.type === 'single') {
                const bucket = ensureBucket(byCpf, bet.accountCpf ?? '', bet.accountName ?? '');
                bucket.profit += calcSingleProfit(bet);
                bucket.betsCount += 1;
                continue;
            }

            if (bet.type !== 'surebet' && bet.type !== 'pa_surebet') continue;

            const subBets = bet.subBets ?? [];
            const totalProfit = calcSurebetTotalProfit(bet);

            if (subBets.length === 0) {
                const bucket = ensureBucket(byCpf, bet.accountCpf ?? '', bet.accountName ?? '');
                bucket.profit += totalProfit;
                bucket.betsCount += 1;
                continue;
            }

            const totalWeight = subBets.reduce((s, sb) => s + (sb.stake ?? 0), 0);
            const shareCount = totalWeight > 0 ? totalWeight : subBets.length;

            for (const sb of subBets) {
                const cpf = sb.accountCpf ?? bet.accountCpf ?? '';
                const accountName = sb.accountName ?? bet.accountName ?? '';
                const bucket = ensureBucket(byCpf, cpf, accountName);

                const weight = totalWeight > 0 ? (sb.stake ?? 0) : 1;
                bucket.profit += (shareCount > 0 ? (totalProfit * (weight / shareCount)) : 0);
                bucket.betsCount += 1;
            }
        }

        return Object.values(byCpf).sort((a, b) => b.profit - a.profit);
    }, [filteredBets]);

    // Daily breakdown (apostas por dia)
    const dailyStats = useMemo(() => {
        const labels = ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
        const byDay = Array.from({ length: 7 }, (_, i) => ({
            day: i,
            label: labels[i],
            totalStaked: 0,
            potentialGain: 0,
            potentialPayout: 0,
            lossAmount: 0,
            finalBalance: 0,
            count: 0,
            noPaBets: [] as { event: string; bookmakers: string[] }[],
        }));

        for (const bet of filteredBets) {
            const dt = new Date(bet.date);
            if (Number.isNaN(dt.getTime())) {
                continue;
            }
            const idx = dt.getDay();
            const bucket = byDay[idx];
            if (!bucket) {
                continue;
            }

            // staked
            if (bet.type === 'single') {
                bucket.totalStaked += (bet.stake ?? 0);
            } else if (bet.type === 'surebet' || bet.type === 'pa_surebet') {
                const combinedPaidStake = bet.subBets
                    ? (bet.subBets.reduce((s, sb) => s + ((sb.isFreebet ? 0 : (sb.stake ?? 0))), 0) ?? 0)
                    : (bet.totalStake ?? 0);
                bucket.totalStaked += combinedPaidStake;
            }

            // realized gain only; long-term pending bets must not affect period results
            const realizedNet = calcBetNet(bet);
            if (realizedNet > 0) bucket.potentialGain += realizedNet;

            // potential payout
            if (bet.realizedProfit != null) {
                if (bet.type === 'single') {
                    const stake = bet.stake ?? 0;
                    bucket.potentialPayout += bet.realizedProfit + stake;
                } else {
                    const combinedPaidStake = bet.subBets
                        ? (bet.subBets.reduce((s, sb) => s + ((sb.isFreebet ? 0 : (sb.stake ?? 0))), 0) ?? 0)
                        : (bet.totalStake ?? 0);
                    bucket.potentialPayout += bet.realizedProfit + combinedPaidStake;
                }
            } else if (bet.type === 'single') {
                const stake = bet.stake ?? 0;
                const odds = bet.odds ?? 0;
                if (bet.status === 'won') bucket.potentialPayout += stake * odds;
            } else if (bet.type === 'surebet' || bet.type === 'pa_surebet') {
                if (bet.status === 'won') {
                    const combinedPaidStake = bet.subBets
                        ? (bet.subBets.reduce((s, sb) => s + ((sb.isFreebet ? 0 : (sb.stake ?? 0))), 0) ?? 0)
                        : (bet.totalStake ?? 0);
                    bucket.potentialPayout += (bet.guaranteedProfit ?? 0) + combinedPaidStake;
                }
            }
            const net = calcBetNet(bet);
            bucket.finalBalance += net;
            if (net < 0) bucket.lossAmount += -net;

            // Coleta jogos sem P.A. em alguma perna
            if ((bet.type === 'pa_surebet' || bet.type === 'surebet') && bet.subBets) {
                const noPaBookmakers = bet.subBets
                    .filter(sb => sb.hasPa === false)
                    .map(sb => sb.bookmaker);
                if (noPaBookmakers.length > 0) {
                    bucket.noPaBets.push({ event: bet.event, bookmakers: noPaBookmakers });
                }
            }

            bucket.count += 1;
        }

        const daysToShow = (dayFilter.length > 0 ? dayFilter : byDay.map(d => d.day))
            .filter(d => byDay[d].count > 0);
        return byDay.filter(d => daysToShow.includes(d.day));
    }, [filteredBets, dayFilter]);

    const dailyMonthResultChart = useMemo(() => {
        const now = new Date();
        const base = (dateFilter === 'specific_month' && /^\d{4}-\d{2}$/.test(selectedMonth))
            ? new Date(`${selectedMonth}-01T00:00:00`)
            : dateFilter === 'previous_month' ? new Date(now.getFullYear(), now.getMonth() - 1, 1) : now;
        const month = Number.isFinite(base.getTime()) ? base : now;
        const caption = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(month);
        return {
            data: buildDailyResults(bets, freeSpins, month, now, calcBetNet),
            monthLabel: caption[0].toUpperCase() + caption.slice(1),
            firstWeekday: new Date(month.getFullYear(), month.getMonth(), 1).getDay(),
            monthKey: format(month, 'yyyy-MM'),
        };
    }, [bets, freeSpins, dateFilter, selectedMonth]);

    const monthlyStats = useMemo(() => {
        const byMonth: Record<string, {
            key: string;
            year: number;
            month: number;
            label: string;
            totalStaked: number;
            potentialGain: number;
            potentialPayout: number;
            lossAmount: number;
            finalBalance: number;
            count: number;
            isCurrent: boolean;
        }> = {};

        const now = new Date();
        const currentKey = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;

        const makeLabel = (y: number, m: number) => {
            const names = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
            return `${names[m]} ${y}`;
        };

        for (const bet of filteredBets) {
            const d = new Date(bet.date);
            const y = d.getFullYear();
            const m = d.getMonth();
            const key = `${y}-${String(m+1).padStart(2,'0')}`;

            if (!byMonth[key]) {
                byMonth[key] = {
                    key,
                    year: y,
                    month: m,
                    label: makeLabel(y, m),
                    totalStaked: 0,
                    potentialGain: 0,
                    potentialPayout: 0,
                    lossAmount: 0,
                    finalBalance: 0,
                    count: 0,
                    isCurrent: key === currentKey,
                };
            }

            const bucket = byMonth[key];

            // staked
            if (bet.type === 'single') {
                bucket.totalStaked += (bet.stake ?? 0);
            } else if (bet.type === 'surebet' || bet.type === 'pa_surebet') {
                const combinedPaidStake = bet.subBets
                    ? (bet.subBets.reduce((s, sb) => s + ((sb.isFreebet ? 0 : (sb.stake ?? 0))), 0) ?? 0)
                    : (bet.totalStake ?? 0);
                bucket.totalStaked += combinedPaidStake;
            }

            // realized gain only; long-term pending bets must not affect period results
            const realizedNet = calcBetNet(bet);
            if (realizedNet > 0) bucket.potentialGain += realizedNet;

            // potential payout
            if (bet.realizedProfit != null) {
                if (bet.type === 'single') {
                    const stake = bet.stake ?? 0;
                    bucket.potentialPayout += bet.realizedProfit + stake;
                } else {
                    const combinedPaidStake = bet.subBets
                        ? (bet.subBets.reduce((s, sb) => s + ((sb.isFreebet ? 0 : (sb.stake ?? 0))), 0) ?? 0)
                        : (bet.totalStake ?? 0);
                    bucket.potentialPayout += bet.realizedProfit + combinedPaidStake;
                }
            } else if (bet.type === 'single') {
                const stake = bet.stake ?? 0;
                const odds = bet.odds ?? 0;
                if (bet.status === 'won') bucket.potentialPayout += stake * odds;
            } else if (bet.type === 'surebet' || bet.type === 'pa_surebet') {
                if (bet.status === 'won') {
                    const combinedPaidStake = bet.subBets
                        ? (bet.subBets.reduce((s, sb) => s + ((sb.isFreebet ? 0 : (sb.stake ?? 0))), 0) ?? 0)
                        : (bet.totalStake ?? 0);
                    bucket.potentialPayout += (bet.guaranteedProfit ?? 0) + combinedPaidStake;
                }
            }

            const net = calcBetNet(bet);
            bucket.finalBalance += net;
            if (net < 0) bucket.lossAmount += -net;

            bucket.count += 1;
        }

        for (const fs of filteredFreeSpins) {
            const d = new Date(fs.date);
            const y = d.getFullYear();
            const m = d.getMonth();
            const key = `${y}-${String(m+1).padStart(2,'0')}`;

            if (!byMonth[key]) {
                byMonth[key] = {
                    key,
                    year: y,
                    month: m,
                    label: makeLabel(y, m),
                    totalStaked: 0,
                    potentialGain: 0,
                    potentialPayout: 0,
                    lossAmount: 0,
                    finalBalance: 0,
                    count: 0,
                    isCurrent: key === currentKey,
                };
            }

            const amount = fs.wonAmount ?? 0;
            byMonth[key].potentialGain += amount;
            byMonth[key].potentialPayout += amount;
            byMonth[key].finalBalance += amount;
        }

        const items = Object.values(byMonth);

        return items.sort((a, b) => (b.year - a.year) || (b.month - a.month));
    }, [filteredBets, filteredFreeSpins]);
    
    // CRUD Handlers for Bets
    const sanitizeForFirestore = (input: any): any => {
        if (Array.isArray(input)) {
            return input.map(v => sanitizeForFirestore(v));
        }
        if (input && typeof input === 'object' && !(input instanceof Date) && !(input instanceof Timestamp)) {
            const out: Record<string, any> = {};
            for (const [k, v] of Object.entries(input)) {
                const sv = sanitizeForFirestore(v as any);
                if (sv !== undefined) out[k] = sv;
            }
            return out;
        }
        if (typeof input === 'number' && !Number.isFinite(input)) {
            return null;
        }
        return input;
    };

    const handleOpenBetForm = (bet: Bet | null = null) => {
        setBetToEdit(bet);
        setIsBetFormOpen(true);
    }

    // Finalização rápida: atualiza só status/lucro/cenário, sem abrir o formulário inteiro.
    const handleQuickResolve = async (update: { status: Bet['status']; realizedProfit?: number | null; outcomeScenario?: Bet['outcomeScenario']; houseReturns?: number[] }) => {
        if (!user || !betToResolve) return;
        const partial = sanitizeForFirestore({
            status: update.status,
            realizedProfit: update.houseReturns && update.status !== 'void'
                ? settledHouseProfit(betToResolve, update.houseReturns) : update.realizedProfit ?? null,
            ...(update.houseReturns ? { houseReturns: update.houseReturns } : {}),
            ...(update.outcomeScenario ? { outcomeScenario: update.outcomeScenario } : {}),
        });
        try {
            await setDoc(doc(db, 'users', user.uid, 'bets', betToResolve.id), partial, { merge: true });
            setBets(prev => prev.map(b => (b.id === betToResolve.id ? { ...b, ...partial } as Bet : b)));
            toast({ title: 'Aposta finalizada!', description: `"${betToResolve.event}" marcada como ${betStatusLabels[update.status] ?? update.status}.` });
            setBetToResolve(null);
        } catch (error) {
            console.error('Error resolving bet:', error);
            toast({ variant: 'destructive', title: 'Erro ao finalizar', description: 'Não foi possível atualizar a aposta.' });
        }
    };

    const handleSaveForecast = async (value: boolean) => {
        if (!user || savingForecast) return;
        setSavingForecast(true);
        try {
            await setDoc(doc(db, 'users', user.uid, 'settings', 'dashboard'), { showDailyForecast: value }, { merge: true });
            setShowForecast(value);
        } catch (error) {
            console.error('Error saving forecast preference:', error);
            toast({ variant: 'destructive', title: 'Não foi possível salvar a preferência.' });
        } finally {
            setSavingForecast(false);
        }
    };

    const handleSaveDailyGoal = async (value: number) => {
        if (!user) return;
        try {
            await setDoc(doc(db, 'users', user.uid, 'settings', 'dashboard'), { dailyProfitGoal: value }, { merge: true });
            setDailyGoal(value);
            return true;
        } catch (error) {
            console.error('Error saving daily goal:', error);
            toast({ variant: 'destructive', title: 'Erro ao salvar meta', description: 'Não foi possível salvar a meta diária.' });
            return false;
        }
    };

    const handleSaveBet = async (betData: Omit<Bet, 'id'>) => {
         if (!user) { toast({ variant: 'destructive', title: 'Erro', description: 'Você precisa estar logado.' }); return; }
        const isEditing = !!betToEdit;
        const savedFields = { ...betData, bankrollTracked: !isEditing || betToEdit?.bankrollTracked === true };
        const betToSave = sanitizeForFirestore({ ...savedFields, date: Timestamp.fromDate(new Date(betData.date)) });
        const betsCollectionRef = collection(db, 'users', user.uid, 'bets');

        try {
            if (isEditing) {
                const betDocRef = doc(betsCollectionRef, betToEdit.id);
                await setDoc(betDocRef, betToSave, { merge: true });
                // @ts-ignore
                setBets(prev => prev.map(b => (b.id === betToEdit.id ? { ...b, ...savedFields, date: new Date(betData.date) } : b)));
                toast({ title: "Aposta Atualizada!", description: `A aposta no evento "${betData.event}" foi atualizada.` });
                setLastSavedId(betToEdit.id);
            } else {
                const newDocRef = await addDoc(betsCollectionRef, betToSave);
                setBets(prev => [{...savedFields, id: newDocRef.id } as Bet, ...prev].sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime()));
                toast({ title: "Aposta Adicionada!", description: `Sua aposta em "${betData.event}" foi registrada.` });
                setLastSavedId(newDocRef.id);
            }
            // Recarrega do Firestore para garantir sincronia
            await fetchUserData(user.uid);
            // Não mostrar tudo automaticamente após salvar
            setShowAllRaw(false);
            setIsBetFormOpen(false);
            setBetToEdit(null);
        } catch (error) {
            console.error("Error saving bet:", error);
            toast({ variant: 'destructive', title: 'Erro ao salvar', description: 'Não foi possível salvar a aposta no banco de dados.' });
        }
    };

    const handleDeleteBet = async (betId: string) => {
        if (!user) { toast({ variant: 'destructive', title: 'Erro', description: 'Você precisa estar logado.' }); return; }
        const bet = bets.find(b => b.id === betId);
        if (!bet) return;
        
        try {
            await deleteDoc(doc(db, "users", user.uid, "bets", betId));
            setBets(prev => prev.filter(b => b.id !== betId));
            setBetToDelete(null);
            toast({ variant: 'destructive', title: "Aposta Excluída!", description: `A aposta em "${bet.event}" foi removida.` });
        } catch (error) {
             console.error("Error deleting bet:", error);
             toast({ variant: 'destructive', title: 'Erro ao excluir', description: 'Não foi possível remover a aposta do banco de dados.' });
        }
    }
    
    // CRUD Handlers for Bookmakers
    const handleOpenBookmakerForm = (bookmaker: BookmakerType | null = null) => {
        setIsHouseRegistryOpen(false);
        setBookmakerToEdit(bookmaker);
        setIsBookmakerFormOpen(true);
    };

    const handleSaveBookmaker = async (bookmakerData: Pick<BookmakerType, 'name' | 'url'>) => {
        if (!user) { toast({ variant: 'destructive', title: 'Erro', description: 'Você precisa estar logado.' }); return; }
        const bookmakersCollectionRef = collection(db, 'users', user.uid, 'bookmakers');
        const key = normalizedHouse(bookmakerData.name);
        const existingHouse = bookmakerToEdit;
        const alreadyActive = bookmakers.some(h => h.directoryActive === true && h.id !== existingHouse?.id && normalizedHouse(h.name) === key);
        if (!key || alreadyActive) {
            toast({ variant: 'destructive', title: 'Use um nome de casa válido e único no cadastro atual.' });
            return;
        }
        const isEditing = !!existingHouse;
        const dataToSave = {
            ...(!isEditing ? { initialBankroll: 0, currentBalance: 0 } : {}),
            name: bookmakerData.name,
            url: bookmakerData.url ?? null,
            directoryActive: true,
        };

        try {
            if (isEditing) {
                const bookmakerDocRef = doc(bookmakersCollectionRef, existingHouse.id);
                await setDoc(bookmakerDocRef, dataToSave, { merge: true });
                setBookmakers(bks => bks.map(b => b.id === existingHouse.id ? { ...b, ...dataToSave } : b));
                toast({ title: "Casa Atualizada!", description: `Os dados de "${dataToSave.name}" foram atualizados.` });
            } else {
                const newDocRef = await addDoc(bookmakersCollectionRef, dataToSave);
                setBookmakers(bks => [...bks, { initialBankroll: 0, ...dataToSave, id: newDocRef.id }]);
                toast({ title: "Casa Adicionada!", description: `A casa "${dataToSave.name}" foi registrada.` });
            }
        } catch (error) {
            console.error("Error saving bookmaker:", error);
            toast({ variant: 'destructive', title: 'Erro ao salvar', description: 'Não foi possível salvar a casa de apostas.' });
            return;
        }
        setIsBookmakerFormOpen(false);
        setBookmakerToEdit(null);
    };

    const handleExport = () => {
        setIsExporting(true);
        try {
            // 1. Prepare Bets Data
            const betsExportData = bets.map(bet => {
                let profit = null;
                if (bet.status === 'won' || bet.status === 'lost') {
                    if (bet.type === 'single') {
                        const stake = bet.stake ?? 0;
                        const odds = bet.odds ?? 0;
                        profit = bet.status === 'won' ? (stake * odds) - stake : -stake;
                    } else if (bet.type === 'surebet' || bet.type === 'pa_surebet') {
                        profit = bet.guaranteedProfit ?? 0;
                    }
                }

                return {
                    'Data': new Date(bet.date).toLocaleDateString('pt-BR'),
                    'Esporte': bet.sport,
                    'Evento': bet.event,
                    'Conta': bet.accountName ?? '',
                    'CPF': bet.accountCpf ?? '',
                    'Tipo': bet.type === 'single' ? 'Simples' : (bet.type === 'surebet' ? 'Surebet' : 'P.A. Surebet'),
                    'Aposta Aumentada': bet.type === 'single' && bet.isBoostedBet ? 'Sim' : 'Nao',
                    'Seleção/Mercado': bet.type === 'single' ? bet.betType : bet.subBets?.map(sb => `${sb.bookmaker}: ${sb.betType}`).join(' | '),
                    'Casa(s)': bet.type === 'single' ? bet.bookmaker : bet.subBets?.map(sb => sb.bookmaker).join(', '),
                    'Stake Total': bet.type === 'single' ? bet.stake : bet.totalStake,
                    'Odds Média': bet.type === 'single' ? bet.odds : '',
                    'Status': bet.status,
                    'Lucro/Prejuízo': profit,
                    'Notas': bet.notes,
                };
            });

            // 3. Create Worksheets
            const wb = XLSX.utils.book_new();
            const wsBets = XLSX.utils.json_to_sheet(betsExportData);

            XLSX.utils.book_append_sheet(wb, wsBets, 'Apostas');

            // 4. Download the file
            XLSX.writeFile(wb, `BetWise_Dashboard_Export_${new Date().toISOString().split('T')[0]}.xlsx`);

            toast({ title: "Exportação Concluída!", description: "Seu arquivo Excel foi baixado." });
        } catch (error) {
            console.error("Error exporting data:", error);
            toast({ variant: 'destructive', title: 'Erro na Exportação', description: 'Não foi possível gerar o arquivo.' });
        } finally {
            setIsExporting(false);
        }
    };


    // Render logic
    if (authLoading || isLoading) {
         return (
            <div className="w-full h-full flex items-center justify-center">
                <div className="space-y-4 w-1/2">
                    <Skeleton className="h-12 w-full" />
                    <Skeleton className="h-32 w-full" />
                    <Skeleton className="h-8 w-1/2" />
                </div>
            </div>
         )
    }

    if (!user) {
        return (
          <div className="flex min-h-[calc(100vh-10rem)] flex-col items-center justify-center p-4">
            <Card className="w-full max-w-lg text-center p-8">
                <CardHeader>
                    <AlertTriangle className="mx-auto h-12 w-12 text-primary" />
                    <CardTitle className="mt-6 text-2xl font-bold">Acesso Restrito</CardTitle>
                </CardHeader>
                <CardContent>
                    <p className="mt-2 text-muted-foreground">
                        Você precisa estar autenticado para acessar o painel.
                    </p>
                    <Button asChild className="mt-5"><Link href="/login">Entrar no BetWise</Link></Button>
                </CardContent>
            </Card>
          </div>
        );
    }


    const renderBetList = () => {
        const query = historyQuery.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
        const list = (showAllRaw ? bets : filteredBets).filter(bet => {
            const labels = recordedLegs(bet).flatMap(leg => [leg.bookmaker, bookmakers.find(h => h.id === leg.bookmakerId)?.name]);
            return [bet.event, bet.sport, bet.betType, ...labels].filter(Boolean).join(' ')
                .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes(query);
        });
        if (list.length > 0) {
            return (
                 <div className={historyLayout === 'list' ? "grid gap-3" : "grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2 xl:grid-cols-3"}>
                    {list.map(bet => (
                        <BetCard 
                            key={bet.id} 
                            bet={bet} 
                            onEdit={() => handleOpenBetForm(bet)}
                            onDelete={() => setBetToDelete(bet)}
                            onResolve={() => setBetToResolve(bet)}
                        />
                    ))}
                 </div>
            )
        }
        
        return (
            <div className="col-span-full rounded-xl border border-dashed bg-card px-4 py-12 text-center sm:py-16">
                <h3 className="text-xl font-bold sm:text-2xl">Nenhum registro neste recorte</h3>
                <p className="text-muted-foreground mt-2 mb-6">Mude os filtros para ver outros registros ou registre uma aposta já feita.</p>
                <Button size="lg" onClick={() => handleOpenBetForm()}>
                    <PlusCircle className="mr-2"/>
                    Adicionar Aposta
                </Button>
            </div>
        )
    }

    return (
        <>
            <section className="betwise-hero mb-7 rounded-2xl border p-5 sm:p-7 xl:flex xl:items-end xl:justify-between xl:gap-8" aria-labelledby="overview-title">
                <div className="min-w-0">
                    <p className="betwise-eyebrow">Diário de apostas</p>
                    <h1 id="overview-title" className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Visão geral</h1>
                    <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base">
                        Acompanhe seus registros e o resultado do mês.
                    </p>
                </div>
                <div className="mt-5 grid gap-2 min-[420px]:grid-cols-2 xl:mt-0 xl:flex">
                    <Button size="lg" onClick={() => handleOpenBetForm()}>
                        <PlusCircle aria-hidden="true" />
                        Registrar aposta
                    </Button>
                    <Button size="lg" variant="outline" onClick={() => setIsHouseRegistryOpen(true)}>
                        <Building aria-hidden="true" /> Cadastro de casas
                    </Button>
                    <Button size="lg" onClick={handleExport} variant="outline" disabled={isExporting}>
                        {isExporting ? <Loader2 aria-hidden="true" className="animate-spin" /> : <FileDown aria-hidden="true" />}
                        {isExporting ? 'Exportando…' : 'Exportar Excel'}
                    </Button>
                </div>
            </section>

            <nav aria-label="Nesta página" className="mb-7 flex flex-wrap items-center gap-2 text-sm">
                <span className="pr-1 text-xs font-medium text-muted-foreground">Nesta página</span>
                {[
                    ['resumo', 'Resumo'],
                    ['desempenho', 'Desempenho'],
                    ['filtros', 'Filtros'],
                    ['historico', 'Histórico'],
                ].map(([id, label]) => (
                    <a key={id} href={`#${id}`} className="inline-flex min-h-9 items-center rounded-full border bg-card px-3 font-medium transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                        {label}
                    </a>
                ))}
            </nav>

             <section id="resumo" className="mb-8 scroll-mt-24" aria-labelledby="banca-title">
                 <div className="flex flex-col md:flex-row items-start md:items-center justify-between mb-4 gap-4">
                     <h2 id="banca-title" className="flex items-center gap-2 text-xl font-semibold tracking-tight sm:text-2xl">
                        <Wallet className="w-7 h-7 text-primary" />
                        Resumo Geral
                     </h2>
                </div>
                 <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3">
                    <SummaryCard title="Lucro do Mês Atual" value={monthlyProfitSummary.currentMonthProfit} icon={monthlyProfitSummary.currentMonthProfit >= 0 ? TrendingUp : TrendingDown} isCurrency valueClassName={monthlyProfitSummary.currentMonthProfit >= 0 ? "text-emerald-300" : "text-rose-300"} />
                    <SummaryCard title={`Lucro/Prejuízo Mês Anterior (${monthlyProfitSummary.prevMonthLabel})`} value={monthlyProfitSummary.prevMonthProfit} icon={monthlyProfitSummary.prevMonthProfit >= 0 ? TrendingUp : TrendingDown} isCurrency valueClassName={monthlyProfitSummary.prevMonthProfit >= 0 ? "text-emerald-300" : "text-rose-300"} />
                    <SummaryCard title="Total de Apostas" value={bets.length} icon={Landmark} />
                </div>
            </section>

            <div className="mb-6 md:mb-8">
                <DailyGoalCard goal={dailyGoal} todayProfit={todayProfit} todayForecast={todayForecast} onSaveGoal={handleSaveDailyGoal} />
            </div>

            <section id="desempenho" className="mb-8 scroll-mt-24" aria-labelledby="performance-title">
                <h2 id="performance-title" className="mb-4 text-xl font-semibold tracking-tight sm:text-2xl">Desempenho</h2>
                <div className="grid min-w-0 gap-4">
                    <DailyMonthResultChart {...dailyMonthResultChart} isLoading={isLoading}
                        showForecast={showForecast} onForecastChange={handleSaveForecast} savingForecast={savingForecast}
                        onMonthShift={direction => {
                            const [year, month] = dailyMonthResultChart.monthKey.split('-').map(Number);
                            setSelectedMonth(format(new Date(year, month - 1 + direction, 1), 'yyyy-MM'));
                            setDateFilter('specific_month');
                        }} />
                    <div className="h-[340px] min-w-0"><BetStatusChart data={bets} isLoading={isLoading} /></div>
                </div>
            </section>

            <div className="mb-8">
                <div className="flex flex-col md:flex-row items-start md:items-center justify-between mb-4 gap-4">
                    <h3 className="text-2xl font-bold flex items-center gap-2">
                        <Wallet className="w-7 h-7 text-primary" />
                        Lucro por CPF
                    </h3>
                </div>
                <Card>
                    <CardHeader>
                        <CardTitle>Consolidado do período filtrado</CardTitle>
                    </CardHeader>
                    <CardContent>
                        {cpfStats.length > 0 ? (
                            <div className="space-y-2">
                                {cpfStats.map((row) => (
                                    <div key={row.key} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 p-3 rounded-md bg-muted">
                                        <div className="min-w-0">
                                            <div className="font-semibold truncate">{row.cpf}</div>
                                            {row.accountName ? (
                                                <div className="text-sm text-muted-foreground truncate">{row.accountName}</div>
                                            ) : (
                                                <div className="text-sm text-muted-foreground">—</div>
                                            )}
                                        </div>
                                        <div className="flex items-center justify-between sm:justify-end gap-4">
                                            <div className="text-sm text-muted-foreground">{row.betsCount} apostas</div>
                                            <div className={row.profit >= 0 ? "font-bold text-emerald-300" : "font-bold text-rose-300"}>
                                                {row.profit.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div className="text-sm text-muted-foreground">Nenhuma aposta encontrada no período.</div>
                        )}
                    </CardContent>
                </Card>
            </div>

             {/* Filtered Statistics */}
            {(dateFilter !== 'all' || profitFilter !== 'all' || dayFilter.length > 0) && (
                <div className="mb-6">
                    <h3 className="text-xl font-semibold mb-4 flex items-center gap-2">
                        <BarChart className="h-5 w-5" />
                        Estatísticas do Período Filtrado
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-4">
                        <SummaryCard
                            title="Total de Apostas"
                            value={filteredStats.totalBets}
                            icon={Calculator}
                        />
                        <SummaryCard
                            title="Lucro do Período"
                            value={filteredStats.profit}
                            icon={filteredStats.profit >= 0 ? TrendingUp : TrendingDown}
                            isCurrency
                            valueClassName={filteredStats.profit >= 0 ? "text-emerald-300" : "text-rose-300"}
                        />
                        <SummaryCard
                            title="Taxa de Acerto"
                            value={filteredStats.winRate}
                            icon={BarChart}
                            isPercentage
                            valueClassName={filteredStats.winRate >= 50 ? "text-emerald-300" : "text-rose-300"}
                        />
                        <SummaryCard
                            title="Ganhas/Perdidas"
                            value={`${filteredStats.wonBets}/${filteredStats.lostBets}`}
                            icon={Calculator}
                        />
                        <SummaryCard
                            title="Perdas"
                            value={filteredStats.lossAmount}
                            icon={TrendingDown}
                            isCurrency
                            valueClassName={filteredStats.lossAmount > 0 ? "text-rose-300" : ""}
                        />
                        <SummaryCard
                            title="Valor Apostado"
                            value={filteredStats.totalStaked}
                            icon={Wallet}
                            isCurrency
                        />
                        <SummaryCard
                            title="Ganho Realizado"
                            value={filteredStats.potentialGain}
                            icon={TrendingUp}
                            isCurrency
                            valueClassName={filteredStats.potentialGain >= 0 ? "text-emerald-300" : "text-rose-300"}
                        />
                        <SummaryCard
                            title="Retorno Realizado"
                            value={filteredStats.potentialPayout}
                            icon={Wallet}
                            isCurrency
                            valueClassName={filteredStats.potentialPayout >= 0 ? "text-emerald-300" : "text-rose-300"}
                        />
                        <SummaryCard
                            title="Saldo Final (Despesas x Ganhos)"
                            value={filteredStats.finalBalance}
                            icon={Calculator}
                            isCurrency
                            valueClassName={filteredStats.finalBalance >= 0 ? "text-emerald-300" : "text-rose-300"}
                        />
                    </div>
                </div>
             )}

            <div className="hidden">
                <h3 className="text-xl font-semibold mb-4 flex items-center gap-2">
                    <Zap className="h-5 w-5 text-yellow-500" />
                    Relatorio de Apostas Aumentadas
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-4 mb-4">
                    <SummaryCard title="Aumentadas" value={boostedBetStats.count} icon={Zap} />
                    <SummaryCard title="Saldo das Aumentadas" value={boostedBetStats.totalNet} icon={boostedBetStats.totalNet >= 0 ? TrendingUp : TrendingDown} isCurrency valueClassName={boostedBetStats.totalNet >= 0 ? "text-emerald-300" : "text-rose-300"} />
                    <SummaryCard title="Lucro das Aumentadas" value={boostedBetStats.totalProfit} icon={TrendingUp} isCurrency valueClassName={boostedBetStats.totalProfit >= 0 ? "text-emerald-300" : "text-rose-300"} />
                    <SummaryCard title="Perdas das Aumentadas" value={boostedBetStats.totalLoss} icon={TrendingDown} isCurrency valueClassName={boostedBetStats.totalLoss > 0 ? "text-rose-300" : ""} />
                    <SummaryCard title="Apostado em Aumentadas" value={boostedBetStats.totalStaked} icon={Wallet} isCurrency />
                    <SummaryCard title="ROI das Aumentadas" value={boostedBetStats.roi} icon={BarChart} isPercentage valueClassName={boostedBetStats.roi >= 0 ? "text-emerald-300" : "text-rose-300"} />
                </div>
                <Card>
                    <CardHeader>
                        <CardTitle className="text-base">Ultimas apostas aumentadas</CardTitle>
                    </CardHeader>
                    <CardContent>
                        {boostedBetStats.recent.length > 0 ? (
                            <div className="space-y-2">
                                {boostedBetStats.recent.map((bet) => {
                                    const net = calcBetNet(bet);
                                    return (
                                        <div key={bet.id} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-md border p-3">
                                            <div className="min-w-0">
                                                <div className="font-semibold truncate">{bet.event}</div>
                                                <div className="text-xs text-muted-foreground truncate">
                                                    {formatDateSafe(bet.date, 'dd/MM/yyyy')} · {bet.bookmaker ?? 'Sem casa'} · {bet.betType ?? 'Sem mercado'}
                                                </div>
                                            </div>
                                            <div className="flex items-center justify-between sm:justify-end gap-4">
                                                <div className="text-sm text-muted-foreground">{betStatusLabels[bet.status]}</div>
                                                <div className={net >= 0 ? "font-bold text-emerald-300" : "font-bold text-rose-300"}>
                                                    {net.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="text-sm text-muted-foreground">Nenhuma aposta aumentada encontrada neste recorte.</div>
                        )}
                    </CardContent>
                </Card>
            </div>

            {/* Daily Breakdown Cards */}
            {(dateFilter !== 'all' || profitFilter !== 'all' || dayFilter.length > 0) && dailyStats.length > 0 && (
                <div className="mb-6">
                    <h3 className="text-xl font-semibold mb-4 flex items-center gap-2">
                        <Calendar className="h-5 w-5" />
                        Resumo por Dia da Semana
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {dailyStats.map(d => (
                            <Card key={d.day}>
                                <CardHeader className="pb-2">
                                    <CardTitle className="text-base">{d.label}</CardTitle>
                                </CardHeader>
                                <CardContent className="pt-0">
                                    <div className="flex items-center justify-between">
                                        <div>
                                            <div className="text-xs text-muted-foreground">Apostado</div>
                                            <div className="text-sm font-semibold">{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(d.totalStaked)}</div>
                                        </div>
                                        <div>
                                            <div className="text-xs text-muted-foreground">Ganho Realizado</div>
                                            <div className={`text-sm font-semibold ${d.potentialGain >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(d.potentialGain)}</div>
                                        </div>
                                    </div>
                                    <div className="mt-2">
                                        <div className="text-xs text-muted-foreground">Retorno Realizado</div>
                                        <div className={`text-sm font-semibold ${d.potentialPayout >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(d.potentialPayout)}</div>
                                    </div>
                                    <div className="mt-2">
                                        <div className="text-xs text-muted-foreground">Perdas</div>
                                        <div className="text-rose-300 text-sm font-semibold">{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(d.lossAmount)}</div>
                                    </div>
                                    <div className="mt-2">
                                        <div className="text-xs text-muted-foreground">Saldo Final</div>
                                        <div className={`text-sm font-semibold ${d.finalBalance >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(d.finalBalance)}</div>
                                    </div>
                                    {d.noPaBets.length > 0 && (
                                        <div className="mt-3 pt-3 border-t border-orange-500/20">
                                            <div className="text-xs text-orange-500 font-semibold mb-1 flex items-center gap-1">
                                                ⚠️ Sem P.A. em alguma perna:
                                            </div>
                                            <ul className="space-y-1">
                                                {d.noPaBets.map((item, i) => (
                                                    <li key={i} className="text-xs text-muted-foreground">
                                                        <span className="truncate">• {item.event}</span>
                                                        <span className="ml-1 text-orange-400 font-medium">({item.bookmakers.join(', ')})</span>
                                                    </li>
                                                ))}
                                            </ul>
                                        </div>
                                    )}
                                </CardContent>
                            </Card>
                        ))}
                    </div>
                </div>
            )}

            {/* Monthly Breakdown Cards */}
            {monthlyStats.length > 0 && (
                <div className="mb-6">
                    <h3 className="text-xl font-semibold mb-4 flex items-center gap-2">
                        <Calendar className="h-5 w-5" />
                        Resumo por Mês
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {monthlyStats.map(m => (
                            <Card key={m.key}>
                                <CardHeader className="pb-2">
                                    <CardTitle className="text-base flex items-center justify-between">
                                        <span>{m.label}</span>
                                        {m.isCurrent && <span className="text-xs text-muted-foreground">em andamento</span>}
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="pt-0">
                                    <div className="flex items-center justify-between">
                                        <div>
                                            <div className="text-xs text-muted-foreground">Apostado</div>
                                            <div className="text-sm font-semibold">{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(m.totalStaked)}</div>
                                        </div>
                                        <div>
                                            <div className="text-xs text-muted-foreground">Perdas</div>
                                            <div className="text-sm font-semibold text-rose-300">{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(m.lossAmount)}</div>
                                        </div>
                                    </div>
                                    <div className="mt-2">
                                        <div className="text-xs text-muted-foreground">Saldo Final</div>
                                        <div className={`text-sm font-semibold ${m.finalBalance >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(m.finalBalance)}</div>
                                    </div>
                                    <div className="mt-2 text-xs text-muted-foreground">Apostas no mês: {m.count}</div>
                                </CardContent>
                            </Card>
                        ))}
                    </div>
                </div>
            )}

             {/* Filters Section */}
             <div id="filtros" className="mb-6 scroll-mt-24">
                <h3 className="text-lg font-semibold mb-3 flex items-center gap-2 md:text-xl md:mb-4">
                    <Filter className="h-5 w-5" />
                    Filtros
                </h3>
                <div className="grid grid-cols-1 gap-3 rounded-lg bg-muted/50 p-3 sm:p-4 md:grid-cols-2 xl:grid-cols-4">
                    {/* Date Filter */}
                    <div className="space-y-2">
                        <Label htmlFor="date-filter" className="flex items-center gap-2">
                            <Calendar className="h-4 w-4" />
                            Filtro por Data
                        </Label>
                        <Select value={dateFilter} onValueChange={setDateFilter}>
                            <SelectTrigger>
                                <SelectValue placeholder="Selecione o período" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">Todas as datas</SelectItem>
                                <SelectItem value="today">Hoje</SelectItem>
                                <SelectItem value="week">Esta semana</SelectItem>
                                <SelectItem value="month">Este mês</SelectItem>
                                <SelectItem value="previous_month">Mês passado</SelectItem>
                                <SelectItem value="specific_month">Mês específico</SelectItem>
                                <SelectItem value="custom">Período personalizado</SelectItem>
                            </SelectContent>
                        </Select>
                        
                        {dateFilter === 'specific_month' && (
                            <div className="grid grid-cols-1 gap-2 mt-2 sm:grid-cols-2">
                                <div>
                                    <Label className="text-xs">Mês</Label>
                                    <Select
                                        value={selectedMonthNumber || String(new Date().getMonth() + 1).padStart(2, '0')}
                                        onValueChange={(value) => setSpecificMonthPart('month', value)}
                                    >
                                        <SelectTrigger>
                                            <SelectValue placeholder="Mês" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {monthFilterOptions.months.map((month) => (
                                                <SelectItem key={month.value} value={month.value}>
                                                    {month.label}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div>
                                    <Label className="text-xs">Ano</Label>
                                    <Select
                                        value={selectedMonthYear || String(new Date().getFullYear())}
                                        onValueChange={(value) => setSpecificMonthPart('year', value)}
                                    >
                                        <SelectTrigger>
                                            <SelectValue placeholder="Ano" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {monthFilterOptions.years.map((year) => (
                                                <SelectItem key={year} value={year}>
                                                    {year}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>
                        )}
                        {dateFilter === 'custom' && (
                            <div className="grid grid-cols-1 gap-2 mt-2 sm:grid-cols-2">
                                <div>
                                    <Label htmlFor="start-date" className="text-xs">Data inicial</Label>
                                    <Input
                                        id="start-date"
                                        type="date"
                                        value={customDateStart}
                                        onChange={(e) => setCustomDateStart(e.target.value)}
                                    />
                                </div>
                                <div>
                                    <Label htmlFor="end-date" className="text-xs">Data final</Label>
                                    <Input
                                        id="end-date"
                                        type="date"
                                        value={customDateEnd}
                                        onChange={(e) => setCustomDateEnd(e.target.value)}
                                    />
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Day of Week Filter */}
                    <div className="space-y-2">
                        <Label className="flex items-center gap-2">
                            Dias da Semana
                        </Label>
                        <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
                            {['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'].map((label, idx) => (
                                <div key={label} className="flex items-center gap-1">
                                    <Checkbox
                                        checked={dayFilter.includes(idx)}
                                        onCheckedChange={(checked) => {
                                            setDayFilter(prev => {
                                                const isChecked = !!checked;
                                                if (isChecked) return [...prev, idx];
                                                return prev.filter(d => d !== idx);
                                            });
                                        }}
                                    />
                                    <span className="text-xs">{label}</span>
                                </div>
                            ))}
                        </div>
                        <div className="grid grid-cols-1 gap-2 mt-2 sm:grid-cols-3">
                            <Button variant="outline" size="sm" onClick={() => setDayFilter([1,2,3,4,5])}>Dias úteis</Button>
                            <Button variant="outline" size="sm" onClick={() => setDayFilter([0,6])}>Finais de semana</Button>
                            <Button variant="ghost" size="sm" onClick={() => setDayFilter([])}>Todos</Button>
                        </div>
                    </div>

                    {/* Profit Filter */}
                    <div className="space-y-2">
                        <Label htmlFor="profit-filter" className="flex items-center gap-2">
                            <TrendingUp className="h-4 w-4" />
                            Filtro por Lucro
                        </Label>
                        <Select value={profitFilter} onValueChange={setProfitFilter}>
                            <SelectTrigger>
                                <SelectValue placeholder="Selecione o tipo" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">Todos os lucros</SelectItem>
                                <SelectItem value="positive">Apenas positivos</SelectItem>
                                <SelectItem value="negative">Apenas negativos</SelectItem>
                                <SelectItem value="range">Faixa personalizada</SelectItem>
                            </SelectContent>
                        </Select>
                        
                        {profitFilter === 'range' && (
                            <div className="grid grid-cols-1 gap-2 mt-2 sm:grid-cols-2">
                                <div>
                                    <Label htmlFor="min-profit" className="text-xs">Lucro mínimo</Label>
                                    <Input
                                        id="min-profit"
                                        type="number"
                                        step="0.01"
                                        placeholder="R$ 0,00"
                                        value={minProfit}
                                        onChange={(e) => setMinProfit(e.target.value)}
                                    />
                                </div>
                                <div>
                                    <Label htmlFor="max-profit" className="text-xs">Lucro máximo</Label>
                                    <Input
                                        id="max-profit"
                                        type="number"
                                        step="0.01"
                                        placeholder="R$ 1000,00"
                                        value={maxProfit}
                                        onChange={(e) => setMaxProfit(e.target.value)}
                                    />
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Clear Filters */}
                    <div className="space-y-2">
                        <Label className="flex items-center gap-2">
                            <Filter className="h-4 w-4" />
                            Ações
                        </Label>
                        <Button 
                            variant="outline" 
                            onClick={() => {
                                setDateFilter('today');
                                setProfitFilter('all');
                                setDayFilter([]);
                                setCustomDateStart('');
                                setCustomDateEnd('');
                                setMinProfit('');
                                setMaxProfit('');
                            }}
                            className="w-full"
                        >
                            Limpar Filtros
                        </Button>
                        <Button 
                            variant="outline" 
                            onClick={() => user && fetchUserData(user.uid)}
                            className="w-full"
                        >
                            Recarregar do Servidor
                        </Button>
                        <div className="flex items-center gap-2">
                            <input id="show-all-raw" type="checkbox" checked={showAllRaw} onChange={(e) => setShowAllRaw(e.target.checked)} />
                            <Label htmlFor="show-all-raw" className="text-xs">Mostrar tudo (ignorar filtros)</Label>
                        </div>
                        <div className="text-xs text-muted-foreground">
                            {showAllRaw ? bets.length : filteredStats.totalBets} de {bets.length} apostas
                        </div>
                    </div>
                </div>
             </div>

            <div className="mb-6">
                <h3 className="text-lg font-semibold mb-3 flex items-center gap-2 md:text-xl md:mb-4">
                    <Zap className="h-5 w-5 text-yellow-500" />
                    Relatorio de Apostas Aumentadas
                </h3>
                <div className="grid grid-cols-1 gap-3 mb-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                    <SummaryCard title="Aumentadas" value={boostedBetStats.count} icon={Zap} />
                    <SummaryCard title="Saldo das Aumentadas" value={boostedBetStats.totalNet} icon={boostedBetStats.totalNet >= 0 ? TrendingUp : TrendingDown} isCurrency valueClassName={boostedBetStats.totalNet >= 0 ? "text-emerald-300" : "text-rose-300"} />
                    <SummaryCard title="Lucro das Aumentadas" value={boostedBetStats.totalProfit} icon={TrendingUp} isCurrency valueClassName={boostedBetStats.totalProfit >= 0 ? "text-emerald-300" : "text-rose-300"} />
                    <SummaryCard title="Perdas das Aumentadas" value={boostedBetStats.totalLoss} icon={TrendingDown} isCurrency valueClassName={boostedBetStats.totalLoss > 0 ? "text-rose-300" : ""} />
                    <SummaryCard title="Apostado em Aumentadas" value={boostedBetStats.totalStaked} icon={Wallet} isCurrency />
                    <SummaryCard title="ROI das Aumentadas" value={boostedBetStats.roi} icon={BarChart} isPercentage valueClassName={boostedBetStats.roi >= 0 ? "text-emerald-300" : "text-rose-300"} />
                </div>
                <Card>
                    <CardHeader className="pb-3">
                        <CardTitle className="text-base">Ultimas apostas aumentadas</CardTitle>
                    </CardHeader>
                    <CardContent>
                        {boostedBetStats.recent.length > 0 ? (
                            <div className="space-y-2">
                                {boostedBetStats.recent.map((bet) => {
                                    const net = calcBetNet(bet);
                                    return (
                                        <div key={bet.id} className="flex flex-col gap-2 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between">
                                            <div className="min-w-0">
                                                <div className="font-semibold truncate">{bet.event}</div>
                                                <div className="text-xs text-muted-foreground truncate">
                                                    {formatDateSafe(bet.date, 'dd/MM/yyyy')} · {bet.bookmaker ?? 'Sem casa'} · {bet.betType ?? 'Sem mercado'}
                                                </div>
                                            </div>
                                            <div className="flex items-center justify-between gap-4 sm:justify-end">
                                                <div className="text-sm text-muted-foreground">{betStatusLabels[bet.status]}</div>
                                                <div className={net >= 0 ? "font-bold text-emerald-300" : "font-bold text-rose-300"}>
                                                    {net.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="text-sm text-muted-foreground">Nenhuma aposta aumentada encontrada neste recorte.</div>
                        )}
                    </CardContent>
                </Card>
            </div>

            <Tabs id="historico" defaultValue="bets" className="w-full min-w-0 scroll-mt-24">
                <TabsList className="mb-4 flex w-full justify-start gap-2 h-auto min-h-10 flex-wrap md:mb-6">
                    <TabsTrigger value="bets">Minhas Apostas</TabsTrigger>
                    <TabsTrigger value="stats">Estatísticas</TabsTrigger>
                </TabsList>

                <TabsContent value="bets">
                    <div className="mb-4 rounded-2xl border bg-card p-4 sm:p-5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <h3 className="text-xl font-semibold tracking-tight md:text-2xl">Histórico de apostas</h3>
                            <div className="flex gap-2" role="group" aria-label="Visualização do histórico">
                                <Button size="sm" variant={historyLayout === 'grid' ? 'secondary' : 'ghost'} aria-pressed={historyLayout === 'grid'} onClick={() => setHistoryLayout('grid')}>Grade</Button>
                                <Button size="sm" variant={historyLayout === 'list' ? 'secondary' : 'ghost'} aria-pressed={historyLayout === 'list'} onClick={() => setHistoryLayout('list')}>Lista</Button>
                            </div>
                        </div>
                        <Input className="mt-3 h-11" aria-label="Buscar no histórico" placeholder="Buscar por evento, esporte ou casa" value={historyQuery} onChange={e => setHistoryQuery(e.target.value)} />
                    </div>
                    {lastSavedId && (
                        <div className="mb-4 text-xs text-muted-foreground">
                            Última aposta salva: <span className="font-mono">{lastSavedId}</span> — {lastSavedPresent == null ? 'verificando...' : lastSavedPresent ? 'encontrada' : 'não encontrada'}
                        </div>
                    )}
                    <Tabs value={filterStatus} onValueChange={setFilterStatus} className="w-full">
                        <TabsList className="mb-4 flex w-full justify-start gap-2 h-auto min-h-10 flex-wrap md:mb-6">
                            <TabsTrigger value="all">Todas</TabsTrigger>
                            <TabsTrigger value="pending">Em Andamento</TabsTrigger>
                            <TabsTrigger value="won">Ganhos</TabsTrigger>
                            <TabsTrigger value="lost">Perdidas</TabsTrigger>
                            <TabsTrigger value="other">Outras</TabsTrigger>
                        </TabsList>
                        
                        <TabsContent value="all">{renderBetList()}</TabsContent>
                        <TabsContent value="pending">{renderBetList()}</TabsContent>
                        <TabsContent value="won">{renderBetList()}</TabsContent>
                        <TabsContent value="lost">{renderBetList()}</TabsContent>
                        <TabsContent value="other">{renderBetList()}</TabsContent>
                    </Tabs>
                </TabsContent>

                <TabsContent value="stats">
                    <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <h3 className="text-2xl font-bold">Estatísticas das Apostas</h3>
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="outline" className="w-full gap-2 sm:w-auto">
                                    <FileDown className="w-4 h-4" />
                                    Exportar Excel
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                                <DropdownMenuItem onClick={() => exportBets('all')}>
                                    <FileDown className="w-4 h-4 mr-2" />
                                    Todas as apostas ({bets.length})
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => exportBets('filtered')}>
                                    <FileDown className="w-4 h-4 mr-2" />
                                    Apostas filtradas ({filteredBets.length})
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem onClick={() => exportBets('month')}>
                                    <FileDown className="w-4 h-4 mr-2" />
                                    Por mês (abas separadas)
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </div>
                    <Card className="mb-6">
                        <CardHeader className="p-4 pb-2 sm:p-6 sm:pb-3">
                            <CardTitle>Filtros e Ordenação</CardTitle>
                        </CardHeader>
                        <CardContent className="p-4 pt-2 sm:p-6 sm:pt-3">
                            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
                                <div className="space-y-2">
                                    <Label>Tipo</Label>
                                    <Select value={statsTypeFilter} onValueChange={setStatsTypeFilter}>
                                        <SelectTrigger>
                                            <SelectValue placeholder="Selecione o tipo" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="all">Todos</SelectItem>
                                            <SelectItem value="single">Simples</SelectItem>
                                            <SelectItem value="surebet">Surebet</SelectItem>
                                            <SelectItem value="pa_surebet">P.A. Surebet</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>

                                <div className="space-y-2">
                                    <Label>Status</Label>
                                    <Select value={statsStatusFilter} onValueChange={setStatsStatusFilter}>
                                        <SelectTrigger>
                                            <SelectValue placeholder="Selecione o status" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="all">Todos</SelectItem>
                                            <SelectItem value="pending">Pendente</SelectItem>
                                            <SelectItem value="won">Ganha</SelectItem>
                                            <SelectItem value="lost">Perdida</SelectItem>
                                            <SelectItem value="cashed_out">Cash Out</SelectItem>
                                            <SelectItem value="void">Anulada</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>

                                <div className="space-y-2">
                                    <Label>Esporte</Label>
                                    <Select value={statsSportFilter} onValueChange={setStatsSportFilter}>
                                        <SelectTrigger>
                                            <SelectValue placeholder="Selecione o esporte" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="all">Todos</SelectItem>
                                            {statsOptions.sports.map(sport => (
                                                <SelectItem key={sport} value={sport}>{sport}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>

                                <div className="space-y-2">
                                    <Label>Casa</Label>
                                    <Select value={statsBookmakerFilter} onValueChange={setStatsBookmakerFilter}>
                                        <SelectTrigger>
                                            <SelectValue placeholder="Selecione a casa" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="all">Todas</SelectItem>
                                            {statsOptions.bookmakers.map(bk => (
                                                <SelectItem key={bk} value={bk}>{bk}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>

                                <div className="space-y-2">
                                    <Label>ROI mínimo (%)</Label>
                                    <Input
                                        type="number"
                                        step="0.1"
                                        value={statsRoiMin}
                                        onChange={(e) => setStatsRoiMin(e.target.value)}
                                        placeholder="-5"
                                    />
                                </div>

                                <div className="space-y-2">
                                    <Label>ROI máximo (%)</Label>
                                    <Input
                                        type="number"
                                        step="0.1"
                                        value={statsRoiMax}
                                        onChange={(e) => setStatsRoiMax(e.target.value)}
                                        placeholder="10"
                                    />
                                </div>

                                <div className="space-y-2">
                                    <Label>Ordenar por</Label>
                                    <Select value={statsSort} onValueChange={setStatsSort}>
                                        <SelectTrigger>
                                            <SelectValue placeholder="Selecione a ordenação" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="date_desc">Data (mais recente)</SelectItem>
                                            <SelectItem value="date_asc">Data (mais antiga)</SelectItem>
                                            <SelectItem value="roi_desc">ROI (maior)</SelectItem>
                                            <SelectItem value="roi_asc">ROI (menor)</SelectItem>
                                            <SelectItem value="net_desc">Lucro (maior)</SelectItem>
                                            <SelectItem value="net_asc">Lucro (menor)</SelectItem>
                                            <SelectItem value="stake_desc">Stake (maior)</SelectItem>
                                            <SelectItem value="stake_asc">Stake (menor)</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>
                            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2 mt-4">
                                <div className="text-xs text-muted-foreground">
                                    {statsRowsFiltered.length} apostas filtradas
                                </div>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => {
                                        setStatsTypeFilter('all');
                                        setStatsStatusFilter('all');
                                        setStatsSportFilter('all');
                                        setStatsBookmakerFilter('all');
                                        setStatsRoiMin('');
                                        setStatsRoiMax('');
                                        setStatsSort('date_desc');
                                    }}
                                >
                                    Limpar filtros da aba
                                </Button>
                            </div>
                        </CardContent>
                    </Card>
                    <div className="grid grid-cols-1 gap-3 mb-6 sm:grid-cols-2 lg:grid-cols-4">
                        <SummaryCard title="Total Apostado" value={statsSummary.totalStaked} icon={Wallet} isCurrency />
                        <SummaryCard title="Saldo Final" value={statsSummary.totalNet} icon={Calculator} isCurrency valueClassName={statsSummary.totalNet >= 0 ? "text-emerald-300" : "text-rose-300"} />
                        <SummaryCard title="Lucro Total" value={statsSummary.totalProfit} icon={TrendingUp} isCurrency valueClassName={statsSummary.totalProfit >= 0 ? "text-emerald-300" : "text-rose-300"} />
                        <SummaryCard title="Perdas Totais" value={statsSummary.totalLoss} icon={TrendingDown} isCurrency valueClassName={statsSummary.totalLoss > 0 ? "text-rose-300" : ""} />
                        <SummaryCard title="Lucro %" value={statsSummary.profitPercent} icon={TrendingUp} isPercentage valueClassName={statsSummary.profitPercent >= 0 ? "text-emerald-300" : "text-rose-300"} />
                        <SummaryCard title="Perda %" value={statsSummary.lossPercent} icon={TrendingDown} isPercentage valueClassName={statsSummary.lossPercent > 0 ? "text-rose-300" : ""} />
                        <SummaryCard title="Positivas/Negativas" value={`${statsSummary.positiveCount}/${statsSummary.negativeCount}`} icon={BarChart} />
                        <SummaryCard title="ROI Negativo com Lucro" value={`${statsSummary.negativeRoiProfitCount} (${statsSummary.negativeRoiProfitRate.toFixed(1)}%)`} icon={AlertTriangle} />
                    </div>

                    <Card className="mb-6">
                        <CardHeader className="p-4 pb-2 sm:p-6 sm:pb-3">
                            <CardTitle>Distribuição por ROI</CardTitle>
                        </CardHeader>
                        <CardContent className="p-4 pt-2 sm:p-6 sm:pt-3">
                            <div className="grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-3">
                                {statsSummary.roiBuckets.map(bucket => (
                                    <div key={bucket.key} className="flex items-center justify-between gap-3 rounded-md border p-3">
                                        <div className="text-sm font-medium">{bucket.label}</div>
                                        <div className="text-sm text-muted-foreground">
                                            {bucket.count} ({bucket.percent.toFixed(1)}%)
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader className="p-4 pb-2 sm:p-6 sm:pb-3">
                            <CardTitle>Todos os Jogos Apostados</CardTitle>
                            <div className="text-xs text-muted-foreground sm:hidden">Arraste a tabela para ver mais colunas.</div>
                        </CardHeader>
                        <CardContent className="p-0">
                            <Table className="min-w-[680px]">
                                <TableHeader>
                                    <TableRow>
                                        <TableHead className="h-10 px-3">Data</TableHead>
                                        <TableHead className="h-10 px-3">Evento</TableHead>
                                        <TableHead className="h-10 px-3">Tipo</TableHead>
                                        <TableHead className="h-10 px-3">Status</TableHead>
                                        <TableHead className="h-10 px-3 text-right">Stake</TableHead>
                                        <TableHead className="text-right">Lucro/Prejuízo</TableHead>
                                        <TableHead className="h-10 px-3 text-right">ROI</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {statsRowsFiltered.length > 0 ? (
                                        statsRowsFiltered.map(({ bet, staked, net, roi }) => (
                                            <TableRow key={bet.id}>
                                                <TableCell className="px-3 py-3 whitespace-nowrap">{formatDateSafe(bet.date, 'dd/MM/yyyy')}</TableCell>
                                                <TableCell className="px-3 py-3">
                                                    <div className="max-w-[260px] truncate font-medium">{bet.event}</div>
                                                    <div className="text-xs text-muted-foreground">{bet.betType ?? '—'}</div>
                                                </TableCell>
                                                <TableCell className="px-3 py-3 whitespace-nowrap">{getBetTypeLabel(bet.type)}</TableCell>
                                                <TableCell className="px-3 py-3 whitespace-nowrap">{betStatusLabels[bet.status]}</TableCell>
                                                <TableCell className="px-3 py-3 text-right whitespace-nowrap">
                                                    {staked.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                                                </TableCell>
                                                <TableCell className={`px-3 py-3 text-right whitespace-nowrap ${net >= 0 ? "text-emerald-300" : "text-rose-300"}`}>
                                                    {net.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                                                </TableCell>
                                                <TableCell className={`px-3 py-3 text-right whitespace-nowrap ${roi >= 0 ? "text-emerald-300" : "text-rose-300"}`}>
                                                    {roi.toFixed(2)}%
                                                </TableCell>
                                            </TableRow>
                                        ))
                                    ) : (
                                        <TableRow>
                                            <TableCell colSpan={7} className="text-center text-muted-foreground">
                                                Nenhuma aposta cadastrada.
                                            </TableCell>
                                        </TableRow>
                                    )}
                                </TableBody>
                            </Table>
                        </CardContent>
                    </Card>
                </TabsContent>
            </Tabs>

            {/* Bet Form Dialog */}
            <Dialog open={isBetFormOpen} onOpenChange={isOpen => {
                if(!isOpen) { setIsBetFormOpen(false); setBetToEdit(null); }
            }}>
                <DialogContent
                    className="max-h-[96svh] w-[calc(100vw-0.75rem)] max-w-2xl overflow-hidden p-0 sm:w-full"
                    onInteractOutside={(e) => e.preventDefault()}
                >
                    <BetForm 
                        onSave={handleSaveBet}
                        betToEdit={betToEdit}
                        bookmakers={bookmakers.filter(h => h.directoryActive === true || (!!betToEdit && recordedLegs(betToEdit)
                            .some(leg => leg.bookmakerId === h.id || (!leg.bookmakerId && normalizedHouse(leg.bookmaker) === normalizedHouse(h.name)))))}
                        onSpinsSaved={() => fetchUserData(user.uid)}
                        onCancel={() => { setIsBetFormOpen(false); setBetToEdit(null); }}
                    />
                </DialogContent>
            </Dialog>

            {/* Quick Resolve Dialog */}
            <QuickResolveDialog
                bet={betToResolve}
                onOpenChange={(isOpen) => !isOpen && setBetToResolve(null)}
                onConfirm={handleQuickResolve}
            />

            <Dialog open={isHouseRegistryOpen} onOpenChange={setIsHouseRegistryOpen}>
                <DialogContent className="max-h-[90svh] w-[calc(100vw-1rem)] max-w-lg overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>Cadastro de casas</DialogTitle>
                        <DialogDescription>Cadastre o nome e o link para vincular aos novos registros. As bancas antigas não aparecem no painel e o histórico continua salvo.</DialogDescription>
                    </DialogHeader>
                    <Button className="w-fit" onClick={() => handleOpenBookmakerForm()}><PlusCircle /> Adicionar casa</Button>
                    {bookmakers.filter(h => h.directoryActive === true).map(h => {
                        const url = safeHouseUrl(h.url);
                        return <div key={h.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg border p-2">
                            <span className="min-w-0 break-words font-medium">{h.name}</span>
                            <div className="flex gap-2">
                                {url && <Button asChild size="sm" variant="link"><a href={url} target="_blank" rel="noopener noreferrer">Abrir link</a></Button>}
                                <Button size="sm" variant="ghost" onClick={() => handleOpenBookmakerForm(h)}>Editar</Button>
                            </div>
                        </div>;
                    })}
                    {!bookmakers.some(h => h.directoryActive === true) && <p className="text-sm text-muted-foreground">Nenhuma casa cadastrada na lista atual.</p>}
                </DialogContent>
            </Dialog>
            {/* Bookmaker Form Dialog */}
            <Dialog open={isBookmakerFormOpen} onOpenChange={isOpen => {
                if (!isOpen) { setIsBookmakerFormOpen(false); setBookmakerToEdit(null); }
            }}>
                <DialogContent className="max-w-md p-0" onInteractOutside={(e) => e.preventDefault()}>
                    <BookmakerForm
                        onSave={handleSaveBookmaker}
                        bookmakerToEdit={bookmakerToEdit}
                        onCancel={() => { setIsBookmakerFormOpen(false); setBookmakerToEdit(null); }}
                    />
                </DialogContent>
            </Dialog>

            {/* Delete Bet Dialog */}
            <AlertDialog open={!!betToDelete} onOpenChange={(isOpen) => !isOpen && setBetToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                    <AlertDialogTitle>
                        <div className="flex items-center gap-2"> <AlertTriangle className="text-rose-300"/> Você tem certeza? </div>
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                        Essa ação não pode ser desfeita. Isso excluirá permanentemente a aposta em <strong className="text-foreground">&quot;{betToDelete?.event}&quot;</strong>.
                    </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    <AlertDialogAction onClick={() => betToDelete && handleDeleteBet(betToDelete.id)}> Sim, excluir aposta </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

        </>
    )
}

    

    
