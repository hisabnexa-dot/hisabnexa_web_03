import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Banknote,
  Camera,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  CashDepositMethod,
  CashTransaction,
  Expense,
  Language,
  SaleInvoice,
} from '../types';
import {
  formatCount,
  formatDisplayDate,
  formatMoney,
  getTodayISO,
  roundMoney,
  shiftISODate,
  toLocalISODate,
} from '../data/translations';
import { generateUuid } from '../services/supabaseService';
import { CalendarDatePicker } from './CalendarDatePicker';

interface CashAccountViewProps {
  lang: Language;
  selectedDate: string;
  onChangeDate: (date: string) => void;
  invoices: SaleInvoice[];
  expenses: Expense[];
  cashTransactions: CashTransaction[];
  isOwner: boolean;
  onBack: () => void;
  onAddCashTransaction: (tx: CashTransaction) => void;
  onDeleteCashTransaction: (id: string) => void;
}

type ViewPeriod = 'today' | 'month' | 'all';

const DEPOSIT_METHODS: { id: CashDepositMethod; bn: string; en: string }[] = [
  { id: 'BANK', bn: 'ব্যাংক', en: 'Bank' },
  { id: 'BKASH', bn: 'বিকাশ', en: 'bKash' },
  { id: 'NAGAD', bn: 'নগদ', en: 'Nagad' },
  { id: 'ROCKET', bn: 'রকেট', en: 'Rocket' },
  { id: 'CASH', bn: 'হাতে / ক্যাশ', en: 'Cash Hand' },
  { id: 'OTHER', bn: 'অন্যান্য', en: 'Other' },
];

const methodLabel = (m: CashDepositMethod, lang: Language): string => {
  const found = DEPOSIT_METHODS.find((x) => x.id === m);
  return found ? (lang === 'bn' ? found.bn : found.en) : m;
};

