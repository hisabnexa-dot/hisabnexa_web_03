import React, { useMemo, useState } from 'react';
import {
  User,
  Phone,
  Lock,
  Eye,
  EyeOff,
  Plus,
  Trash2,
  X,
  UserCheck,
  Edit3,
  Ban,
  CheckCircle2,
  Check,
  ShieldCheck,
  ShoppingCart,
  PenSquare,
  Package,
  PackagePlus,
  PackageCheck,
  ShoppingBag,
  Receipt,
  FileText,
  HandCoins,
  CreditCard,
  Users,
  Wallet,
  Banknote,
  CalendarCheck2,
  CalendarRange,
  BarChart3,
  TrendingUp,
  Settings,
  Coins,
  Tag,
  PhoneOff,
} from 'lucide-react';
import { Language, Salesman, SalesmanPermissions } from '../types';
import { formatCount, TEXT } from '../data/translations';
import { generateUuid } from '../services/supabaseService';
import {
  ALL_PERMISSIONS_OFF,
  ALL_PERMISSIONS_ON,
  countGrantedPermissions,
  DEFAULT_SALESMAN_PERMISSIONS,
  maskPhoneNumber,
  resolvePermissions,
  SalesmanPermissionKey,
  SELL_ONLY_PERMISSIONS,
} from '../utils/permissions';

interface SalesmenViewProps {
  lang: Language;
  salesmen: Salesman[];
  onAddSalesman: (salesman: Salesman) => void;
  onUpdateSalesman: (salesman: Salesman) => void;
  onToggleActive: (id: string) => void;
  onToggleHidePhone: (id: string) => void;
  onDeleteSalesman: (id: string) => void;
  onLoginAsSalesman: (salesman: Salesman) => void;
}

interface PermissionCardMeta {
  key: SalesmanPermissionKey;
  bn: string;
  en: string;
  icon: React.ReactNode;
}

const FEATURE_PERMISSIONS: PermissionCardMeta[] = [
  { key: 'pos', bn: 'পণ্য বিক্রি', en: 'Sell (POS)', icon: <ShoppingCart className="w-4 h-4" /> },
  { key: 'manualSale', bn: 'হাতে বিক্রি যোগ', en: 'Manual Sale', icon: <PenSquare className="w-4 h-4" /> },
  { key: 'stock', bn: 'স্টক দেখা', en: 'View Stock', icon: <Package className="w-4 h-4" /> },
  { key: 'addProduct', bn: 'নতুন পণ্য যোগ', en: 'Add Product', icon: <PackagePlus className="w-4 h-4" /> },
  { key: 'editProduct', bn: 'পণ্য এডিট/ডিলিট', en: 'Edit/Del Product', icon: <PackageCheck className="w-4 h-4" /> },
  { key: 'stockPurchase', bn: 'পণ্য ক্রয় / স্টক ইন', en: 'Stock Purchase', icon: <ShoppingBag className="w-4 h-4" /> },
  { key: 'stockInvoices', bn: 'স্টক ইনভয়েস', en: 'Stock Invoices', icon: <Receipt className="w-4 h-4" /> },
  { key: 'salesInvoices', bn: 'বিক্রয় ইনভয়েস', en: 'Sale Invoices', icon: <FileText className="w-4 h-4" /> },
  { key: 'dueList', bn: 'বাকি লিস্ট ও আদায়', en: 'Due List', icon: <HandCoins className="w-4 h-4" /> },
  { key: 'addDue', bn: 'নতুন বাকি যোগ', en: 'Add New Due', icon: <CreditCard className="w-4 h-4" /> },
  { key: 'customers', bn: 'কাস্টমার তালিকা', en: 'Customers', icon: <Users className="w-4 h-4" /> },
  { key: 'expenses', bn: 'খরচের হিসাব', en: 'Expenses', icon: <Wallet className="w-4 h-4" /> },
  { key: 'cashAccount', bn: 'ক্যাশ বক্স', en: 'Cash Box', icon: <Banknote className="w-4 h-4" /> },
  { key: 'dailyReport', bn: 'ডেইলি রিপোর্ট', en: 'Daily Report', icon: <CalendarCheck2 className="w-4 h-4" /> },
  { key: 'monthlySales', bn: 'মাসিক বিক্রি', en: 'Monthly Sales', icon: <CalendarRange className="w-4 h-4" /> },
  { key: 'reports', bn: 'সেলস রিপোর্ট', en: 'Sales Reports', icon: <BarChart3 className="w-4 h-4" /> },
  { key: 'monthlyProfit', bn: 'লাভ / লস রিপোর্ট', en: 'Profit Report', icon: <TrendingUp className="w-4 h-4" /> },
  { key: 'settings', bn: 'সেটিংস', en: 'Settings', icon: <Settings className="w-4 h-4" /> },
];

