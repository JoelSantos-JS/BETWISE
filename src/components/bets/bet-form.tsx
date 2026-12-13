"use client";

import { useForm, useFieldArray, type SubmitHandler } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2, ShieldCheck, Trash2, PlusCircle, Star, Target, Gift, Zap, ImagePlus, ClipboardPaste, Sparkles, X } from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import React, { useEffect, useRef, useState } from 'react';

import type { Bet, Bookmaker, Account } from "@/lib/types";
import type { ExtractBetFromImageOutput } from "@/ai/flows/extract-bet-from-image";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";
import { Calendar } from "../ui/calendar";
import { CalendarIcon } from "lucide-react";
import { cn, toValidDate } from "@/lib/utils";
import { Checkbox } from "../ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useBets } from "@/context/bet-provider";
import { useAuth } from "@/context/auth-context";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/firebase";
import { doc, getDoc } from "firebase/firestore";
import { HousePicker, legacyHousePrefix } from "@/components/bookmakers/house-picker";
import { SettlementWinner } from "./settlement-winner";
import { exactHouse } from "@/lib/bankroll";
import { sameSettlementTerms, settleBetProfit } from "@/lib/bet-settlement";
import { calculateLayAmounts } from "@/lib/scenario-calculator";
import { recordedLayAmounts, hasRecordedLay, needsLayConfirmation } from "@/lib/recorded-lay";
import { calculateSurebet } from "@/lib/surebet-calculator";
 


const subBetSchema = z.object({
  id: z.string().optional(),
  bookmaker: z.string().min(1, "Obrigatório"),
  betType: z.string().min(1, "Obrigatório"),
  odds: z.coerce.number().gt(1, "Deve ser > 1.00"),
  stake: z.coerce.number().optional(),
  lay: z.object({
    currency: z.enum(['BRL', 'USD', 'EUR']),
    rate: z.coerce.number().finite().positive('Informe a cotação em reais.'),
    anchor: z.enum(['liability', 'stake']),
    amount: z.coerce.number().finite().positive('Informe o valor Lay ou a responsabilidade.'),
  }).nullable().optional(),
  isFreebet: z.boolean().optional(),
  hasPa: z.boolean().optional(),
  accountName: z.string().min(1, "A conta é obrigatória."),
  accountCpf: z.string().min(1, "O CPF é obrigatório."),
  cashbackValue: z.coerce.number().min(0).optional(),
  cashbackMode: z.enum(['percent','fixed']).optional(),
}).superRefine((leg, ctx) => {
  if (leg.lay ? !recordedLayAmounts(leg.odds, leg.lay) : !(leg.stake && Number.isFinite(leg.stake) && leg.stake >= 0.01)) {
    ctx.addIssue({ code: 'custom', path: leg.lay ? ['lay', 'amount'] : ['stake'], message: 'Informe um valor válido para a aposta.' });
  }
});

const baseBetSchema = z.object({
  sport: z.string().min(1, "O esporte é obrigatório."),
  event: z.string().min(3, "O evento deve ter pelo menos 3 caracteres."),
  date: z.date({ required_error: "A data da aposta é obrigatória." }),
  status: z.enum(['pending', 'won', 'lost', 'cashed_out', 'void']),
  accountName: z.string().optional().nullable(),
  accountCpf: z.string().optional().nullable(),
  notes: z.string().optional(),
  earnedFreebetValue: z.coerce.number().min(0, "O valor não pode ser negativo").optional().nullable(),
  realizedProfit: z.coerce.number().optional().nullable(),
  outcomeScenario: z.enum(['standard', 'double_green', 'pa_hedge']).optional().nullable(),
  tipKickoff: z.string().optional().nullable(),
});

const singleBetSchema = baseBetSchema.extend({
  type: z.literal('single'),
  accountName: z.string().min(1, "A conta é obrigatória."),
  accountCpf: z.string().min(1, "O CPF é obrigatório."),
  betType: z.string().min(3, "O tipo de aposta é obrigatório."),
  stake: z.coerce.number().min(0.01, "O valor apostado deve ser maior que zero."),
  odds: z.coerce.number().min(1.01, "As odds devem ser maiores que 1.00."),
  bookmaker: z.string().min(1, "A casa de apostas é obrigatória."),
  isBoostedBet: z.boolean().optional().nullable(),
});

const surebetSchema = baseBetSchema.extend({
  type: z.literal('surebet'),
  subBets: z.array(subBetSchema).min(2, "Uma surebet deve ter pelo menos 2 apostas."),
  totalStake: z.number().optional(),
  guaranteedProfit: z.number().nullable().optional(),
  profitPercentage: z.number().nullable().optional(),
});

const paSurebetSchema = baseBetSchema.extend({
  type: z.literal('pa_surebet'),
  subBets: z.array(subBetSchema).min(2, "Uma P.A. Surebet deve ter pelo menos 2 apostas."),
  totalStake: z.number().optional(),
  guaranteedProfit: z.number().nullable().optional(),
  profitPercentage: z.number().nullable().optional(),
});

const betSchema = z.discriminatedUnion("type", [
    singleBetSchema,
    surebetSchema,
    paSurebetSchema,
]);

type BetFormValues = z.infer<typeof baseBetSchema> & {
  type: Bet['type'];
  bookmaker?: string;
  betType?: string;
  stake?: number;
  odds?: number;
  isBoostedBet?: boolean | null;
  subBets?: z.infer<typeof subBetSchema>[];
  totalStake?: number;
  guaranteedProfit?: number | null;
  profitPercentage?: number | null;
};

const sportOptions = ["Futebol", "Basquete", "Tênis", "Vôlei", "Futebol Americano", "MMA", "E-Sports", "Outro"];
const statusOptions: Record<Bet['status'], string> = { pending: 'Pendente', won: 'Ganha', lost: 'Perdida', cashed_out: 'Cash Out', void: 'Anulada' };


interface BetFormProps {
  /** Devolve false quando não salvou. `another`: continuar no formulário para o próximo registro. */
  onSave: (bet: Omit<Bet, 'id'>, options?: { another?: boolean }) => void | boolean | Promise<void | boolean>;
  betToEdit?: Bet | null;
  onCancel: () => void;
  onSpinsSaved?: () => Promise<void> | void;
  bookmakers: Bookmaker[];
  presentation?: 'dialog' | 'page';
}


