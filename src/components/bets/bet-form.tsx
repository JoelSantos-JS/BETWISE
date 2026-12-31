"use client";

import { useForm, useFieldArray, type SubmitHandler } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2, ShieldCheck, Trash2, PlusCircle, Star, Target, Gift, Zap, ImagePlus, ClipboardPaste, Sparkles, X } from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import React, { useEffect, useRef, useState } from 'react';

import type { Bet, Bookmaker } from "@/lib/types";
import { CURRENCIES, currencySymbol, toBrl, type Currency } from "@/lib/fx";
import { getFxRates, useFxRates } from "@/hooks/use-fx";
import type { ExtractBetFromImageOutput } from "@/ai/flows/extract-bet-from-image";
import type { SlipReading } from "@/lib/bets/slip-text";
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
import { dropRepeatedLegs, ticketKeysOf } from "@/lib/bets/ticket";
import { findTicketDuplicate, type TicketDuplicate } from "@/lib/bets/ticket-duplicates";
import { BetEvaluation } from "./bet-evaluation";
 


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
  accountName: z.string().optional().nullable(),
  accountCpf: z.string().optional().nullable(),
  cashbackValue: z.coerce.number().min(0).optional(),
  cashbackMode: z.enum(['percent','fixed']).optional(),
  ticketId: z.string().optional().nullable(),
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
  betType: z.string().min(3, "O tipo de aposta é obrigatório."),
  stake: z.coerce.number().min(0.01, "O valor apostado deve ser maior que zero."),
  odds: z.coerce.number().min(1.01, "As odds devem ser maiores que 1.00."),
  bookmaker: z.string().min(1, "A casa de apostas é obrigatória."),
  isBoostedBet: z.boolean().optional().nullable(),
  currency: z.enum(['BRL', 'USD', 'EUR']).optional(),
  fxRate: z.coerce.number().optional().nullable(),
  ticketId: z.string().optional().nullable(),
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
  currency?: Currency;
  fxRate?: number | null;
  ticketId?: string | null;
  subBets?: z.infer<typeof subBetSchema>[];
  totalStake?: number;
  guaranteedProfit?: number | null;
  profitPercentage?: number | null;
};

const sportOptions = ["Futebol", "Basquete", "Tênis", "Vôlei", "Futebol Americano", "Hóquei", "Beisebol", "MMA", "E-Sports", "Outro"];
const statusOptions: Record<Bet['status'], string> = { pending: 'Pendente', won: 'Ganha', lost: 'Perdida', cashed_out: 'Cash Out', void: 'Anulada' };


/** O que os dois leitores (Gemini e o do aparelho) entregam ao formulário. */
/** O que já está marcado na perna, para aparecer mesmo com o bloco fechado (muda o valor da aposta). */
const marcadosDaPerna = (leg?: { cashbackValue?: number | null; isFreebet?: boolean; hasPa?: boolean; lay?: unknown }) =>
  [Number(leg?.cashbackValue) > 0 && 'Cashback', leg?.isFreebet && !leg.lay && 'Freebet', leg?.hasPa && 'P.A.'].filter(Boolean).join(' · ');

type ExtractedLeg = Pick<ExtractBetFromImageOutput['subBets'][number], 'bookmaker' | 'betType' | 'odds' | 'stake' | 'isFreebet' | 'hasPa' | 'cashbackValue' | 'cashbackMode' | 'ticketId'>;
type ExtractedBet = Pick<ExtractBetFromImageOutput, 'type' | 'sport' | 'event' | 'betType' | 'bookmaker' | 'stake' | 'odds' | 'status' | 'earnedFreebetValue' | 'isBoostedBet' | 'ticketId'>
  & { subBets: ExtractedLeg[]; local?: boolean };

/** Entrada da fila rápida para terminar aqui. `key` muda a cada pedido. */
export type BetPrefill = { key: string; bet: ExtractedBet; kickoff: string };

interface BetFormProps {
  prefill?: BetPrefill | null;
  /** Devolve false quando não salvou. `another`: continuar no formulário para o próximo registro. */
  onSave: (bet: Omit<Bet, 'id'>, options?: { another?: boolean }) => void | boolean | Promise<void | boolean>;
  betToEdit?: Bet | null;
  onCancel: () => void;
  onSpinsSaved?: () => Promise<void> | void;
  bookmakers: Bookmaker[];
  presentation?: 'dialog' | 'page';
}


