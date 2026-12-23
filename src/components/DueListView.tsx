import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  FileText,
  HandCoins,
  Phone,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { Customer, Language, PaymentMethod, SaleInvoice } from '../types';
import {
  formatCount,
  formatDisplayDate,
  formatMoney,
  getInvoiceProductSummary,
  getTodayISO,
  roundMoney,
} from '../data/translations';

export interface CollectDuePayload {
  customerKey: string;
  customerId?: string;
  customerName: string;
  customerPhone: string;
  amount: number;
  method: PaymentMethod;
  date: string;
  note: string;
  dueInvoiceIds: string[];
}

interface DueListViewProps {
  lang: Language;
  customers: Customer[];
  invoices: SaleInvoice[];
  onBack: () => void;
  onOpenAddDue: () => void;
  onCollectDue: (payload: CollectDuePayload) => Promise<void> | void;
  onOpenInvoice: (invoice: SaleInvoice, autoPrint?: boolean) => void;
}

interface DueCustomerRow {
  key: string;
  customerId?: string;
  name: string;
  phone: string;
  address: string;
  dueAmount: number;
  dueInvoices: SaleInvoice[];
  latestDate: string;
}

const normalizePhoneKey = (phone?: string): string => {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.length > 11 ? digits.slice(-11) : digits;
};

const isWalkInName = (name?: string): boolean => {
  const n = String(name || '').trim().toLowerCase();
  return (
    !n ||
    n === 'walk-in customer' ||
    n === 'walk-in' ||
    n === 'খুচরা কাস্টমার' ||
    n === 'নগদ কাস্টমার' ||
    n === 'customer'
  );
};