export function BetForm({ onSave, betToEdit, onCancel, bookmakers, onSpinsSaved, presentation = 'dialog' }: BetFormProps) {
  const [winners, setWinners] = useState<number[]>([]);
  const initialHouse = (id?: string | null, name?: string | null) => {
    if (id && bookmakers.some(h => h.id === id)) return id;
    if (!name) return '';
    return (!id && exactHouse(bookmakers, name)?.id) || legacyHousePrefix + name;
  };
  const houseLabel = (id?: string | null) => bookmakers.find(h => h.id === id)?.name ??
    (id?.startsWith(legacyHousePrefix) ? id.slice(legacyHousePrefix.length) : 'Sem casa');
  const [freeSpinsBookmaker, setFreeSpinsBookmaker] = useState<string>('');
  const [freeSpinsCount, setFreeSpinsCount] = useState<number>(0);
  const [freeSpinsEarned, setFreeSpinsEarned] = useState<number>(0);
  const [isSavingSpins, setIsSavingSpins] = useState(false);
  const spinsSavingRef = useRef(false);
  const [activeTab, setActiveTab] = useState<string>(betToEdit ? (betToEdit.type || 'single') : 'single');
  const [applyGainDiscount, setApplyGainDiscount] = useState(false);
  const { addFreeSpin, addAccount, accounts } = useBets();
  const { user } = useAuth();
  const { toast } = useToast();
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [extractPreview, setExtractPreview] = useState<string | null>(null);
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const accountOptions = React.useMemo(() => {
    return (accounts ?? []).slice().sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [accounts]);

  const normalizeCpf = (cpf: string) => cpf.replace(/\D/g, '');

  const form = useForm<BetFormValues>({
    resolver: zodResolver(betSchema as unknown as z.ZodSchema<BetFormValues>),
    defaultValues: betToEdit ? (betToEdit.type === 'single' ? {
        type: 'single' as const,
        sport: betToEdit.sport,
        event: betToEdit.event,
        date: toValidDate(betToEdit.date) ?? new Date(),
        status: betToEdit.status,
        accountName: betToEdit.accountName || '',
        accountCpf: betToEdit.accountCpf || '',
        notes: betToEdit.notes,
        earnedFreebetValue: betToEdit.earnedFreebetValue || 0,
        realizedProfit: betToEdit.realizedProfit,
        tipKickoff: betToEdit.tipKickoff ?? '',
        betType: betToEdit.betType || '',
        stake: betToEdit.stake || 0,
        odds: betToEdit.odds || 1.01,
        bookmaker: initialHouse(betToEdit.bookmakerId, betToEdit.bookmaker),
        isBoostedBet: Boolean(betToEdit.isBoostedBet),
    } : {
        type: (betToEdit.type || 'surebet') as 'surebet' | 'pa_surebet',
        sport: betToEdit.sport,
        event: betToEdit.event,
        date: toValidDate(betToEdit.date) ?? new Date(),
        status: betToEdit.status,
        accountName: betToEdit.accountName || '',
        accountCpf: betToEdit.accountCpf || '',
        notes: betToEdit.notes,
        earnedFreebetValue: betToEdit.earnedFreebetValue || 0,
        realizedProfit: betToEdit.realizedProfit,
        tipKickoff: betToEdit.tipKickoff ?? '',
        subBets: (betToEdit.subBets || []).map((sb) => ({
          ...sb,
          bookmaker: initialHouse(sb.bookmakerId, sb.bookmaker),
          accountName: sb.accountName ?? '',
          accountCpf: sb.accountCpf ?? '',
          cashbackValue: sb.cashbackValue ?? undefined,
          cashbackMode: (sb.cashbackMode as any) ?? undefined,
        })),
         totalStake: betToEdit.totalStake || undefined,
         guaranteedProfit: betToEdit.guaranteedProfit || undefined,
         profitPercentage: betToEdit.profitPercentage || undefined,
         outcomeScenario: betToEdit.outcomeScenario || 'standard',
    }) : {
        type: 'single',
        sport: "Futebol",
        event: "",
        tipKickoff: "",
        betType: "",
        status: 'pending',
        date: new Date(),
        accountName: "",
        accountCpf: "",
        notes: "",
        earnedFreebetValue: 0,
        bookmaker: bookmakers.length === 1 ? bookmakers[0].id : '',
        isBoostedBet: false,
        outcomeScenario: 'standard',
    },
  });

  const { control, handleSubmit, watch, formState: { isSubmitting }, setValue, getValues } = form;
  const anotherRef = useRef(false);
  const lastAccountsKey = user?.uid ? `betwise:last-accounts:${user.uid}` : null;
  const { fields, append, remove, replace } = useFieldArray({ control, name: "subBets" as never});

  const watchedType = watch("type");
  const watchedStatus = watch("status");
  const watchedSubBets = watch("subBets");
  const watchedStake = watch("stake");
  const watchedOdds = watch("odds");
  const discountedProfitPreview = React.useMemo(() => {
    const stake = Number(watchedStake ?? 0);
    const odds = Number(watchedOdds ?? 0);
    const grossProfit = Math.max(stake * (odds - 1), 0);
    return Math.round(grossProfit * 0.955 * 100) / 100;
  }, [watchedStake, watchedOdds]);
  
  useEffect(() => {
    setActiveTab(watchedType);
  }, [watchedType]);

  // Registro novo: já vem com as contas do último registro (perna por perna).
  const fillLastAccounts = React.useCallback(() => {
    if (betToEdit || !lastAccountsKey) return;
    let last: { name: string; cpf: string }[] = [];
    try { last = JSON.parse(localStorage.getItem(lastAccountsKey) ?? '[]'); } catch { return; }
    if (!Array.isArray(last) || !last.length) {
      if (accountOptions.length !== 1) return;
      last = [{ name: accountOptions[0].name, cpf: accountOptions[0].cpf }];
    }
    const values = getValues();
    if (values.type === 'single') {
      const a = last[0];
      if (a?.name && !values.accountName) {
        setValue('accountName', a.name); setValue('accountCpf', a.cpf);
        setSelectedAccountId(accountOptions.find(o => o.name === a.name && o.cpf === a.cpf)?.id ?? '');
      }
    } else {
      (values.subBets ?? []).forEach((leg, i) => {
        const a = last[i] ?? last[0];
        if (a?.name && !leg.accountName) {
          setValue(`subBets.${i}.accountName`, a.name); setValue(`subBets.${i}.accountCpf`, a.cpf);
        }
      });
    }
  }, [betToEdit, lastAccountsKey, accountOptions, getValues, setValue]);
  useEffect(() => { fillLastAccounts(); }, [fillLastAccounts, activeTab, fields.length]);

  const rememberAccounts = (data: BetFormValues) => {
    if (!lastAccountsKey) return;
    const list = data.type === 'single' ? [{ name: data.accountName ?? '', cpf: data.accountCpf ?? '' }]
      : (data.subBets ?? []).map(l => ({ name: l.accountName, cpf: l.accountCpf }));
    try { localStorage.setItem(lastAccountsKey, JSON.stringify(list.filter(a => a.name))); } catch { /* ok */ }
  };

  useEffect(() => {
    if (!betToEdit) return;
    const accountName = (betToEdit.accountName ?? '').trim();
    const accountCpf = (betToEdit.accountCpf ?? '').trim();
    if (!accountName && !accountCpf) return;
    const found = accountOptions.find((a) => a.name === accountName && a.cpf === accountCpf);
    if (found) setSelectedAccountId(found.id);
  }, [betToEdit, accountOptions]);

  const handleSaveAccount = async () => {
    const accountName = (watch("accountName") ?? '').trim();
    const accountCpf = (watch("accountCpf") ?? '').trim();

    if (!accountName || !accountCpf) {
      toast({
        title: "Dados inválidos",
        description: "Preencha Conta e CPF para salvar.",
        className: "bg-sidebar-accent border-sidebar-border",
      });
      return;
    }

    const normalized = normalizeCpf(accountCpf);
    const alreadyExists = (accounts ?? []).some((a) => normalizeCpf(a.cpf) === normalized);
    if (alreadyExists) {
      toast({
        title: "Conta já existe",
        description: "Já existe uma conta com esse CPF.",
        className: "bg-sidebar-accent border-sidebar-border",
      });
      return;
    }

    const created = await addAccount({ name: accountName, cpf: accountCpf });
    if (created) {
      setSelectedAccountId(created.id);
      toast({
        title: "Conta salva",
        description: "Conta/CPF gravados para seleção rápida.",
        className: "bg-sidebar-accent border-sidebar-border",
      });
    }
  };
  
  const normalizeText = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();

  const SPORT_ALIASES: Record<string, string> = {
    FUTEBOL: "Futebol", SOCCER: "Futebol", FOOTBALL: "Futebol",
    BASQUETE: "Basquete", BASKETBALL: "Basquete",
    TENIS: "Tênis", TENNIS: "Tênis",
    VOLEI: "Vôlei", VOLLEYBALL: "Vôlei",
    "FUTEBOL AMERICANO": "Futebol Americano", "AMERICAN FOOTBALL": "Futebol Americano", NFL: "Futebol Americano",
    MMA: "MMA",
    ESPORTS: "E-Sports", "E-SPORTS": "E-Sports", "E SPORTS": "E-Sports",
  };

  const normalizeSport = (sport: string | null): string => {
    const raw = sport ?? "";
    const key = normalizeText(raw);
    if (!key) return "";
    if (SPORT_ALIASES[key]) return SPORT_ALIASES[key];
    const alias = Object.entries(SPORT_ALIASES).find(([k]) => k.includes(key) || key.includes(k));
    return alias ? alias[1] : raw;
  };

  const matchBookmaker = (name: string | null, list: Bookmaker[]): string =>
    name ? exactHouse(list, name)?.id ?? '' : '';

  // O modelo às vezes devolve a palavra "null" como texto em vez de null de verdade.
  const clean = (value: string | null | undefined): string => {
    const v = (value ?? '').trim();
    return /^(null|undefined|n\/a|-|--)$/i.test(v) ? '' : v;
  };

  const matchAccount = (name: string | null, cpf: string | null, list: Account[]) => {
    if (!list.length) return { name: name ?? "", cpf: cpf ?? "" };
    const digits = (cpf ?? "").replace(/\D/g, "");
    if (digits.length >= 6) {
      const byCpf = list.find((a) => a.cpf.replace(/\D/g, "").includes(digits));
      if (byCpf) return { name: byCpf.name, cpf: byCpf.cpf };
    }
    if (name) {
      const target = normalizeText(name);
      const byName = list.find((a) => {
        const accName = normalizeText(a.name);
        return accName.includes(target) || target.includes(accName);
      });
      if (byName) return { name: byName.name, cpf: byName.cpf };
    }
    return { name: name ?? "", cpf: cpf ?? "" };
  };

  const fileToDataUrl = (file: File) =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(new Error("Falha ao ler a imagem."));
      reader.readAsDataURL(file);
    });

  const applyExtraction = (result: ExtractBetFromImageOutput) => {
    const legs = result.subBets ?? [];
    // 3 pernas ou mais é sempre P.A. Surebet, independente do que o modelo classificou.
    const type = legs.length >= 3 ? 'pa_surebet' : (result.type || 'single');
    const sport = normalizeSport(result.sport);
    const account = matchAccount(clean(result.accountName), clean(result.accountCpf), accountOptions);

    setValue('type', type);
    setValue('sport', sport || 'Futebol');
    setValue('event', clean(result.event));
    // New imports use the registration date, not a date read from the screenshot.
    if (!betToEdit) setValue('date', new Date());
    setValue('status', result.status || 'pending');
    setWinners([]);
    setValue("realizedProfit", null);
    setValue('accountName', account.name);
    setValue('accountCpf', account.cpf);
    setValue('earnedFreebetValue', result.earnedFreebetValue ?? 0);

    if (type === 'single') {
      setValue('bookmaker', matchBookmaker(clean(result.bookmaker), bookmakers));
      setValue('betType', clean(result.betType));
      setValue('stake', result.stake ?? 0);
      setValue('odds', result.odds ?? 1.01);
      setValue('isBoostedBet', Boolean(result.isBoostedBet));
    } else {
      // Conta padrão só entra na P.A. Surebet; nas outras abas fica o que a IA
      // realmente reconheceu no print.
      const defaultAccount = type === 'pa_surebet' ? accountOptions[0] : undefined;
      const subBets = legs.map((sb) => {
        const matched = matchAccount(clean(sb.accountName), clean(sb.accountCpf), accountOptions);
        const acc = matched.cpf || matched.name
          ? matched
          : { name: defaultAccount?.name ?? '', cpf: defaultAccount?.cpf ?? '' };
        return {
          id: new Date().toISOString() + Math.random().toString(36).slice(2, 8),
          bookmaker: matchBookmaker(clean(sb.bookmaker), bookmakers),
          betType: clean(sb.betType),
          odds: sb.odds ?? 1.01,
          stake: sb.stake ?? 0,
          isFreebet: Boolean(sb.isFreebet),
          hasPa: Boolean(sb.hasPa),
          accountName: acc.name,
          accountCpf: acc.cpf,
          cashbackValue: sb.cashbackValue ?? undefined,
          cashbackMode: sb.cashbackMode ?? undefined,
        };
      });
      setValue('subBets', subBets);
    }
    setActiveTab(type);
    toast({ title: "Dados extraídos!", description: "Revise os campos e salve a aposta." });
  };

  const handleExtractFromImage = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setExtractError('Envie um arquivo de imagem (PNG/JPG).');
      return;
    }
    setExtractError(null);
    setIsExtracting(true);
    try {
      const dataUrl = await fileToDataUrl(file);
      setExtractPreview(dataUrl);

      let apiKey = '';
      let model = '';
      if (user) {
        try {
          const settingsSnap = await getDoc(doc(db, 'users', user.uid, 'settings', 'ai'));
          apiKey = (settingsSnap.data()?.geminiApiKey as string) ?? '';
          model = (settingsSnap.data()?.geminiModel as string) ?? '';
        } catch {
          apiKey = '';
        }
      }

      const response = await fetch('/api/genkit/extractBetFromImageFlow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image: dataUrl,
          bookmakers: bookmakers.map((bk) => bk.name),
          accounts: (accounts ?? []).map((a) => ({ name: a.name, cpf: a.cpf })),
          apiKey,
          model,
        }),
      });
      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || 'Falha ao extrair dados. Verifique a chave do Gemini.');
      }
      const result = await response.json();
      applyExtraction(result);
    } catch (err: any) {
      setExtractError(err?.message || 'Não foi possível extrair os dados da imagem.');
    } finally {
      setIsExtracting(false);
    }
  };

  const extractRef = useRef(handleExtractFromImage);
  extractRef.current = handleExtractFromImage;
  const [isDraggingImage, setIsDraggingImage] = useState(false);

  // Prints copiados para a área de transferência (Ctrl+V) entram direto, sem salvar arquivo.
  const consumeClipboardData = (data: DataTransfer | null): boolean => {
    if (!data) return false;
    const fromFiles = Array.from(data.files ?? []).find((f) => f.type.startsWith('image/'));
    if (fromFiles) {
      extractRef.current(fromFiles);
      return true;
    }
    const item = Array.from(data.items ?? []).find((i) => i.type.startsWith('image/'));
    const file = item?.getAsFile();
    if (file) {
      extractRef.current(file);
      return true;
    }
    return false;
  };

  const handlePasteFromClipboard = async () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.read) {
      setExtractError('Este navegador só permite colar com Ctrl+V (a leitura direta exige HTTPS ou localhost).');
      return;
    }
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const type = item.types.find((t) => t.startsWith('image/'));
        if (!type) continue;
        const blob = await item.getType(type);
        setExtractError(null);
        await handleExtractFromImage(new File([blob], 'print.png', { type }));
        return;
      }
      setExtractError('Nenhuma imagem encontrada na área de transferência.');
    } catch {
      setExtractError('Não foi possível ler a área de transferência. Clique no formulário e use Ctrl+V.');
    }
  };

  const handleImageDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingImage(false);
    const file = Array.from(e.dataTransfer.files ?? []).find((f) => f.type.startsWith('image/'));
    if (file) handleExtractFromImage(file);
  };

  const surebetCalculations = (() => {
    if (watchedType !== 'surebet' && watchedType !== 'pa_surebet') {
      return { totalStake: 0, guaranteedProfit: 0, profitPercentage: 0, minCashback: 0, maxCashback: 0 };
    }
    return calculateSurebet(watchedSubBets);
  })();

  // Aba de Giros Grátis é informativa; mantemos apenas campos simples

  const canKeepRecordedResult = Boolean(betToEdit && watchedType !== 'single' && watchedStatus === 'won'
    && sameSettlementTerms(betToEdit, {
      type: watchedType, status: watchedStatus,
      subBets: watchedSubBets?.map(leg => ({
        ...leg, id: leg.id ?? '', bookmaker: houseLabel(leg.bookmaker),
        bookmakerId: bookmakers.find(h => h.id === leg.bookmaker)?.id ?? null,
        stake: leg.lay ? recordedLayAmounts(leg.odds, leg.lay)?.liabilityBrl ?? 0 : Number(leg.stake), odds: Number(leg.odds),
        isFreebet: leg.lay ? false : leg.isFreebet,
      })),
    }));
  const watchedRealizedProfit = watch('realizedProfit');
  const winnerProfit = watchedStatus === 'won' && watchedType !== 'single'
    ? settleBetProfit({ type: watchedType, subBets: watchedSubBets as Bet['subBets'] }, 'won', winners)
    : null;
  const shownResult = winnerProfit ?? (canKeepRecordedResult && !winners.length ? betToEdit?.realizedProfit ?? null : null)
    ?? (watchedStatus === 'lost' || watchedStatus === 'cashed_out'
      ? settleBetProfit({ type: watchedType, subBets: watchedSubBets as Bet['subBets'] }, watchedStatus, [], watchedRealizedProfit)
      : null);
  const hasLay = watchedType !== "single" && hasRecordedLay(watchedSubBets);
  const legacyLay = watchedType !== "single" && watchedSubBets?.some(needsLayConfirmation);
  const incompleteLay = watchedSubBets?.some(leg => leg.lay && !recordedLayAmounts(leg.odds, leg.lay));
  const shownProfit = shownResult ?? surebetCalculations.guaranteedProfit;
  const shownRoi = shownResult == null ? surebetCalculations.profitPercentage
    : (surebetCalculations.totalStake > 0 ? shownResult / surebetCalculations.totalStake * 100 : Infinity);

  const renderLegPricing = (index: number) => {
    const leg = watchedSubBets?.[index];
    const lay = leg?.lay;
    const unconfirmedLay = leg && needsLayConfirmation(leg);
    const pair = lay ? calculateLayAmounts(Number(leg?.odds), Number(lay.amount), lay.anchor) : null;
    const amounts = recordedLayAmounts(Number(leg?.odds), lay);
    const formatCurrency = (amount: number, currency: 'BRL' | 'USD' | 'EUR') =>
      new Intl.NumberFormat('pt-BR', { style: 'currency', currency }).format(amount);
    return (
      <div className="space-y-3">
        {unconfirmedLay && (
          <p role="status" className="rounded-lg border p-3 text-xs">
            O texto desta perna menciona Lay. Se for uma aposta contra, confirme em <strong>Configurar Lay</strong> e revise se o valor salvo era mesmo a responsabilidade em reais. Se for Back, corrija o nome do mercado.
          </p>
        )}
        <Button type="button" variant={lay ? 'secondary' : 'outline'} size="sm" aria-pressed={!!lay}
          aria-label={`Modo Lay na perna ${index + 1}`}
          onClick={() => {
            setValue(`subBets.${index}.lay`, lay ? null : { currency: 'BRL', rate: 1, anchor: 'liability', amount: unconfirmedLay ? Number(leg?.stake) || 0 : 0 }, { shouldDirty: true });
            setWinners(values => values.filter(i => i !== index));
          }}>
          {lay ? '− Lay (contra)' : unconfirmedLay ? 'Configurar Lay' : '+ Back (a favor)'}
        </Button>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FormField control={control} name={`subBets.${index}.odds`} render={({ field }) => (
            <FormItem>
              <FormLabel>{lay ? 'Odd Lay' : 'Odds'}</FormLabel>
              <FormControl><Input className="h-11" type="number" inputMode="decimal" step="any" {...field} value={field.value ?? ''} /></FormControl>
              <FormMessage />
            </FormItem>
          )} />
          {!lay ? (
            <FormField control={control} name={`subBets.${index}.stake`} render={({ field }) => (
              <FormItem>
                <FormLabel>{unconfirmedLay ? 'Valor registrado (R$)' : 'Valor apostado (R$)'}</FormLabel>
                <FormControl><Input className="h-11" type="number" inputMode="decimal" step="0.01" {...field} value={field.value ?? ''} /></FormControl>
                <FormMessage />
              </FormItem>
            )} />
          ) : (
            <FormField control={control} name={`subBets.${index}.lay.currency`} render={({ field }) => (
              <FormItem>
                <FormLabel>Moeda</FormLabel>
                <Select value={field.value} onValueChange={(currency: 'BRL' | 'USD' | 'EUR') => {
                  setValue(`subBets.${index}.lay`, { ...lay, currency, rate: currency === 'BRL' ? 1 : 0 }, { shouldDirty: true });
                }}>
                  <FormControl><SelectTrigger className="h-11"><SelectValue /></SelectTrigger></FormControl>
                  <SelectContent>
                    <SelectItem value="BRL">Real (BRL)</SelectItem>
                    <SelectItem value="USD">Dólar (USD)</SelectItem>
                    <SelectItem value="EUR">Euro (EUR)</SelectItem>
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )} />
          )}
        </div>
        {lay && <>
          <FormField control={control} name={`subBets.${index}.lay.amount`} render={({ field }) => (
            <FormItem>
              <div className="grid gap-3 sm:grid-cols-2">
                {(['liability', 'stake'] as const).map(anchor => (
                  <label key={anchor} className="space-y-2 text-sm font-medium">
                    <span>{anchor === 'liability' ? 'Responsabilidade' : 'Valor Lay'} ({lay.currency})</span>
                    <Input className="h-11" type="number" inputMode="decimal" min="0.01" step="0.01"
                      onBlur={field.onBlur}
                      value={lay.anchor === anchor ? (field.value || '') : (pair?.[anchor] ?? '')}
                      onChange={event => {
                        setValue(`subBets.${index}.lay.anchor`, anchor, { shouldDirty: true });
                        field.onChange(event.target.value);
                      }} />
                  </label>
                ))}
              </div>
              <FormMessage />
            </FormItem>
          )} />
          {lay.currency !== 'BRL' && (
            <FormField control={control} name={`subBets.${index}.lay.rate`} render={({ field }) => (
              <FormItem>
                <FormLabel>Cotação: R$ por 1 {lay.currency}</FormLabel>
                <FormControl><Input className="h-11" type="number" min="0.000001" step="any" inputMode="decimal" {...field} value={field.value || ''} /></FormControl>
                <FormMessage />
              </FormItem>
            )} />
          )}
          <p aria-live="polite" className="text-xs text-muted-foreground">
            {amounts ? `Valor em risco: ${formatCurrency(amounts.liabilityBrl, 'BRL')}. Ganho se a perna bater: ${formatCurrency(amounts.stakeBrl, 'BRL')}, antes de comissão.`
              : 'Digite a odd e um dos valores. Para dólar ou euro, informe também a cotação usada na aposta.'}
          </p>
        </>}
      </div>
    );
  };

  const onSubmit: SubmitHandler<BetFormValues> = async (data) => {
    const parsed = betSchema.parse(data);
    const finalData: Omit<Bet, 'id'> = parsed as unknown as Omit<Bet, 'id'>;
    const houseFor = (value?: string | null) => bookmakers.find(h => h.id === value);
    const legacyName = (value?: string | null) => value?.startsWith(legacyHousePrefix) ? value.slice(legacyHousePrefix.length) : '';
    const houseChoices = finalData.type === 'single' ? [finalData.bookmaker] : (finalData.subBets ?? []).map(l => l.bookmaker);
    if (houseChoices.some(value => !houseFor(value) && (!betToEdit || !legacyName(value)))) {
      toast({ variant: 'destructive', title: 'Selecione uma casa cadastrada em cada perna.' });
      return;
    }
    if (finalData.type === 'single') {
      const house = houseFor(finalData.bookmaker);
      finalData.bookmaker = house?.name ?? legacyName(finalData.bookmaker);
      finalData.bookmakerId = house?.id ?? null;
    } else {
      finalData.subBets = finalData.subBets?.map(l => {
        const house = houseFor(l.bookmaker);
        return {
          ...l, bookmaker: house?.name ?? legacyName(l.bookmaker), bookmakerId: house?.id ?? null,
          ...(l.lay ? { stake: recordedLayAmounts(l.odds, l.lay)!.liabilityBrl, isFreebet: false } : {}),
        };
      });
    }

    if ((finalData.type === 'surebet' || finalData.type === 'pa_surebet') && finalData.subBets) {
        const { totalStake, guaranteedProfit, profitPercentage } = calculateSurebet(finalData.subBets);
        finalData.totalStake = totalStake;
        finalData.guaranteedProfit = guaranteedProfit;
        finalData.profitPercentage = profitPercentage;
    }
    finalData.earnedFreebetValue = finalData.earnedFreebetValue || null;
    finalData.isBoostedBet = finalData.type === 'single' ? Boolean(finalData.isBoostedBet) : null;

    // A description-only edit must not rewrite already settled historical profit or ledger data.
    const keepRecordedResult = Boolean(betToEdit && finalData.status !== 'pending' &&
      sameSettlementTerms(betToEdit, finalData) && !winners.length && !applyGainDiscount &&
      (finalData.status !== 'cashed_out' || (finalData.realizedProfit ?? null) === (betToEdit.realizedProfit ?? null)));
    if (keepRecordedResult && betToEdit) {
      finalData.realizedProfit = betToEdit.realizedProfit ?? null;
      finalData.outcomeScenario = betToEdit.outcomeScenario ?? null;
      finalData.bankrollTracked = betToEdit.bankrollTracked === true;
      finalData.houseReturns = betToEdit.houseReturns ?? null;
    } else {
      if (finalData.subBets?.some(needsLayConfirmation) && ['won', 'lost', 'cashed_out'].includes(finalData.status)) {
        toast({ variant: 'destructive', title: 'Confirme o tipo e o valor da perna Lay antes de finalizar.' });
        return;
      }
      const profit = settleBetProfit(finalData, finalData.status, winners, finalData.realizedProfit);
      if (profit === null && (finalData.status === 'won' || finalData.status === 'cashed_out')) {
        toast({ variant: 'destructive',
          title: finalData.status === 'cashed_out' ? 'Informe um resultado líquido válido para o Cash Out.'
            : finalData.type === 'single' ? 'Confira a odd e o valor apostado.' : 'Selecione a perna que pagou para calcular o lucro.' });
        return;
      }
      finalData.realizedProfit = profit === null ? null : (
        applyGainDiscount && finalData.type === 'single' && finalData.status === 'won'
          ? Math.round(profit * 0.955 * 100) / 100 : profit
      );
      finalData.outcomeScenario = finalData.status === 'won' && finalData.type === 'pa_surebet'
        ? (winners.length > 1 ? 'double_green' : 'standard') : null;
      finalData.bankrollTracked = false;
      finalData.houseReturns = null;
    }
    const kickoff = typeof data.tipKickoff === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(data.tipKickoff) ? data.tipKickoff.slice(0, 16) : null;
    finalData.tipKickoff = kickoff;
    const another = anotherRef.current && !betToEdit;
    anotherRef.current = false;
    const saved = await onSave(finalData, { another });
    if (saved === false) return;
    rememberAccounts(data);
    if (another) {
      // Próximo registro: mesmo tipo, casas e contas; o resto em branco.
      form.reset({
        type: data.type, sport: data.sport, event: '', tipKickoff: '', status: 'pending', date: new Date(),
        accountName: data.accountName ?? '', accountCpf: data.accountCpf ?? '', notes: '', earnedFreebetValue: 0,
        realizedProfit: null, outcomeScenario: 'standard', betType: '', bookmaker: data.bookmaker ?? '',
        stake: undefined, odds: undefined, isBoostedBet: false,
        subBets: data.type === 'single' ? undefined : (data.subBets ?? []).map((l, i) => ({
          ...emptyLeg(i), bookmaker: l.bookmaker, hasPa: l.hasPa ?? false, accountName: l.accountName, accountCpf: l.accountCpf,
        })),
      } as BetFormValues);
      setWinners([]); setApplyGainDiscount(false); setExtractPreview(null); setExtractError(null);
      window.setTimeout(() => form.setFocus('event'), 0);
    }
  };
  
  const emptyLeg = (index: number) => ({
    id: `${Date.now()}-${index}`, bookmaker: '', betType: '', isFreebet: false, hasPa: false,
    cashbackValue: 0, cashbackMode: 'percent' as const, accountName: '', accountCpf: '',
  });

  const handleTabChange = (value: string) => {
    setActiveTab(value);
    setWinners([]);
    if (value === 'single' || value === 'surebet' || value === 'pa_surebet') {
      if (value !== 'single' && fields.length === 0) replace([emptyLeg(0), emptyLeg(1)]);
      form.clearErrors();
      setValue('type', value);
    }
  };

  const handleSaveFreeSpins = async () => {
    if (spinsSavingRef.current || !user) return;
    const house = bookmakers.find(h => h.id === freeSpinsBookmaker) ?? (bookmakers.length === 1 ? bookmakers[0] : undefined);
    if (!house || !Number.isInteger(freeSpinsCount) || freeSpinsCount < 1 || !Number.isFinite(freeSpinsEarned) || freeSpinsEarned < 0) {
      toast({ variant: 'destructive', title: 'Confira os giros', description: 'Informe a casa, pelo menos um giro e um valor de R$ 0 ou mais.' });
      return;
    }
    spinsSavingRef.current = true;
    setIsSavingSpins(true);
    try {
      await addFreeSpin({ bookmaker: house.name, bookmakerId: house.id, bankrollTracked: false, spinsCount: freeSpinsCount, wonAmount: freeSpinsEarned, date: new Date() });
      await onSpinsSaved?.();
      toast({ title: 'Giros grátis salvos' });
      onCancel();
    } catch {
      toast({ variant: 'destructive', title: 'Não foi possível salvar os giros. Tente novamente.' });
    } finally {
      spinsSavingRef.current = false;
      setIsSavingSpins(false);
    }
  };


  const inline = presentation === 'page';
  const FormBody = inline ? 'div' : ScrollArea;

  return (
    <div className={inline ? "flex flex-col py-3 sm:py-4" : "flex h-full max-h-[96svh] flex-col"}>
      {!inline && <DialogHeader className="p-4 pb-3 sm:p-6 sm:pb-4">
        <DialogTitle className="text-lg sm:text-xl">{betToEdit ? "Editar aposta" : "Registrar aposta"}</DialogTitle>
        <DialogDescription className="text-xs sm:text-sm">
            {betToEdit ? "Ajuste os detalhes da sua aposta." : "Escolha o tipo e preencha os dados do registro."}
        </DialogDescription>
      </DialogHeader>}
      <Form {...(form as any)}>
        <form onPaste={(event) => {
          // Ctrl+V de um print em qualquer parte do formulário, fora dos campos de texto.
          const target = event.target as HTMLElement;
          if (event.defaultPrevented || activeTab === 'free_spins' || target.closest('input, textarea, [contenteditable="true"]')) return;
          if (consumeClipboardData(event.clipboardData)) { event.preventDefault(); setExtractError(null); }
        }} onSubmit={(event) => {
          if (activeTab === 'free_spins') { event.preventDefault(); void handleSaveFreeSpins(); return; }
          void handleSubmit(onSubmit)(event);
        }} className="flex min-h-0 flex-1 flex-col">
            <FormBody className="flex-1 min-h-0">
                <div className="space-y-3 px-4 py-2 sm:space-y-4 sm:px-6">
                    {activeTab !== 'free_spins' && (
                      <details open={!betToEdit || undefined} className="rounded-lg border bg-card p-3">
                        <summary className="cursor-pointer text-sm font-medium">Preencher a partir de um print</summary>
                        <div className="mt-3">
                    <div
                        className={cn(
                            "rounded-lg border border-primary/30 bg-primary/5 p-3 space-y-3 transition-colors",
                            isDraggingImage && "border-primary bg-primary/15"
                        )}
                        tabIndex={0}
                        onPaste={(e) => {
                            if (consumeClipboardData(e.clipboardData)) {
                                e.preventDefault();
                                setExtractError(null);
                            }
                        }}
                        onDragOver={(e) => { e.preventDefault(); setIsDraggingImage(true); }}
                        onDragLeave={() => setIsDraggingImage(false)}
                        onDrop={handleImageDrop}
                    >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <Sparkles className="h-4 w-4 text-primary shrink-0" />
                                <span className="text-sm font-semibold">Extração automática por IA</span>
                            </div>
                            <div className="flex items-center gap-2">
                                <Button type="button" variant="secondary" size="sm" onClick={handlePasteFromClipboard} disabled={isExtracting}>
                                    {isExtracting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ClipboardPaste className="h-4 w-4" />}
                                    {isExtracting ? 'Analisando...' : 'Colar print'}
                                </Button>
                                <Button type="button" variant="outline" size="sm" onClick={() => fileInputRef.current?.click()} disabled={isExtracting}>
                                    <ImagePlus className="h-4 w-4" />
                                    Enviar arquivo
                                </Button>
                            </div>
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    if (file) handleExtractFromImage(file);
                                    e.target.value = '';
                                }}
                            />
                        </div>
                        <p className="text-xs text-muted-foreground">
                            Tire o print, aperte <kbd className="rounded border px-1 text-[10px]">Ctrl</kbd>+<kbd className="rounded border px-1 text-[10px]">V</kbd> aqui (ou arraste a imagem) e os campos são preenchidos sozinhos. Não precisa salvar o arquivo.
                        </p>
                        {extractPreview && (
                            <div className="flex items-center gap-3">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={extractPreview} alt="Comprovante da aposta" className="h-16 w-16 rounded border object-cover" />
                                <Button type="button" variant="ghost" size="sm" onClick={() => { setExtractPreview(null); setExtractError(null); }}>
                                    <X className="h-4 w-4" /> Remover
                                </Button>
                            </div>
                        )}
                        {extractError && <p className="text-xs text-destructive">{extractError}</p>}
                    </div>

                        </div>
                      </details>
                    )}
                    <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full">
                        <TabsList aria-label="Tipo de registro" className="grid h-auto w-full grid-cols-2 gap-1 p-1 sm:grid-cols-4">
                            <TabsTrigger className="min-h-10 px-1" value="single">Simples</TabsTrigger>
                            <TabsTrigger className="min-h-10 px-1" value="surebet">Surebet</TabsTrigger>
                            <TabsTrigger className="min-h-10 px-1" value="pa_surebet">P.A. Surebet</TabsTrigger>
                            {!betToEdit && <TabsTrigger className="min-h-10 px-1" value="free_spins">Giros grátis</TabsTrigger>}
                        </TabsList>
                        
                        {activeTab !== 'free_spins' && (
                        <div className="grid grid-cols-1 gap-3 mt-3 sm:grid-cols-2 sm:gap-4 sm:mt-4">
                            <FormField control={control} name="sport" render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Esporte</FormLabel>
                                    <Select onValueChange={field.onChange} value={field.value}>
                                        <FormControl><SelectTrigger className="min-h-11"><SelectValue placeholder="Selecione o esporte" /></SelectTrigger></FormControl>
                                        <SelectContent>
                                            {sportOptions.map((sport) => <SelectItem key={sport} value={sport}>{sport}</SelectItem>)}
                                        </SelectContent>
                                    </Select>
                                    <FormMessage />
                                </FormItem>
                            )} />
                            <FormField control={control} name="event" render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Evento</FormLabel>
                                    <FormControl><Input className="h-11" autoComplete="on" autoCapitalize="words" {...field} placeholder="Ex: Time A vs Time B" /></FormControl>
                                    <FormMessage />
                                </FormItem>
                            )} />
                            <FormField control={control} name="tipKickoff" render={({ field }) => (
                                <FormItem className="sm:col-span-2">
                                    <FormLabel>Horário do jogo (Brasília, opcional)</FormLabel>
                                    <FormControl><Input className="h-11" type="datetime-local" {...field} value={field.value ?? ''} /></FormControl>
                                    <p className="text-xs text-muted-foreground">Com o horário, a conferência automática acha o jogo mais rápido. Sem ele, o app procura no dia da aposta e no seguinte.</p>
                                    <FormMessage />
                                </FormItem>
                            )} />
                        </div>
                        )}

                        <TabsContent value="single" className="space-y-4 mt-4">
                            <FormField control={control} name="betType" render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Mercado</FormLabel>
                                    <FormControl><Input className="h-11" autoComplete="on" autoCapitalize="sentences" {...field} placeholder="Ex: Vitória Time A" /></FormControl>
                                    <FormMessage />
                                </FormItem>
                            )} />
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
                                <FormField control={control} name="stake" render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>Valor Apostado (R$)</FormLabel>
                                        <FormControl><Input className="h-11" type="number" inputMode="decimal" step="0.01" {...field} value={field.value ?? ''} /></FormControl>
                                        <FormMessage />
                                    </FormItem>
                                )} />
                                <FormField control={control} name="odds" render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>Odds</FormLabel>
                                        <FormControl><Input className="h-11" type="number" inputMode="decimal" step="0.01" {...field} value={field.value ?? ''} /></FormControl>
                                        <FormMessage />
                                    </FormItem>
                                )} />
                            </div>
                             <FormField control={control} name="bookmaker" render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Casa de Apostas</FormLabel>
                                    <HousePicker houses={bookmakers} value={field.value} onChange={field.onChange} label="Casa de Apostas" />
                                    <FormMessage />
                                </FormItem>
                            )} />
                        <div className="grid grid-cols-1 gap-3 mt-3 sm:grid-cols-2 sm:gap-4 sm:mt-4">
                            {accountOptions.length > 0 && (
                              <div className="sm:col-span-2">
                                <FormLabel>Conta salva</FormLabel>
                                <Select
                                  onValueChange={(id) => {
                                    setSelectedAccountId(id);
                                    const found = accountOptions.find((a) => a.id === id);
                                    if (found) {
                                      setValue('accountName', found.name, { shouldValidate: true });
                                      setValue('accountCpf', found.cpf, { shouldValidate: true });
                                    }
                                  }}
                                  value={selectedAccountId}
                                >
                                  <FormControl><SelectTrigger className="min-h-11"><SelectValue placeholder="Selecione uma conta" /></SelectTrigger></FormControl>
                                  <SelectContent>
                                    {accountOptions.map((a) => <SelectItem key={a.id} value={a.id}>{a.name} ({a.cpf})</SelectItem>)}
                                  </SelectContent>
                                </Select>
                              </div>
                            )}
                            <FormField control={control} name="accountName" render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Conta</FormLabel>
                                    <FormControl><Input className="h-11" autoComplete="on" placeholder="Ex: Conta 1 / Betano João" {...field} value={field.value ?? ''} /></FormControl>
                                    <FormMessage />
                                </FormItem>
                            )} />
                            <FormField control={control} name="accountCpf" render={({ field }) => (
                                <FormItem>
                                    <FormLabel>CPF</FormLabel>
                                    <FormControl><Input className="h-11" autoComplete="on" inputMode="numeric" placeholder="Ex: 123.456.789-00" {...field} value={field.value ?? ''} /></FormControl>
                                    <FormMessage />
                                </FormItem>
                            )} />
                            <div className="sm:col-span-2">
                              <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={handleSaveAccount}>
                                Salvar Conta/CPF
                              </Button>
                            </div>
                        </div>
                            <details className="rounded-lg border bg-card p-3">
                              <summary className="cursor-pointer text-sm font-medium">Promoções e ajustes da aposta</summary>
                              <div className="mt-3 space-y-3">
                            <FormField
                              control={control}
                              name="isBoostedBet"
                              render={({ field }) => (
                                <FormItem className="flex flex-row items-center space-x-2 space-y-0 rounded-md border p-3">
                                  <FormControl>
                                    <Checkbox checked={Boolean(field.value)} onCheckedChange={field.onChange} />
                                  </FormControl>
                                  <FormLabel className="text-sm font-normal flex items-center gap-1">
                                    <Zap className="w-4 h-4 text-yellow-500" /> Aposta aumentada
                                  </FormLabel>
                                </FormItem>
                              )}
                            />
                            <FormField control={control} name="earnedFreebetValue" render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Ganha Freebet de (R$)? (Opcional)</FormLabel>
                                    <FormControl><Input className="h-11" type="number" inputMode="decimal" step="0.01" value={field.value || ''} onChange={(e) => field.onChange(e.target.value === '' ? null : Number(e.target.value))} placeholder="Valor da freebet que esta aposta qualifica" /></FormControl>
                                    <FormMessage />
                                </FormItem>
                            )} />
                            <div className="space-y-2">
                              <div className="flex items-center gap-2">
                                <Checkbox checked={applyGainDiscount} onCheckedChange={(checked) => setApplyGainDiscount(!!checked)} />
                                <span className="text-sm">Aplicar desconto de 4,5% nos ganhos</span>
                              </div>
                              {applyGainDiscount && (
                                <div className="text-xs text-muted-foreground">Ganho líquido estimado: R$ {discountedProfitPreview.toFixed(2)}</div>
                              )}
                            </div>
                              </div>
                            </details>
                        </TabsContent>

                        <TabsContent value="free_spins" className="space-y-4 mt-4">
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
                            <div className="space-y-2">
                              <label htmlFor="spins-bookmaker" className="text-sm font-medium">Casa de apostas</label>
                              <HousePicker houses={bookmakers} value={freeSpinsBookmaker || (bookmakers.length === 1 ? bookmakers[0].id : '')} onChange={setFreeSpinsBookmaker} label="Casa dos giros" />
                            </div>
                            <div className="space-y-2">
                              <label htmlFor="spins-count" className="text-sm font-medium">Quantidade de giros</label>
                              <Input id="spins-count" className="h-11" type="number" inputMode="numeric" min={1} step={1} value={freeSpinsCount || ''} onChange={(e) => setFreeSpinsCount(Number(e.target.value))} placeholder="10" />
                            </div>
                          </div>
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
                            <div className="space-y-2">
                              <label htmlFor="spins-earned" className="text-sm font-medium">Valor ganho (R$)</label>
                              <Input id="spins-earned" className="h-11" type="number" inputMode="decimal" min={0} step="0.01" value={freeSpinsEarned} onChange={(e) => setFreeSpinsEarned(Number(e.target.value))} placeholder="0.00" />
                            </div>
                          </div>

                        </TabsContent>
                        
                        <TabsContent value="surebet" className="space-y-4 mt-4">
                             <h3 className="text-md font-medium mb-2">Apostas da Surebet</h3>
                            <div className="space-y-4">
                                {fields.map((item, index) => (
                                    <div key={item.id} className="relative space-y-3 rounded-xl border bg-muted/50 p-3 sm:p-4">
                                        <p className="text-xs font-semibold uppercase tracking-widest text-primary">Perna {index + 1}</p>
                                        <FormField control={control} name={`subBets.${index}.bookmaker`} render={({ field }) => (
                                            <FormItem>
                                                <FormLabel>Casa de Apostas / Exchange</FormLabel>
                                                <HousePicker houses={bookmakers} value={field.value} onChange={id => { field.onChange(id); if (field.value !== id) setWinners(values => values.filter(i => i !== index)); }} label={`Casa da perna ${index + 1}`} />
                                                <FormMessage />
                                            </FormItem>
                                        )} />
                                        <FormField control={control} name={`subBets.${index}.betType`} render={({ field }) => (
                                            <FormItem>
                                                <FormLabel>Mercado</FormLabel>
                                                <FormControl><Input className="h-11" placeholder="Ex: 'Vitória Time A' ou 'Lay Empate (contra)'" {...field} /></FormControl>
                                                <FormMessage />
                                            </FormItem>
                                        )} />
                                        {renderLegPricing(index)}
                                        {accountOptions.length > 0 && (
                                          <div className="space-y-2">
                                            <FormLabel>Conta salva</FormLabel>
                                            <Select
                                              onValueChange={(id) => {
                                                const found = accountOptions.find((a) => a.id === id);
                                                if (found) {
                                                  setValue(`subBets.${index}.accountName`, found.name, { shouldValidate: true });
                                                  setValue(`subBets.${index}.accountCpf`, found.cpf, { shouldValidate: true });
                                                }
                                              }}
                                              value={
                                                accountOptions.find((a) => (
                                                  a.name === ((watchedSubBets ?? [])[index]?.accountName ?? '') &&
                                                  a.cpf === ((watchedSubBets ?? [])[index]?.accountCpf ?? '')
                                                ))?.id ?? ''
                                              }
                                            >
                                              <FormControl><SelectTrigger className="min-h-11"><SelectValue placeholder="Selecione uma conta" /></SelectTrigger></FormControl>
                                              <SelectContent>
                                                {accountOptions.map((a) => <SelectItem key={a.id} value={a.id}>{a.name} ({a.cpf})</SelectItem>)}
                                              </SelectContent>
                                            </Select>
                                          </div>
                                        )}
                                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
                                          <FormField control={control} name={`subBets.${index}.accountName`} render={({ field }) => (
                                            <FormItem>
                                              <FormLabel>Conta</FormLabel>
                                              <FormControl><Input className="h-11" autoComplete="on" placeholder="Ex: Conta 1 / Betano João" {...field} value={field.value ?? ''} /></FormControl>
                                              <FormMessage />
                                            </FormItem>
                                          )} />
                                          <FormField control={control} name={`subBets.${index}.accountCpf`} render={({ field }) => (
                                            <FormItem>
                                              <FormLabel>CPF</FormLabel>
                                              <FormControl><Input className="h-11" autoComplete="on" inputMode="numeric" placeholder="Ex: 123.456.789-00" {...field} value={field.value ?? ''} /></FormControl>
                                              <FormMessage />
                                            </FormItem>
                                          )} />
                                        </div>
                                        <details className="rounded-lg border bg-card p-3">
                                          <summary className="cursor-pointer text-sm font-medium">Cashback, freebet e P.A.</summary>
                                          <div className="mt-3">
                                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
                                          <FormField control={control} name={`subBets.${index}.cashbackValue`} render={({ field }) => (
                                            <FormItem>
                                              <FormLabel>Cashback</FormLabel>
                                              <FormControl><Input className="h-11" type="number" inputMode="decimal" step="0.01" placeholder="0" {...field} value={field.value ?? ''} /></FormControl>
                                              <FormMessage />
                                            </FormItem>
                                          )} />
                                          <FormField control={control} name={`subBets.${index}.cashbackMode`} render={({ field }) => (
                                            <FormItem>
                                              <FormLabel>Modo</FormLabel>
                                              <div className="flex gap-2">
                                                <Button type="button" variant={(field.value ?? 'percent') === 'fixed' ? 'default' : 'outline'} onClick={() => field.onChange('fixed')}>R$</Button>
                                                <Button type="button" variant={(field.value ?? 'percent') === 'percent' ? 'default' : 'outline'} onClick={() => field.onChange('percent')}>%</Button>
                                              </div>
                                              <FormMessage />
                                            </FormItem>
                                          )} />
                                          <div className="space-y-2">
                                            <FormLabel>Prévia</FormLabel>
                                            <div className="flex min-h-11 items-center rounded-md border px-3 py-2 text-sm">
                                              {(() => {
                                                const sb = (watchedSubBets ?? [])[index];
                                                const v = sb?.cashbackValue ?? 0;
                                                const m = sb?.cashbackMode ?? 'percent';
                                                const stake = sb?.lay ? recordedLayAmounts(sb.odds, sb.lay)?.liabilityBrl ?? 0 : Number(sb?.stake ?? 0);
                                                const cb = m === 'percent' ? stake * (v/100) : v;
                                                const net = Math.max(stake - cb, 0);
                                                return `Cashback: R$ ${cb.toFixed(2)} · Custo líquido: R$ ${net.toFixed(2)}`;
                                              })()}
                                            </div>
                                          </div>
                                        </div>
                                        <div className="flex flex-col gap-3 mt-3 sm:mt-4 sm:flex-row sm:flex-wrap sm:gap-4">
                                          <FormField
                                            control={control}
                                            name={`subBets.${index}.isFreebet`}
                                            render={({ field }) => (
                                                <FormItem className="flex flex-row items-center space-x-2 space-y-0">
                                                    <FormControl>
                                                        <Checkbox checked={!watchedSubBets?.[index]?.lay && field.value} disabled={!!watchedSubBets?.[index]?.lay} onCheckedChange={field.onChange} />
                                                    </FormControl>
                                                    <FormLabel className="text-sm font-normal flex items-center gap-1">
                                                        <Star className="w-4 h-4 text-yellow-500" /> É uma Aposta Grátis (Freebet)?
                                                    </FormLabel>
                                                </FormItem>
                                            )}
                                          />
                                          <FormField
                                            control={control}
                                            name={`subBets.${index}.hasPa`}
                                            render={({ field }) => (
                                                <FormItem className="flex flex-row items-center space-x-2 space-y-0">
                                                    <FormControl>
                                                        <Checkbox checked={field.value} onCheckedChange={field.onChange} />
                                                    </FormControl>
                                                    <FormLabel className="text-sm font-normal flex items-center gap-1">
                                                        <Target className="w-4 h-4 text-orange-500" /> Casa tem P.A.?
                                                    </FormLabel>
                                                </FormItem>
                                            )}
                                          />
                                        </div>
                                          </div>
                                        </details>
                                         {fields.length > 2 && (
                                            <Button type="button" variant="destructive" size="icon" className="absolute top-2 right-2" onClick={() => { remove(index); setWinners(values => values.filter(i => i !== index).map(i => i > index ? i - 1 : i)); }}>
                                                <Trash2 className="w-4 h-4"/>
                                            </Button>
                                         )}
                                    </div>
                                ))}
                            </div>
                            <Button type="button" variant="outline" size="sm" className="mt-4 w-full sm:w-auto" onClick={() => append(emptyLeg(fields.length))}>
                                <PlusCircle className="mr-2"/> Adicionar perna
                            </Button>
                             <FormField control={control} name="earnedFreebetValue" render={({ field }) => (
                                <FormItem className="pt-4">
                                    <FormLabel>Ganha Freebet de (R$)? (Opcional)</FormLabel>
                                    <FormControl><Input type="number" step="0.01" value={field.value || ''} onChange={(e) => field.onChange(e.target.value === '' ? null : Number(e.target.value))} placeholder="Valor da freebet que esta aposta qualifica" /></FormControl>
                                    <FormMessage />
                                </FormItem>
                            )} />
                        </TabsContent>

                        <TabsContent value="pa_surebet" className="space-y-4 mt-4">
                             <h3 className="text-md font-medium mb-2">Apostas da P.A. Surebet</h3>
                            <div className="space-y-4">
                                {fields.map((item, index) => (
                                    <div key={item.id} className="relative space-y-3 rounded-xl border bg-muted/50 p-3 sm:p-4">
                                        <p className="text-xs font-semibold uppercase tracking-widest text-primary">Perna {index + 1}</p>
                                        <FormField control={control} name={`subBets.${index}.bookmaker`} render={({ field }) => (
                                            <FormItem>
                                                <FormLabel>Casa de Apostas / Exchange</FormLabel>
                                                <HousePicker houses={bookmakers} value={field.value} onChange={id => { field.onChange(id); if (field.value !== id) setWinners(values => values.filter(i => i !== index)); }} label={`Casa da perna ${index + 1}`} />
                                                <FormMessage />
                                            </FormItem>
                                        )} />
                                        <FormField control={control} name={`subBets.${index}.betType`} render={({ field }) => (
                                            <FormItem>
                                                <FormLabel>Mercado</FormLabel>
                                                <FormControl><Input placeholder="Ex: 'Vitória Time A' ou 'Lay Empate (contra)'" {...field} /></FormControl>
                                                <FormMessage />
                                            </FormItem>
                                        )} />
                                        {renderLegPricing(index)}
                                        {accountOptions.length > 0 && (
                                          <div className="space-y-2">
                                            <FormLabel>Conta salva</FormLabel>
                                            <Select
                                              onValueChange={(id) => {
                                                const found = accountOptions.find((a) => a.id === id);
                                                if (found) {
                                                  setValue(`subBets.${index}.accountName`, found.name, { shouldValidate: true });
                                                  setValue(`subBets.${index}.accountCpf`, found.cpf, { shouldValidate: true });
                                                }
                                              }}
                                              value={
                                                accountOptions.find((a) => (
                                                  a.name === ((watchedSubBets ?? [])[index]?.accountName ?? '') &&
                                                  a.cpf === ((watchedSubBets ?? [])[index]?.accountCpf ?? '')
                                                ))?.id ?? ''
                                              }
                                            >
                                              <FormControl><SelectTrigger className="min-h-11"><SelectValue placeholder="Selecione uma conta" /></SelectTrigger></FormControl>
                                              <SelectContent>
                                                {accountOptions.map((a) => <SelectItem key={a.id} value={a.id}>{a.name} ({a.cpf})</SelectItem>)}
                                              </SelectContent>
                                            </Select>
                                          </div>
                                        )}
                                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
                                          <FormField control={control} name={`subBets.${index}.accountName`} render={({ field }) => (
                                            <FormItem>
                                              <FormLabel>Conta</FormLabel>
                                              <FormControl><Input className="h-11" autoComplete="on" placeholder="Ex: Conta 1 / Betano João" {...field} value={field.value ?? ''} /></FormControl>
                                              <FormMessage />
                                            </FormItem>
                                          )} />
                                          <FormField control={control} name={`subBets.${index}.accountCpf`} render={({ field }) => (
                                            <FormItem>
                                              <FormLabel>CPF</FormLabel>
                                              <FormControl><Input className="h-11" autoComplete="on" inputMode="numeric" placeholder="Ex: 123.456.789-00" {...field} value={field.value ?? ''} /></FormControl>
                                              <FormMessage />
                                            </FormItem>
                                          )} />
                                        </div>
                                        <details className="rounded-lg border bg-card p-3">
                                          <summary className="cursor-pointer text-sm font-medium">Cashback, freebet e P.A.</summary>
                                          <div className="mt-3">
                                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
                                          <FormField control={control} name={`subBets.${index}.cashbackValue`} render={({ field }) => (
                                            <FormItem>
                                              <FormLabel>Cashback</FormLabel>
                                              <FormControl><Input className="h-11" type="number" inputMode="decimal" step="0.01" placeholder="0" {...field} value={field.value ?? ''} /></FormControl>
                                              <FormMessage />
                                            </FormItem>
                                          )} />
                                          <FormField control={control} name={`subBets.${index}.cashbackMode`} render={({ field }) => (
                                            <FormItem>
                                              <FormLabel>Modo</FormLabel>
                                              <div className="flex gap-2">
                                                <Button type="button" variant={(field.value ?? 'percent') === 'fixed' ? 'default' : 'outline'} onClick={() => field.onChange('fixed')}>R$</Button>
                                                <Button type="button" variant={(field.value ?? 'percent') === 'percent' ? 'default' : 'outline'} onClick={() => field.onChange('percent')}>%</Button>
                                              </div>
                                              <FormMessage />
                                            </FormItem>
                                          )} />
                                          <div className="space-y-2">
                                            <FormLabel>Prévia</FormLabel>
                                            <div className="h-11 flex items-center px-3 rounded-md border text-sm">
                                              {(() => {
                                                const sb = (watchedSubBets ?? [])[index];
                                                const v = sb?.cashbackValue ?? 0;
                                                const m = sb?.cashbackMode ?? 'percent';
                                                const stake = sb?.lay ? recordedLayAmounts(sb.odds, sb.lay)?.liabilityBrl ?? 0 : Number(sb?.stake ?? 0);
                                                const cb = m === 'percent' ? stake * (v/100) : v;
                                                const net = Math.max(stake - cb, 0);
                                                return `Cashback: R$ ${cb.toFixed(2)} · Custo líquido: R$ ${net.toFixed(2)}`;
                                              })()}
                                            </div>
                                          </div>
                                        </div>
                                        <div className="flex flex-col gap-3 mt-3 sm:mt-4 sm:flex-row sm:flex-wrap sm:gap-4">
                                          <FormField
                                            control={control}
                                            name={`subBets.${index}.isFreebet`}
                                            render={({ field }) => (
                                                <FormItem className="flex flex-row items-center space-x-2 space-y-0">
                                                    <FormControl>
                                                        <Checkbox checked={!watchedSubBets?.[index]?.lay && field.value} disabled={!!watchedSubBets?.[index]?.lay} onCheckedChange={field.onChange} />
                                                    </FormControl>
                                                    <FormLabel className="text-sm font-normal flex items-center gap-1">
                                                        <Star className="w-4 h-4 text-yellow-500" /> É uma Aposta Grátis (Freebet)?
                                                    </FormLabel>
                                                </FormItem>
                                            )}
                                          />
                                          <FormField
                                            control={control}
                                            name={`subBets.${index}.hasPa`}
                                            render={({ field }) => (
                                                <FormItem className="flex flex-row items-center space-x-2 space-y-0">
                                                    <FormControl>
                                                        <Checkbox checked={field.value} onCheckedChange={field.onChange} />
                                                    </FormControl>
                                                    <FormLabel className="text-sm font-normal flex items-center gap-1">
                                                        <Target className="w-4 h-4 text-orange-500" /> Casa tem P.A.?
                                                    </FormLabel>
                                                </FormItem>
                                            )}
                                          />
                                        </div>
                                          </div>
                                        </details>
                                         {fields.length > 2 && (
                                            <Button type="button" variant="destructive" size="icon" className="absolute top-2 right-2" onClick={() => { remove(index); setWinners(values => values.filter(i => i !== index).map(i => i > index ? i - 1 : i)); }}>
                                                <Trash2 className="w-4 h-4"/>
                                            </Button>
                                         )}
                                    </div>
                                ))}
                            </div>
                            <Button type="button" variant="outline" size="sm" className="mt-4 w-full sm:w-auto" onClick={() => append(emptyLeg(fields.length))}>
                                <PlusCircle className="mr-2"/> Adicionar perna
                            </Button>
                             <FormField control={control} name="earnedFreebetValue" render={({ field }) => (
                                <FormItem className="pt-4">
                                    <FormLabel>Ganha Freebet de (R$)? (Opcional)</FormLabel>
                                    <FormControl><Input type="number" step="0.01" value={field.value || ''} onChange={(e) => field.onChange(e.target.value === '' ? null : Number(e.target.value))} placeholder="Valor da freebet que esta aposta qualifica" /></FormControl>
                                    <FormMessage />
                                </FormItem>
                            )} />
                        </TabsContent>
                    </Tabs>

                    {activeTab !== 'free_spins' && (
                      <details open={Boolean(betToEdit) || undefined} className="rounded-lg border bg-card p-3">
                        <summary className="cursor-pointer text-sm font-medium">
                          {betToEdit ? 'Status, data e notas' : 'Status, data e notas · Pendente, hoje'}
                        </summary>
                        <div className="mt-3 space-y-3">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
                            <FormField control={control} name="status" render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Status</FormLabel>
                                    <Select onValueChange={value => {
                                      if (field.value !== value) { setValue('realizedProfit', null); setWinners([]); }
                                      field.onChange(value);
                                    }} value={field.value}>
                                        <FormControl><SelectTrigger className="min-h-11"><SelectValue placeholder="Selecione o status" /></SelectTrigger></FormControl>
                                        <SelectContent>
                                            {Object.entries(statusOptions).map(([key, value]) => (
                                                <SelectItem key={key} value={key as Bet['status']}>{hasLay && key === "won" ? "Alguma perna pagou" : hasLay && key === "lost" ? "Nenhuma perna pagou" : value}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    <FormMessage />
                                </FormItem>
                            )} />
                             <FormField control={control} name="date" render={({ field }) => (
                                <FormItem className="flex flex-col pt-2">
                                    <FormLabel>Data da Aposta</FormLabel>
                                    <Popover>
                                    <PopoverTrigger asChild>
                                        <FormControl>
                                        <Button variant={"outline"} className={cn("w-full justify-start pl-3 text-left font-normal min-h-11", !field.value && "text-muted-foreground")}>
                                            <CalendarIcon className="mr-2 h-4 w-4" />
                                            {toValidDate(field.value) ? format(toValidDate(field.value)!, "PPP", { locale: ptBR }) : <span>Escolha uma data</span>}
                                        </Button>
                                        </FormControl>
                                    </PopoverTrigger>
                                <PopoverContent className="w-auto p-0" align="start">
                                    <Calendar mode="single" selected={toValidDate(field.value) ?? undefined} onSelect={field.onChange} initialFocus locale={ptBR}/>
                                </PopoverContent>
                                </Popover>
                                <FormMessage />
                            </FormItem>
                        )} />
                    </div>

                    {watchedStatus === 'cashed_out' && (
                      <FormField control={control} name="realizedProfit" render={({ field }) => (
                        <FormItem>
                          <FormLabel>Lucro ou prejuízo do Cash Out (R$)</FormLabel>
                          <FormControl><Input type="number" step="0.01" inputMode="decimal" value={field.value ?? ""} onChange={e => field.onChange(e.target.value === "" ? null : Number(e.target.value))} /></FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                    )}
                    {watchedStatus === 'won' && watchedType !== 'single' && !!watchedSubBets?.length && (
                      <SettlementWinner prefix="edit" legs={watchedSubBets.map(leg => ({
                        bookmaker: houseLabel(leg.bookmaker), betType: leg.betType,
                      }))} multiple={watchedType === 'pa_surebet' || hasLay} winners={winners}
                        onChange={setWinners} profit={winnerProfit} preserve={!!canKeepRecordedResult} />
                    )}

                     <FormField control={control} name="notes" render={({ field }) => (
                        <FormItem>
                            <FormLabel>Análise / Notas (Opcional)</FormLabel>
                            <FormControl><Textarea className="min-h-24" {...field} placeholder="Ex: Jogador chave lesionado, time vem de 5 vitórias..." /></FormControl>
                            <FormMessage />
                        </FormItem>
                    )} />
                        </div>
                      </details>
                    )}
                </div>
              </FormBody>
             <DialogFooter className="flex-col items-stretch gap-3 border-t p-4 pt-3 md:flex-row md:items-center md:justify-between sm:p-6 sm:pt-4">
                 {(activeTab === 'surebet' || activeTab === 'pa_surebet') && (
                    <div className="grid w-full grid-cols-2 gap-2 text-xs sm:flex sm:flex-wrap sm:items-center sm:gap-x-4 sm:gap-y-2 sm:text-sm">
                        <div>
                            <span className="text-muted-foreground">Total Apostado:</span>
                            <p className="font-bold">{incompleteLay ? '—' : surebetCalculations.totalStake.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</p>
                        </div>
                         <div>
                            <span className="text-muted-foreground">{shownResult === null ? 'Menor resultado estimado:' : 'Resultado líquido:'}</span>
                            <p className={cn("font-bold", shownProfit != null && shownProfit >= 0 ? "text-green-500" : "text-destructive")}>
                                {incompleteLay || shownProfit == null ? '—' : shownProfit.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                            </p>
                        </div>
                         <div>
                            <span className="text-muted-foreground">Retorno:</span>
                            <p className={cn("font-bold", shownRoi != null && shownRoi >= 0 ? "text-green-500" : "text-destructive")}>
                                {!incompleteLay && shownRoi != null && Number.isFinite(shownRoi) ? `${shownRoi.toFixed(2)}%` : '—'}
                            </p>
                        </div>
                        {hasLay && !legacyLay && shownResult == null && (
                          <p className="col-span-2 text-muted-foreground">Com Lay, as pernas podem ganhar ou perder juntas. A cobertura dos resultados não foi verificada, então o lucro mínimo não é estimado.</p>
                        )}
                        {!incompleteLay && (surebetCalculations.minCashback || 0) > 0 && (
                          <div className="pl-2 border-l border-muted">
                            <span className="text-muted-foreground">Cashback Extraível:</span>
                            <p className="font-bold text-purple-500">
                              {surebetCalculations.minCashback === surebetCalculations.maxCashback
                                ? surebetCalculations.minCashback.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
                                : `${surebetCalculations.minCashback.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} ~ ${surebetCalculations.maxCashback.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`
                              }
                            </p>
                          </div>
                        )}
                    </div>
                 )}
                <div className="grid w-full grid-cols-2 gap-2 sm:ml-auto sm:flex sm:w-auto">
                    <Button className="w-full sm:w-auto" type="button" variant="ghost" onClick={onCancel} disabled={isSubmitting || isSavingSpins}>Cancelar</Button>
                    {activeTab === 'free_spins' ? (
                      <Button className="w-full sm:w-auto" type="submit" disabled={isSavingSpins}>
                        {isSavingSpins ? "Salvando…" : "Salvar giros"}
                      </Button>
                    ) : (
                      <>
                        {!betToEdit && (
                          <Button className="order-first col-span-2 w-full sm:order-none sm:w-auto" type="submit" variant="outline" disabled={isSubmitting}
                            onClick={() => { anotherRef.current = true; }}>
                            Salvar e registrar outra
                          </Button>
                        )}
                        <Button className="w-full sm:w-auto" type="submit" disabled={isSubmitting} onClick={() => { anotherRef.current = false; }}>
                          {isSubmitting ? <Loader2 className="animate-spin" /> : (betToEdit ? "Salvar alterações" : "Salvar registro")}
                        </Button>
                      </>
                    )}
                </div>
            </DialogFooter>
        </form>
      </Form>
    </div>
  );
}
