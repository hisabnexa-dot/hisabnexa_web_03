import React, { useMemo, useState } from 'react';
import {
  Search,
  FileText,
  Trash2,
  Download,
  Printer,
  Plus,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import {
  ActiveSession,
  InvoicePaymentStatus,
  Language,
  NavTab,
  Product,
  SaleInvoice,
  ShopSettings,
  StockInvoice,
} from '../types';
import { formatCount, formatMoney, formatUnitLabel, roundStockQty, TEXT, toLocalISODate } from '../data/translations';
import { downloadStockInvoicePdf } from '../services/pdfInvoiceService';
import { InvoicesSummaryHeader } from './InvoicesSummaryHeader';

interface StockInvoicesViewProps {
  lang: Language;
  stockInvoices: StockInvoice[];
  salesInvoices: SaleInvoice[];
  products?: Product[];
  session: ActiveSession;
  shopSettings: ShopSettings;
  onNavigate: (tab: NavTab) => void;
  onOpenStockPurchase: () => void;
  onOpenStockInvoice: (invoice: StockInvoice, autoPrint?: boolean) => void;
  onDeleteStockInvoice: (id: string) => void;
}

const PAGE_SIZE = 25;

export const StockInvoicesView: React.FC<StockInvoicesViewProps> = ({
  lang,
  stockInvoices,
  salesInvoices,
  products = [],
  session,
  shopSettings,
  onNavigate,
  onOpenStockPurchase,
  onOpenStockInvoice,
  onDeleteStockInvoice,
}) => {
  const t = TEXT[lang];
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | InvoicePaymentStatus>('all');
  const [supplierFilter, setSupplierFilter] = useState('');
  const [monthFilter, setMonthFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);

  const uniqueSuppliers = useMemo(() => {
    const names = new Set<string>();
    stockInvoices.forEach((inv) => {
      if (inv.supplierName) names.add(inv.supplierName);
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [stockInvoices]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stockInvoices.filter((inv) => {
      const pDate = toLocalISODate(inv.purchaseDate || inv.createdAt);
      if (statusFilter !== 'all' && inv.paymentStatus !== statusFilter) return false;
      if (supplierFilter && inv.supplierName !== supplierFilter) return false;
      if (monthFilter && !pDate.startsWith(monthFilter)) return false;
      if (fromDate && pDate < fromDate) return false;
      if (toDate && pDate > toDate) return false;
      if (q) {
        const itemHay = inv.items.map((i) => i.productName).join(' ');
        const hay = `${inv.invoiceNo} ${inv.supplierName} ${inv.supplierPhone} ${pDate} ${itemHay}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [stockInvoices, search, statusFilter, supplierFilter, monthFilter, fromDate, toDate]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, safePage]);

  const statusText = (st: InvoicePaymentStatus) => {
    if (st === 'paid') return lang === 'bn' ? 'পরিশোধিত' : 'Paid';
    if (st === 'partial') return lang === 'bn' ? 'আংশিক' : 'Partial';
    return lang === 'bn' ? 'বাকি' : 'Due';
  };

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#1F1214]">{t.stockInvoices}</h2>
          <p className="text-xs sm:text-sm text-[#7D6669]">
            {formatCount(filtered.length, lang)}{' '}
            {lang === 'bn' ? 'টি স্টক ক্রয় ইনভয়েস' : 'stock purchase invoices'}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenStockPurchase}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#8C0D18] hover:bg-[#700912] text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>{lang === 'bn' ? 'নতুন স্টক ক্রয়' : 'New Stock Purchase'}</span>
        </button>
      </div>

      <InvoicesSummaryHeader
        lang={lang}
        activeSection="stock-invoices"
        onSwitchSection={onNavigate}
        salesInvoices={salesInvoices}
        stockInvoices={stockInvoices}
      />

      {/* Filters */}
      <div className="bg-white border border-[#EFE3E4] rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-[#8C7577] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={
                lang === 'bn'
                  ? 'ইনভয়েস নং, সাপ্লায়ার বা পণ্যের নাম...'
                  : 'Search invoice no, supplier, or item...'
              }
              className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#FCF9F9] border border-[#EFE3E4] text-sm focus:outline-none focus:border-[#8C0D18]"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#FAF5F5] rounded-xl border border-[#EFE3E4]">
            {(
              [
                { id: 'all', bn: 'সব', en: 'All' },
                { id: 'paid', bn: 'পরিশোধিত', en: 'Paid' },
                { id: 'partial', bn: 'আংশিক', en: 'Partial' },
                { id: 'due', bn: 'বাকি', en: 'Due' },
              ] as const
            ).map((tab) => (
              <button
                type="button"
                key={tab.id}
                onClick={() => {
                  setStatusFilter(tab.id);
                  setPage(1);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  statusFilter === tab.id ? 'bg-[#8C0D18] text-white' : 'text-[#4B393B]'
                }`}
              >
                {lang === 'bn' ? tab.bn : tab.en}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <select
            value={supplierFilter}
            onChange={(e) => {
              setSupplierFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#EFE3E4] font-semibold text-[#4B393B]"
          >
            <option value="">{lang === 'bn' ? 'সব সাপ্লায়ার' : 'All Suppliers'}</option>
            {uniqueSuppliers.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>

          <input
            type="month"
            value={monthFilter}
            onChange={(e) => {
              setMonthFilter(e.target.value);
              setFromDate('');
              setToDate('');
              setPage(1);
            }}
            className="px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#EFE3E4] font-semibold text-[#4B393B]"
            title={lang === 'bn' ? 'মাস অনুযায়ী ফিল্টার' : 'Filter by month'}
          />

          <input
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setMonthFilter('');
              setPage(1);
            }}
            className="px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#EFE3E4]"
          />
          <span className="text-[#7D6669]">{lang === 'bn' ? 'থেকে' : 'to'}</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setMonthFilter('');
              setPage(1);
            }}
            className="px-3 py-2 rounded-xl bg-[#FCF9F9] border border-[#EFE3E4]"
          />

          {(supplierFilter || monthFilter || fromDate || toDate) && (
            <button
              type="button"
              onClick={() => {
                setSupplierFilter('');
                setMonthFilter('');
                setFromDate('');
                setToDate('');
                setPage(1);
              }}
              className="px-3 py-2 rounded-xl bg-[#FDF0F1] text-[#8C0D18] font-bold cursor-pointer"
            >
              {lang === 'bn' ? 'রিসেট' : 'Reset'}
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-[#EFE3E4] rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-14 text-center space-y-3">
            <div className="text-sm text-[#7D6669]">
              {lang === 'bn'
                ? 'কোনো স্টক ক্রয় ইনভয়েস পাওয়া যায়নি।'
                : 'No stock purchase invoices found.'}
            </div>
            <button
              type="button"
              onClick={onOpenStockPurchase}
              className="px-4 py-2 rounded-xl bg-[#8C0D18] text-white text-xs font-bold cursor-pointer"
            >
              + {lang === 'bn' ? 'স্টক ক্রয় যোগ করুন' : 'Create Stock Purchase'}
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-[#FDF0F1] text-[#8C0D18] text-xs font-bold border-b border-[#EFE3E4]">
                  <th className="py-3 px-4">{lang === 'bn' ? 'ইনভয়েস নং' : 'Invoice No'}</th>
                  <th className="py-3 px-4">{lang === 'bn' ? 'ক্রয়ের তারিখ' : 'Purchase Date'}</th>
                  <th className="py-3 px-4">{lang === 'bn' ? 'সাপ্লায়ার' : 'Supplier'}</th>
                  <th className="py-3 px-4">{lang === 'bn' ? 'পণ্য ও পরিমাণ' : 'Items & Qty'}</th>
                  <th className="py-3 px-4 text-right">{lang === 'bn' ? 'মোট ক্রয়' : 'Total'}</th>
                  <th className="py-3 px-4 text-right">{t.paid}</th>
                  <th className="py-3 px-4 text-right">{t.due}</th>
                  <th className="py-3 px-4">{lang === 'bn' ? 'অবস্থা' : 'Status'}</th>
                  <th className="py-3 px-4 text-right">{lang === 'bn' ? 'অ্যাকশন' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3E9EA]">
                {paginated.map((inv) => {
                  const totalQty = roundStockQty(
                    inv.items.reduce((s, it) => s + Math.max(0, Number(it.qty) || 0), 0)
                  );
                  const itemsSum = inv.items.reduce((s, it) => {
                    const qty = Math.max(0, Number(it.qty) || 0);
                    const unit = Number(it.unitPrice) || 0;
                    return s + (unit > 0 && qty > 0 ? unit * qty : Number(it.totalPrice) || 0);
                  }, 0);
                  const expectedTotal = Math.max(0, itemsSum - (Number(inv.discount) || 0));
                  const displayTotal =
                    itemsSum > 0 ? Math.max(Number(inv.totalAmount) || 0, expectedTotal) : Number(inv.totalAmount) || 0;
                  const displayPaid =
                    inv.paymentStatus === 'paid' && inv.dueAmount <= 0 && displayTotal > (Number(inv.paidAmount) || 0)
                      ? displayTotal
                      : Number(inv.paidAmount) || 0;
                  const displayDue = Math.max(0, displayTotal - displayPaid);
                  return (
                    <tr key={inv.id} className="hover:bg-[#FCF8F8]">
                      <td className="py-3 px-4 font-bold text-[#8C0D18] font-mono-num">
                        {inv.invoiceNo}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#4B393B] font-mono-num">
                        {inv.purchaseDate}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#1F1214]">{inv.supplierName}</div>
                        <div className="text-xs text-[#7D6669]">{inv.supplierPhone || '-'}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#4B393B] max-w-[280px]">
                        <div className="space-y-0.5">
                          {inv.items.slice(0, 3).map((it) => {
                            const qty = Math.max(0, Number(it.qty) || 0);
                            const unit = Number(it.unitPrice) || (qty > 0 ? (Number(it.totalPrice) || 0) / qty : 0);
                            const lineTotal = unit > 0 && qty > 0 ? unit * qty : Number(it.totalPrice) || 0;
                            return (
                              <div key={it.id} className="truncate">
                                <span className="font-semibold text-[#1F1214]">{it.productName}</span>
                                <span className="text-[#7D6669] tabular-nums ml-1">
                                  ({formatMoney(unit, lang)} × {formatCount(qty, lang)} {formatUnitLabel(it.unit, lang)} = {formatMoney(lineTotal, lang)})
                                </span>
                              </div>
                            );
                          })}
                          {inv.items.length > 3 && (
                            <div className="text-[11px] font-semibold text-[#8C0D18]">
                              +{formatCount(inv.items.length - 3, lang)} {lang === 'bn' ? 'আরো আইটেম' : 'more items'}
                            </div>
                          )}
                        </div>
                        <div className="text-[11px] text-[#7D6669] tabular-nums mt-0.5">
                          {formatCount(inv.items.length, lang)}{' '}
                          {lang === 'bn' ? 'আইটেম' : 'items'} · {formatCount(totalQty, lang)}{' '}
                          {lang === 'bn' ? 'পিস' : 'qty'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-extrabold tabular-nums">
                        {formatMoney(displayTotal, lang)}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums">
                        <div className="font-semibold text-emerald-700">
                          {formatMoney(displayPaid, lang)}
                        </div>
                        {inv.paymentStatus === 'paid' && totalQty > 0 && (
                          <div className="text-[10px] text-[#7D6669]">
                            {formatCount(totalQty, lang)} {lang === 'bn' ? 'পিস' : 'pcs'}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold tabular-nums">
                        <span className={displayDue > 0 ? 'text-red-600' : 'text-[#7D6669]'}>
                          {formatMoney(displayDue, lang)}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs font-bold whitespace-nowrap">
                        <span
                          className={
                            inv.paymentStatus === 'paid'
                              ? 'text-emerald-700'
                              : inv.paymentStatus === 'partial'
                              ? 'text-amber-700'
                              : 'text-red-600'
                          }
                        >
                          {statusText(inv.paymentStatus)}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onOpenStockInvoice(inv, false)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FDF0F1] text-[#8C0D18] hover:bg-[#FBE4E6] text-xs font-bold cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>{lang === 'bn' ? 'দেখুন' : 'View'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadStockInvoicePdf(inv, shopSettings, lang, products)}
                            className="p-1.5 rounded-lg hover:bg-emerald-50 text-emerald-700 cursor-pointer"
                            title={lang === 'bn' ? 'PDF ডাউনলোড' : 'Download PDF'}
                          >
                            <Download className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenStockInvoice(inv, true)}
                            className="p-1.5 rounded-lg hover:bg-[#FAF5F5] text-[#4B393B] cursor-pointer"
                            title={lang === 'bn' ? 'প্রিন্ট' : 'Print'}
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          {session.role === 'owner' && (
                            <button
                              type="button"
                              onClick={() => onDeleteStockInvoice(inv.id)}
                              className="p-1.5 rounded-lg hover:bg-red-50 text-[#7D6669] hover:text-red-600 cursor-pointer"
                              title={lang === 'bn' ? 'মুছে ফেলুন' : 'Delete'}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-[#EFE3E4] flex items-center justify-between text-xs text-[#4B393B]">
            <span className="tabular-nums">
              {lang === 'bn'
                ? `পৃষ্ঠা ${formatCount(safePage, lang)} / ${formatCount(totalPages, lang)}`
                : `Page ${safePage} of ${totalPages}`}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded-lg border border-[#EFE3E4] disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="p-1.5 rounded-lg border border-[#EFE3E4] disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