const VISIBILITY_PERMISSIONS: PermissionCardMeta[] = [
  { key: 'viewCashAmount', bn: 'এখন ক্যাশ দেখা', en: 'View Cash', icon: <Banknote className="w-4 h-4" /> },
  { key: 'viewStockValue', bn: 'স্টক মূল্য দেখা', en: 'Stock Value', icon: <Coins className="w-4 h-4" /> },
  { key: 'viewTotalSales', bn: 'মোট বিক্রি দেখা', en: 'Total Sales', icon: <ShoppingCart className="w-4 h-4" /> },
  { key: 'viewTotalPurchase', bn: 'মোট ক্রয় দেখা', en: 'Total Purchase', icon: <ShoppingBag className="w-4 h-4" /> },
  { key: 'viewProfit', bn: 'লাভ / লস দেখা', en: 'View Profit', icon: <TrendingUp className="w-4 h-4" /> },
  { key: 'viewPurchasePrice', bn: 'ক্রয় মূল্য দেখা', en: 'Purchase Price', icon: <Tag className="w-4 h-4" /> },
  { key: 'viewDueAmount', bn: 'বাকি টাকা দেখা', en: 'Due Amount', icon: <Receipt className="w-4 h-4" /> },
  { key: 'viewCustomerPhone', bn: 'কাস্টমার নাম্বার', en: 'Customer Phone', icon: <Phone className="w-4 h-4" /> },
];

