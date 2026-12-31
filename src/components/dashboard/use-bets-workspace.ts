"use client";
import { useState, useEffect, useMemo, useCallback } from 'react';
import type { Bet, Bookmaker as BookmakerType, FreeSpin } from '@/lib/types';

import { Filter } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Dialog } from '@/components/ui/dialog';

import { type BetPrefill } from '@/components/bets/bet-form';
import { takePrefill, type SaveOptions } from '@/components/bets/quick-entry';
import { findTicketDuplicate } from '@/lib/bets/ticket-duplicates';

import { normalizedHouse } from '@/lib/bankroll';
import { conditionalProfit, buildDailyResults } from '@/lib/daily-results';
import { startOfDay, endOfDay, isWithinInterval, isSameDay, format, addDays } from 'date-fns';
import { db } from '@/lib/firebase';
import { collection, getDocs, getDoc, doc, setDoc, deleteDoc, addDoc, Timestamp } from 'firebase/firestore';
import { useAuth } from '@/context/auth-context';
import { useRouter } from 'next/navigation';
import { readDatedRows } from '@/lib/history-queries';
import { markAllRowsDirty, readAllRows } from '@/lib/all-rows-cache';
import { defaultHistoryFilters, historyPeriod, inPeriod, readHistoryFilters } from '@/lib/history-period';
import { calculateSurebet } from '@/lib/surebet-calculator';
import { toValidDate } from '@/lib/utils';
import { BETS_CHANGED_EVENT, BET_SAVED_EVENT } from '@/lib/results/settings';
import { manualResolution } from '@/lib/bet-resolution';

export const isSurebetType = (type: Bet['type'] | string | null | undefined) => {
    if (!type) return false;
    if (type === 'surebet' || type === 'pa_surebet') return true;
    if (typeof type === 'string') return type.toLowerCase().includes('surebet');
    return false;
};