export const DueListView: React.FC<DueListViewProps> = ({
  lang,
  customers,
  invoices,
  onBack,
  onOpenAddDue,
  onCollectDue,
  onOpenInvoice,
}) => {
  const [search, setSearch] = useState('');
  const [selectedRow, setSelectedRow] = useState<DueCustomerRow | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('CASH');
  const [payDate, setPayDate] = useState(getTodayISO());
  const [payNote, setPayNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const dueRows = useMemo<DueCustomerRow[]>(() => {
    const map = new Map<
      string,
      {
        key: string;
        customerId?: string;
        name: string;
        phone: string;
        address: string;
        recordDue: number;
        dueInvoices: SaleInvoice[];
        latestDate: string;
      }
    >();

    const keyById = new Map<string, string>();
    const keyByPhone = new Map<string, string>();
    const keyByName = new Map<string, string>();

    customers.forEach((c) => {
      const idKey = String(c.id || '').trim().toLowerCase();
      const phoneKey = normalizePhoneKey(c.phone);
      const nameKey = isWalkInName(c.name) ? '' : c.name.trim().toLowerCase();
      const canonical = phoneKey || idKey || nameKey;
      if (!canonical) return;

      if (idKey) keyById.set(idKey, canonical);
      if (phoneKey) keyByPhone.set(phoneKey, canonical);
      if (nameKey && !keyByName.has(nameKey)) keyByName.set(nameKey, canonical);

      const existing = map.get(canonical);
      if (existing) {
        existing.recordDue = Math.max(existing.recordDue, roundMoney(c.totalDue || 0));
        if (!existing.customerId && c.id) existing.customerId = c.id;
        if ((!existing.phone || existing.phone === '-') && c.phone) existing.phone = c.phone;
        if (!existing.address && c.address) existing.address = c.address;
      } else {
        map.set(canonical, {
          key: canonical,
          customerId: c.id,
          name: c.name || (lang === 'bn' ? 'কাস্টমার' : 'Customer'),
          phone: c.phone && c.phone !== '-' ? c.phone : '',
          address: c.address || '',
          recordDue: roundMoney(Math.max(0, c.totalDue || 0)),
          dueInvoices: [],
          latestDate: c.createdAt ? c.createdAt.slice(0, 10) : '',
        });
      }
    });

    invoices.forEach((inv) => {
      if ((inv.dueAmount || 0) <= 0) return;
      const cid = inv.customerId ? String(inv.customerId).trim().toLowerCase() : '';
      const phoneKey = normalizePhoneKey(inv.customerPhone);
      const nameRaw = (inv.customerName || '').trim();
      const nameKey = isWalkInName(nameRaw) ? '' : nameRaw.toLowerCase();

      const matchedKey =
        (cid && keyById.get(cid)) ||
        (phoneKey && keyByPhone.get(phoneKey)) ||
        (nameKey && keyByName.get(nameKey)) ||
        phoneKey ||
        cid ||
        (isWalkInName(nameRaw) ? `walkin:${inv.id}` : nameKey);

      const existing = map.get(matchedKey);
      if (existing) {
        existing.dueInvoices.push(inv);
        if (!existing.phone && inv.customerPhone && inv.customerPhone !== '-') {
          existing.phone = inv.customerPhone;
        }
        if (!existing.address && inv.customerAddress) existing.address = inv.customerAddress;
        if (inv.saleDate && inv.saleDate > existing.latestDate) existing.latestDate = inv.saleDate;
      } else {
        if (nameKey && !keyByName.has(nameKey)) keyByName.set(nameKey, matchedKey);
        if (phoneKey && !keyByPhone.has(phoneKey)) keyByPhone.set(phoneKey, matchedKey);
        map.set(matchedKey, {
          key: matchedKey,
          customerId: inv.customerId || undefined,
          name: nameRaw || (lang === 'bn' ? 'খুচরা কাস্টমার' : 'Walk-in Customer'),
          phone: inv.customerPhone && inv.customerPhone !== '-' ? inv.customerPhone : '',
          address: inv.customerAddress || '',
          recordDue: 0,
          dueInvoices: [inv],
          latestDate: inv.saleDate || '',
        });
      }
    });

    return Array.from(map.values())
      .map((entry) => {
        const sortedDueInvs = [...entry.dueInvoices].sort((a, b) =>
          (a.saleDate || a.createdAt).localeCompare(b.saleDate || b.createdAt)
        );
        const invDue = roundMoney(
          sortedDueInvs.reduce((s, inv) => s + Math.max(0, Number(inv.dueAmount) || 0), 0)
        );
        const dueAmount = roundMoney(Math.max(invDue, entry.recordDue));
        return {
          key: entry.key,
          customerId: entry.customerId,
          name: entry.name,
          phone: entry.phone,
          address: entry.address,
          dueAmount,
          dueInvoices: sortedDueInvs,
          latestDate: entry.latestDate,
        };
      })
      .filter((r) => r.dueAmount > 0.01)
      .sort((a, b) => b.dueAmount - a.dueAmount);
  }, [customers, invoices, lang]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return dueRows;
    return dueRows.filter((r) => {
      const invNos = r.dueInvoices.map((i) => i.invoiceNo).join(' ');
      return `${r.name} ${r.phone} ${r.address} ${invNos}`.toLowerCase().includes(q);
    });
  }, [dueRows, search]);

  const totals = useMemo(() => {
    const totalDue = roundMoney(filtered.reduce((s, r) => s + r.dueAmount, 0));
    const totalInvoices = filtered.reduce((s, r) => s + r.dueInvoices.length, 0);
    return {
      totalDue,
      customerCount: filtered.length,
      totalInvoices,
    };
  }, [filtered]);

  const openPayModal = (row: DueCustomerRow) => {
    setSelectedRow(row);
    setPayAmount(String(row.dueAmount));
    setPayMethod('CASH');
    setPayDate(getTodayISO());
    setPayNote('');
  };

  const parsedPayAmount = roundMoney(Math.max(0, Number(payAmount) || 0));
  const remainingAfterPay = selectedRow
    ? roundMoney(Math.max(0, selectedRow.dueAmount - parsedPayAmount))
    : 0;
  const isFullPay = selectedRow ? parsedPayAmount >= selectedRow.dueAmount && parsedPayAmount > 0 : false;

  const handleConfirmPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRow || parsedPayAmount <= 0 || submitting) return;
    setSubmitting(true);
    try {
      await onCollectDue({
        customerKey: selectedRow.key,
        customerId: selectedRow.customerId,
        customerName: selectedRow.name,
        customerPhone: selectedRow.phone,
        amount: Math.min(parsedPayAmount, selectedRow.dueAmount),
        method: payMethod,
        date: payDate || getTodayISO(),
        note: payNote.trim(),
        dueInvoiceIds: selectedRow.dueInvoices.map((i) => i.id),
      });
      setSelectedRow(null);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-3.5">
      {/* Theme-matched Compact Top Header + Summary */}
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
                {lang === 'bn' ? 'বাকি লিস্ট' : 'Due List'}
              </h2>
              <p className="text-[11px] font-medium text-white/85 truncate">
                {lang === 'bn'
                  ? 'বাকির উপর ক্লিক করে পরিশোধ করুন'
                  : 'Click any due to collect payment'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenAddDue}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-[#FAF0F1] text-[#8C0D18] text-xs font-extrabold cursor-pointer whitespace-nowrap shadow-xs transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{lang === 'bn' ? 'নতুন বাকি' : 'Add Due'}</span>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="bg-black/15 border border-white/15 rounded-xl px-3 py-2">
            <div className="text-[11px] font-semibold text-white/90 truncate">
              {lang === 'bn' ? 'মোট বাকি' : 'Total Due'}
            </div>
            <div className="text-base sm:text-lg font-extrabold text-white tabular-nums leading-snug">
              {formatMoney(totals.totalDue, lang)}
            </div>
          </div>
          <div className="bg-black/15 border border-white/15 rounded-xl px-3 py-2">
            <div className="text-[11px] font-semibold text-white/90 truncate">
              {lang === 'bn' ? 'বাকি কাস্টমার' : 'Customers'}
            </div>
            <div className="text-base sm:text-lg font-extrabold text-white tabular-nums leading-snug">
              {formatCount(totals.customerCount, lang)}
            </div>
          </div>
          <div className="bg-black/15 border border-white/15 rounded-xl px-3 py-2">
            <div className="text-[11px] font-semibold text-white/90 truncate">
              {lang === 'bn' ? 'বাকি ইনভয়েস' : 'Invoices'}
            </div>
            <div className="text-base sm:text-lg font-extrabold text-white tabular-nums leading-snug">
              {formatCount(totals.totalInvoices, lang)}
            </div>
          </div>
        </div>
      </section>

      {/* Compact Search Bar */}
      <section className="bg-white border border-[#E5D3D5] rounded-2xl p-2.5 sm:p-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#4B3538] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              lang === 'bn'
                ? 'নাম, মোবাইল বা ইনভয়েস নং খুঁজুন...'
                : 'Search name, phone, or invoice no...'
            }
            className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-[#FCF9F9] border border-[#DFCBCD] text-xs sm:text-sm font-medium text-[#1F1214] placeholder:text-[#6B5054] focus:outline-none focus:border-[#8C0D18]"
          />
        </div>
      </section>

      {/* Dedicated Scrollable Due List Table */}
      <section className="bg-white border border-[#E5D3D5] rounded-2xl overflow-hidden shadow-xs">
        <div className="px-3.5 py-2 bg-[#FDF0F1] border-b border-[#E5D3D5] flex items-center justify-between">
          <h3 className="text-xs font-extrabold text-[#1F1214] flex items-center gap-1.5">
            <HandCoins className="w-3.5 h-3.5 text-[#8C0D18]" />
            <span>{lang === 'bn' ? 'বাকির তালিকা' : 'Active Dues'}</span>
          </h3>
          <span className="text-[11px] font-bold text-[#8C0D18] tabular-nums">
            {formatCount(filtered.length, lang)} {lang === 'bn' ? 'জন' : 'due'}
          </span>
        </div>

        {filtered.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
            <div className="text-sm font-bold text-[#1F1214]">
              {lang === 'bn' ? 'কোনো বাকি নেই!' : 'No pending dues!'}
            </div>
            <p className="text-xs text-[#5A4044]">
              {lang === 'bn'
                ? 'সব কাস্টমারের হিসাব পরিশোধিত রয়েছে।'
                : 'All customer balances are settled.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto overflow-y-auto max-h-[60vh] scroll-smooth">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="sticky top-0 z-10 bg-[#FDF0F1] shadow-[0_1px_0_0_#E5D3D5]">
                <tr className="text-[#8C0D18] text-xs font-extrabold">
                  <th className="py-2.5 px-3.5 whitespace-nowrap">{lang === 'bn' ? 'কাস্টমার' : 'Customer'}</th>
                  <th className="py-2.5 px-3.5 whitespace-nowrap">{lang === 'bn' ? 'মোবাইল' : 'Phone'}</th>
                  <th className="py-2.5 px-3.5 whitespace-nowrap hidden sm:table-cell">{lang === 'bn' ? 'সর্বশেষ তারিখ' : 'Last Date'}</th>
                  <th className="py-2.5 px-3.5 text-right whitespace-nowrap">{lang === 'bn' ? 'বাকি পরিমাণ' : 'Due Amount'}</th>
                  <th className="py-2.5 px-3.5 text-right whitespace-nowrap">{lang === 'bn' ? 'পরিশোধ' : 'Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8D8DA]">
                {filtered.map((row) => (
                  <tr
                    key={row.key}
                    onClick={() => openPayModal(row)}
                    className="hover:bg-[#FDF0F1] cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 px-3.5">
                      <div className="font-bold text-[#1F1214] text-sm">{row.name}</div>
                      {row.dueInvoices.length > 0 && (
                        <div className="text-[11px] font-medium text-[#5A4044] tabular-nums">
                          {formatCount(row.dueInvoices.length, lang)}{' '}
                          {lang === 'bn' ? 'টি বাকি ইনভয়েস' : 'due invoices'}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3.5 font-mono-num text-xs font-semibold text-[#2A191B] whitespace-nowrap">
                      {row.phone || '-'}
                    </td>
                    <td className="py-2.5 px-3.5 text-xs font-semibold text-[#3A2729] whitespace-nowrap hidden sm:table-cell">
                      {row.latestDate ? formatDisplayDate(row.latestDate, lang) : '-'}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-extrabold text-red-600 tabular-nums whitespace-nowrap">
                      {formatMoney(row.dueAmount, lang)}
                    </td>
                    <td
                      className="py-2.5 px-3.5 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => openPayModal(row)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#8C0D18] hover:bg-[#700912] text-white text-xs font-bold cursor-pointer transition-colors"
                      >
                        <HandCoins className="w-3.5 h-3.5" />
                        <span>{lang === 'bn' ? 'পরিশোধ' : 'Pay'}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Due Payment Modal */}
      {selectedRow && (
        <div
          className="no-print fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedRow(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-3xl border border-[#E5D3D5] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-[#8C0D18] text-white flex items-center justify-between shrink-0">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-bold truncate">
                  {lang === 'bn' ? 'বাকি পরিশোধ' : 'Collect Due Payment'}
                </h3>
                <p className="text-[11px] text-white/85 truncate flex items-center gap-1.5 mt-0.5">
                  <span className="font-semibold">{selectedRow.name}</span>
                  {selectedRow.phone && (
                    <>
                      <span>·</span>
                      <Phone className="w-3 h-3" />
                      <span className="font-mono-num">{selectedRow.phone}</span>
                    </>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRow(null)}
                className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmPay} className="p-5 space-y-3.5 overflow-y-auto flex-1">
              <div className="bg-[#FDF0F1] border border-[#EED3D5] rounded-2xl px-4 py-3 flex items-center justify-between">
                <span className="text-xs font-bold text-[#3A2729]">
                  {lang === 'bn' ? 'মোট বাকি আছে' : 'Total Due'}
                </span>
                <span className="text-xl font-extrabold text-red-600 tabular-nums">
                  {formatMoney(selectedRow.dueAmount, lang)}
                </span>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-[#1F1214]">
                    {lang === 'bn' ? 'পরিশোধের পরিমাণ (৳) *' : 'Payment Amount (৳) *'}
                  </label>
                  <button
                    type="button"
                    onClick={() => setPayAmount(String(selectedRow.dueAmount))}
                    className="text-[11px] font-bold text-[#8C0D18] hover:underline cursor-pointer"
                  >
                    {lang === 'bn' ? 'পূর্ণ পরিশোধ' : 'Full Pay'}
                  </button>
                </div>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  max={selectedRow.dueAmount}
                  required
                  autoFocus
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  placeholder="0"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FCF9F9] border border-[#DFCBCD] text-base font-extrabold text-[#1F1214] tabular-nums focus:outline-none focus:border-[#8C0D18]"
                />
              </div>

              {parsedPayAmount > 0 && (
                <div
                  className={`rounded-xl px-3.5 py-2 text-xs font-bold flex items-center justify-between ${
                    isFullPay
                      ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                      : 'bg-amber-50 border border-amber-200 text-amber-800'
                  }`}
                >
                  {isFullPay ? (
                    <span className="inline-flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      {lang === 'bn' ? 'সম্পূর্ণ পরিশোধ হয়ে যাবে' : 'Will be marked Fully Paid'}
                    </span>
                  ) : (
                    <>
                      <span>{lang === 'bn' ? 'পরিশোধের পর বাকি থাকবে' : 'Remaining Due'}</span>
                      <span className="tabular-nums text-sm font-extrabold">
                        {formatMoney(remainingAfterPay, lang)}
                      </span>
                    </>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#1F1214] mb-1">
                    {lang === 'bn' ? 'তারিখ' : 'Date'}
                  </label>
                  <input
                    type="date"
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#DFCBCD] text-xs font-semibold text-[#1F1214]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#1F1214] mb-1">
                    {lang === 'bn' ? 'নোট (ঐচ্ছিক)' : 'Note (Optional)'}
                  </label>
                  <input
                    type="text"
                    value={payNote}
                    onChange={(e) => setPayNote(e.target.value)}
                    placeholder={lang === 'bn' ? 'যেমন: নগদ জমা' : 'e.g. Paid cash'}
                    className="w-full px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#DFCBCD] text-xs font-medium text-[#1F1214]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1F1214] mb-1.5">
                  {lang === 'bn' ? 'পেমেন্ট মাধ্যম' : 'Payment Method'}
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(['CASH', 'BKASH', 'NAGAD', 'CARD', 'BANK'] as PaymentMethod[]).map((pm) => (
                    <button
                      type="button"
                      key={pm}
                      onClick={() => setPayMethod(pm)}
                      className={`px-3 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
                        payMethod === pm
                          ? 'bg-[#8C0D18] text-white border-[#8C0D18]'
                          : 'bg-white text-[#1F1214] border-[#DFCBCD]'
                      }`}
                    >
                      {pm}
                    </button>
                  ))}
                </div>
              </div>

              {selectedRow.dueInvoices.length > 0 && (
                <div className="pt-1 space-y-1.5">
                  <div className="text-[11px] font-bold text-[#5A4044]">
                    {lang === 'bn' ? 'সংশ্লিষ্ট বাকি ইনভয়েস' : 'Linked Due Invoices'}
                  </div>
                  <div className="space-y-1 max-h-32 overflow-y-auto">
                    {selectedRow.dueInvoices.map((inv) => {
                      const summary = getInvoiceProductSummary(inv, lang);
                      return (
                        <button
                          key={inv.id}
                          type="button"
                          onClick={() => onOpenInvoice(inv, false)}
                          className="w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[#FAF7F7] hover:bg-[#FDF0F1] border border-[#EFE3E4] text-left cursor-pointer text-xs"
                        >
                          <div className="min-w-0 flex items-center gap-1.5">
                            <FileText className="w-3.5 h-3.5 text-[#8C0D18] shrink-0" />
                            <span className="font-mono-num font-bold text-[#8C0D18]">
                              {inv.invoiceNo}
                            </span>
                            <span className="text-[#3A2729] truncate">{summary.title}</span>
                          </div>
                          <span className="font-extrabold text-red-600 tabular-nums shrink-0">
                            {formatMoney(inv.dueAmount, lang)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedRow(null)}
                  className="flex-1 py-2.5 rounded-full border border-[#DFCBCD] text-xs sm:text-sm font-bold text-[#8C0D18] cursor-pointer"
                >
                  {lang === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={submitting || parsedPayAmount <= 0}
                  className="flex-1 py-2.5 rounded-full bg-[#8C0D18] hover:bg-[#700912] disabled:opacity-50 text-white text-xs sm:text-sm font-bold cursor-pointer"
                >
                  {submitting
                    ? lang === 'bn'
                      ? 'প্রসেস হচ্ছে...'
                      : 'Processing...'
                    : lang === 'bn'
                    ? 'পরিশোধ করুন'
                    : 'Confirm Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
