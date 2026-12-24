import React, { useMemo, useState } from 'react';
import {
  Bell,
  ArrowLeft,
  Trash2,
  ShoppingCart,
  PackagePlus,
  Boxes,
  Edit3,
  Receipt,
  CheckCheck,
  Smartphone,
  Monitor,
  ChevronRight,
} from 'lucide-react';
import { AppNotification, AppNotificationType, Language } from '../types';
import { formatCount } from '../data/translations';

interface NotificationsViewProps {
  lang: Language;
  notifications: AppNotification[];
  onBack: () => void;
  onClearAll: () => void;
  onOpenNotification: (n: AppNotification) => void;
}

type FilterKey = 'all' | 'sales' | 'stock' | 'other';

function formatRelativeTime(iso: string, lang: Language): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) {
    return lang === 'bn' ? 'এইমাত্র' : 'Just now';
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return lang === 'bn' ? `${formatCount(diffMin, lang)} মিনিট আগে` : `${diffMin}m ago`;
  }
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) {
    return lang === 'bn' ? `${formatCount(diffHr, lang)} ঘণ্টা আগে` : `${diffHr}h ago`;
  }
  try {
    return date.toLocaleString(lang === 'bn' ? 'bn-BD' : 'en-US', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return date.toLocaleDateString();
  }
}