export const calcBetNet = (bet: Bet) => {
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

export const calcBetStake = (bet: Bet) => {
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

export type BetsView = 'overview' | 'register' | 'history';

/** Dados, contas e gravações das telas de apostas. As telas só desenham o que sai daqui. */
export function useBetsWorkspace(view: BetsView) {
    const { user, loading: authLoading } = useAuth();
    const router = useRouter();

    // States
    const [bets, setBets] = useState<Bet[]>([]);
    const [bookmakers, setBookmakers] = useState<BookmakerType[]>([]);
    const [freeSpins, setFreeSpins] = useState<FreeSpin[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isExporting, setIsExporting] = useState(false);

    // Dialog/Modal states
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
    const [dateFilter, setDateFilter] = useState<string>("month");
    const [chartMonth, setChartMonth] = useState(() => format(new Date(), 'yyyy-MM'));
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
    const [filtersOwner, setFiltersOwner] = useState<string | null>(null);
    const [historyLoadedKey, setHistoryLoadedKey] = useState<string | null>(null);
    const [historyErrorKey, setHistoryErrorKey] = useState<string | null>(null);
    const [historyRefresh, setHistoryRefresh] = useState(0);
    const [listLimit, setListLimit] = useState(40);
    const [statsLimit, setStatsLimit] = useState(40);
    const [isHouseRegistryOpen, setIsHouseRegistryOpen] = useState(false);
    // Entrada da fila que a pessoa preferiu terminar no formulário completo.
    const [prefill, setPrefill] = useState<BetPrefill | null>(() => view === 'register' ? takePrefill() : null);

    const { toast } = useToast();

    const uid = user?.uid;
    const storageKey = uid ? `betwise:history-filters:v1:${uid}` : null;
    const period = useMemo(() => historyPeriod({ dateFilter, selectedMonth, customDateStart, customDateEnd }),
        [dateFilter, selectedMonth, customDateStart, customDateEnd]);
    const requestKey = uid && period ? `${uid}:${period.start.getTime()}:${period.end.getTime()}:${historyRefresh}` : null;
    const historyReady = !!requestKey && historyLoadedKey === requestKey;
    const historyFailed = !!requestKey && historyErrorKey === requestKey;
    const periodLabel = period
        ? `${format(period.start, 'dd/MM/yyyy')} a ${format(addDays(period.end, -1), 'dd/MM/yyyy')}`
        : 'Escolha um período válido';

    useEffect(() => {
        if (view !== 'history' || !storageKey) return;
        let stored = defaultHistoryFilters();
        try { stored = readHistoryFilters(localStorage.getItem(storageKey)); } catch { /* Storage blocked. */ }
        setDateFilter(stored.dateFilter);
        setSelectedMonth(stored.selectedMonth || format(new Date(), 'yyyy-MM'));
        setCustomDateStart(stored.customDateStart);
        setCustomDateEnd(stored.customDateEnd);
        setFilterStatus(stored.filterStatus);
        setDayFilter(stored.dayFilter);
        setProfitFilter(stored.profitFilter);
        setMinProfit(stored.minProfit);
        setMaxProfit(stored.maxProfit);
        setFiltersOwner(storageKey);
    }, [storageKey, view]);

    useEffect(() => {
        if (view !== 'history' || !storageKey || filtersOwner !== storageKey) return;
        try {
            localStorage.setItem(storageKey, JSON.stringify({ dateFilter, selectedMonth, customDateStart, customDateEnd,
                filterStatus, dayFilter, profitFilter, minProfit, maxProfit }));
        } catch { /* Filters still work without persistence. */ }
    }, [storageKey, view, filtersOwner, dateFilter, selectedMonth, customDateStart, customDateEnd,
        filterStatus, dayFilter, profitFilter, minProfit, maxProfit]);

    useEffect(() => {
        if (!uid) {
            if (!authLoading) router.replace('/login');
            return;
        }
        let active = true;
        setIsLoading(true);

        const loadView = async () => {
            try {
                if (view === 'overview') {
                    // Keep the dashboard's all-time count and status chart unchanged.
                    const [betRows, spinRows, settings] = await Promise.all([
                        readAllRows<Bet>(uid, 'bets', collection(db, 'users', uid, 'bets')),
                        readAllRows<FreeSpin>(uid, 'freeSpins', collection(db, 'users', uid, 'freeSpins')),
                        getDoc(doc(db, 'users', uid, 'settings', 'dashboard')).catch(error => {
                            console.warn('Falha ao carregar configurações do dashboard.', error);
                            return null;
                        }),
                    ]);
                    if (!active) return;
                    setBets(betRows);
                    setFreeSpins(spinRows);
                    const data = settings?.data();
                    setShowForecast(data?.showDailyForecast === true);
                    setDailyGoal(typeof data?.dailyProfitGoal === 'number' ? data.dailyProfitGoal : 0);
                } else {
                    // Register and edit need the house directory, not all bets.
                    const houses = await getDocs(collection(db, 'users', uid, 'bookmakers'));
                    if (!active) return;
                    setBookmakers(houses.docs.map(entry => ({ ...entry.data(), id: entry.id } as BookmakerType)));
                }
            } catch (error) {
                if (!active) return;
                console.error('Error fetching view data:', error);
                toast({ variant: 'destructive', title: 'Erro ao carregar dados', description: 'Não foi possível buscar seus dados.' });
            } finally {
                if (active) setIsLoading(false);
            }
        };

        void loadView();
        return () => { active = false; };
    }, [uid, authLoading, view, router, toast]);

    useEffect(() => {
        if (view !== 'history' || !uid || !storageKey || filtersOwner !== storageKey || !period || !requestKey) return;
        let active = true;
        setHistoryLoadedKey(null);
        setHistoryErrorKey(null);
        const loadPeriod = async () => {
            try {
                const [betRows, spinRows] = await Promise.all([
                    readDatedRows<Bet>(collection(db, 'users', uid, 'bets'), period),
                    readDatedRows<FreeSpin>(collection(db, 'users', uid, 'freeSpins'), period),
                ]);
                if (!active) return;
                setBets(betRows);
                setFreeSpins(spinRows);
                setHistoryLoadedKey(requestKey);
            } catch (error) {
                if (!active) return;
                console.error('Error fetching bet history:', error);
                setHistoryErrorKey(requestKey);
            }
        };
        void loadPeriod();
        return () => { active = false; };
    }, [view, uid, storageKey, filtersOwner, requestKey, period]);

    useEffect(() => {
        // A conferência automática gravou resultados: recarrega o histórico.
        const refresh = () => setHistoryRefresh(n => n + 1);
        window.addEventListener(BETS_CHANGED_EVENT, refresh);
        return () => window.removeEventListener(BETS_CHANGED_EVENT, refresh);
    }, []);

    useEffect(() => { setListLimit(40); }, [requestKey, historyQuery, filterStatus, dayFilter, profitFilter, minProfit, maxProfit]);
    useEffect(() => { setStatsLimit(40); }, [requestKey, statsTypeFilter, statsStatusFilter, statsSportFilter,
        statsBookmakerFilter, statsRoiMin, statsRoiMax, statsSort]);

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

    const exportBets = async (scope: 'all' | 'filtered' | 'month') => {
        if (!uid || isExporting) return;
        setIsExporting(true);
        try {
        const [XLSX, fullHistory] = await Promise.all([
            import('xlsx'),
            scope === 'filtered' ? Promise.resolve(filteredBets) : readDatedRows<Bet>(collection(db, 'users', uid, 'bets')),
        ]);
        if (!fullHistory.length) {
            toast({ title: 'Nenhuma aposta para exportar.' });
            return;
        }
        const wb = XLSX.utils.book_new();
        const monthNames = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];

        if (scope === 'month') {
            // One sheet per month, sorted chronologically
            const byMonth: Record<string, Bet[]> = {};
            for (const bet of [...fullHistory].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())) {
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
            const source = fullHistory;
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
        } catch (error) {
            console.error('Error exporting data:', error);
            toast({ variant: 'destructive', title: 'Não foi possível gerar o Excel.' });
        } finally {
            setIsExporting(false);
        }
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

    const todayBets = useMemo(() => {
        const today = new Date();
        return bets.filter(bet => isSameDay(bet.date, today));
    }, [bets]);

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
        if (view !== 'overview' || !user || dailyGoal <= 0 || todayProfit < dailyGoal) return;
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
    }, [view, user, dailyGoal, todayProfit, toast]);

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
    }, [bets, filterStatus, profitFilter, minProfit, maxProfit, dayFilter]);

    const filteredFreeSpins = useMemo(() => {
        let filtered = freeSpins;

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
    }, [freeSpins, profitFilter, minProfit, maxProfit, dayFilter]);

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
        const base = new Date(`${chartMonth}-01T00:00:00`);
        const month = Number.isFinite(base.getTime()) ? base : now;
        const caption = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(month);
        return {
            data: buildDailyResults(bets, freeSpins, month, now, calcBetNet),
            monthLabel: caption[0].toUpperCase() + caption.slice(1),
            firstWeekday: new Date(month.getFullYear(), month.getMonth(), 1).getDay(),
            monthKey: format(month, 'yyyy-MM'),
        };
    }, [bets, freeSpins, chartMonth]);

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

    // Finalização rápida: atualiza só status/lucro/cenário, sem abrir o formulário inteiro.
    const handleQuickResolve = async (update: { status: Bet['status']; realizedProfit: number | null; outcomeScenario: Bet['outcomeScenario']; houseReturns?: number[] | null }) => {
        if (!user || !betToResolve) return;
        const correcting = betToResolve.status !== 'pending';
        const partial = sanitizeForFirestore(manualResolution(betToResolve, update));
        try {
            await setDoc(doc(db, 'users', user.uid, 'bets', betToResolve.id), partial, { merge: true });
            markAllRowsDirty(user.uid);
            setBets(prev => prev.map(b => (b.id === betToResolve.id ? { ...b, ...partial } as Bet : b)));
            toast({ title: correcting ? 'Resultado corrigido' : 'Aposta finalizada!', description: `"${betToResolve.event}" marcada como ${betStatusLabels[update.status] ?? update.status}.` });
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

    const activeHouses = useMemo(() => bookmakers.filter(h => h.directoryActive === true), [bookmakers]);

    // Na Visão geral as casas só são lidas quando a pessoa vai registrar algo por ali.
    const loadHouses = useCallback(async () => {
        if (!uid) return [];
        const houses = await getDocs(collection(db, 'users', uid, 'bookmakers'));
        const list = houses.docs.map(entry => ({ ...entry.data(), id: entry.id } as BookmakerType));
        setBookmakers(list);
        return list.filter(h => h.directoryActive === true);
    }, [uid]);

    const handleSaveBet = async (betData: Omit<Bet, 'id'>, options?: SaveOptions) => {
         if (!user) { toast({ variant: 'destructive', title: 'Erro', description: 'Você precisa estar logado.' }); return false; }
        const isEditing = !!betToEdit;
        const savedFields = betData;
        // Mudou o status à mão numa aposta conferida sozinha: a sua escolha vale.
        const autoCheckFix = isEditing && betToEdit.autoCheck && betData.status !== betToEdit.status
            ? { autoCheck: manualResolution(betToEdit, { status: betData.status, realizedProfit: null, outcomeScenario: null }).autoCheck ?? null } : {};
        const betToSave = sanitizeForFirestore({ ...savedFields, ...autoCheckFix, date: Timestamp.fromDate(new Date(betData.date)) });
        const betsCollectionRef = collection(db, 'users', user.uid, 'bets');

        try {
            // Mesmo bilhete (casa + ID) já registrado: não grava de novo.
            const duplicate = await findTicketDuplicate(user.uid, betData.ticketKeys ?? [], betToEdit?.id).catch(() => null);
            if (duplicate) {
                const when = duplicate.date ? ` em ${format(duplicate.date, 'dd/MM/yyyy')}` : '';
                const text = `O mesmo ID de bilhete já está em "${duplicate.event}"${when}. Não salvei de novo.`;
                if (options?.onProblem) options.onProblem(text);
                else toast({ variant: 'destructive', title: 'Aposta já registrada', description: text });
                return false;
            }
            if (isEditing) {
                const betDocRef = doc(betsCollectionRef, betToEdit.id);
                await setDoc(betDocRef, betToSave, { merge: true });
                markAllRowsDirty(user.uid);
                const updatedDate = new Date(betData.date);
                setBets(prev => prev.map(b => b.id === betToEdit.id ? { ...b, ...savedFields, date: updatedDate } : b)
                    .filter(b => !period || inPeriod(b.date, period))
                    .sort((a, b) => b.date.getTime() - a.date.getTime()));
                toast({ title: "Aposta Atualizada!", description: `A aposta no evento "${betData.event}" foi atualizada.` });
                setBetToEdit(null);
            } else {
                const added = await addDoc(betsCollectionRef, betToSave);
                if (view === 'overview') setBets(prev => [{ ...betData, id: added.id } as Bet, ...prev]);
                if (options?.quiet) {
                    // Várias de uma vez: a fila avisa no fim, com o total.
                } else if (options?.another) {
                    toast({ title: "Aposta Adicionada!", description: `"${betData.event}" registrada. Pode lançar a próxima.` });
                } else {
                    toast({ title: "Aposta Adicionada!", description: `Sua aposta em "${betData.event}" foi registrada.` });
                    router.push('/dashboard/minhas-apostas');
                }
            }
            window.dispatchEvent(new Event(BET_SAVED_EVENT));
            return true;
        } catch (error) {
            console.error("Error saving bet:", error);
            if (options?.onProblem) { options.onProblem('Não foi possível salvar. Confira a internet e tente de novo.'); return false; }
            toast({ variant: 'destructive', title: 'Erro ao salvar', description: 'Não foi possível salvar a aposta no banco de dados.' });
            return false;
        }
    };

    const handleDeleteBet = async (betId: string) => {
        if (!user) { toast({ variant: 'destructive', title: 'Erro', description: 'Você precisa estar logado.' }); return; }
        const bet = bets.find(b => b.id === betId);
        if (!bet) return;

        try {
            await deleteDoc(doc(db, "users", user.uid, "bets", betId));
            markAllRowsDirty(user.uid);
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

    const handleExport = async () => {
        setIsExporting(true);
        try {
            const XLSX = await import('xlsx');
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
            XLSX.writeFile(wb, `BetWise_Periodo_${new Date().toISOString().split('T')[0]}.xlsx`);

            toast({ title: "Exportação Concluída!", description: "Seu arquivo Excel foi baixado." });
        } catch (error) {
            console.error("Error exporting data:", error);
            toast({ variant: 'destructive', title: 'Erro na Exportação', description: 'Não foi possível gerar o arquivo.' });
        } finally {
            setIsExporting(false);
        }
    };


    return {
        user, authLoading, bets, setBets, bookmakers, setBookmakers, freeSpins, setFreeSpins, isLoading, setIsLoading, isExporting, setIsExporting, betToEdit, setBetToEdit, betToDelete, setBetToDelete, betToResolve, setBetToResolve, dailyGoal, setDailyGoal, showForecast, setShowForecast, savingForecast, setSavingForecast, historyQuery, setHistoryQuery, historyLayout, setHistoryLayout, isBookmakerFormOpen, setIsBookmakerFormOpen, bookmakerToEdit, setBookmakerToEdit, filterStatus, setFilterStatus, dateFilter, setDateFilter, chartMonth, setChartMonth, dayFilter, setDayFilter, customDateStart, setCustomDateStart, customDateEnd, setCustomDateEnd, selectedMonth, setSelectedMonth, profitFilter, setProfitFilter, minProfit, setMinProfit, maxProfit, setMaxProfit, statsTypeFilter, setStatsTypeFilter, statsStatusFilter, setStatsStatusFilter, statsSportFilter, setStatsSportFilter, statsBookmakerFilter, setStatsBookmakerFilter, statsRoiMin, setStatsRoiMin, statsRoiMax, setStatsRoiMax, statsSort, setStatsSort, filtersOwner, setFiltersOwner, historyLoadedKey, setHistoryLoadedKey, historyErrorKey, setHistoryErrorKey, historyRefresh, setHistoryRefresh, listLimit, setListLimit, statsLimit, setStatsLimit, isHouseRegistryOpen, setIsHouseRegistryOpen, prefill, setPrefill, uid, period, historyReady, historyFailed, periodLabel, betTypeLabels, getBetTypeLabel, betStatusLabels, betTypeLabel, formatCurrency, betToRow, exportBets, monthlyProfitSummary, todayBets, todayProfit, todayForecast, filteredBets, filteredFreeSpins, filteredStats, boostedBetStats, allBetsStats, statsOptions, statsRowsFiltered, statsSummary, cpfStats, dailyStats, dailyMonthResultChart, monthlyStats, handleQuickResolve, handleSaveForecast, handleSaveDailyGoal, activeHouses, loadHouses, handleSaveBet, handleDeleteBet, handleOpenBookmakerForm, handleSaveBookmaker, handleExport,
    };
}

export type BetsWorkspaceState = ReturnType<typeof useBetsWorkspace>;
