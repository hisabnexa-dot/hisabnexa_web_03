import React from 'react';
import {
  X,
  Receipt,
  Calendar,
  CreditCard,
  Tag,
  FileText,
  ArrowRight,
  Bell,
  Clock,
  Smartphone,
  Monitor,
} from 'lucide-react';
import { AppNotification, Expense, ExpenseCategory, Language } from '../types';
import { formatDisplayDate, formatMoney } from '../data/translations';

interface NotificationDetailModalProps {
  lang: Language;
  expense: Expense | null;
  notification: AppNotification | null;
  detailsLabel?: string;
  onClose: () => void;
  onViewDetails?: () => void;
}

const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, { bn: string; en: string }> = {
  rent: { bn: 'দোকান ভাড়া', en: 'Rent' },
  utilities: { bn: 'বিদ্যুৎ / বিল', en: 'Utilities' },
  salary: { bn: 'বেতন', en: 'Salary' },
  transport: { bn: 'যাতায়াত / পরিবহন', en: 'Transport' },
  maintenance: { bn: 'মেরামত / রক্ষণাবেক্ষণ', en: 'Maintenance' },
  marketing: { bn: 'মার্কেটিং / বিজ্ঞাপন', en: 'Marketing' },
  stock_purchase: { bn: 'স্টক ক্রয়', en: 'Stock Purchase' },
  other: { bn: 'অন্যান্য খরচ', en: 'Other' },
};

const PAYMENT_LABELS: Record<string, { bn: string; en: string }> = {
  CASH: { bn: 'নগদ (Cash)', en: 'Cash' },
  BKASH: { bn: 'বিকাশ (bKash)', en: 'bKash' },
  NAGAD: { bn: 'নগদ অ্যাপ (Nagad)', en: 'Nagad' },
  CARD: { bn: 'কার্ড', en: 'Card' },
  BANK: { bn: 'ব্যাংক', en: 'Bank' },
  DUE: { bn: 'বাকি', en: 'Due' },
};

function formatDateTime(iso: string | undefined, lang: Language): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return d.toLocaleString(lang === 'bn' ? 'bn-BD' : 'en-US', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return d.toLocaleString();
  }
}