function getTypeMeta(type: AppNotificationType, lang: Language) {
  switch (type) {
    case 'sale':
      return {
        icon: ShoppingCart,
        iconBg: 'bg-[#FDF0F1]',
        iconColor: 'text-[#8C0D18]',
        label: lang === 'bn' ? 'বিক্রয়' : 'Sale',
        badgeClass: 'bg-[#FDF0F1] text-[#8C0D18] border-[#E8CFD2]',
      };
    case 'stock_invoice':
      return {
        icon: PackagePlus,
        iconBg: 'bg-emerald-50',
        iconColor: 'text-emerald-700',
        label: lang === 'bn' ? 'স্টক ইনভয়েস' : 'Stock Invoice',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
    case 'product_added':
      return {
        icon: Boxes,
        iconBg: 'bg-blue-50',
        iconColor: 'text-blue-700',
        label: lang === 'bn' ? 'নতুন পণ্য' : 'New Product',
        badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
      };
    case 'stock_update':
      return {
        icon: Boxes,
        iconBg: 'bg-amber-50',
        iconColor: 'text-amber-700',
        label: lang === 'bn' ? 'স্টক আপডেট' : 'Stock Update',
        badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
      };
    case 'product_updated':
      return {
        icon: Edit3,
        iconBg: 'bg-purple-50',
        iconColor: 'text-purple-700',
        label: lang === 'bn' ? 'পণ্য পরিবর্তন' : 'Product Updated',
        badgeClass: 'bg-purple-50 text-purple-700 border-purple-200',
      };
    case 'expense':
      return {
        icon: Receipt,
        iconBg: 'bg-rose-50',
        iconColor: 'text-rose-700',
        label: lang === 'bn' ? 'খরচ' : 'Expense',
        badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
      };
  }
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  lang,
  notifications,
  onBack,
  onClearAll,
  onOpenNotification,
}) => {
  const [filter, setFilter] = useState<FilterKey>('all');

  const counts = useMemo(() => {
    let sales = 0;
    let stock = 0;
    let other = 0;
    for (const n of notifications) {
      if (n.type === 'sale') sales++;
      else if (
        n.type === 'stock_invoice' ||
        n.type === 'stock_update' ||
        n.type === 'product_added' ||
        n.type === 'product_updated'
      ) {
        stock++;
      } else {
        other++;
      }
    }
    return { all: notifications.length, sales, stock, other };
  }, [notifications]);

  const filtered = useMemo(() => {
    const base =
      filter === 'all'
        ? notifications
        : filter === 'sales'
        ? notifications.filter((n) => n.type === 'sale')
        : filter === 'stock'
        ? notifications.filter(
            (n) =>
              n.type === 'stock_invoice' ||
              n.type === 'stock_update' ||
              n.type === 'product_added' ||
              n.type === 'product_updated'
          )
        : notifications.filter((n) => n.type === 'expense');

    return [...base].sort((a, b) => {
      const tb = new Date(b.timestamp).getTime();
      const ta = new Date(a.timestamp).getTime();
      return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
    });
  }, [notifications, filter]);

  const filterTabs: { key: FilterKey; label: string; count: number }[] = [
    { key: 'all', label: lang === 'bn' ? 'সব' : 'All', count: counts.all },
    { key: 'sales', label: lang === 'bn' ? 'বিক্রি' : 'Sales', count: counts.sales },
    { key: 'stock', label: lang === 'bn' ? 'স্টক' : 'Stock', count: counts.stock },
    { key: 'other', label: lang === 'bn' ? 'অন্যান্য' : 'Other', count: counts.other },
  ];

  return (
    <div className="max-w-4xl mx-auto space-y-4">
      {/* Header Card */}
      <div className="bg-white rounded-2xl border border-[#EFE3E4] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="w-9 h-9 rounded-xl border border-[#EFE3E4] bg-[#FAF7F7] hover:bg-[#FDF0F1] text-[#1F1214] flex items-center justify-center cursor-pointer transition-colors shrink-0"
            aria-label={lang === 'bn' ? 'ফিরে যান' : 'Back'}
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="w-10 h-10 rounded-xl bg-[#FDF0F1] text-[#8C0D18] flex items-center justify-center shrink-0">
            <Bell className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold text-[#1F1214] leading-tight">
              {lang === 'bn' ? 'নোটিফিকেশন' : 'Notifications'}
            </h2>
            <p className="text-xs text-[#6E5659] mt-0.5">
              {lang === 'bn'
                ? `মোট ${formatCount(notifications.length, lang)}টি আপডেট · মোবাইল অ্যাপ থেকে আসা সব পরিবর্তন এখানে দেখবেন`
                : `${notifications.length} total updates · All mobile app changes appear here`}
            </p>
          </div>
        </div>

        {notifications.length > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer transition-colors shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{lang === 'bn' ? 'সব মুছুন' : 'Clear All'}</span>
          </button>
        )}
      </div>

      {/* Filter Tabs */}
      <div className="bg-white rounded-2xl border border-[#EFE3E4] p-2 flex items-center gap-1.5 overflow-x-auto shadow-xs">
        {filterTabs.map((tab) => {
          const active = filter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition-colors shrink-0 ${
                active
                  ? 'bg-[#8C0D18] text-white shadow-xs'
                  : 'text-[#6E5659] hover:bg-[#FAF7F7] hover:text-[#1F1214]'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono-num ${
                  active ? 'bg-white/20 text-white' : 'bg-[#FAF0F0] text-[#6E5659]'
                }`}
              >
                {formatCount(tab.count, lang)}
              </span>
            </button>
          );
        })}
      </div>

      {/* Notification List */}
      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#EFE3E4] p-10 text-center shadow-xs">
          <div className="w-14 h-14 rounded-2xl bg-[#FAF0F0] text-[#8C0D18] flex items-center justify-center mx-auto mb-3">
            <Bell className="w-7 h-7 opacity-60" />
          </div>
          <h3 className="text-sm font-bold text-[#1F1214]">
            {lang === 'bn' ? 'কোনো নোটিফিকেশন নেই' : 'No notifications yet'}
          </h3>
          <p className="text-xs text-[#6E5659] mt-1 max-w-sm mx-auto">
            {lang === 'bn'
              ? 'মোবাইল অ্যাপ থেকে নতুন বিক্রি, স্টক ইনভয়েস, পণ্য যোগ বা পরিবর্তন এবং খরচ এলে সাথে সাথে এখানে দেখাবে।'
              : 'New sales, stock invoices, added or updated products, and expenses from the mobile app will appear here.'}
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#EFE3E4] divide-y divide-[#F3E9EA] overflow-hidden shadow-xs">
          {filtered.map((n) => {
            const meta = getTypeMeta(n.type, lang);
            const Icon = meta.icon;
            return (
              <button
                key={n.id}
                type="button"
                onClick={() => onOpenNotification(n)}
                className="w-full text-left px-4 py-3.5 hover:bg-[#FCF8F8] transition-colors flex items-start gap-3 cursor-pointer group"
              >
                <div
                  className={`w-10 h-10 rounded-xl ${meta.iconBg} ${meta.iconColor} flex items-center justify-center shrink-0 mt-0.5`}
                >
                  <Icon className="w-5 h-5" />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold text-[#1F1214] leading-snug">
                      {n.title}
                    </span>
                    <span
                      className={`inline-flex items-center px-1.5 py-0.5 rounded-md border text-[10px] font-bold ${meta.badgeClass}`}
                    >
                      {meta.label}
                    </span>
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#FAF7F7] border border-[#EFE3E4] text-[10px] font-semibold text-[#6E5659]">
                      {n.source === 'mobile' ? (
                        <Smartphone className="w-3 h-3" />
                      ) : (
                        <Monitor className="w-3 h-3" />
                      )}
                      {n.source === 'mobile'
                        ? lang === 'bn'
                          ? 'মোবাইল অ্যাপ'
                          : 'Mobile App'
                        : lang === 'bn'
                        ? 'ওয়েব'
                        : 'Web'}
                    </span>
                  </div>

                  {n.message && (
                    <p className="text-xs text-[#543F42] mt-1 leading-relaxed break-words">
                      {n.message}
                    </p>
                  )}

                  <div className="flex items-center gap-3 mt-1.5 text-[11px] text-[#8B7376]">
                    <span className="font-mono-num">{formatRelativeTime(n.timestamp, lang)}</span>
                    <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                      <CheckCheck className="w-3.5 h-3.5" />
                      {lang === 'bn' ? 'সিন' : 'Seen'}
                    </span>
                  </div>
                </div>

                <ChevronRight className="w-4 h-4 text-[#B7A1A4] group-hover:text-[#8C0D18] shrink-0 self-center transition-colors" />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