async function compressReceiptImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve(String(reader.result || ''));
      img.onload = () => {
        const maxSide = 1024;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          if (width >= height) {
            height = Math.round((height * maxSide) / width);
            width = maxSide;
          } else {
            width = Math.round((width * maxSide) / height);
            height = maxSide;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

interface LedgerItem {
  id: string;
  date: string;
  createdAt: string;
  kind: 'sale' | 'expense' | 'cash_in' | 'deposit' | 'due_collected';
  title: string;
  subtitle: string;
  amount: number;
  isCredit: boolean;
  txId?: string;
  documentUrl?: string;
  deletableTxId?: string;
}

export const CashAccountView: React.FC<CashAccountViewProps> = ({
  lang,
  selectedDate,
  onChangeDate,
  invoices,
  expenses,
  cashTransactions,
  isOwner,
  onBack,
  onAddCashTransaction,
  onDeleteCashTransaction,
}) => {
  const [period, setPeriod] = useState<ViewPeriod>('today');
  const [addCashOpen, setAddCashOpen] = useState(false);
  const [depositOpen, setDepositOpen] = useState(false);
  const [previewImg, setPreviewImg] = useState<string | null>(null);

  // Add Cash form
  const [cashInAmount, setCashInAmount] = useState('');
  const [cashInDate, setCashInDate] = useState(selectedDate);
  const [cashInNote, setCashInNote] = useState('');

  // Deposit Cash form
  const [depMethod, setDepMethod] = useState<CashDepositMethod>('BANK');
  const [depAccountName, setDepAccountName] = useState('');
  const [depAccountNumber, setDepAccountNumber] = useState('');
  const [depAmount, setDepAmount] = useState('');
  const [depDate, setDepDate] = useState(selectedDate);
  const [depTxId, setDepTxId] = useState('');
  const [depNote, setDepNote] = useState('');
  const [depDocUrl, setDepDocUrl] = useState('');
  const [depDocLoading, setDepDocLoading] = useState(false);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const selectedMonth = selectedDate.slice(0, 7);

  const matchPeriod = (dateStr: string) => {
    if (period === 'today') return dateStr === selectedDate;
    if (period === 'month') return dateStr.startsWith(selectedMonth);
    return true;
  };

  // All-time opening cash up to day before selectedDate so Today's Cash is 100% transparent
  const summary = useMemo(() => {
    const dKey = (primary?: string, fallback?: string) => {
      const raw = (primary || fallback || '').trim();
      if (!raw) return '';
      if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
      return toLocalISODate(raw);
    };
    const calcRange = (fn: (d: string) => boolean) => {
      const salesTotal = roundMoney(
        invoices.filter((i) => fn(dKey(i.saleDate, i.createdAt))).reduce((s, i) => s + (Number(i.grandTotal) || 0), 0)
      );
      const salesPaid = roundMoney(
        invoices.filter((i) => fn(dKey(i.saleDate, i.createdAt))).reduce((s, i) => s + (Number(i.paidAmount) || 0), 0)
      );
      const expTotal = roundMoney(
        expenses.filter((e) => fn(dKey(e.expenseDate, e.createdAt))).reduce((s, e) => s + (Number(e.amount) || 0), 0)
      );
      const cashIn = roundMoney(
        cashTransactions
          .filter((t) => t.type === 'cash_in' && fn(dKey(t.date, t.createdAt)))
          .reduce((s, t) => s + (Number(t.amount) || 0), 0)
      );
      const dueCollected = roundMoney(
        cashTransactions
          .filter((t) => t.type === 'due_collected' && fn(dKey(t.date, t.createdAt)))
          .reduce((s, t) => s + (Number(t.amount) || 0), 0)
      );
      const depositOut = roundMoney(
        cashTransactions
          .filter((t) => t.type === 'deposit' && fn(dKey(t.date, t.createdAt)))
          .reduce((s, t) => s + (Number(t.amount) || 0), 0)
      );
      const net = roundMoney(cashIn + salesTotal + dueCollected - expTotal - depositOut);
      return { salesTotal, salesPaid, expTotal, cashIn, dueCollected, depositOut, net };
    };

    const prev = calcRange((d) => Boolean(d && d < selectedDate));
    const current = calcRange(matchPeriod);
    const todayLive = calcRange((d) => d === selectedDate);
    const overallBalance = roundMoney(prev.net + todayLive.net);

    return {
      previousCash: prev.net,
      salesTotal: current.salesTotal,
      salesPaid: current.salesPaid,
      expTotal: current.expTotal,
      cashIn: current.cashIn,
      dueCollected: current.dueCollected,
      depositOut: current.depositOut,
      periodNet: current.net,
      currentCash: period === 'today' ? overallBalance : current.net,
      todaySalesTotal: todayLive.salesTotal,
    };
  }, [invoices, expenses, cashTransactions, selectedDate, period, selectedMonth]);

  const ledger = useMemo<LedgerItem[]>(() => {
    const items: LedgerItem[] = [];

    invoices.forEach((inv) => {
      if (!matchPeriod(inv.saleDate)) return;
      items.push({
        id: `sale-${inv.id}`,
        date: inv.saleDate,
        createdAt: inv.createdAt || `${inv.saleDate}T12:00:00`,
        kind: 'sale',
        title: `${lang === 'bn' ? 'বিক্রি' : 'Sale'} · ${inv.invoiceNo}`,
        subtitle: inv.customerName || (lang === 'bn' ? 'কাস্টমার' : 'Customer'),
        amount: roundMoney(inv.grandTotal || 0),
        isCredit: true,
      });
    });

    expenses.forEach((exp) => {
      if (!matchPeriod(exp.expenseDate)) return;
      items.push({
        id: `exp-${exp.id}`,
        date: exp.expenseDate,
        createdAt: exp.createdAt || `${exp.expenseDate}T12:00:00`,
        kind: 'expense',
        title: exp.name || (lang === 'bn' ? 'খরচ' : 'Expense'),
        subtitle: exp.description || (lang === 'bn' ? 'খরচ' : 'Expense'),
        amount: roundMoney(exp.amount || 0),
        isCredit: false,
      });
    });

    cashTransactions.forEach((tx) => {
      if (!matchPeriod(tx.date)) return;
      if (tx.type === 'cash_in') {
        items.push({
          id: `tx-${tx.id}`,
          date: tx.date,
          createdAt: tx.createdAt,
          kind: 'cash_in',
          title: lang === 'bn' ? 'ক্যাশ যোগ' : 'Cash Added',
          subtitle: tx.note || (lang === 'bn' ? 'সরাসরি ক্যাশে যোগ' : 'Manual cash in'),
          amount: roundMoney(tx.amount),
          isCredit: true,
          deletableTxId: tx.id,
        });
      } else if (tx.type === 'due_collected') {
        items.push({
          id: `tx-${tx.id}`,
          date: tx.date,
          createdAt: tx.createdAt,
          kind: 'due_collected',
          title: lang === 'bn' ? 'বাকি আদায়' : 'Due Collected',
          subtitle: [tx.note, methodLabel(tx.method, lang)].filter(Boolean).join(' · '),
          amount: roundMoney(tx.amount),
          isCredit: true,
          deletableTxId: tx.id,
        });
      } else {
        const subParts = [
          methodLabel(tx.method, lang),
          tx.accountName,
          tx.accountNumber,
          tx.note,
        ].filter(Boolean);
        items.push({
          id: `tx-${tx.id}`,
          date: tx.date,
          createdAt: tx.createdAt,
          kind: 'deposit',
          title: `${lang === 'bn' ? 'ক্যাশ জমা' : 'Deposit'} · ${methodLabel(tx.method, lang)}`,
          subtitle: subParts.join(' · '),
          amount: roundMoney(tx.amount),
          isCredit: false,
          txId: tx.txId,
          documentUrl: tx.documentUrl,
          deletableTxId: tx.id,
        });
      }
    });

    return items.sort((a, b) => {
      if (b.date !== a.date) return b.date.localeCompare(a.date);
      return (new Date(b.createdAt).getTime() || 0) - (new Date(a.createdAt).getTime() || 0);
    });
  }, [invoices, expenses, cashTransactions, period, selectedDate, selectedMonth, lang]);

  const openAddCash = () => {
    setCashInAmount('');
    setCashInDate(selectedDate || getTodayISO());
    setCashInNote('');
    setAddCashOpen(true);
  };

  const openDeposit = () => {
    setDepMethod('BANK');
    setDepAccountName('');
    setDepAccountNumber('');
    setDepAmount('');
    setDepDate(selectedDate || getTodayISO());
    setDepTxId('');
    setDepNote('');
    setDepDocUrl('');
    setDepositOpen(true);
  };

  const handleSubmitCashIn = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = roundMoney(Number(cashInAmount) || 0);
    if (amt <= 0) return;
    onAddCashTransaction({
      id: generateUuid(),
      date: cashInDate || getTodayISO(),
      type: 'cash_in',
      amount: amt,
      method: 'CASH',
      note: cashInNote.trim(),
      createdAt: new Date().toISOString(),
    });
    setAddCashOpen(false);
  };

  const handlePickFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setDepDocLoading(true);
    try {
      const dataUrl = await compressReceiptImage(file);
      setDepDocUrl(dataUrl);
    } finally {
      setDepDocLoading(false);
    }
  };

  const handleSubmitDeposit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = roundMoney(Number(depAmount) || 0);
    if (amt <= 0) return;
    if (depMethod === 'BANK' && !depAccountName.trim()) return;
    if (
      (depMethod === 'BKASH' || depMethod === 'NAGAD' || depMethod === 'ROCKET') &&
      !depAccountNumber.trim()
    ) {
      return;
    }
    if (depMethod === 'OTHER' && !depAccountName.trim()) return;

    onAddCashTransaction({
      id: generateUuid(),
      date: depDate || getTodayISO(),
      type: 'deposit',
      amount: amt,
      method: depMethod,
      accountName: depAccountName.trim() || undefined,
      accountNumber: depAccountNumber.trim() || undefined,
      txId: depTxId.trim() || undefined,
      documentUrl: depDocUrl || undefined,
      note: depNote.trim() || undefined,
      createdAt: new Date().toISOString(),
    });
    setDepositOpen(false);
  };

  const needsAccountName = depMethod === 'BANK' || depMethod === 'OTHER';
  const needsMobileNumber =
    depMethod === 'BKASH' || depMethod === 'NAGAD' || depMethod === 'ROCKET';

  return (
    <div className="max-w-6xl mx-auto space-y-3.5">
      {/* Unified Theme-Colored Header & Summary */}
      <section className="hn-hero-card rounded-2xl p-3.5 sm:p-4 text-white shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="p-1.5 rounded-xl bg-black/15 hover:bg-black/25 text-white cursor-pointer shrink-0 transition-colors"
              aria-label={lang === 'bn' ? 'ফিরে যান' : 'Back'}
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold leading-tight truncate text-white">
                {lang === 'bn' ? 'আজকের ক্যাশ ও হিসাব' : 'Cash Box & Account'}
              </h2>
              <p className="text-[11px] font-medium text-white/85 truncate">
                {formatDisplayDate(selectedDate, lang)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-0.5 bg-black/15 border border-white/20 rounded-xl px-1 py-0.5">
              <button
                type="button"
                onClick={() => onChangeDate(shiftISODate(selectedDate, -1))}
                className="p-1 rounded-lg hover:bg-black/25 text-white cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <CalendarDatePicker
                lang={lang}
                value={selectedDate}
                label={selectedDate}
                onChange={onChangeDate}
                buttonClassName="px-2 py-0.5 text-[11px] font-bold text-white cursor-pointer font-mono-num"
                align="right"
              />
              <button
                type="button"
                onClick={() => onChangeDate(shiftISODate(selectedDate, 1))}
                className="p-1 rounded-lg hover:bg-black/25 text-white cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={openAddCash}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white hover:bg-[#FAF0F1] text-[#8C0D18] text-[11px] sm:text-xs font-extrabold cursor-pointer whitespace-nowrap shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'ক্যাশ যোগ' : 'Add Cash'}</span>
            </button>

            <button
              type="button"
              onClick={openDeposit}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-black/25 hover:bg-black/35 border border-white/25 text-white text-[11px] sm:text-xs font-extrabold cursor-pointer whitespace-nowrap"
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'ক্যাশ জমা' : 'Deposit'}</span>
            </button>
          </div>
        </div>

        {/* Crystal-Clear Compact Account Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          <div className="col-span-2 sm:col-span-1 bg-black/20 border border-white/20 rounded-xl px-3 py-2">
            <div className="text-[11px] font-semibold text-white/90 truncate">
              {period === 'today'
                ? lang === 'bn'
                  ? 'আজকের ক্যাশ'
                  : "Today's Cash"
                : lang === 'bn'
                ? 'নিট ক্যাশ'
                : 'Net Cash'}
            </div>
            <div className="text-lg font-extrabold text-white tabular-nums leading-snug">
              {formatMoney(summary.currentCash, lang)}
            </div>
          </div>

          <div className="bg-black/15 border border-white/15 rounded-xl px-3 py-2">
            <div className="text-[11px] font-semibold text-white/90 truncate">
              {lang === 'bn' ? 'আগের / যোগ ক্যাশ' : 'Prev / Added'}
            </div>
            <div className="text-sm sm:text-base font-extrabold text-white tabular-nums leading-snug">
              {formatMoney(
                roundMoney((period === 'today' ? summary.previousCash : 0) + summary.cashIn),
                lang
              )}
            </div>
          </div>

          <div className="bg-black/15 border border-white/15 rounded-xl px-3 py-2">
            <div className="text-[11px] font-semibold text-white/90 truncate">
              {lang === 'bn' ? 'মোট বিক্রি (+)' : 'Total Sales (+)'}
            </div>
            <div className="text-sm sm:text-base font-extrabold text-[#4ADE80] tabular-nums leading-snug">
              {formatMoney(summary.salesTotal, lang)}
            </div>
          </div>

          <div className="bg-black/15 border border-white/15 rounded-xl px-3 py-2">
            <div className="text-[11px] font-semibold text-white/90 truncate">
              {lang === 'bn' ? 'মোট খরচ (-)' : 'Expenses (-)'}
            </div>
            <div className="text-sm sm:text-base font-extrabold text-amber-200 tabular-nums leading-snug">
              {formatMoney(summary.expTotal, lang)}
            </div>
          </div>

          <div className="bg-black/15 border border-white/15 rounded-xl px-3 py-2">
            <div className="text-[11px] font-semibold text-white/90 truncate">
              {lang === 'bn' ? 'ক্যাশ জমা (-)' : 'Deposited (-)'}
            </div>
            <div className="text-sm sm:text-base font-extrabold text-[#FCA5A5] tabular-nums leading-snug">
              {formatMoney(summary.depositOut, lang)}
            </div>
          </div>
        </div>

        {/* Crystal-clear inline formula */}
        <div className="bg-black/15 rounded-xl px-3 py-1.5 text-[11px] font-medium text-white/90 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
          <span>
            {lang === 'bn' ? 'হিসাব:' : 'Formula:'}{' '}
            {formatMoney((period === 'today' ? summary.previousCash : 0) + summary.cashIn, lang)}
          </span>
          <span>+ {formatMoney(summary.salesTotal, lang)} ({lang === 'bn' ? 'বিক্রি' : 'Sale'})</span>
          {summary.dueCollected > 0 && (
            <span>
              + {formatMoney(summary.dueCollected, lang)} ({lang === 'bn' ? 'বাকি আদায়' : 'Due'})
            </span>
          )}
          <span>− {formatMoney(summary.expTotal, lang)} ({lang === 'bn' ? 'খরচ' : 'Exp'})</span>
          <span>− {formatMoney(summary.depositOut, lang)} ({lang === 'bn' ? 'জমা' : 'Dep'})</span>
          <span className="font-extrabold text-white">
            = {formatMoney(summary.currentCash, lang)}
          </span>
        </div>
      </section>

      {/* Period Toggle Bar */}
      <section className="flex items-center justify-between gap-2 bg-white border border-[#E5D3D5] rounded-2xl px-3 py-2">
        <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#1F1214]">
          <Banknote className="w-4 h-4 text-[#8C0D18]" />
          <span>{lang === 'bn' ? 'লেনদেনের হিসাব' : 'Cash Ledger'}</span>
        </div>

        <div className="flex items-center gap-1 p-0.5 bg-[#FAF5F5] rounded-xl border border-[#EFE3E4]">
          {(
            [
              { id: 'today', bn: 'আজকের', en: 'Today' },
              { id: 'month', bn: 'এই মাস', en: 'Month' },
              { id: 'all', bn: 'সব', en: 'All' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setPeriod(tab.id)}
              className={`px-3 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                period === tab.id ? 'bg-[#8C0D18] text-white' : 'text-[#3A2729] hover:bg-white'
              }`}
            >
              {lang === 'bn' ? tab.bn : tab.en}
            </button>
          ))}
        </div>
      </section>

      {/* Crisp Scrollable Ledger Table */}
      <section className="bg-white border border-[#E5D3D5] rounded-2xl overflow-hidden shadow-xs">
        <div className="px-3.5 py-2 bg-[#FDF0F1] border-b border-[#E5D3D5] flex items-center justify-between">
          <h3 className="text-xs font-extrabold text-[#1F1214]">
            {lang === 'bn' ? 'বিস্তারিত বিবরণ' : 'Transaction Breakdown'}
          </h3>
          <span className="text-[11px] font-bold text-[#8C0D18] tabular-nums">
            {formatCount(ledger.length, lang)} {lang === 'bn' ? 'টি লেনদেন' : 'entries'}
          </span>
        </div>

        {ledger.length === 0 ? (
          <div className="py-10 text-center text-xs sm:text-sm font-semibold text-[#5A4044]">
            {lang === 'bn'
              ? 'এই সময়ে কোনো ক্যাশ লেনদেন পাওয়া যায়নি।'
              : 'No cash transactions for this period.'}
          </div>
        ) : (
          <div className="overflow-x-auto overflow-y-auto max-h-[55vh] scroll-smooth">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead className="sticky top-0 z-10 bg-[#FDF0F1] shadow-[0_1px_0_0_#E5D3D5]">
                <tr className="text-[#8C0D18] text-[11px] sm:text-xs font-extrabold">
                  <th className="py-2.5 px-3.5 whitespace-nowrap">{lang === 'bn' ? 'তারিখ' : 'Date'}</th>
                  <th className="py-2.5 px-3.5 whitespace-nowrap">{lang === 'bn' ? 'ধরন / বিবরণ' : 'Type / Details'}</th>
                  <th className="py-2.5 px-3.5 whitespace-nowrap hidden sm:table-cell">{lang === 'bn' ? 'তথ্য / আইডি' : 'Ref / Receipt'}</th>
                  <th className="py-2.5 px-3.5 text-right whitespace-nowrap">{lang === 'bn' ? 'পরিমাণ' : 'Amount'}</th>
                  <th className="py-2.5 px-3.5 text-right whitespace-nowrap w-14"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8D8DA]">
                {ledger.map((item) => (
                  <tr key={item.id} className="hover:bg-[#FDF0F1] transition-colors">
                    <td className="py-2.5 px-3.5 font-mono-num text-[11px] sm:text-xs font-semibold text-[#2A191B] whitespace-nowrap">
                      {item.date}
                    </td>
                    <td className="py-2.5 px-3.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                            item.isCredit
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-red-50 text-red-600'
                          }`}
                        >
                          {item.isCredit ? (
                            <ArrowDownLeft className="w-3.5 h-3.5" />
                          ) : (
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="font-bold text-[#1F1214] text-xs sm:text-sm truncate">
                            {item.title}
                          </div>
                          <div className="text-[11px] font-medium text-[#4B3538] truncate max-w-[260px]">
                            {item.subtitle}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-3.5 text-[11px] hidden sm:table-cell">
                      <div className="flex items-center gap-2">
                        {item.txId && (
                          <span className="font-mono-num font-bold text-[#2A191B] bg-[#FAF5F5] border border-[#E5D3D5] px-2 py-0.5 rounded-md">
                            {item.txId}
                          </span>
                        )}
                        {item.documentUrl && (
                          <button
                            type="button"
                            onClick={() => setPreviewImg(item.documentUrl!)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FDF0F1] hover:bg-[#FBE4E6] text-[#8C0D18] font-bold cursor-pointer"
                          >
                            <ImageIcon className="w-3 h-3" />
                            <span>{lang === 'bn' ? 'রসিদ' : 'Slip'}</span>
                          </button>
                        )}
                        {!item.txId && !item.documentUrl && <span className="text-[#8C7577]">-</span>}
                      </div>
                    </td>
                    <td
                      className={`py-2.5 px-3.5 text-right font-extrabold tabular-nums whitespace-nowrap text-xs sm:text-sm ${
                        item.isCredit ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {item.isCredit ? '+' : '−'}
                      {formatMoney(item.amount, lang)}
                    </td>
                    <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {item.documentUrl && (
                          <button
                            type="button"
                            onClick={() => setPreviewImg(item.documentUrl!)}
                            className="sm:hidden p-1.5 rounded-lg bg-[#FDF0F1] text-[#8C0D18] cursor-pointer"
                            title={lang === 'bn' ? 'রসিদ দেখুন' : 'View Receipt'}
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {isOwner && item.deletableTxId && (
                          <button
                            type="button"
                            onClick={() => onDeleteCashTransaction(item.deletableTxId!)}
                            className="p-1.5 rounded-lg hover:bg-red-50 text-[#5A4044] hover:text-red-600 cursor-pointer"
                            title={lang === 'bn' ? 'মুছে ফেলুন' : 'Delete'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Add Cash Modal */}
      {addCashOpen && (
        <div
          className="no-print fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setAddCashOpen(false)}
        >
          <div
            className="bg-white w-full max-w-sm rounded-3xl border border-[#E5D3D5] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-[#8C0D18] text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {lang === 'bn' ? 'ক্যাশ যোগ করুন' : 'Add Cash'}
              </h3>
              <button
                type="button"
                onClick={() => setAddCashOpen(false)}
                className="p-1 rounded-full hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitCashIn} className="p-5 space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#1F1214] mb-1">
                  {lang === 'bn' ? 'তারিখ' : 'Date'}
                </label>
                <input
                  type="date"
                  value={cashInDate}
                  onChange={(e) => setCashInDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#DFCBCD] text-xs sm:text-sm font-semibold text-[#1F1214]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#1F1214] mb-1">
                  {lang === 'bn' ? 'টাকার পরিমাণ (৳) *' : 'Amount (৳) *'}
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  required
                  autoFocus
                  value={cashInAmount}
                  onChange={(e) => setCashInAmount(e.target.value)}
                  placeholder="0"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FCF9F9] border border-[#DFCBCD] text-base font-extrabold text-[#1F1214] tabular-nums focus:outline-none focus:border-[#8C0D18]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#1F1214] mb-1">
                  {lang === 'bn' ? 'উৎস / বিবরণ (ঐচ্ছিক)' : 'Source / Note (Optional)'}
                </label>
                <input
                  type="text"
                  value={cashInNote}
                  onChange={(e) => setCashInNote(e.target.value)}
                  placeholder={lang === 'bn' ? 'যেমন: সকালের ওপেনিং ক্যাশ' : 'e.g. Opening cash'}
                  className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#DFCBCD] text-xs sm:text-sm font-medium text-[#1F1214]"
                />
              </div>
              <div className="flex gap-2 pt-1.5">
                <button
                  type="button"
                  onClick={() => setAddCashOpen(false)}
                  className="flex-1 py-2 rounded-full border border-[#DFCBCD] text-xs font-bold text-[#8C0D18] cursor-pointer"
                >
                  {lang === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 rounded-full bg-[#8C0D18] hover:bg-[#700912] text-white text-xs font-bold cursor-pointer"
                >
                  {lang === 'bn' ? 'যোগ করুন' : 'Add Cash'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Cash Deposit / Transfer Modal */}
      {depositOpen && (
        <div
          className="no-print fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setDepositOpen(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-3xl border border-[#E5D3D5] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-[#8C0D18] text-white flex items-center justify-between shrink-0">
              <h3 className="text-sm font-bold">
                {lang === 'bn' ? 'ক্যাশ জমা / স্থানান্তর' : 'Deposit / Transfer Cash'}
              </h3>
              <button
                type="button"
                onClick={() => setDepositOpen(false)}
                className="p-1 rounded-full hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitDeposit} className="p-5 space-y-3 overflow-y-auto flex-1">
              <div>
                <label className="block text-xs font-bold text-[#1F1214] mb-1.5">
                  {lang === 'bn' ? 'জমার মাধ্যম নির্বাচন করুন *' : 'Select Method *'}
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {DEPOSIT_METHODS.map((m) => (
                    <button
                      type="button"
                      key={m.id}
                      onClick={() => {
                        setDepMethod(m.id);
                        setDepAccountName('');
                        setDepAccountNumber('');
                      }}
                      className={`py-2 px-2 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                        depMethod === m.id
                          ? 'bg-[#8C0D18] text-white border-[#8C0D18]'
                          : 'bg-[#FCF9F9] text-[#1F1214] border-[#DFCBCD] hover:bg-[#FDF0F1]'
                      }`}
                    >
                      {lang === 'bn' ? m.bn : m.en}
                    </button>
                  ))}
                </div>
              </div>

              {needsAccountName && (
                <div>
                  <label className="block text-xs font-bold text-[#1F1214] mb-1">
                    {depMethod === 'BANK'
                      ? lang === 'bn'
                        ? 'ব্যাংকের নাম *'
                        : 'Bank Name *'
                      : lang === 'bn'
                      ? 'মাধ্যমের নাম *'
                      : 'Provider / Name *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={depAccountName}
                    onChange={(e) => setDepAccountName(e.target.value)}
                    placeholder={
                      depMethod === 'BANK'
                        ? lang === 'bn'
                          ? 'যেমন: ডাচ-বাংলা, ইসলামী ব্যাংক...'
                          : 'e.g. Dutch-Bangla, City Bank...'
                        : lang === 'bn'
                        ? 'যেমন: উপায়, ট্যাপ...'
                        : 'e.g. Upay, Tap...'
                    }
                    className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#DFCBCD] text-xs sm:text-sm font-semibold text-[#1F1214] focus:outline-none focus:border-[#8C0D18]"
                  />
                </div>
              )}

              {(needsMobileNumber || depMethod === 'BANK') && (
                <div>
                  <label className="block text-xs font-bold text-[#1F1214] mb-1">
                    {depMethod === 'BKASH'
                      ? lang === 'bn'
                        ? 'বিকাশ নম্বর *'
                        : 'bKash Number *'
                      : depMethod === 'NAGAD'
                      ? lang === 'bn'
                        ? 'নগদ নম্বর *'
                        : 'Nagad Number *'
                      : depMethod === 'ROCKET'
                      ? lang === 'bn'
                        ? 'রকেট নম্বর *'
                        : 'Rocket Number *'
                      : lang === 'bn'
                      ? 'হিসাব নম্বর (ঐচ্ছিক)'
                      : 'Account Number (Optional)'}
                  </label>
                  <input
                    type={depMethod === 'BANK' ? 'text' : 'tel'}
                    required={needsMobileNumber}
                    value={depAccountNumber}
                    onChange={(e) => setDepAccountNumber(e.target.value)}
                    placeholder={depMethod === 'BANK' ? '1234567890...' : '01XXXXXXXXX'}
                    className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#DFCBCD] text-xs sm:text-sm font-mono-num font-bold text-[#1F1214] focus:outline-none focus:border-[#8C0D18]"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-[#1F1214] mb-1">
                    {lang === 'bn' ? 'পরিমাণ (৳) *' : 'Amount (৳) *'}
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    required
                    value={depAmount}
                    onChange={(e) => setDepAmount(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#DFCBCD] text-sm font-extrabold text-[#1F1214] tabular-nums focus:outline-none focus:border-[#8C0D18]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#1F1214] mb-1">
                    {lang === 'bn' ? 'তারিখ' : 'Date'}
                  </label>
                  <input
                    type="date"
                    value={depDate}
                    onChange={(e) => setDepDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#DFCBCD] text-xs font-semibold text-[#1F1214]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1F1214] mb-1">
                  {lang === 'bn' ? 'ট্রানজেকশন আইডি (ঐচ্ছিক)' : 'Transaction ID (Optional)'}
                </label>
                <input
                  type="text"
                  value={depTxId}
                  onChange={(e) => setDepTxId(e.target.value)}
                  placeholder="TXN / TrxID..."
                  className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#DFCBCD] text-xs sm:text-sm font-mono-num text-[#1F1214]"
                />
              </div>

              {/* Optional Document / Receipt Photo (Camera + Gallery) */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[#1F1214]">
                  {lang === 'bn' ? 'ডকুমেন্ট / রসিদ ছবি (ঐচ্ছিক)' : 'Receipt / Document (Optional)'}
                </label>
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handlePickFile}
                  className="hidden"
                />
                <input
                  ref={galleryInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePickFile}
                  className="hidden"
                />
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[#FDF0F1] hover:bg-[#FBE4E6] border border-[#EED3D5] text-xs font-bold text-[#8C0D18] cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>{lang === 'bn' ? 'ক্যামেরা' : 'Camera'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[#FCF9F9] hover:bg-[#FDF0F1] border border-[#DFCBCD] text-xs font-bold text-[#1F1214] cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>{lang === 'bn' ? 'গ্যালারি' : 'Gallery'}</span>
                  </button>
                </div>
                {depDocLoading && (
                  <div className="text-[11px] font-semibold text-[#8C0D18]">
                    {lang === 'bn' ? 'ছবি তৈরি হচ্ছে...' : 'Processing image...'}
                  </div>
                )}
                {depDocUrl && (
                  <div className="relative inline-block mt-1">
                    <img
                      src={depDocUrl}
                      alt="Receipt"
                      className="h-24 w-auto rounded-xl border border-[#DFCBCD] object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setDepDocUrl('')}
                      className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-red-600 text-white flex items-center justify-center shadow-sm cursor-pointer"
                      aria-label="Remove image"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1F1214] mb-1">
                  {lang === 'bn' ? 'মন্তব্য (ঐচ্ছিক)' : 'Note (Optional)'}
                </label>
                <input
                  type="text"
                  value={depNote}
                  onChange={(e) => setDepNote(e.target.value)}
                  placeholder={lang === 'bn' ? 'সংক্ষিপ্ত নোট...' : 'Short note...'}
                  className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#DFCBCD] text-xs sm:text-sm font-medium text-[#1F1214]"
                />
              </div>

              <div className="flex gap-2 pt-1.5">
                <button
                  type="button"
                  onClick={() => setDepositOpen(false)}
                  className="flex-1 py-2.5 rounded-full border border-[#DFCBCD] text-xs sm:text-sm font-bold text-[#8C0D18] cursor-pointer"
                >
                  {lang === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-full bg-[#8C0D18] hover:bg-[#700912] text-white text-xs sm:text-sm font-bold cursor-pointer"
                >
                  {lang === 'bn' ? 'সাবমিট করুন' : 'Submit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Fullscreen Receipt Image Viewer */}
      {previewImg && (
        <div
          className="no-print fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewImg(null)}
        >
          <button
            type="button"
            onClick={() => setPreviewImg(null)}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
          <img
            src={previewImg}
            alt="Receipt document"
            className="max-w-full max-h-[85vh] rounded-2xl shadow-2xl border border-white/20 object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
};