export function BetForm({ onSave, betToEdit, onCancel, bookmakers, onSpinsSaved, prefill, presentation = 'dialog' }: BetFormProps) {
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
  const { addFreeSpin } = useBets();
  const { user } = useAuth();
  const { toast } = useToast();
  const [extractPreview, setExtractPreview] = useState<string | null>(null);
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [extractNote, setExtractNote] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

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
        stake: (betToEdit.currency && betToEdit.stakeOriginal) || betToEdit.stake || 0,
        currency: (betToEdit.currency && betToEdit.stakeOriginal ? betToEdit.currency : 'BRL') as Currency,
        fxRate: betToEdit.currency && betToEdit.stakeOriginal ? betToEdit.fxRate ?? null : null,
        odds: betToEdit.odds || 1.01,
        bookmaker: initialHouse(betToEdit.bookmakerId, betToEdit.bookmaker),
        isBoostedBet: Boolean(betToEdit.isBoostedBet),
        ticketId: betToEdit.ticketId ?? '',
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
          ticketId: sb.ticketId ?? '',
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
        ticketId: '',
        outcomeScenario: 'standard',
    },
  });

  const { control, handleSubmit, watch, formState: { isSubmitting, dirtyFields }, setValue, getValues } = form;
  const anotherRef = useRef(false);
  const { fields, append, remove, replace } = useFieldArray({ control, name: "subBets" as never});

  const watchedType = watch("type");
  const watchedStatus = watch("status");
  const watchedSubBets = watch("subBets");
  const watchedStake = watch("stake");
  const watchedOdds = watch("odds");
  const watchedCurrency = (watch("currency") ?? 'BRL') as Currency;
  const watchedFxRate = watch("fxRate");
  const foreign = watchedType === 'single' && watchedCurrency !== 'BRL';
  const { rates: fxRates, error: fxError, loading: fxLoading } = useFxRates(foreign);
  // Moeda trocada: puxa a cotação do momento. Na edição fica a cotação gravada.
  const fxTouched = useRef(Boolean(betToEdit?.fxRate));
  useEffect(() => {
    if (!foreign || !fxRates || fxTouched.current) return;
    setValue('fxRate', fxRates[watchedCurrency as 'USD' | 'EUR']);
  }, [foreign, fxRates, watchedCurrency, setValue]);
  const stakeRate = foreign ? Number(watchedFxRate) || 0 : 1;
  const discountedProfitPreview = React.useMemo(() => {
    const stake = Number(watchedStake ?? 0) * stakeRate;
    const odds = Number(watchedOdds ?? 0);
    const grossProfit = Math.max(stake * (odds - 1), 0);
    return Math.round(grossProfit * 0.955 * 100) / 100;
  }, [watchedStake, watchedOdds, stakeRate]);
  
  useEffect(() => {
    setActiveTab(watchedType);
  }, [watchedType]);

  
  const normalizeText = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();

  const SPORT_ALIASES: Record<string, string> = {
    FUTEBOL: "Futebol", SOCCER: "Futebol", FOOTBALL: "Futebol",
    BASQUETE: "Basquete", BASKETBALL: "Basquete",
    TENIS: "Tênis", TENNIS: "Tênis",
    VOLEI: "Vôlei", VOLLEYBALL: "Vôlei",
    "FUTEBOL AMERICANO": "Futebol Americano", "AMERICAN FOOTBALL": "Futebol Americano", NFL: "Futebol Americano",
    HOQUEI: "Hóquei", HOCKEY: "Hóquei", "ICE HOCKEY": "Hóquei", NHL: "Hóquei",
    BEISEBOL: "Beisebol", BASEBALL: "Beisebol", MLB: "Beisebol",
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

  const fileToDataUrl = (file: File) =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(new Error("Falha ao ler a imagem."));
      reader.readAsDataURL(file);
    });

  // Mesmo bilhete (casa + ID) já registrado: avisa aqui e o salvar recusa.
  const [ticketDuplicate, setTicketDuplicate] = useState<TicketDuplicate | null>(null);
  const houseNameOf = (value?: string | null) =>
    bookmakers.find(h => h.id === value)?.name ?? (value?.startsWith(legacyHousePrefix) ? value.slice(legacyHousePrefix.length) : '');
  const checkTicketDuplicate = async () => {
    const v = getValues();
    const keys = ticketKeysOf({
      type: v.type, bookmaker: houseNameOf(v.bookmaker), ticketId: v.ticketId,
      subBets: (v.subBets ?? []).map(l => ({ bookmaker: houseNameOf(l.bookmaker), ticketId: l.ticketId })),
    });
    if (!user || !keys.length) { setTicketDuplicate(null); return; }
    try { setTicketDuplicate(await findTicketDuplicate(user.uid, keys, betToEdit?.id)); } catch { /* sem rede: o salvar confere de novo */ }
  };

  const applyExtraction = (result: ExtractedBet) => {
    const legs = dropRepeatedLegs(result.subBets ?? []);
    // 3 pernas ou mais é sempre P.A. Surebet, independente do que o modelo classificou.
    const type = legs.length >= 3 ? 'pa_surebet' : (result.type || 'single');
    const sport = normalizeSport(result.sport);
    // No leitor do aparelho o número não confirmado fica em branco: assim não dá para salvar sem preencher.
    const unread = (fallback: number) => result.local ? ('' as unknown as number) : fallback;

    setValue('type', type);
    setValue('sport', sport || 'Futebol');
    setValue('event', clean(result.event));
    // New imports use the registration date, not a date read from the screenshot.
    if (!betToEdit) setValue('date', new Date());
    setValue('status', result.status || 'pending');
    setWinners([]);
    setValue("realizedProfit", null);
    setValue('earnedFreebetValue', result.earnedFreebetValue ?? 0);

    if (type === 'single') {
      // Print sem o nome da casa não apaga a casa que a pessoa já escolheu.
      setValue('bookmaker', matchBookmaker(clean(result.bookmaker), bookmakers) || (result.local ? getValues('bookmaker') : '') || '');
      setValue('betType', clean(result.betType));
      setValue('stake', result.stake ?? unread(0));
      setValue('odds', result.odds ?? unread(1.01));
      setValue('isBoostedBet', Boolean(result.isBoostedBet));
      setValue('ticketId', clean(result.ticketId));
    } else {
      const subBets = legs.map((sb) => {
        return {
          id: new Date().toISOString() + Math.random().toString(36).slice(2, 8),
          bookmaker: matchBookmaker(clean(sb.bookmaker), bookmakers),
          betType: clean(sb.betType),
          odds: sb.odds ?? unread(1.01),
          stake: sb.stake ?? unread(0),
          isFreebet: Boolean(sb.isFreebet),
          hasPa: Boolean(sb.hasPa),
          accountName: '',
          accountCpf: '',
          cashbackValue: sb.cashbackValue ?? undefined,
          cashbackMode: sb.cashbackMode ?? undefined,
          ticketId: clean(sb.ticketId),
        };
      });
      setValue('subBets', subBets);
    }
    void checkTicketDuplicate();
    setActiveTab(type);
    if (!result.local) toast({ title: "Dados extraídos!", description: "Revise os campos e salve a aposta." });
  };

  // Veio da fila rápida: preenche o formulário e leva a pessoa até ele.
  const applyRef = useRef(applyExtraction);
  applyRef.current = applyExtraction;
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!prefill) return;
    applyRef.current(prefill.bet);
    setValue('tipKickoff', prefill.kickoff);
    rootRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [prefill, setValue]);

  /** Leitura grátis, no aparelho da pessoa: a imagem não é enviada a lugar nenhum. */
  const extractOnDevice = async (file: File, why?: string) => {
    let reading: SlipReading;
    try {
      const { readSlipImage } = await import('@/lib/bets/slip-ocr');
      reading = await readSlipImage(file, bookmakers.map((bk) => bk.name));
    } catch (e) {
      console.error('Leitura do print no aparelho falhou', e);
      throw new Error([why, 'Não consegui abrir o leitor de print neste aparelho. Confira a internet e tente de novo.'].filter(Boolean).join(' '));
    }
    const { bets, type, otherBets } = reading;
    if (bets.every((b) => !b.event && !b.betType && b.stake === null && b.odds === null)) {
      throw new Error([why, 'Não achei uma aposta nesse print. Tente recortar só o bilhete ou um print maior.'].filter(Boolean).join(' '));
    }
    const first = bets[0];
    applyExtraction({
      local: true, type, sport: first.sport, event: first.event ?? bets.find((b) => b.event)?.event ?? null, betType: first.betType, bookmaker: first.bookmaker,
      stake: first.stake, odds: first.odds, status: type === 'single' ? first.status : 'pending', earnedFreebetValue: null, isBoostedBet: first.isBoostedBet, ticketId: first.ticketId,
      subBets: type === 'single' ? [] : bets.map((b) => ({
        bookmaker: b.bookmaker, betType: b.betType, odds: b.odds, stake: b.stake, isFreebet: b.isFreebet, hasPa: b.hasPa, cashbackValue: null, cashbackMode: null, ticketId: b.ticketId,
      })),
    });
    const missing = reading.missing.filter((m) => !(m === 'casa' && getValues('bookmaker')));
    setExtractNote([
      why,
      missing.length ? `Preenchi o que deu para confirmar. Falta você colocar: ${missing.join(', ')}.` : 'Preenchi tudo. Confira antes de salvar.',
      otherBets > 0 ? 'Tinha mais de uma aposta no print e usei só a primeira.' : null,
    ].filter(Boolean).join(' '));
  };

  const handleExtractFromImage = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setExtractError('Envie um arquivo de imagem (PNG/JPG).');
      return;
    }
    setExtractError(null);
    setExtractNote(null);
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

      // Sem chave própria a leitura é feita no aparelho da pessoa, de graça.
      if (!apiKey) return await extractOnDevice(file);

      let result: ExtractBetFromImageOutput;
      try {
        const response = await fetch('/api/genkit/extractBetFromImageFlow', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            image: dataUrl,
            bookmakers: bookmakers.map((bk) => bk.name),
            apiKey,
            model,
          }),
        });
        if (!response.ok) throw new Error(await response.text());
        result = await response.json();
      } catch (e) {
        console.error('Gemini não leu o print', e);
        const quota = /cota/i.test(e instanceof Error ? e.message : '');
        return await extractOnDevice(file, quota ? 'A cota do Gemini acabou, então li no seu aparelho.' : 'O Gemini não respondeu, então li no seu aparelho.');
      }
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
              <FormControl><Input className="h-10 sm:h-9" type="number" inputMode="decimal" step="any" {...field} value={field.value ?? ''} /></FormControl>
              <FormMessage />
            </FormItem>
          )} />
          {!lay ? (
            <FormField control={control} name={`subBets.${index}.stake`} render={({ field }) => (
              <FormItem>
                <FormLabel>{unconfirmedLay ? 'Valor registrado (R$)' : 'Valor apostado (R$)'}</FormLabel>
                <FormControl><Input className="h-10 sm:h-9" type="number" inputMode="decimal" step="0.01" {...field} value={field.value ?? ''} /></FormControl>
                <FormMessage />
              </FormItem>
            )} />
          ) : (
            <FormField control={control} name={`subBets.${index}.lay.currency`} render={({ field }) => (
              <FormItem>
                <FormLabel>Moeda</FormLabel>
                <Select value={field.value} onValueChange={(currency: 'BRL' | 'USD' | 'EUR') => {
                  setValue(`subBets.${index}.lay`, { ...lay, currency, rate: currency === 'BRL' ? 1 : 0 }, { shouldDirty: true });
                  if (currency !== 'BRL') void getFxRates().then(r => {
                    const now = getValues(`subBets.${index}.lay`);
                    if (r && now?.currency === currency && !now.rate) setValue(`subBets.${index}.lay.rate`, r[currency], { shouldDirty: true });
                  });
                }}>
                  <FormControl><SelectTrigger className="h-10 sm:h-9"><SelectValue /></SelectTrigger></FormControl>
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
                    <Input className="h-10 sm:h-9" type="number" inputMode="decimal" min="0.01" step="0.01"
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
                <FormControl><Input className="h-10 sm:h-9" type="number" min="0.000001" step="any" inputMode="decimal" {...field} value={field.value || ''} /></FormControl>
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
      const { currency, fxRate } = parsed as { currency?: Currency; fxRate?: number | null };
      delete (finalData as { fxRate?: unknown }).fxRate;
      if (currency && currency !== 'BRL') {
        if (!fxRate || !Number.isFinite(fxRate) || fxRate <= 0) {
          toast({ variant: 'destructive', title: 'Informe a cotação para converter em reais.' });
          return;
        }
        const amount = Number(finalData.stake);
        finalData.currency = currency;
        finalData.stakeOriginal = amount;
        finalData.fxRate = fxRate;
        finalData.stake = toBrl(amount, fxRate);
      } else {
        finalData.currency = null;
        finalData.stakeOriginal = null;
        finalData.fxRate = null;
      }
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
    // Aposta nova de hoje: guarda a hora em que foi salva (o calendário dá meia-noite, e a tela pode ter ficado aberta desde ontem).
    // A conferência usa essa hora para não pegar um jogo que acabou antes.
    const savedAt = new Date();
    if (!betToEdit && (!dirtyFields.date || finalData.date.toDateString() === savedAt.toDateString())) finalData.date = savedAt;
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
    const trimmedId = (value?: string | null) => (value ?? '').trim() || null;
    finalData.ticketId = finalData.type === 'single' ? trimmedId(finalData.ticketId) : null;
    if (finalData.subBets) finalData.subBets = finalData.subBets.map(l => ({ ...l, ticketId: trimmedId(l.ticketId) }));
    const ticketKeys = ticketKeysOf(finalData);
    finalData.ticketKeys = ticketKeys.length ? ticketKeys : null;
    const kickoff = typeof data.tipKickoff === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(data.tipKickoff) ? data.tipKickoff.slice(0, 16) : null;
    finalData.tipKickoff = kickoff;
    const another = anotherRef.current && !betToEdit;
    anotherRef.current = false;
    const saved = await onSave(finalData, { another });
    if (saved === false) return;
    setTicketDuplicate(null);
    if (another) {
      // Próximo registro: mesmo tipo e casas; o resto em branco.
      form.reset({
        type: data.type, sport: data.sport, event: '', tipKickoff: '', status: 'pending', date: new Date(),
        accountName: '', accountCpf: '', notes: '', earnedFreebetValue: 0,
        realizedProfit: null, outcomeScenario: 'standard', betType: '', bookmaker: data.bookmaker ?? '',
        stake: undefined, odds: undefined, isBoostedBet: false, ticketId: '',
        currency: data.currency ?? 'BRL', fxRate: data.currency && data.currency !== 'BRL' ? data.fxRate ?? null : null,
        subBets: data.type === 'single' ? undefined : (data.subBets ?? []).map((l, i) => ({
          ...emptyLeg(i), bookmaker: l.bookmaker, hasPa: l.hasPa ?? false,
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
    <div
      ref={rootRef}
      className={cn(
        "flex min-w-0 flex-col [overflow-wrap:anywhere]",
        inline ? "scroll-mt-6" : "h-full max-h-[96svh] min-h-0"
      )}
    >
      {!inline && (
        <DialogHeader className="shrink-0 px-4 pb-3 pr-12 pt-5 text-left sm:px-6 sm:pr-12 sm:pt-6">
          <DialogTitle className="text-lg font-semibold tracking-tight sm:text-xl">
            {betToEdit ? "Editar aposta" : "Registrar aposta"}
          </DialogTitle>
          <DialogDescription className="text-sm leading-5">
            {betToEdit ? "Ajuste os detalhes da sua aposta." : "Escolha o tipo e preencha os dados do registro."}
          </DialogDescription>
        </DialogHeader>
      )}

      <Form {...(form as any)}>
        <form
          onPaste={(event) => {
            // Ctrl+V de um print em qualquer parte do formulário, fora dos campos de texto.
            const target = event.target as HTMLElement;
            if (event.defaultPrevented || activeTab === 'free_spins' || target.closest('input, textarea, [contenteditable="true"]')) return;
            if (consumeClipboardData(event.clipboardData)) { event.preventDefault(); setExtractError(null); }
          }}
          onSubmit={(event) => {
            if (activeTab === 'free_spins') { event.preventDefault(); void handleSaveFreeSpins(); return; }
            void handleSubmit(onSubmit)(event);
          }}
          className="flex min-h-0 min-w-0 flex-1 flex-col"
        >
          <FormBody
            className={cn(
              "min-h-0 min-w-0 flex-1",
              !inline && "[&_[data-radix-scroll-area-viewport]>div]:!block"
            )}
          >
            <div
              className={cn(
                "min-w-0 px-4 pb-3 pt-2 sm:px-5 sm:pb-3 sm:pt-3 [&_label]:text-[13px]",
                "[&_fieldset]:min-w-0 [&_input]:min-w-0 [&_input]:tabular-nums",
                "[&_input]:text-base sm:[&_input]:text-sm",
                "[&_textarea]:text-base sm:[&_textarea]:text-sm",
                "[&_button[role=combobox]]:min-w-0 [&_button[role=combobox]]:max-w-full",
                "[&_button[role=combobox]>span]:truncate",
                "[&_summary]:cursor-pointer [&_summary]:rounded-sm",
                "[&_summary]:py-2.5 sm:[&_summary]:py-1.5 [&_summary]:text-[13px] [&_summary]:font-medium",
                "[&_summary]:text-muted-foreground [&_summary:hover]:text-foreground",
                "[&_summary]:marker:text-muted-foreground",
                "[&_p.text-destructive]:text-perda [&_label.text-destructive]:text-perda",
                inline && "[&_input]:scroll-mb-52 [&_textarea]:scroll-mb-52 [&_button]:scroll-mb-52"
              )}
            >
              {activeTab !== 'free_spins' && (
                <details
                  open={(!betToEdit && !inline) || undefined}
                  className="mb-2 min-w-0"
                >
                  <summary>
                    {inline ? 'Preencher este formulário com um print' : 'Preencher a partir de um print'}
                  </summary>

                  <div
                    className={cn(
                      "mb-4 min-w-0 space-y-3 rounded-lg bg-muted px-3 py-4 transition-colors sm:px-4",
                      isDraggingImage && "bg-accent ring-2 ring-ring"
                    )}
                    tabIndex={0}
                    aria-label="Preencher com o print"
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
                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-medium">
                        Preencher com o print
                      </span>

                      <div className="flex min-w-0 flex-wrap items-center gap-1">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          className="min-h-10 gap-2"
                          onClick={handlePasteFromClipboard}
                          disabled={isExtracting}
                        >
                          {isExtracting
                            ? <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                            : <ClipboardPaste aria-hidden="true" className="size-4" />}
                          {isExtracting ? 'Lendo...' : 'Colar print'}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="min-h-10 gap-2"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={isExtracting}
                        >
                          <ImagePlus aria-hidden="true" className="size-4" />
                          Enviar arquivo
                        </Button>
                      </div>

                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        aria-label="Enviar arquivo"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleExtractFromImage(file);
                          e.target.value = '';
                        }}
                      />
                    </div>

                    <p className="max-w-2xl text-xs leading-5 text-muted-foreground">
                      Tire o print, aperte <kbd className="rounded bg-background px-1.5 py-0.5 font-code text-xs">Ctrl</kbd>+<kbd className="rounded bg-background px-1.5 py-0.5 font-code text-xs">V</kbd> aqui (ou arraste a imagem) e os campos são preenchidos sozinhos. Funciona sem chave: a leitura é feita no seu aparelho.
                    </p>

                    {extractPreview && (
                      <div className="flex flex-wrap items-center gap-3">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={extractPreview}
                          alt="Comprovante da aposta"
                          className="h-20 w-20 rounded-md bg-background object-contain"
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="min-h-10 gap-2 text-muted-foreground hover:text-perda"
                          onClick={() => { setExtractPreview(null); setExtractError(null); setExtractNote(null); }}
                        >
                          <X aria-hidden="true" className="size-4" />
                          Remover
                        </Button>
                      </div>
                    )}
                  </div>
                </details>
              )}

              {activeTab !== 'free_spins' && (
                <>
                  {isExtracting && (
                    <p role="status" className="mb-4 flex items-start gap-2 text-sm leading-5 text-muted-foreground">
                      <Loader2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 animate-spin" />
                      Lendo o print. Na primeira vez demora um pouco mais, porque baixa o leitor (uns 3 MB).
                    </p>
                  )}

                  {extractError && (
                    <p role="alert" className="mb-4 rounded-lg bg-perda/5 p-3 text-sm leading-5 text-perda">
                      {extractError}
                    </p>
                  )}

                  {extractNote && (
                    <p role="status" className="mb-4 text-sm leading-6 text-foreground">
                      {extractNote}
                    </p>
                  )}

                  {ticketDuplicate && (
                    <p role="alert" className="mb-4 rounded-lg bg-perda/5 p-3 text-sm leading-5 text-perda">
                      Essa aposta já está registrada (mesmo ID de bilhete){ticketDuplicate.event ? `: ${ticketDuplicate.event}` : ''}{ticketDuplicate.date ? `, em ${format(ticketDuplicate.date, 'dd/MM/yyyy')}` : ''}. Não vou salvar de novo.
                    </p>
                  )}
                </>
              )}

              <Tabs value={activeTab} onValueChange={handleTabChange} className="min-w-0">
                <TabsList
                  aria-label="Tipo de registro"
                  className={cn(
                    "grid h-auto w-full gap-1 rounded-lg bg-background p-1",
                    betToEdit ? "grid-cols-3" : "grid-cols-2 sm:grid-cols-4",
                    "[&>button]:min-h-10 sm:[&>button]:min-h-8 [&>button]:min-w-0 [&>button]:whitespace-normal",
                    "[&>button]:rounded-md [&>button]:px-1.5 [&>button]:text-sm",
                    "[&>button]:leading-5 [&>button]:shadow-none",
                    "[&>button[data-state=active]]:bg-accent",
                    "[&>button[data-state=active]]:text-primary",
                    "[&>button[data-state=active]]:shadow-none"
                  )}
                >
                  <TabsTrigger value="single">Simples</TabsTrigger>
                  <TabsTrigger value="surebet">Surebet</TabsTrigger>
                  <TabsTrigger value="pa_surebet">P.A. Surebet</TabsTrigger>
                  {!betToEdit && <TabsTrigger value="free_spins">Giros grátis</TabsTrigger>}
                </TabsList>

                {activeTab !== 'free_spins' && (
                  <fieldset className="mt-3 min-w-0">
                    <legend className="sr-only">
                      Jogo
                    </legend>

                    <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1.6fr)]">
                      <FormField control={control} name="sport" render={({ field }) => (
                        <FormItem className="min-w-0">
                          <FormLabel>Esporte</FormLabel>
                          <Select onValueChange={field.onChange} value={field.value}>
                            <FormControl>
                              <SelectTrigger className="h-10 sm:h-9 bg-background">
                                <SelectValue placeholder="Selecione o esporte" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              {sportOptions.map((sport) => (
                                <SelectItem className="min-h-10" key={sport} value={sport}>
                                  {sport}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )} />

                      <FormField control={control} name="event" render={({ field }) => (
                        <FormItem className="min-w-0">
                          <FormLabel>Evento</FormLabel>
                          <FormControl>
                            <Input
                              className="h-10 sm:h-9 bg-background"
                              autoComplete="on"
                              autoCapitalize="words"
                              {...field}
                              placeholder="Ex: Time A vs Time B"
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                    </div>

                    <details
                      open={Boolean(watch('tipKickoff')) || undefined}
                      className="mt-0.5 min-w-0"
                    >
                      <summary>
                        Horário do jogo (Brasília, opcional)
                      </summary>

                      <FormField control={control} name="tipKickoff" render={({ field }) => (
                        <FormItem className="min-w-0 pb-2">
                          <FormLabel className="sr-only">Horário do jogo (Brasília, opcional)</FormLabel>
                          <FormControl>
                            <Input
                              className="h-10 sm:h-9 w-full min-w-0 bg-background sm:max-w-xs"
                              type="datetime-local"
                              {...field}
                              value={field.value ?? ''}
                            />
                          </FormControl>
                          <p className="max-w-2xl text-xs leading-5 text-muted-foreground">
                            Com o horário, a conferência automática acha o jogo mais rápido. Sem ele, o app procura no dia da aposta e no seguinte, sem contar jogo que já acabou.
                          </p>
                          <FormMessage />
                        </FormItem>
                      )} />
                    </details>
                  </fieldset>
                )}

                <TabsContent value="single" className="mt-0 min-w-0">
                  <div className={cn("min-w-0", inline && "lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.45fr)] lg:gap-x-3")}>
                  <section className="min-w-0 pt-2">
                    <h3 className="sr-only">
                      Aposta
                    </h3>

                    <FormField control={control} name="betType" render={({ field }) => (
                      <FormItem className="min-w-0">
                        <div className="flex items-center sm:min-h-6"><FormLabel>Mercado</FormLabel></div>
                        <FormControl>
                          <Input
                            className="h-10 sm:h-9 bg-background"
                            autoComplete="on"
                            autoCapitalize="sentences"
                            {...field}
                            placeholder="Ex: Vitória Time A"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />

                    <details
                      open={Boolean(watch('ticketId')) || undefined}
                      className="mt-0.5 min-w-0"
                    >
                      <summary>
                        ID do bilhete <span className="font-normal">(opcional)</span>
                      </summary>
                      <FormField control={control} name="ticketId" render={({ field }) => (
                        <FormItem className="min-w-0">
                          <FormLabel className="sr-only">
                            ID do bilhete (opcional)
                          </FormLabel>
                          <FormControl>
                            <Input
                              className="h-10 sm:h-9 bg-background"
                              autoComplete="off"
                              {...field}
                              value={field.value ?? ''}
                              onBlur={() => { field.onBlur(); void checkTicketDuplicate(); }}
                              placeholder="Como aparece no comprovante"
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                    </details>
                  </section>

                  <section className="min-w-0 pt-2">
                    <h3 className="sr-only">
                      Dinheiro
                    </h3>

                    <div className="grid min-w-0 grid-cols-1 items-start gap-3 sm:grid-cols-2">
                      <FormField control={control} name="stake" render={({ field }) => (
                        <FormItem className="min-w-0">
                          <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 sm:min-h-6">
                            <FormLabel>
                              Valor apostado ({currencySymbol(watchedCurrency)})
                            </FormLabel>
                            <div
                              role="radiogroup"
                              aria-label="Moeda"
                              className="inline-flex shrink-0 items-center gap-0.5"
                            >
                              {CURRENCIES.map(c => (
                                <button
                                  key={c.code}
                                  type="button"
                                  role="radio"
                                  aria-checked={watchedCurrency === c.code}
                                  title={c.label}
                                  onClick={() => { fxTouched.current = false; setValue('currency', c.code, { shouldDirty: true }); setValue('fxRate', c.code === 'BRL' ? null : fxRates?.[c.code] ?? null); }}
                                  className={cn(
                                    'min-h-9 min-w-9 rounded-md px-2 text-[13px] font-medium transition-colors sm:min-h-6 sm:min-w-8',
                                    watchedCurrency === c.code
                                      ? 'bg-accent text-primary'
                                      : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                                  )}
                                >
                                  {c.symbol}
                                </button>
                              ))}
                            </div>
                          </div>

                          <FormControl>
                            <Input
                              className="numero h-10 bg-background font-medium sm:h-9"
                              type="number"
                              inputMode="decimal"
                              step="0.01"
                              {...field}
                              value={field.value ?? ''}
                            />
                          </FormControl>

                          {foreign && (
                            <div className="min-w-0 space-y-2 pt-2 text-sm">
                              <div className="flex min-w-0 flex-wrap items-center gap-2">
                                <label className="flex min-w-0 flex-wrap items-center gap-2">
                                  <span className="text-muted-foreground">
                                    1 {currencySymbol(watchedCurrency)} =
                                  </span>
                                  <span>R$</span>
                                  <Input
                                    aria-label="Cotação em reais"
                                    className="numero h-10 sm:h-9 w-28 bg-background"
                                    type="number"
                                    inputMode="decimal"
                                    step="0.0001"
                                    value={watchedFxRate ?? ''}
                                    onChange={e => { fxTouched.current = true; setValue('fxRate', e.target.value === '' ? null : Number(e.target.value), { shouldDirty: true }); }}
                                  />
                                </label>

                                {fxTouched.current && fxRates && (
                                  <button
                                    type="button"
                                    className="link-acao text-xs"
                                    onClick={() => { fxTouched.current = false; setValue('fxRate', fxRates[watchedCurrency as 'USD' | 'EUR'], { shouldDirty: true }); }}
                                  >
                                    usar cotação de agora
                                  </button>
                                )}
                              </div>

                              <p role="status" className="text-xs leading-5 text-muted-foreground">
                                {stakeRate > 0 && Number(field.value) > 0 && (
                                  <span className="numero font-medium text-foreground">
                                    {toBrl(Number(field.value), stakeRate).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} em reais.{' '}
                                  </span>
                                )}
                                {fxLoading ? 'Buscando a cotação…'
                                  : fxError && !fxRates ? 'Não consegui buscar a cotação agora. Digite a da sua casa.'
                                  : fxRates && !fxTouched.current ? `Cotação de ${fxRates.source}.`
                                  : 'Os totais e o lucro ficam em reais.'}
                              </p>
                            </div>
                          )}
                          <FormMessage />
                        </FormItem>
                      )} />

                      <FormField control={control} name="odds" render={({ field }) => (
                        <FormItem className="min-w-0">
                          <div className="flex items-center sm:min-h-6">
                            <FormLabel>Odds</FormLabel>
                          </div>
                          <FormControl>
                            <Input
                              className="numero h-10 bg-background font-medium sm:h-9"
                              type="number"
                              inputMode="decimal"
                              step="0.01"
                              {...field}
                              value={field.value ?? ''}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                    </div>

                    <div className="mt-3 min-w-0">
                      <BetEvaluation uid={user?.uid} fields={{ sport: watch('sport'), event: watch('event'), betType: watch('betType'), odds: watchedOdds, tipKickoff: watch('tipKickoff'), date: watch('date') }} />
                    </div>
                  </section>

                  </div>

                  <section className="min-w-0 pt-2">
                    <FormField control={control} name="bookmaker" render={({ field }) => (
                      <FormItem className="min-w-0 pb-3">
                        <FormLabel className="block">
                          Casa de Apostas
                        </FormLabel>
                        <HousePicker houses={bookmakers} value={field.value} onChange={field.onChange} label="Casa de Apostas" />
                        <FormMessage />
                      </FormItem>
                    )} />
                  </section>

                  <details
                    open={Boolean(form.formState.errors.earnedFreebetValue || betToEdit?.earnedFreebetValue) || undefined}
                    className="min-w-0 border-t"
                  >
                    <summary>
                      Promoções e ajustes da aposta
                      {watch('isBoostedBet') && <span className="ml-1 text-aviso">· Aumentada</span>}
                      {Number(watch('earnedFreebetValue')) > 0 && <span className="ml-1 text-aviso">· Ganha freebet</span>}
                    </summary>

                    <div className="min-w-0 space-y-3 pb-3">
                      <FormField
                        control={control}
                        name="isBoostedBet"
                        render={({ field }) => (
                          <FormItem className="flex min-h-10 sm:h-9 sm:min-h-9 min-w-0 items-center gap-3 space-y-0">
                            <FormControl>
                              <Checkbox
                                className="size-5 shrink-0"
                                checked={Boolean(field.value)}
                                onCheckedChange={field.onChange}
                              />
                            </FormControl>
                            <FormLabel className="flex min-h-10 cursor-pointer items-center text-sm font-normal">
                              Aposta aumentada
                            </FormLabel>
                          </FormItem>
                        )}
                      />

                      <FormField control={control} name="earnedFreebetValue" render={({ field }) => (
                        <FormItem className="min-w-0">
                          <FormLabel>Ganha Freebet de (R$)? (Opcional)</FormLabel>
                          <FormControl>
                            <Input
                              className="numero h-10 sm:h-9 bg-background"
                              type="number"
                              inputMode="decimal"
                              step="0.01"
                              value={field.value || ''}
                              onChange={(e) => field.onChange(e.target.value === '' ? null : Number(e.target.value))}
                              placeholder="Valor da freebet que esta aposta qualifica"
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />

                      <div className="min-w-0 space-y-1">
                        <label className="flex min-h-10 sm:h-9 sm:min-h-9 cursor-pointer items-center gap-3">
                          <Checkbox
                            className="size-5 shrink-0"
                            checked={applyGainDiscount}
                            onCheckedChange={(checked) => setApplyGainDiscount(!!checked)}
                          />
                          <span className="text-sm">Aplicar desconto de 4,5% nos ganhos</span>
                        </label>
                        {applyGainDiscount && (
                          <div className="numero pl-8 text-sm text-muted-foreground">
                            Ganho líquido estimado: R$ {discountedProfitPreview.toFixed(2)}
                          </div>
                        )}
                      </div>
                    </div>
                  </details>
                </TabsContent>

                <TabsContent value="free_spins" className="mt-4 min-w-0 space-y-3">
                  <fieldset className="min-w-0">
                    <legend className="mb-2 text-sm font-semibold">
                      Casa de apostas
                    </legend>
                    <div className="min-w-0 space-y-2">
                      <label htmlFor="spins-bookmaker" className="sr-only">
                        Casa de apostas
                      </label>
                      <HousePicker houses={bookmakers} value={freeSpinsBookmaker || (bookmakers.length === 1 ? bookmakers[0].id : '')} onChange={setFreeSpinsBookmaker} label="Casa dos giros" />
                    </div>
                  </fieldset>

                  <section className="min-w-0 pt-1">
                    <h3 className="mb-2 text-sm font-semibold">
                      Giros grátis
                    </h3>

                    <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="min-w-0 space-y-2">
                        <label htmlFor="spins-count" className="text-sm font-medium">
                          Quantidade de giros
                        </label>
                        <Input
                          id="spins-count"
                          className="numero h-10 sm:h-9 bg-background"
                          type="number"
                          inputMode="numeric"
                          min={1}
                          step={1}
                          value={freeSpinsCount || ''}
                          onChange={(e) => setFreeSpinsCount(Number(e.target.value))}
                          placeholder="10"
                        />
                      </div>

                      <div className="min-w-0 space-y-2">
                        <label htmlFor="spins-earned" className="text-sm font-medium">
                          Valor ganho (R$)
                        </label>
                        <Input
                          id="spins-earned"
                          className="numero h-10 sm:h-9 bg-background"
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="0.01"
                          value={freeSpinsEarned}
                          onChange={(e) => setFreeSpinsEarned(Number(e.target.value))}
                          placeholder="0.00"
                        />
                      </div>
                    </div>
                  </section>
                </TabsContent>

                {(['surebet', 'pa_surebet'] as const).map(tipo => (
                  <TabsContent
                    key={tipo}
                    value={tipo}
                    className="mt-1 min-w-0 border-t pt-3"
                  >
                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold">
                        {tipo === 'surebet' ? 'Apostas da Surebet' : 'Apostas da P.A. Surebet'}
                      </h3>
                      <span className="numero text-sm text-muted-foreground">
                        {fields.length} {fields.length === 1 ? 'perna' : 'pernas'}
                      </span>
                    </div>

                    <div className="min-w-0 divide-y divide-border">
                      {fields.map((item, index) => (
                        <section
                          key={item.id}
                          aria-label={`Perna ${index + 1}`}
                          className="min-w-0 space-y-3 py-3"
                        >
                          <div className="flex min-w-0 items-center justify-between gap-3">
                            <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
                              <h4 className="numero text-sm font-semibold">
                                Perna {index + 1}
                              </h4>
                              {watchedSubBets?.[index]?.bookmaker && (
                                <span className="min-w-0 break-words text-sm text-muted-foreground">
                                  {houseLabel(watchedSubBets[index].bookmaker)}
                                </span>
                              )}
                            </div>

                            {fields.length > 2 && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={`Remover perna ${index + 1}`}
                                className="size-10 shrink-0 text-muted-foreground hover:bg-perda/10 hover:text-perda"
                                onClick={() => { remove(index); setWinners(values => values.filter(i => i !== index).map(i => i > index ? i - 1 : i)); }}
                              >
                                <Trash2 aria-hidden="true" className="size-4" />
                              </Button>
                            )}
                          </div>

                          <FormField control={control} name={`subBets.${index}.bookmaker`} render={({ field }) => (
                            <FormItem className="min-w-0">
                              <FormLabel>Casa de Apostas / Exchange</FormLabel>
                              <HousePicker houses={bookmakers} value={field.value} onChange={id => { field.onChange(id); if (field.value !== id) setWinners(values => values.filter(i => i !== index)); }} label={`Casa da perna ${index + 1}`} />
                              <FormMessage />
                            </FormItem>
                          )} />

                          <FormField control={control} name={`subBets.${index}.betType`} render={({ field }) => (
                            <FormItem className="min-w-0">
                              <FormLabel>Mercado</FormLabel>
                              <FormControl>
                                <Input
                                  className="h-10 sm:h-9 bg-background"
                                  placeholder="Ex: 'Vitória Time A' ou 'Lay Empate (contra)'"
                                  {...field}
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )} />

                          <div className="min-w-0 [&_button]:min-h-10 [&_input]:bg-background [&_input]:tabular-nums [&_p]:leading-5 [&_p[role=status]]:border-0 [&_p[role=status]]:bg-aviso/5 [&_p[role=status]]:text-aviso">
                            {renderLegPricing(index)}
                          </div>

                          <div className="min-w-0 divide-y divide-border">
                            <details
                              open={Boolean(watchedSubBets?.[index]?.ticketId) || undefined}
                              className="min-w-0"
                            >
                              <summary>
                                ID do bilhete <span className="font-normal">(opcional)</span>
                              </summary>
                              <FormField control={control} name={`subBets.${index}.ticketId`} render={({ field }) => (
                                <FormItem className="min-w-0 pb-4">
                                  <FormLabel className="sr-only">
                                    ID do bilhete (opcional)
                                  </FormLabel>
                                  <FormControl>
                                    <Input
                                      className="h-10 sm:h-9 bg-background"
                                      autoComplete="off"
                                      {...field}
                                      value={field.value ?? ''}
                                      onBlur={() => { field.onBlur(); void checkTicketDuplicate(); }}
                                      placeholder="Como aparece no comprovante"
                                    />
                                  </FormControl>
                                  <FormMessage />
                                </FormItem>
                              )} />
                            </details>

                            <details
                              open={watchedType === 'pa_surebet' || Boolean(form.formState.errors.subBets?.[index]?.cashbackValue) || undefined}
                              className="min-w-0"
                            >
                              <summary>
                                Cashback, freebet e P.A.
                                {marcadosDaPerna(watchedSubBets?.[index]) && <span className="ml-1 text-aviso">· {marcadosDaPerna(watchedSubBets?.[index])}</span>}
                              </summary>

                              <div className="min-w-0 space-y-4 pb-2 pt-2">
                                <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-4">
                                  <FormField control={control} name={`subBets.${index}.cashbackValue`} render={({ field }) => (
                                    <FormItem className="min-w-0">
                                      <FormLabel>Cashback</FormLabel>
                                      <FormControl>
                                        <Input
                                          className="numero h-10 sm:h-9 bg-background"
                                          type="number"
                                          inputMode="decimal"
                                          step="0.01"
                                          placeholder="0"
                                          {...field}
                                          value={field.value ?? ''}
                                        />
                                      </FormControl>
                                      <FormMessage />
                                    </FormItem>
                                  )} />

                                  <FormField control={control} name={`subBets.${index}.cashbackMode`} render={({ field }) => (
                                    <FormItem className="min-w-0">
                                      <FormLabel>Modo</FormLabel>
                                      <div role="group" aria-label="Modo de cashback" className="flex gap-1">
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          aria-pressed={(field.value ?? 'percent') === 'fixed'}
                                          className="h-10 sm:h-9 min-w-11 px-3 aria-pressed:bg-accent aria-pressed:text-primary"
                                          onClick={() => field.onChange('fixed')}
                                        >
                                          R$
                                        </Button>
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          aria-pressed={(field.value ?? 'percent') === 'percent'}
                                          className="h-10 sm:h-9 min-w-11 px-3 aria-pressed:bg-accent aria-pressed:text-primary"
                                          onClick={() => field.onChange('percent')}
                                        >
                                          %
                                        </Button>
                                      </div>
                                      <FormMessage />
                                    </FormItem>
                                  )} />
                                </div>

                                <div className="min-w-0 space-y-1">
                                  <p className="text-xs text-muted-foreground">Prévia</p>
                                  <div aria-live="polite" className="numero text-sm font-medium leading-6">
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

                                <div className="flex min-w-0 flex-col gap-1 sm:flex-row sm:flex-wrap sm:gap-x-7">
                                  <FormField
                                    control={control}
                                    name={`subBets.${index}.isFreebet`}
                                    render={({ field }) => (
                                      <FormItem className="flex min-h-10 sm:h-9 sm:min-h-9 min-w-0 items-center gap-3 space-y-0">
                                        <FormControl>
                                          <Checkbox
                                            className="size-5 shrink-0"
                                            checked={!watchedSubBets?.[index]?.lay && field.value}
                                            disabled={!!watchedSubBets?.[index]?.lay}
                                            onCheckedChange={field.onChange}
                                          />
                                        </FormControl>
                                        <FormLabel className="flex min-h-10 cursor-pointer items-center text-sm font-normal leading-5">
                                          É uma Aposta Grátis (Freebet)?
                                        </FormLabel>
                                      </FormItem>
                                    )}
                                  />

                                  <FormField
                                    control={control}
                                    name={`subBets.${index}.hasPa`}
                                    render={({ field }) => (
                                      <FormItem className="flex min-h-10 sm:h-9 sm:min-h-9 min-w-0 items-center gap-3 space-y-0">
                                        <FormControl>
                                          <Checkbox
                                            className="size-5 shrink-0"
                                            checked={field.value}
                                            onCheckedChange={field.onChange}
                                          />
                                        </FormControl>
                                        <FormLabel className="flex min-h-10 cursor-pointer items-center text-sm font-normal">
                                          Casa tem P.A.?
                                        </FormLabel>
                                      </FormItem>
                                    )}
                                  />
                                </div>
                              </div>
                            </details>
                          </div>
                        </section>
                      ))}
                    </div>

                    {form.formState.errors.subBets?.message && (
                      <p role="alert" className="mb-3 text-sm text-perda">
                        {form.formState.errors.subBets.message}
                      </p>
                    )}

                    {form.formState.errors.subBets?.root?.message && (
                      <p role="alert" className="mb-3 text-sm text-perda">
                        {form.formState.errors.subBets.root.message}
                      </p>
                    )}

                    <div className="min-w-0 border-t py-3">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="-ml-2 min-h-10 sm:h-9 sm:min-h-9 gap-2 px-2 text-foreground"
                        onClick={() => append(emptyLeg(fields.length))}
                      >
                        <PlusCircle aria-hidden="true" className="size-4" />
                        Adicionar perna
                      </Button>
                    </div>

                    <details
                      open={Boolean(form.formState.errors.earnedFreebetValue || betToEdit?.earnedFreebetValue) || undefined}
                      className="min-w-0 border-t"
                    >
                      <summary>Ganha Freebet de (R$)? (Opcional)</summary>
                      <FormField control={control} name="earnedFreebetValue" render={({ field }) => (
                        <FormItem className="min-w-0 pb-4">
                          <FormLabel className="sr-only">Ganha Freebet de (R$)? (Opcional)</FormLabel>
                          <FormControl>
                            <Input
                              className="numero h-10 sm:h-9 bg-background"
                              type="number"
                              inputMode="decimal"
                              step="0.01"
                              value={field.value || ''}
                              onChange={(e) => field.onChange(e.target.value === '' ? null : Number(e.target.value))}
                              placeholder="Valor da freebet que esta aposta qualifica"
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                    </details>
                  </TabsContent>
                ))}
              </Tabs>

              {activeTab !== 'free_spins' && (
                <details
                  open={Boolean(betToEdit) || Boolean(form.formState.errors.date || form.formState.errors.status || form.formState.errors.realizedProfit) || undefined}
                  className="min-w-0 border-t"
                >
                  <summary>
                    {betToEdit ? 'Status, data e notas' : (
                      <>
                        Status, data e notas
                        <span className="ml-1 font-normal text-muted-foreground">
                          · {hasLay && watchedStatus === "won" ? "Alguma perna pagou" : hasLay && watchedStatus === "lost" ? "Nenhuma perna pagou" : statusOptions[watchedStatus]}
                          {toValidDate(watch('date')) && (
                            <>
                              , {format(toValidDate(watch('date'))!, 'dd/MM/yyyy') === format(new Date(), 'dd/MM/yyyy')
                                ? 'hoje'
                                : format(toValidDate(watch('date'))!, 'dd/MM/yyyy')}
                            </>
                          )}
                        </span>
                      </>
                    )}
                  </summary>

                  <div className="min-w-0 space-y-5 pb-2 pt-3">
                    <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                      <FormField control={control} name="status" render={({ field }) => (
                        <FormItem className="min-w-0">
                          <FormLabel>Status</FormLabel>
                          <Select onValueChange={value => {
                            if (field.value !== value) { setValue('realizedProfit', null); setWinners([]); }
                            field.onChange(value);
                          }} value={field.value}>
                            <FormControl>
                              <SelectTrigger className="h-10 sm:h-9 bg-background">
                                <SelectValue placeholder="Selecione o status" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              {Object.entries(statusOptions).map(([key, value]) => (
                                <SelectItem className="min-h-10" key={key} value={key as Bet['status']}>
                                  {hasLay && key === "won" ? "Alguma perna pagou" : hasLay && key === "lost" ? "Nenhuma perna pagou" : value}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )} />

                      <FormField control={control} name="date" render={({ field }) => (
                        <FormItem className="min-w-0">
                          <FormLabel>Data da Aposta</FormLabel>
                          <Popover>
                            <PopoverTrigger asChild>
                              <FormControl>
                                <Button
                                  type="button"
                                  variant="outline"
                                  className={cn(
                                    "min-h-10 sm:h-9 sm:min-h-9 w-full min-w-0 justify-start gap-2 whitespace-normal bg-background px-3 text-left font-normal",
                                    !field.value && "text-muted-foreground"
                                  )}
                                >
                                  <CalendarIcon aria-hidden="true" className="size-4 shrink-0" />
                                  {toValidDate(field.value) ? format(toValidDate(field.value)!, "PPP", { locale: ptBR }) : <span>Escolha uma data</span>}
                                </Button>
                              </FormControl>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto max-w-[calc(100vw-2rem)] p-0" align="start">
                              <Calendar mode="single" selected={toValidDate(field.value) ?? undefined} onSelect={field.onChange} initialFocus locale={ptBR}/>
                            </PopoverContent>
                          </Popover>
                          <FormMessage />
                        </FormItem>
                      )} />
                    </div>

                    {watchedStatus === 'cashed_out' && (
                      <FormField control={control} name="realizedProfit" render={({ field }) => (
                        <FormItem className="min-w-0">
                          <FormLabel>Lucro ou prejuízo do Cash Out (R$)</FormLabel>
                          <FormControl>
                            <Input
                              className="numero h-10 sm:h-9 bg-background"
                              type="number"
                              step="0.01"
                              inputMode="decimal"
                              value={field.value ?? ""}
                              onChange={e => field.onChange(e.target.value === "" ? null : Number(e.target.value))}
                            />
                          </FormControl>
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
                      <FormItem className="min-w-0">
                        <FormLabel>Análise / Notas (Opcional)</FormLabel>
                        <FormControl>
                          <Textarea
                            className="min-h-28 resize-y bg-background leading-6"
                            {...field}
                            placeholder="Ex: Jogador chave lesionado, time vem de 5 vitórias..."
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                  </div>
                </details>
              )}
            </div>
          </FormBody>

          <DialogFooter
            className={cn(
              "z-20 min-w-0 shrink-0 flex-col items-stretch gap-3 rounded-b-xl border-t bg-card px-4 py-2.5",
              "sm:flex-col sm:items-stretch sm:justify-start sm:space-x-0 sm:px-5 sm:py-2.5",
              inline
                ? "sm:sticky sm:bottom-[calc(var(--mobile-nav-height)+env(safe-area-inset-bottom))] lg:bottom-0"
                : "max-h-[45svh] overflow-y-auto overscroll-contain pb-[max(0.75rem,env(safe-area-inset-bottom))]"
            )}
          >
            {(activeTab === 'surebet' || activeTab === 'pa_surebet') && (
              <div className="min-w-0 space-y-3">
                <dl
                  aria-live="polite"
                  className="grid min-w-0 grid-cols-2 items-end gap-x-4 gap-y-2 sm:grid-cols-3 sm:gap-x-6"
                >
                  <div className="min-w-0">
                    <dt className="text-xs leading-5 text-muted-foreground sm:text-sm">
                      Total Apostado:
                    </dt>
                    <dd className="numero mt-0.5 text-base font-semibold sm:text-lg">
                      {incompleteLay ? '—' : surebetCalculations.totalStake.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                    </dd>
                  </div>

                  <div className="order-first col-span-2 min-w-0 sm:order-none sm:col-span-1">
                    <dt className="text-xs leading-5 text-muted-foreground sm:text-sm">
                      {shownResult === null ? 'Menor resultado estimado:' : 'Resultado líquido:'}
                    </dt>
                    <dd
                      className={cn(
                        "numero mt-0.5 text-xl font-semibold leading-tight sm:text-2xl",
                        incompleteLay || shownProfit == null
                          ? "text-muted-foreground"
                          : shownProfit > 0
                            ? "text-ganho"
                            : shownProfit < 0
                              ? "text-perda"
                              : "text-foreground"
                      )}
                    >
                      {incompleteLay || shownProfit == null ? '—' : shownProfit.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                    </dd>
                  </div>

                  <div className="min-w-0 text-right sm:text-left">
                    <dt className="text-xs leading-5 text-muted-foreground sm:text-sm">
                      Retorno:
                    </dt>
                    <dd
                      className={cn(
                        "numero mt-0.5 text-base font-semibold sm:text-lg",
                        !incompleteLay && shownRoi != null && Number.isFinite(shownRoi)
                          ? shownRoi > 0 ? "text-ganho" : shownRoi < 0 ? "text-perda" : "text-foreground"
                          : "text-muted-foreground"
                      )}
                    >
                      {!incompleteLay && shownRoi != null && Number.isFinite(shownRoi) ? `${shownRoi.toFixed(2)}%` : '—'}
                    </dd>
                  </div>
                </dl>

                {hasLay && !legacyLay && shownResult == null && (
                  <p className="text-xs leading-5 text-muted-foreground">
                    Com Lay, as pernas podem ganhar ou perder juntas. A cobertura dos resultados não foi verificada, então o lucro mínimo não é estimado.
                  </p>
                )}

                {!incompleteLay && (surebetCalculations.minCashback || 0) > 0 && (
                  <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
                    <span className="text-muted-foreground">Cashback Extraível:</span>
                    <p className="numero font-medium">
                      {surebetCalculations.minCashback === surebetCalculations.maxCashback
                        ? surebetCalculations.minCashback.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
                        : `${surebetCalculations.minCashback.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} ~ ${surebetCalculations.maxCashback.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`
                      }
                    </p>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'single' && applyGainDiscount && (
              <div aria-live="polite" className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <span className="text-sm text-muted-foreground">
                  Ganho líquido estimado:
                </span>
                <span className={cn(
                  "numero text-2xl font-semibold",
                  discountedProfitPreview > 0 ? "text-ganho" : "text-foreground"
                )}>
                  {discountedProfitPreview.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                </span>
              </div>
            )}

            {activeTab === 'free_spins' && (
              <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <span className="text-sm text-muted-foreground">Valor ganho (R$)</span>
                <span className={cn(
                  "numero text-2xl font-semibold",
                  freeSpinsEarned > 0 ? "text-ganho" : "text-foreground"
                )}>
                  {freeSpinsEarned.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                </span>
              </div>
            )}

            <div
              className={cn(
                "grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] items-center gap-2",
                "sm:flex sm:flex-wrap sm:justify-end"
              )}
            >
              <Button
                className="min-h-10 sm:h-9 sm:min-h-9 min-w-0 px-2 text-muted-foreground sm:mr-auto sm:px-3"
                type="button"
                variant="ghost"
                onClick={onCancel}
                disabled={isSubmitting || isSavingSpins}
              >
                Cancelar
              </Button>

              {activeTab === 'free_spins' ? (
                <Button
                  className="min-h-10 sm:h-9 sm:min-h-9 min-w-0 whitespace-normal px-3 sm:px-5"
                  type="submit"
                  disabled={isSavingSpins}
                >
                  {isSavingSpins ? "Salvando…" : "Salvar giros"}
                </Button>
              ) : (
                <>
                  {!betToEdit && (
                    <Button
                      className="order-first col-span-2 min-h-10 min-w-0 whitespace-normal px-2 text-sm font-medium sm:order-none sm:px-3"
                      type="submit"
                      variant="ghost"
                      disabled={isSubmitting}
                      onClick={() => { anotherRef.current = true; }}
                    >
                      Salvar e registrar outra
                    </Button>
                  )}

                  <Button
                    className="min-h-10 sm:h-9 sm:min-h-9 min-w-0 whitespace-normal px-3 font-semibold sm:px-5"
                    type="submit"
                    disabled={isSubmitting}
                    onClick={() => { anotherRef.current = false; }}
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                        <span className="sr-only">Salvando…</span>
                      </>
                    ) : (betToEdit ? "Salvar alterações" : "Salvar registro")}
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