export const NotificationDetailModal: React.FC<NotificationDetailModalProps> = ({
  lang,
  expense,
  notification,
  detailsLabel,
  onClose,
  onViewDetails,
}) => {
  if (!expense && !notification) return null;

  const isExpenseMode = Boolean(expense || notification?.type === 'expense');
  const categoryMeta = expense ? EXPENSE_CATEGORY_LABELS[expense.category] || EXPENSE_CATEGORY_LABELS.other : null;
  const paymentMeta = expense ? PAYMENT_LABELS[expense.paymentMethod] || { bn: expense.paymentMethod, en: expense.paymentMethod } : null;

  return (
    <div
      className="no-print fixed inset-0 z-[75] bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white rounded-2xl border border-[#EFE3E4] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header (Close X placed cleanly on the RIGHT side) */}
        <div
          className={`px-5 py-4 flex items-center justify-between gap-3 ${
            isExpenseMode ? 'bg-rose-50 border-b border-rose-100' : 'bg-[#FAF5F5] border-b border-[#EFE3E4]'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isExpenseMode ? 'bg-rose-600 text-white' : 'bg-[#8C0D18] text-white'
              }`}
            >
              {isExpenseMode ? <Receipt className="w-5 h-5" /> : <Bell className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-extrabold text-[#1F1214] truncate">
                {isExpenseMode
                  ? lang === 'bn'
                    ? 'খরচের বিবরণ'
                    : 'Expense Details'
                  : lang === 'bn'
                  ? 'নোটিফিকেশন বিবরণ'
                  : 'Notification Details'}
              </h3>
              {notification && (
                <div className="flex items-center gap-1.5 text-[11px] text-[#6E5659] mt-0.5">
                  {notification.source === 'mobile' ? (
                    <Smartphone className="w-3 h-3" />
                  ) : (
                    <Monitor className="w-3 h-3" />
                  )}
                  <span>
                    {notification.source === 'mobile'
                      ? lang === 'bn'
                        ? 'মোবাইল অ্যাপ'
                        : 'Mobile App'
                      : lang === 'bn'
                      ? 'ওয়েব'
                      : 'Web'}
                  </span>
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white border border-[#E5D6D7] hover:bg-[#FDF0F1] text-[#3B2A2C] hover:text-[#8C0D18] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            aria-label={lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {expense ? (
            <>
              <div className="rounded-2xl bg-rose-50/70 border border-rose-100 p-4 text-center">
                <div className="text-xs font-bold text-rose-700 uppercase tracking-wide">
                  {lang === 'bn' ? 'মোট খরচ' : 'Total Expense'}
                </div>
                <div className="text-3xl font-extrabold text-rose-800 font-mono-num mt-1 tabular-nums">
                  {formatMoney(expense.amount, lang)}
                </div>
                <div className="text-sm font-bold text-[#1F1214] mt-1.5">
                  {expense.name || (lang === 'bn' ? 'খরচ' : 'Expense')}
                </div>
              </div>

              <div className="rounded-xl border border-[#EFE3E4] divide-y divide-[#F3E9EA] text-sm">
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6E5659]">
                    <Calendar className="w-3.5 h-3.5" />
                    {lang === 'bn' ? 'তারিখ' : 'Date'}
                  </span>
                  <span className="font-bold text-[#1F1214] tabular-nums">
                    {formatDisplayDate(expense.expenseDate, lang)}
                  </span>
                </div>

                {categoryMeta && (
                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6E5659]">
                      <Tag className="w-3.5 h-3.5" />
                      {lang === 'bn' ? 'খাত / ধরন' : 'Category'}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                      {categoryMeta[lang]}
                    </span>
                  </div>
                )}

                {paymentMeta && (
                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6E5659]">
                      <CreditCard className="w-3.5 h-3.5" />
                      {lang === 'bn' ? 'পেমেন্ট মাধ্যম' : 'Payment Method'}
                    </span>
                    <span className="font-bold text-[#1F1214] text-xs">
                      {paymentMeta[lang]}
                    </span>
                  </div>
                )}

                {expense.createdAt && (
                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6E5659]">
                      <Clock className="w-3.5 h-3.5" />
                      {lang === 'bn' ? 'সময়' : 'Time'}
                    </span>
                    <span className="text-xs font-semibold text-[#543F42] font-mono-num">
                      {formatDateTime(expense.createdAt, lang)}
                    </span>
                  </div>
                )}
              </div>

              {expense.description && (
                <div className="rounded-xl bg-[#FAF7F7] border border-[#EFE3E4] p-3.5">
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#6E5659] mb-1">
                    <FileText className="w-3.5 h-3.5" />
                    {lang === 'bn' ? 'নোট / বিবরণ' : 'Note / Description'}
                  </div>
                  <p className="text-xs text-[#3B2A2C] leading-relaxed break-words">
                    {expense.description}
                  </p>
                </div>
              )}
            </>
          ) : notification ? (
            <div className="space-y-3">
              <div className="text-base font-extrabold text-[#1F1214] leading-snug">
                {notification.title}
              </div>
              {notification.message && (
                <div className="rounded-xl bg-[#FAF7F7] border border-[#EFE3E4] p-3.5 text-sm text-[#3B2A2C] leading-relaxed break-words">
                  {notification.message}
                </div>
              )}
              <div className="flex items-center gap-1.5 text-xs text-[#6E5659] font-mono-num">
                <Clock className="w-3.5 h-3.5" />
                <span>{formatDateTime(notification.timestamp, lang)}</span>
              </div>
            </div>
          ) : null}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-[#FAF7F7] border-t border-[#EFE3E4] flex items-center gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 px-4 py-2.5 rounded-xl border border-[#DFCFD1] bg-white hover:bg-[#F7EFEF] text-[#3B2A2C] text-xs font-bold cursor-pointer transition-colors"
          >
            {lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
          </button>
          {onViewDetails && (
            <button
              type="button"
              onClick={() => {
                onViewDetails();
                onClose();
              }}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#8C0D18] hover:bg-[#6E0912] text-white text-xs font-extrabold cursor-pointer transition-colors shadow-xs"
            >
              <span>
                {detailsLabel || (lang === 'bn' ? 'বিস্তারিত দেখুন' : 'View Details')}
              </span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