export const SalesmenView: React.FC<SalesmenViewProps> = ({
  lang,
  salesmen,
  onAddSalesman,
  onUpdateSalesman,
  onToggleActive,
  onToggleHidePhone,
  onDeleteSalesman,
  onLoginAsSalesman,
}) => {
  const t = TEXT[lang];
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSalesman, setEditingSalesman] = useState<Salesman | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [hidePhone, setHidePhone] = useState(false);
  const [perms, setPerms] = useState<SalesmanPermissions>({ ...DEFAULT_SALESMAN_PERMISSIONS });
  const [error, setError] = useState('');

  const openAddModal = () => {
    setEditingSalesman(null);
    setName('');
    setPhone('');
    setPassword('');
    setShowPass(false);
    setHidePhone(false);
    setPerms({ ...DEFAULT_SALESMAN_PERMISSIONS });
    setError('');
    setModalOpen(true);
  };

  const openEditModal = (sm: Salesman) => {
    setEditingSalesman(sm);
    setName(sm.name);
    setPhone(sm.phone);
    setPassword(sm.password || '');
    setShowPass(false);
    setHidePhone(Boolean(sm.hidePhone));
    setPerms(resolvePermissions('salesman', sm.permissions));
    setError('');
    setModalOpen(true);
  };

  const togglePerm = (key: SalesmanPermissionKey) => {
    setPerms((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const grantedCount = useMemo(() => {
    const keys = Object.keys(ALL_PERMISSIONS_ON) as SalesmanPermissionKey[];
    return {
      granted: keys.filter((k) => Boolean(perms[k])).length,
      total: keys.length,
    };
  }, [perms]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanPhone = phone.trim();
    const cleanPass = password.trim();

    if (!cleanName || !cleanPhone) {
      setError(
        lang === 'bn'
          ? 'নাম এবং মোবাইল নম্বর অবশ্যই দিতে হবে।'
          : 'Name and mobile number are required.'
      );
      return;
    }

    if (!editingSalesman && cleanPass.length < 6) {
      setError(
        lang === 'bn'
          ? 'কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড দিন।'
          : 'Password must be at least 6 characters.'
      );
      return;
    }

    if (editingSalesman && cleanPass && cleanPass.length < 6) {
      setError(
        lang === 'bn'
          ? 'নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।'
          : 'New password must be at least 6 characters.'
      );
      return;
    }

    if (editingSalesman) {
      onUpdateSalesman({
        ...editingSalesman,
        name: cleanName,
        phone: cleanPhone,
        password: cleanPass || editingSalesman.password,
        hidePhone,
        permissions: { ...perms },
      });
    } else {
      onAddSalesman({
        id: generateUuid(),
        name: cleanName,
        phone: cleanPhone,
        password: cleanPass,
        active: true,
        hidePhone,
        permissions: { ...perms },
        createdAt: new Date().toISOString(),
      });
    }

    setModalOpen(false);
    setEditingSalesman(null);
    setError('');
  };

  const renderPermissionGrid = (items: PermissionCardMeta[]) => (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
      {items.map((item) => {
        const checked = Boolean(perms[item.key]);
        return (
          <button
            key={item.key}
            type="button"
            onClick={() => togglePerm(item.key)}
            className={`relative flex items-center gap-2.5 p-2.5 rounded-2xl border text-left transition-all cursor-pointer ${
              checked
                ? 'bg-[#FDF0F1] border-[#8C0D18] text-[#1F1214] shadow-2xs'
                : 'bg-[#FCF9F9] border-[#EFE3E4] text-[#6E5A5C] hover:border-[#D7B6B9]'
            }`}
          >
            <div
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                checked ? 'bg-[#8C0D18] text-white' : 'bg-white border border-[#E7D7D8] text-[#7D6669]'
              }`}
            >
              {item.icon}
            </div>
            <span className="text-[11px] sm:text-xs font-bold leading-tight flex-1 min-w-0">
              {lang === 'bn' ? item.bn : item.en}
            </span>
            <span
              className={`w-4.5 h-4.5 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
                checked
                  ? 'bg-emerald-600 border-emerald-600 text-white'
                  : 'bg-white border-[#D4C2C4]'
              }`}
            >
              {checked && <Check className="w-3 h-3 stroke-[3]" />}
            </span>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#1F1214]">{t.salesmen}</h2>
          <p className="text-xs sm:text-sm text-[#7D6669]">
            {lang === 'bn'
              ? `মোট ${formatCount(salesmen.length, lang)} জন · প্রতিটি আইকন ও হিসাবের পারমিশন আলাদাভাবে সেট বা এডিট করুন`
              : `${salesmen.length} salesmen · Set or edit exact icon-level permissions individually`}
          </p>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#8C0D18] hover:bg-[#700912] text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>{t.addSalesman}</span>
        </button>
      </div>

      {salesmen.length === 0 ? (
        <div className="bg-white border border-[#EFE3E4] rounded-3xl p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#FDF0F1] text-[#8C0D18] flex items-center justify-center mx-auto">
            <UserCheck className="w-6 h-6" />
          </div>
          <div className="text-base font-bold text-[#1F1214]">
            {lang === 'bn' ? 'এখনো কোনো সেলসম্যান যোগ করা হয়নি' : 'No salesmen added yet'}
          </div>
          <p className="text-xs text-[#7D6669]">
            {lang === 'bn'
              ? 'উপরের বাটনে ক্লিক করে নাম, মোবাইল নম্বর, পাসওয়ার্ড ও পছন্দের পারমিশন দিয়ে সেলসম্যান তৈরি করুন।'
              : 'Click Add Salesman to create an account with custom permissions.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {salesmen.map((sm) => {
            const pCount = countGrantedPermissions(sm.permissions);
            const effPerms = resolvePermissions('salesman', sm.permissions);
            const activeIcons = [...FEATURE_PERMISSIONS, ...VISIBILITY_PERMISSIONS].filter(
              (m) => effPerms[m.key]
            );
            const isDeleting = confirmDeleteId === sm.id;

            return (
              <div
                key={sm.id}
                className={`bg-white border rounded-2xl p-4 sm:p-5 space-y-3.5 transition-colors ${
                  sm.active ? 'border-[#EFE3E4]' : 'border-red-200 bg-red-50/30'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                        sm.active
                          ? 'bg-[#FDF0F1] text-[#8C0D18]'
                          : 'bg-red-100 text-red-700'
                      }`}
                    >
                      {sm.active ? <UserCheck className="w-5 h-5" /> : <Ban className="w-5 h-5" />}
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-base text-[#1F1214] truncate">{sm.name}</div>
                      <div className="flex items-center gap-1.5 text-xs text-[#7D6669] font-mono-num">
                        <span>{sm.hidePhone ? maskPhoneNumber(sm.phone) : sm.phone}</span>
                        {sm.hidePhone && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-sans font-bold text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-full">
                            <PhoneOff className="w-2.5 h-2.5" />
                            {lang === 'bn' ? 'হাইড' : 'Hidden'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                        sm.active
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-red-50 text-red-700 border-red-200'
                      }`}
                    >
                      {sm.active
                        ? lang === 'bn'
                          ? 'সক্রিয়'
                          : 'Active'
                        : lang === 'bn'
                        ? 'ব্লকড'
                        : 'Blocked'}
                    </span>
                    <span className="text-[11px] font-semibold text-[#7D6669] tabular-nums">
                      {formatCount(pCount.granted, lang)}/{formatCount(pCount.total, lang)}{' '}
                      {lang === 'bn' ? 'পারমিশন' : 'perms'}
                    </span>
                  </div>
                </div>

                {/* Enabled permission icons preview strip */}
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {activeIcons.slice(0, 8).map((ic) => (
                    <span
                      key={ic.key}
                      title={lang === 'bn' ? ic.bn : ic.en}
                      className="w-7 h-7 rounded-lg bg-[#FAF5F5] border border-[#EFE3E4] text-[#8C0D18] flex items-center justify-center"
                    >
                      {ic.icon}
                    </span>
                  ))}
                  {activeIcons.length > 8 && (
                    <span className="px-2 py-1 rounded-lg bg-[#FAF5F5] border border-[#EFE3E4] text-[10px] font-bold text-[#6E5A5C]">
                      +{formatCount(activeIcons.length - 8, lang)}
                    </span>
                  )}
                  {activeIcons.length === 0 && (
                    <span className="text-[11px] text-[#9B8587] font-medium">
                      {lang === 'bn' ? 'কোনো পারমিশন দেওয়া হয়নি' : 'No permissions granted'}
                    </span>
                  )}
                </div>

                {/* Actions Row: Preview, Edit & Permissions, Hide Number, Block/Active, Delete */}
                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#F3E9EA]">
                  <button
                    type="button"
                    onClick={() => onLoginAsSalesman(sm)}
                    disabled={!sm.active}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FDF0F1] hover:bg-[#FBE4E6] disabled:opacity-45 text-[#8C0D18] text-xs font-bold cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>{lang === 'bn' ? 'ভিউ' : 'Preview'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openEditModal(sm)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E7D7D8] bg-white hover:bg-[#FAF5F5] text-[#1F1214] text-xs font-bold cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-[#8C0D18]" />
                    <span>{lang === 'bn' ? 'এডিট ও পারমিশন' : 'Edit & Perms'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleHidePhone(sm.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                      sm.hidePhone
                        ? 'border-amber-300 bg-amber-50 text-amber-800'
                        : 'border-[#E7D7D8] bg-white text-[#4B393B] hover:bg-[#FAF5F5]'
                    }`}
                    title={lang === 'bn' ? 'নাম্বার হাইড/দেখান' : 'Toggle hide phone'}
                  >
                    <PhoneOff className="w-3.5 h-3.5" />
                    <span>
                      {sm.hidePhone
                        ? lang === 'bn'
                          ? 'নাম্বার দেখান'
                          : 'Show No.'
                        : lang === 'bn'
                        ? 'নাম্বার হাইড'
                        : 'Hide No.'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleActive(sm.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                      sm.active
                        ? 'border-red-200 bg-white text-red-700 hover:bg-red-50'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                    }`}
                  >
                    {sm.active ? (
                      <>
                        <Ban className="w-3.5 h-3.5" />
                        <span>{lang === 'bn' ? 'ব্লক' : 'Block'}</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{lang === 'bn' ? 'চালু' : 'Activate'}</span>
                      </>
                    )}
                  </button>

                  {isDeleting ? (
                    <div className="ml-auto flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteSalesman(sm.id);
                          setConfirmDeleteId(null);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold cursor-pointer"
                      >
                        {lang === 'bn' ? 'নিশ্চিত' : 'Confirm'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-1.5 rounded-lg border border-[#E7D7D8] text-[#4B393B] text-xs font-semibold cursor-pointer"
                      >
                        {lang === 'bn' ? 'না' : 'No'}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(sm.id)}
                      className="ml-auto p-1.5 rounded-lg hover:bg-red-50 text-[#7D6669] hover:text-red-600 cursor-pointer"
                      title={lang === 'bn' ? 'ডিলিট' : 'Delete'}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Salesman + Granular Icon Permissions Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white w-full max-w-2xl max-h-[92vh] rounded-3xl border border-[#EFE3E4] shadow-2xl flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-5 sm:px-6 py-4 border-b border-[#EFE3E4] flex items-center justify-between shrink-0 bg-[#FDF8F8]">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#8C0D18] text-white flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-[#1F1214]">
                    {editingSalesman
                      ? lang === 'bn'
                        ? 'সেলসম্যান ও পারমিশন এডিট'
                        : 'Edit Salesman & Permissions'
                      : t.addSalesman}
                  </h3>
                  <div className="text-[11px] font-semibold text-[#7D6669] tabular-nums">
                    {lang === 'bn'
                      ? `নির্বাচিত পারমিশন: ${formatCount(grantedCount.granted, lang)} / ${formatCount(
                          grantedCount.total,
                          lang
                        )}`
                      : `Selected permissions: ${grantedCount.granted} / ${grantedCount.total}`}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-full hover:bg-[#FAF0F1] text-[#3D2C2E] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
              {error && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
                  {error}
                </div>
              )}

              {/* Account Credentials */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="relative">
                  <User className="w-4 h-4 text-[#5F4C4E] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={lang === 'bn' ? 'সেলসম্যানের নাম *' : 'Name *'}
                    required
                    className="w-full pl-10 pr-3 py-3 rounded-xl bg-[#FCF8F8] border border-[#E7D7D8] text-sm focus:outline-none focus:border-[#8C0D18]"
                  />
                </div>

                <div className="relative">
                  <Phone className="w-4 h-4 text-[#5F4C4E] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder={lang === 'bn' ? 'মোবাইল নম্বর *' : 'Mobile No *'}
                    required
                    className="w-full pl-10 pr-3 py-3 rounded-xl bg-[#FCF8F8] border border-[#E7D7D8] text-sm font-mono-num focus:outline-none focus:border-[#8C0D18]"
                  />
                </div>

                <div className="relative">
                  <Lock className="w-4 h-4 text-[#5F4C4E] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      editingSalesman
                        ? lang === 'bn'
                          ? 'পাসওয়ার্ড (পরিবর্তনে)'
                          : 'Password (optional)'
                        : lang === 'bn'
                        ? 'পাসওয়ার্ড (৬+ অক্ষর) *'
                        : 'Password (6+ chars) *'
                    }
                    required={!editingSalesman}
                    className="w-full pl-10 pr-10 py-3 rounded-xl bg-[#FCF8F8] border border-[#E7D7D8] text-sm focus:outline-none focus:border-[#8C0D18]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass(!showPass)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5F4C4E] p-1 cursor-pointer"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Quick Hide Phone Option for Salesman Card */}
              <button
                type="button"
                onClick={() => setHidePhone((v) => !v)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                  hidePhone
                    ? 'bg-amber-50 border-amber-300 text-amber-900'
                    : 'bg-[#FCF9F9] border-[#EFE3E4] text-[#4B393B]'
                }`}
              >
                <span className="flex items-center gap-2">
                  <PhoneOff className="w-4 h-4" />
                  {lang === 'bn'
                    ? 'সেলসম্যানের মোবাইল নাম্বার হাইড করে রাখুন'
                    : 'Hide salesman phone number in list'}
                </span>
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center border ${
                    hidePhone
                      ? 'bg-amber-600 border-amber-600 text-white'
                      : 'bg-white border-[#D4C2C4]'
                  }`}
                >
                  {hidePhone && <Check className="w-3 h-3 stroke-[3]" />}
                </span>
              </button>

              {/* Quick Presets */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-[#1F1214]">
                  {lang === 'bn'
                    ? 'দ্রুত পারমিশন নির্বাচন:'
                    : 'Quick permission presets:'}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPerms({ ...SELL_ONLY_PERMISSIONS })}
                    className="px-3 py-1 rounded-full bg-[#FAF5F5] hover:bg-[#FDF0F1] border border-[#E7D7D8] text-[11px] font-bold text-[#4B393B] cursor-pointer"
                  >
                    {lang === 'bn' ? 'শুধু বিক্রি ও স্টক' : 'Sell & Stock'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPerms({ ...DEFAULT_SALESMAN_PERMISSIONS })}
                    className="px-3 py-1 rounded-full bg-[#FAF5F5] hover:bg-[#FDF0F1] border border-[#E7D7D8] text-[11px] font-bold text-[#4B393B] cursor-pointer"
                  >
                    {lang === 'bn' ? 'ডিফল্ট' : 'Default'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPerms({ ...ALL_PERMISSIONS_ON })}
                    className="px-3 py-1 rounded-full bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-[11px] font-bold text-emerald-800 cursor-pointer"
                  >
                    {lang === 'bn' ? 'সব চালু' : 'All On'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPerms({ ...ALL_PERMISSIONS_OFF })}
                    className="px-3 py-1 rounded-full bg-red-50 hover:bg-red-100 border border-red-200 text-[11px] font-bold text-red-700 cursor-pointer"
                  >
                    {lang === 'bn' ? 'সব বন্ধ' : 'All Off'}
                  </button>
                </div>
              </div>

              {/* Group 1: Page & Action Permissions */}
              <div className="space-y-2.5">
                <div className="text-xs font-extrabold text-[#8C0D18] uppercase tracking-wide">
                  {lang === 'bn'
                    ? '১. পেজ ও কাজের পারমিশন (যাতে টিক দিবেন শুধু সেগুলোই পাবে)'
                    : '1. Page & Action Permissions'}
                </div>
                {renderPermissionGrid(FEATURE_PERMISSIONS)}
              </div>

              {/* Group 2: Sensitive Amounts & Privacy Visibility */}
              <div className="space-y-2.5">
                <div className="text-xs font-extrabold text-[#8C0D18] uppercase tracking-wide">
                  {lang === 'bn'
                    ? '২. হিসাব ও প্রাইভেসি পারমিশন (আনটিক করলে লুকানো থাকবে)'
                    : '2. Amounts & Privacy Visibility'}
                </div>
                {renderPermissionGrid(VISIBILITY_PERMISSIONS)}
              </div>

              {/* Sticky Submit Footer */}
              <div className="pt-2 flex items-center gap-3 sticky bottom-0 bg-white pb-1">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-5 py-3 rounded-full border border-[#E7D7D8] text-[#8C0D18] font-bold text-sm hover:bg-[#FAF0F1] cursor-pointer"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  className="flex-1 py-3 px-5 rounded-full bg-[#8C0D18] hover:bg-[#700912] text-white font-bold text-sm cursor-pointer shadow-sm"
                >
                  {editingSalesman
                    ? lang === 'bn'
                      ? 'পরিবর্তন ও পারমিশন সেভ করুন'
                      : 'Save Changes & Permissions'
                    : t.createSalesmanAccount}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
