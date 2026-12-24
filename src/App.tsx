import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, FileText, Loader2, Package, Printer, X } from 'lucide-react';
import {
  ActiveSession,
  AppNotification,
  CashTransaction,
  Customer,
  Expense,
  Language,
  NavTab,
  Product,
  SaleInvoice,
  SaleItem,
  Salesman,
  ShopSettings,
  StockInvoice,
  SupabaseConfig,
} from './types';
import {
  formatCount,
  formatMoney,
  formatQtyWithUnit,
  getInvoiceProductSummary,
  getTodayISO,
  roundMoney,
  roundStockQty,
} from './data/translations';
import {
  DEFAULT_SHOP_SETTINGS,
  SEED_CUSTOMERS,
  SEED_EXPENSES,
  SEED_INVOICES,
  SEED_PRODUCTS,
  SEED_SALESMEN,
  SEED_STOCK_INVOICES,
} from './data/seedData';
import {
  broadcastInvoiceEvent,
  clearAllSupabaseAuthStorage,
  clearSupabaseTenantCache,
  completeSaleInSupabase,
  DEFAULT_TABLE_MAPPING,
  ensureUuid,
  fastUpdateStockQty,
  fetchAllSupabaseData,
  generateUuid,
  getEnvSupabaseConfig,
  getSupabaseClient,
  hydrateProfileAfterAuth,
  isUuid,
  loginWithSupabase,
  normalizePhoneVariants,
  normalizeSaleRow,
  normalizeStockInvoiceRow,
  setResolvedBusinessId,
  signOutSupabase,
  smartDeleteProduct,
  smartUpsertRow,
  syncShopLogoAndSettings,
  toCustomerRow,
  toExpenseRow,
  toProductRow,
  toSaleRow,
  toSalesmanRow,
  toStockInvoiceRow,
  updateSaleInSupabase,
} from './services/supabaseService';
import { AuthView } from './components/AuthView';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { DailyReportView } from './components/DailyReportView';
import { DashboardView } from './components/DashboardView';
import { StockView } from './components/StockView';
import { PosSellView } from './components/PosSellView';
import { SalesReportView } from './components/SalesReportView';
import { MonthlySalesView } from './components/MonthlySalesView';
import { MonthlyProfitView } from './components/MonthlyProfitView';
import { MonthlyExpensesView } from './components/MonthlyExpensesView';
import { InvoicesListView } from './components/InvoicesListView';
import { StockInvoicesView } from './components/StockInvoicesView';
import { CustomersView } from './components/CustomersView';
import { DueListView, CollectDuePayload } from './components/DueListView';
import { CashAccountView } from './components/CashAccountView';
import { SalesmenView } from './components/SalesmenView';
import { NotificationsView } from './components/NotificationsView';
import { NotificationDetailModal } from './components/NotificationDetailModal';
import { SettingsView } from './components/SettingsView';
import { AddProductModal } from './components/AddProductModal';
import { StockPurchaseModal } from './components/StockPurchaseModal';
import { InvoiceModal } from './components/InvoiceModal';
import { StockInvoiceModal } from './components/StockInvoiceModal';
import { RoleSwitchModal } from './components/RoleSwitchModal';
import { PrintFallbackModal } from './components/PrintFallbackModal';
import { ManualSaleModal } from './components/ManualSaleModal';
import { AddDueModal, NewDueInput } from './components/AddDueModal';
import { EditInvoiceModal } from './components/EditInvoiceModal';
import { printSaleInvoice, printStockInvoice } from './services/printInvoiceService';
import { applyTheme, getSavedTheme, ThemeId } from './utils/theme';
import {
  canAccessTab,
  getSessionPermissions,
  resolvePermissions,
} from './utils/permissions';
import {
  adjustProductColorStocks,
  mergeProductColorImeis,
  mergeProductColorStocks,
  removeProductColorImeis,
  removeProductColorStocks,
  saveProductColorImeis,
  saveProductColorStocks,
} from './utils/productDisplay';

const sortNotificationsNewestFirst = (list: AppNotification[]): AppNotification[] =>
  [...list].sort((a, b) => {
    const tb = new Date(b.timestamp).getTime();
    const ta = new Date(a.timestamp).getTime();
    return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
  });

const pickNotificationTimestamp = (sourceIso: string | undefined, nowIso: string): string => {
  if (!sourceIso) return nowIso;
  const srcMs = new Date(sourceIso).getTime();
  const nowMs = new Date(nowIso).getTime();
  if (!Number.isFinite(srcMs)) return nowIso;
  // Stamp arrival time when a newly synced notification comes from an older record (>2 min ago)
  // so newest notifications always stay at the very top and older ones at the bottom.
  if (nowMs - srcMs > 2 * 60 * 1000) return nowIso;
  return sourceIso;
};

const STORAGE_KEYS = {
  lang: 'hisabnexa_lang',
  supabase: 'hisabnexa_supabase_config',
  products: 'hisabnexa_demo_products',
  invoices: 'hisabnexa_demo_invoices',
  expenses: 'hisabnexa_demo_expenses',
  stockInvoices: 'hisabnexa_demo_stock_invoices',
  customers: 'hisabnexa_demo_customers',
  salesmen: 'hisabnexa_demo_salesmen',
  cashTx: 'hisabnexa_demo_cash_tx',
  shop: 'hisabnexa_shop_settings',
  session: 'hisabnexa_active_session',
};

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

interface SalesmanMetaEntry {
  active?: boolean;
  hidePhone?: boolean;
  permissions?: Salesman['permissions'];
}

function getSalesmanMetaKey(ownerUid?: string): string {
  return `hn_salesmen_meta_${(ownerUid || 'local').trim().toLowerCase()}`;
}

function readSalesmanMetaMap(ownerUid?: string): Record<string, SalesmanMetaEntry> {
  return readStorage<Record<string, SalesmanMetaEntry>>(getSalesmanMetaKey(ownerUid), {});
}

function saveSalesmanMetaEntry(ownerUid: string | undefined, sm: Salesman) {
  try {
    const map = readSalesmanMetaMap(ownerUid);
    map[sm.id] = {
      active: sm.active,
      hidePhone: Boolean(sm.hidePhone),
      permissions: sm.permissions,
    };
    localStorage.setItem(getSalesmanMetaKey(ownerUid), JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

function removeSalesmanMetaEntry(ownerUid: string | undefined, id: string) {
  try {
    const map = readSalesmanMetaMap(ownerUid);
    if (id in map) {
      delete map[id];
      localStorage.setItem(getSalesmanMetaKey(ownerUid), JSON.stringify(map));
    }
  } catch {
    // ignore storage errors
  }
}

function mergeSalesmanMetaList(list: Salesman[], ownerUid?: string): Salesman[] {
  const map = readSalesmanMetaMap(ownerUid);
  return list.map((sm) => {
    const meta = map[sm.id];
    if (!meta) return sm;
    return {
      ...sm,
      active: typeof sm.active === 'boolean' ? sm.active : meta.active ?? true,
      hidePhone: typeof sm.hidePhone === 'boolean' ? sm.hidePhone : Boolean(meta.hidePhone),
      permissions:
        sm.permissions && Object.keys(sm.permissions).length > 0
          ? { ...(meta.permissions || {}), ...sm.permissions }
          : meta.permissions,
    };
  });
}

export default function App() {
  const [lang, setLang] = useState<Language>(() => readStorage<Language>(STORAGE_KEYS.lang, 'bn'));
  const [themeId, setThemeId] = useState<ThemeId>(() => getSavedTheme());
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [profitViewMode, setProfitViewMode] = useState<'profit' | 'loss'>('profit');
  const [selectedDate, setSelectedDate] = useState<string>(getTodayISO());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    applyTheme(themeId);
  }, [themeId]);

  const [supabaseConfig] = useState<SupabaseConfig>(() => getEnvSupabaseConfig());

  const [products, setProducts] = useState<Product[]>(() =>
    supabaseConfig.enabled ? [] : readStorage<Product[]>(STORAGE_KEYS.products, SEED_PRODUCTS)
  );
  const [invoices, setInvoices] = useState<SaleInvoice[]>(() =>
    supabaseConfig.enabled ? [] : readStorage<SaleInvoice[]>(STORAGE_KEYS.invoices, SEED_INVOICES)
  );
  const [expenses, setExpenses] = useState<Expense[]>(() =>
    supabaseConfig.enabled ? [] : readStorage<Expense[]>(STORAGE_KEYS.expenses, SEED_EXPENSES)
  );
  const [stockInvoices, setStockInvoices] = useState<StockInvoice[]>(() =>
    supabaseConfig.enabled
      ? []
      : readStorage<StockInvoice[]>(STORAGE_KEYS.stockInvoices, SEED_STOCK_INVOICES)
  );
  const [customers, setCustomers] = useState<Customer[]>(() =>
    supabaseConfig.enabled ? [] : readStorage<Customer[]>(STORAGE_KEYS.customers, SEED_CUSTOMERS)
  );
  const [salesmen, setSalesmen] = useState<Salesman[]>(() =>
    supabaseConfig.enabled ? [] : readStorage<Salesman[]>(STORAGE_KEYS.salesmen, SEED_SALESMEN)
  );
  const [cashTransactions, setCashTransactions] = useState<CashTransaction[]>(() =>
    supabaseConfig.enabled ? [] : readStorage<CashTransaction[]>(STORAGE_KEYS.cashTx, [])
  );
  const [shopSettings, setShopSettings] = useState<ShopSettings>(() =>
    supabaseConfig.enabled
      ? DEFAULT_SHOP_SETTINGS
      : readStorage<ShopSettings>(STORAGE_KEYS.shop, DEFAULT_SHOP_SETTINGS)
  );

  // Sync browser tab icon (favicon) with the active shop/mobile-app logo
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const logo = (shopSettings.logoUrl || '').trim();
    if (!logo) return;
    let iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!iconLink) {
      iconLink = document.createElement('link');
      iconLink.rel = 'icon';
      document.head.appendChild(iconLink);
    }
    iconLink.href = logo;
  }, [shopSettings.logoUrl]);

  const [session, setSession] = useState<ActiveSession | null>(() =>
    supabaseConfig.enabled ? null : readStorage<ActiveSession | null>(STORAGE_KEYS.session, null)
  );
  const [authChecking, setAuthChecking] = useState<boolean>(() => supabaseConfig.enabled);
  const sessionPermissions = useMemo(() => getSessionPermissions(session), [session]);

  useEffect(() => {
    if (!session || session.role !== 'salesman') return;
    if (!canAccessTab(activeTab, session.role, sessionPermissions)) {
      setActiveTab('dashboard');
    }
  }, [session, sessionPermissions, activeTab]);

  const isPlaceholderShopName = (raw?: string): boolean => {
    const s = (raw || '').trim().toLowerCase();
    return (
      !s ||
      s === 'shop' ||
      s === 'my shop' ||
      s === 'owner' ||
      s === 'hisabnexa' ||
      s === 'hisabnexa shop' ||
      s === 'হিসাব নেক্সা' ||
      s === 'দোকান'
    );
  };

  const effectiveShopSettings = useMemo<ShopSettings>(() => {
    const realShopName = !isPlaceholderShopName(shopSettings.shopName)
      ? shopSettings.shopName.trim()
      : !isPlaceholderShopName(session?.shopName)
      ? session!.shopName!.trim()
      : (lang === 'bn' ? 'দোকান' : 'Shop');

    const rawShopPhone = (shopSettings.phone || '').trim();
    const rawSessionPhone = (session?.phone || '').trim();
    const realPhone =
      rawShopPhone && rawShopPhone !== '+8801634301325'
        ? rawShopPhone
        : rawSessionPhone || rawShopPhone;

    const rawLogo = (shopSettings.logoText || '').trim();
    const realLogoText =
      !rawLogo || rawLogo.toUpperCase() === 'H' || rawLogo.toUpperCase() === 'B'
        ? (realShopName || 'S').charAt(0).toUpperCase()
        : rawLogo;

    return {
      ...shopSettings,
      shopName: realShopName,
      phone: realPhone,
      brandAppName: '',
      logoText: realLogoText,
    };
  }, [shopSettings, session, lang]);

  // Shared POS Cart & Print State
  const [posCart, setPosCart] = useState<SaleItem[]>([]);
  const [autoPrintInvoice, setAutoPrintInvoice] = useState(false);
  const [autoPrintStockInvoice, setAutoPrintStockInvoice] = useState(false);
  const [openExpenseAddOnMount, setOpenExpenseAddOnMount] = useState(false);

  // Modals
  const [addProductOpen, setAddProductOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [stockPurchaseOpen, setStockPurchaseOpen] = useState(false);
  const [activeInvoice, setActiveInvoice] = useState<SaleInvoice | null>(null);
  const [editingInvoice, setEditingInvoice] = useState<SaleInvoice | null>(null);
  const [activeStockInvoice, setActiveStockInvoice] = useState<StockInvoice | null>(null);
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [manualSaleOpen, setManualSaleOpen] = useState(false);
  const [addDueOpen, setAddDueOpen] = useState(false);

  // Sync & Notification state
  const [isSyncing, setIsSyncing] = useState(false);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [saleToast, setSaleToast] = useState<{
    invoice: SaleInvoice;
    remainingSummary: string;
  } | null>(null);
  const [stockToast, setStockToast] = useState<{
    invoice: StockInvoice;
    summaryText: string;
  } | null>(null);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [notifPopup, setNotifPopup] = useState<{
    expense: Expense | null;
    notification: AppNotification | null;
    detailsLabel?: string;
    detailsTab?: NavTab;
  } | null>(null);

  const lastLocalWriteRef = useRef<number>(0);
  const seenInvoiceIdsRef = useRef<Set<string>>(new Set());
  const hasSeededInvoiceIdsRef = useRef<string | null>(null);
  const hasSeededProductsRef = useRef<string | null>(null);
  const hasSeededExpensesRef = useRef<string | null>(null);
  const prevProductsMapRef = useRef<Map<string, Product>>(new Map());
  const prevExpensesIdsRef = useRef<Set<string>>(new Set());
  const notificationsKeyRef = useRef<string | null>(null);
  const activeTabRef = useRef<NavTab>(activeTab);
  const activeSyncUserIdRef = useRef<string | null>(session?.userId || null);
  const liveRecordCountRef = useRef<number>(0);
  const silentTimeoutRetryUidRef = useRef<string | null>(null);
  const silentRetryTimerRef = useRef<number | null>(null);
  const hydratedCacheUidRef = useRef<string | null>(null);
  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);
  useEffect(() => {
    activeSyncUserIdRef.current = session?.userId || null;
  }, [session?.userId]);
  useEffect(() => {
    liveRecordCountRef.current =
      products.length +
      invoices.length +
      customers.length +
      stockInvoices.length +
      expenses.length;
  }, [products.length, invoices.length, customers.length, stockInvoices.length, expenses.length]);

  const makeStockInvoiceNo = () => {
    const d = new Date();
    const yy = String(d.getFullYear()).slice(-2);
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
    return `PUR-${yy}${mm}${dd}-${rand}`;
  };

  // Persist language, config & session
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.lang, JSON.stringify(lang));
  }, [lang]);

  useEffect(() => {
    if (supabaseConfig.enabled) {
      localStorage.removeItem(STORAGE_KEYS.session);
      return;
    }
    if (session) {
      localStorage.setItem(STORAGE_KEYS.session, JSON.stringify(session));
    } else {
      localStorage.removeItem(STORAGE_KEYS.session);
    }
  }, [session, supabaseConfig.enabled]);

  // Persist local state when in local demo mode
  useEffect(() => {
    if (!supabaseConfig.enabled) {
      localStorage.setItem(STORAGE_KEYS.products, JSON.stringify(products));
      localStorage.setItem(STORAGE_KEYS.invoices, JSON.stringify(invoices));
      localStorage.setItem(STORAGE_KEYS.expenses, JSON.stringify(expenses));
      localStorage.setItem(STORAGE_KEYS.stockInvoices, JSON.stringify(stockInvoices));
      localStorage.setItem(STORAGE_KEYS.customers, JSON.stringify(customers));
      localStorage.setItem(STORAGE_KEYS.salesmen, JSON.stringify(salesmen));
      localStorage.setItem(STORAGE_KEYS.cashTx, JSON.stringify(cashTransactions));
      localStorage.setItem(STORAGE_KEYS.shop, JSON.stringify(shopSettings));
    }
  }, [
    products,
    invoices,
    expenses,
    stockInvoices,
    customers,
    salesmen,
    cashTransactions,
    shopSettings,
    supabaseConfig.enabled,
  ]);

  // Per-account cash ledger persistence (isolated strictly by session.userId)
  const cashTxStorageKey = session?.userId ? `hn_cash_tx_${session.userId}` : null;
  const loadedCashKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!supabaseConfig.enabled) return;
    if (!cashTxStorageKey) {
      loadedCashKeyRef.current = null;
      return;
    }
    if (loadedCashKeyRef.current === cashTxStorageKey) return;
    loadedCashKeyRef.current = cashTxStorageKey;
    setCashTransactions(readStorage<CashTransaction[]>(cashTxStorageKey, []));
  }, [supabaseConfig.enabled, cashTxStorageKey]);

  // Per-account notifications persistence (capped at 100 entries)
  const notificationsStorageKey = `hisabnexa_notifications_${session?.userId || 'default'}`;

  useEffect(() => {
    if (notificationsKeyRef.current === notificationsStorageKey) return;
    notificationsKeyRef.current = notificationsStorageKey;
    const saved = readStorage<AppNotification[]>(notificationsStorageKey, []);
    setNotifications(
      Array.isArray(saved) ? sortNotificationsNewestFirst(saved).slice(0, 100) : []
    );
  }, [notificationsStorageKey]);

  const pushNotifications = useCallback(
    (items: AppNotification[]) => {
      if (!items.length) return;
      const autoMarkRead = activeTabRef.current === 'notifications';
      setNotifications((prev) => {
        const existingIds = new Set(prev.map((n) => n.id));
        const fresh = items
          .filter((item) => item.id && !existingIds.has(item.id))
          .map((item) => (autoMarkRead ? { ...item, read: true } : item));
        if (!fresh.length) return prev;
        const merged = sortNotificationsNewestFirst([...fresh, ...prev]).slice(0, 100);
        try {
          localStorage.setItem(notificationsStorageKey, JSON.stringify(merged));
        } catch {
          // ignore storage errors
        }
        return merged;
      });
    },
    [notificationsStorageKey]
  );

  const handleOpenNotifications = useCallback(() => {
    setNotifications((prev) => {
      if (!prev.some((n) => !n.read)) return prev;
      const next = prev.map((n) => (n.read ? n : { ...n, read: true }));
      try {
        localStorage.setItem(notificationsStorageKey, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
    setActiveTab('notifications');
  }, [notificationsStorageKey]);

  const handleClearNotifications = useCallback(() => {
    setNotifications([]);
    try {
      localStorage.removeItem(notificationsStorageKey);
    } catch {
      // ignore storage errors
    }
  }, [notificationsStorageKey]);

  const unreadNotificationCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  useEffect(() => {
    if (!supabaseConfig.enabled || !cashTxStorageKey) return;
    if (loadedCashKeyRef.current !== cashTxStorageKey) return;
    try {
      localStorage.setItem(cashTxStorageKey, JSON.stringify(cashTransactions));
    } catch {
      // ignore quota error
    }
  }, [supabaseConfig.enabled, cashTxStorageKey, cashTransactions]);

  // Per-account snapshot cache (isolated strictly by session.userId, wiped on sign-out)
  // Lets returning users see their last synced data immediately while live Supabase sync completes.
  const acctCacheKey = session?.userId ? `hn_acct_cache_${session.userId}` : null;
  useEffect(() => {
    if (!supabaseConfig.enabled || !acctCacheKey || !session?.userId) {
      hydratedCacheUidRef.current = null;
      return;
    }
    if (hydratedCacheUidRef.current === acctCacheKey) return;
    hydratedCacheUidRef.current = acctCacheKey;
    try {
      const raw = localStorage.getItem(acctCacheKey);
      if (!raw) return;
      const snap = JSON.parse(raw);
      if (!snap || snap.uid !== session.userId) return;
      if (liveRecordCountRef.current > 0) return;
      const hasAny =
        (Array.isArray(snap.products) && snap.products.length > 0) ||
        (Array.isArray(snap.invoices) && snap.invoices.length > 0) ||
        (Array.isArray(snap.customers) && snap.customers.length > 0) ||
        (Array.isArray(snap.stockInvoices) && snap.stockInvoices.length > 0) ||
        (Array.isArray(snap.expenses) && snap.expenses.length > 0);
      if (!hasAny) return;
      if (Array.isArray(snap.products)) {
        setProducts(mergeProductColorImeis(mergeProductColorStocks(snap.products, session.userId), session.userId));
      }
      if (Array.isArray(snap.invoices)) setInvoices(snap.invoices);
      if (Array.isArray(snap.customers)) setCustomers(snap.customers);
      if (Array.isArray(snap.salesmen)) setSalesmen(mergeSalesmanMetaList(snap.salesmen, session.userId));
      if (Array.isArray(snap.expenses)) setExpenses(snap.expenses);
      if (Array.isArray(snap.stockInvoices)) setStockInvoices(snap.stockInvoices);
      if (snap.shopSettings && typeof snap.shopSettings === 'object') {
        setShopSettings((prev) => ({ ...prev, ...snap.shopSettings, brandAppName: '' }));
      }
    } catch {
      // ignore corrupted or unavailable cache
    }
  }, [supabaseConfig.enabled, acctCacheKey, session?.userId]);

  const clearAllUserData = useCallback(() => {
    setProducts([]);
    setInvoices([]);
    setExpenses([]);
    setStockInvoices([]);
    setCustomers([]);
    setSalesmen([]);
    setCashTransactions([]);
    loadedCashKeyRef.current = null;
    hydratedCacheUidRef.current = null;
    silentTimeoutRetryUidRef.current = null;
    liveRecordCountRef.current = 0;
    if (silentRetryTimerRef.current) {
      window.clearTimeout(silentRetryTimerRef.current);
      silentRetryTimerRef.current = null;
    }
    setShopSettings(DEFAULT_SHOP_SETTINGS);
    setPosCart([]);
    setActiveInvoice(null);
    setEditingInvoice(null);
    setActiveStockInvoice(null);
    setSaleToast(null);
    setStockToast(null);
    setActionNotice(null);
    setSyncNotice(null);
    setMobileMenuOpen(false);
    setRoleModalOpen(false);
    setAddProductOpen(false);
    setEditingProduct(null);
    setStockPurchaseOpen(false);
    setManualSaleOpen(false);
    setAddDueOpen(false);
    activeSyncUserIdRef.current = null;
    seenInvoiceIdsRef.current.clear();
    hasSeededInvoiceIdsRef.current = null;
    hasSeededProductsRef.current = null;
    hasSeededExpensesRef.current = null;
    prevProductsMapRef.current.clear();
    prevExpensesIdsRef.current.clear();
    notificationsKeyRef.current = null;
    setNotifications([]);
    clearSupabaseTenantCache();
    [
      STORAGE_KEYS.products,
      STORAGE_KEYS.invoices,
      STORAGE_KEYS.expenses,
      STORAGE_KEYS.stockInvoices,
      STORAGE_KEYS.customers,
      STORAGE_KEYS.salesmen,
      STORAGE_KEYS.shop,
      STORAGE_KEYS.session,
    ].forEach((k) => {
      try {
        localStorage.removeItem(k);
      } catch {
        // ignore storage error
      }
    });
    try {
      const cacheKeys: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('hn_acct_cache_')) cacheKeys.push(k);
      }
      cacheKeys.forEach((k) => localStorage.removeItem(k));
    } catch {
      // ignore storage error
    }
  }, []);

  // Verify real Supabase Auth session on mount and listen to auth state changes
  useEffect(() => {
    if (!supabaseConfig.enabled) {
      setAuthChecking(false);
      return;
    }

    const client = getSupabaseClient(supabaseConfig);
    if (!client) {
      setAuthChecking(false);
      return;
    }

    let cancelled = false;
    const m = { ...DEFAULT_TABLE_MAPPING, ...(supabaseConfig.tableMapping || {}) };

    const restoreSession = async () => {
      // Fast path: if no Supabase auth token exists in sessionStorage, skip network wait immediately (0ms)
      let hasToken = false;
      try {
        for (let i = 0; i < window.sessionStorage.length; i++) {
          const k = window.sessionStorage.key(i) || '';
          if (k.startsWith('sb-') && k.includes('auth-token')) {
            hasToken = true;
            break;
          }
        }
      } catch {
        hasToken = false;
      }
      if (!hasToken) {
        if (!cancelled) {
          clearAllUserData();
          setSession(null);
          setAuthChecking(false);
        }
        return;
      }
      try {
        const sessionResult = await Promise.race([
          client.auth.getSession(),
          new Promise<{ data: { session: null } }>((resolve) =>
            setTimeout(() => resolve({ data: { session: null } }), 2500)
          ),
        ]);
        const user = sessionResult?.data?.session?.user;
        if (!user) {
          if (!cancelled) {
            clearAllSupabaseAuthStorage();
            clearAllUserData();
            setSession(null);
            setAuthChecking(false);
          }
          return;
        }
        const meta = user.user_metadata || {};
        const quickSession: ActiveSession = {
          role: String(meta.role || '').toLowerCase() === 'salesman' ? 'salesman' : 'owner',
          userId: user.id,
          businessId: typeof meta.business_id === 'string' ? meta.business_id : undefined,
          displayName: String(meta.owner_name || meta.name || meta.full_name || 'Owner'),
          shopName: typeof meta.shop_name === 'string' ? meta.shop_name : undefined,
          phone: String(user.phone || meta.phone || meta.mobile || ''),
        };
        if (!cancelled) {
          activeSyncUserIdRef.current = user.id;
          setSession(quickSession);
          setAuthChecking(false);
        }
        // Hydrate full profile details in the background without blocking startup
        try {
          const hydrated = await hydrateProfileAfterAuth(client, user, m, user.phone || '');
          if (!cancelled && activeSyncUserIdRef.current === user.id) {
            setSession(hydrated.session);
            if (hydrated.shopSettings) {
              setShopSettings((prev) => ({ ...prev, ...hydrated.shopSettings }));
            }
          }
        } catch {
          // keep quickSession if profile lookup fails
        }
      } catch {
        if (!cancelled) {
          clearAllUserData();
          setSession(null);
          setAuthChecking(false);
        }
      }
    };

    restoreSession();

    const { data: authListener } = client.auth.onAuthStateChange((event) => {
      if (cancelled) return;
      if (event === 'SIGNED_OUT') {
        clearAllUserData();
        setSession(null);
      }
    });

    return () => {
      cancelled = true;
      authListener?.subscription?.unsubscribe();
    };
  }, [supabaseConfig, clearAllUserData]);

  useEffect(() => {
    if (session?.businessId) {
      setResolvedBusinessId(session.businessId);
    }
  }, [session?.businessId]);

  const syncFromSupabase = useCallback(
    async (
      cfg: SupabaseConfig = supabaseConfig,
      userIdOverride?: string,
      businessIdOverride?: string,
      options?: {
        silent?: boolean;
        showLoading?: boolean;
        notifySuccess?: boolean;
        forceRefresh?: boolean;
      }
    ) => {
      if (!cfg.enabled || !cfg.projectUrl || !cfg.publishableKey) return;
      const isSilent = Boolean(options?.silent);
      const shouldShowLoading = options?.showLoading ?? !isSilent;
      if (!isSilent) {
        setIsSyncing(true);
      }
      if (shouldShowLoading) {
        setIsLoadingData(true);
      }
      try {
        const uid = userIdOverride ?? session?.userId;
        const bizId = businessIdOverride ?? session?.businessId;
        if (!uid) {
          return;
        }
        const requestUid = uid.trim().toLowerCase();
        const data = await Promise.race([
          fetchAllSupabaseData(cfg, uid, bizId, Boolean(options?.forceRefresh)),
          new Promise<never>((_, reject) =>
            setTimeout(
              () => reject(new Error(lang === 'bn' ? 'নেট ধীরগতির কারণে সিঙ্ক হতে সময় লাগছে — একটু পর আবার চেষ্টা করুন।' : 'Sync timed out. Please try again.')),
              40000
            )
          ),
        ]);
        // Discard stale response if the user logged out or switched accounts while fetching
        if (
          !activeSyncUserIdRef.current ||
          activeSyncUserIdRef.current.trim().toLowerCase() !== requestUid
        ) {
          return;
        }
        if (data.authFailed) {
          if (!isSilent) {
            setSyncNotice(
              lang === 'bn'
                ? 'সেশন যাচাই করা যায়নি। পুনরায় চেষ্টা করুন।'
                : 'Could not verify session. Please try again.'
            );
          }
          return;
        }
        const failed = data.failedTables || {};
        const nextProducts = !failed.products
          ? mergeProductColorImeis(mergeProductColorStocks(data.products, uid), uid)
          : null;
        if (nextProducts !== null) {
          setProducts(nextProducts);
        }
        if (!failed.sales) {
          setInvoices(data.invoices);
        }
        if (!failed.customers) {
          setCustomers(data.customers);
        }
        const nextSalesmen = !failed.salesmen ? mergeSalesmanMetaList(data.salesmen, uid) : null;
        if (nextSalesmen !== null) {
          setSalesmen(nextSalesmen);
        }
        let nextExpenses: Expense[] | null = null;
        if (!failed.expenses) {
          if (
            !data.missingOptionalTables.includes(cfg.tableMapping?.expenses || 'expenses') ||
            data.expenses.length > 0
          ) {
            nextExpenses = data.expenses;
          } else {
            nextExpenses = [];
          }
          setExpenses(nextExpenses);
        }
        let nextStockInvoices: StockInvoice[] | null = null;
        if (!failed.stockInvoices) {
          if (
            !data.missingOptionalTables.includes(
              cfg.tableMapping?.stockInvoices || 'stock_invoices'
            ) ||
            data.stockInvoices.length > 0
          ) {
            nextStockInvoices = data.stockInvoices;
          } else {
            nextStockInvoices = [];
          }
          setStockInvoices(nextStockInvoices);
        }

        // Seed seen invoice IDs, products, and expenses on first successful sync for this user;
        // on subsequent silent/realtime polls, slide in a bottom-right toast and record notifications.
        const isOutsideLocalWrite = Date.now() - lastLocalWriteRef.current > 8000;
        const batchNowIso = new Date().toISOString();
        const incomingNotifications: AppNotification[] = [];

        if (hasSeededInvoiceIdsRef.current !== requestUid) {
          if (!failed.sales) {
            data.invoices.forEach((inv) => {
              if (inv.id) seenInvoiceIdsRef.current.add(`sale:${inv.id}`);
            });
          }
          if (!failed.stockInvoices && nextStockInvoices) {
            nextStockInvoices.forEach((inv) => {
              if (inv.id) seenInvoiceIdsRef.current.add(`stock:${inv.id}`);
            });
          }
          if (!failed.sales && !failed.stockInvoices) {
            hasSeededInvoiceIdsRef.current = requestUid;
          }
        } else {
          if (!failed.sales && data.invoices.length > 0) {
            const unseenSales = data.invoices.filter(
              (inv) => inv.id && !seenInvoiceIdsRef.current.has(`sale:${inv.id}`)
            );
            if (unseenSales.length > 0) {
              unseenSales.forEach((inv) => {
                seenInvoiceIdsRef.current.add(`sale:${inv.id}`);
                const s = getInvoiceProductSummary(inv, lang);
                incomingNotifications.push({
                  id: `sale:${inv.id}`,
                  type: 'sale',
                  title:
                    lang === 'bn'
                      ? `নতুন বিক্রি (${inv.invoiceNo})`
                      : `New Sale (${inv.invoiceNo})`,
                  message: `${s.title}${s.extraCount > 0 ? ` +${formatCount(s.extraCount, lang)}` : ''} · ${formatMoney(inv.grandTotal, lang)} · ${inv.customerName}`,
                  timestamp: pickNotificationTimestamp(inv.createdAt, batchNowIso),
                  read: false,
                  source: 'mobile',
                  invoiceId: inv.id,
                });
              });
              const latestSale = unseenSales[0];
              const summary = getInvoiceProductSummary(latestSale, lang);
              setSaleToast({
                invoice: latestSale,
                remainingSummary: `${summary.title}${summary.extraCount > 0 ? ` +${formatCount(summary.extraCount, lang)}` : ''} · ${latestSale.customerName}`,
              });
            }
          }
          if (!failed.stockInvoices && nextStockInvoices && nextStockInvoices.length > 0) {
            const unseenStocks = nextStockInvoices.filter(
              (inv) => inv.id && !seenInvoiceIdsRef.current.has(`stock:${inv.id}`)
            );
            if (unseenStocks.length > 0) {
              unseenStocks.forEach((inv) => {
                seenInvoiceIdsRef.current.add(`stock:${inv.id}`);
                const firstItem = inv.items[0];
                const stockMsg = firstItem
                  ? [
                      firstItem.productName,
                      formatQtyWithUnit(firstItem.qty, firstItem.unit, lang),
                      formatMoney(inv.totalAmount, lang),
                      inv.supplierName || '',
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : `${formatMoney(inv.totalAmount, lang)}${inv.supplierName ? ` · ${inv.supplierName}` : ''}`;
                incomingNotifications.push({
                  id: `stock:${inv.id}`,
                  type: 'stock_invoice',
                  title:
                    lang === 'bn'
                      ? `নতুন স্টক ইনভয়েস (${inv.invoiceNo})`
                      : `New Stock Invoice (${inv.invoiceNo})`,
                  message: stockMsg,
                  timestamp: pickNotificationTimestamp(inv.createdAt, batchNowIso),
                  read: false,
                  source: 'mobile',
                  invoiceId: inv.id,
                });
              });
              const latestStock = unseenStocks[0];
              const first = latestStock.items[0];
              const summaryText = first
                ? [
                    first.productName,
                    formatQtyWithUnit(first.qty, first.unit, lang),
                    first.color ? `${lang === 'bn' ? 'কালার' : 'Color'}: ${first.color}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : latestStock.supplierName;
              setStockToast({
                invoice: latestStock,
                summaryText,
              });
            }
          }
        }

        // Track added/updated products from mobile app
        if (!failed.products && nextProducts !== null) {
          if (hasSeededProductsRef.current !== requestUid) {
            const seeded = new Map<string, Product>();
            nextProducts.forEach((p) => {
              if (p.id) seeded.set(p.id, p);
            });
            prevProductsMapRef.current = seeded;
            hasSeededProductsRef.current = requestUid;
          } else {
            if (isOutsideLocalWrite) {
              const prevMap = prevProductsMapRef.current;
              const nowIso = new Date().toISOString();
              nextProducts.forEach((p) => {
                if (!p.id) return;
                const prev = prevMap.get(p.id);
                if (!prev) {
                  incomingNotifications.push({
                    id: `prod_add:${p.id}:${nowIso}`,
                    type: 'product_added',
                    title:
                      lang === 'bn'
                        ? `নতুন পণ্য যোগ: ${p.name}`
                        : `Product Added: ${p.name}`,
                    message: [
                      formatQtyWithUnit(p.stockQty, p.unit, lang),
                      p.sellingPrice > 0 ? formatMoney(p.sellingPrice, lang) : '',
                      [p.ram, p.rom].filter(Boolean).join('/'),
                    ]
                      .filter(Boolean)
                      .join(' · '),
                    timestamp: pickNotificationTimestamp(p.createdAt, batchNowIso),
                    read: false,
                    source: 'mobile',
                    productId: p.id,
                  });
                } else {
                  const changes: string[] = [];
                  const qtyChanged = roundStockQty(prev.stockQty) !== roundStockQty(p.stockQty);
                  if (qtyChanged) {
                    changes.push(
                      lang === 'bn'
                        ? `স্টক: ${formatCount(prev.stockQty, lang)} → ${formatCount(p.stockQty, lang)}`
                        : `Stock: ${prev.stockQty} → ${p.stockQty}`
                    );
                  }
                  if (roundMoney(prev.purchasePrice) !== roundMoney(p.purchasePrice)) {
                    changes.push(
                      lang === 'bn'
                        ? `ক্রয়: ${formatMoney(prev.purchasePrice, lang)} → ${formatMoney(p.purchasePrice, lang)}`
                        : `Buy: ${formatMoney(prev.purchasePrice, lang)} → ${formatMoney(p.purchasePrice, lang)}`
                    );
                  }
                  if (roundMoney(prev.sellingPrice) !== roundMoney(p.sellingPrice)) {
                    changes.push(
                      lang === 'bn'
                        ? `বিক্রয়: ${formatMoney(prev.sellingPrice, lang)} → ${formatMoney(p.sellingPrice, lang)}`
                        : `Sell: ${formatMoney(prev.sellingPrice, lang)} → ${formatMoney(p.sellingPrice, lang)}`
                    );
                  }
                  if ((prev.ram || '') !== (p.ram || '') || (prev.rom || '') !== (p.rom || '')) {
                    const spec = [p.ram, p.rom].filter(Boolean).join('/');
                    changes.push(spec ? `${spec}` : lang === 'bn' ? 'র‍্যাম/রোম আপডেট' : 'RAM/ROM updated');
                  }
                  if ((prev.colors || []).join(',') !== (p.colors || []).join(',')) {
                    changes.push(
                      lang === 'bn'
                        ? `কালার আপডেট (${(p.colors || []).join(', ') || '-'})`
                        : `Colors updated (${(p.colors || []).join(', ') || '-'})`
                    );
                  }
                  if (prev.name !== p.name) {
                    changes.push(lang === 'bn' ? `নাম: ${p.name}` : `Name: ${p.name}`);
                  }
                  if (changes.length > 0) {
                    incomingNotifications.push({
                      id: `prod_upd:${p.id}:${p.updatedAt || nowIso}:${changes.join('|')}`,
                      type: qtyChanged ? 'stock_update' : 'product_updated',
                      title: qtyChanged
                        ? lang === 'bn'
                          ? `স্টক আপডেট: ${p.name}`
                          : `Stock Updated: ${p.name}`
                        : lang === 'bn'
                        ? `পণ্য পরিবর্তন: ${p.name}`
                        : `Product Updated: ${p.name}`,
                      message: changes.join(' · '),
                      timestamp: batchNowIso,
                      read: false,
                      source: 'mobile',
                      productId: p.id,
                    });
                  }
                }
              });
            }
            const nextMap = new Map<string, Product>();
            nextProducts.forEach((p) => {
              if (p.id) nextMap.set(p.id, p);
            });
            prevProductsMapRef.current = nextMap;
          }
        }

        // Track new expenses from mobile app
        if (!failed.expenses && nextExpenses !== null) {
          if (hasSeededExpensesRef.current !== requestUid) {
            const seededExp = new Set<string>();
            nextExpenses.forEach((ex) => {
              if (ex.id) seededExp.add(ex.id);
            });
            prevExpensesIdsRef.current = seededExp;
            hasSeededExpensesRef.current = requestUid;
          } else {
            if (isOutsideLocalWrite) {
              const prevExp = prevExpensesIdsRef.current;
              nextExpenses.forEach((ex) => {
                if (!ex.id || prevExp.has(ex.id)) return;
                incomingNotifications.push({
                  id: `expense:${ex.id}`,
                  type: 'expense',
                  title:
                    lang === 'bn'
                      ? `নতুন খরচ: ${ex.name || 'খরচ'}`
                      : `New Expense: ${ex.name || 'Expense'}`,
                  message: [
                    formatMoney(ex.amount, lang),
                    ex.expenseDate || '',
                    ex.description || '',
                  ]
                    .filter(Boolean)
                    .join(' · '),
                  timestamp: pickNotificationTimestamp(ex.createdAt, batchNowIso),
                  read: false,
                  source: 'mobile',
                  expenseId: ex.id,
                });
              });
            }
            const nextExp = new Set<string>();
            nextExpenses.forEach((ex) => {
              if (ex.id) nextExp.add(ex.id);
            });
            prevExpensesIdsRef.current = nextExp;
          }
        }

        if (incomingNotifications.length > 0) {
          pushNotifications(incomingNotifications);
        }
        let cachedLogo = '';
        try {
          if (uid) cachedLogo = localStorage.getItem(`hn_shop_logo_${uid}`) || '';
        } catch {
          // ignore storage errors
        }
        let nextShopSnapshot: ShopSettings | null = null;
        if (data.shopSettings) {
          const syncedShopName = !isPlaceholderShopName(data.shopSettings?.shopName)
            ? data.shopSettings.shopName.trim()
            : '';
          const syncedLogo = data.shopSettings.logoUrl || cachedLogo || '';
          if (uid && data.shopSettings.logoUrl) {
            try {
              localStorage.setItem(`hn_shop_logo_${uid}`, data.shopSettings.logoUrl);
            } catch {
              // ignore storage errors
            }
          }
          setShopSettings((prev) => {
            nextShopSnapshot = {
              ...prev,
              ...data.shopSettings,
              shopName: syncedShopName || prev.shopName,
              address: data.shopSettings?.address || prev.address,
              phone: data.shopSettings?.phone || prev.phone,
              logoUrl: syncedLogo || prev.logoUrl || '',
              brandAppName: '',
            };
            return nextShopSnapshot;
          });
          if (syncedShopName) {
            setSession((prev) =>
              prev && prev.shopName !== syncedShopName
                ? { ...prev, shopName: syncedShopName }
                : prev
            );
          }
        } else if (cachedLogo) {
          setShopSettings((prev) => (prev.logoUrl ? prev : { ...prev, logoUrl: cachedLogo }));
        }
        if (data.businessId) {
          setSession((prev) =>
            prev && prev.businessId !== data.businessId
              ? { ...prev, businessId: data.businessId }
              : prev
          );
        }

        // Persist lightweight per-account snapshot strictly keyed by uid when core tables loaded cleanly
        if (uid && !failed.products && !failed.sales) {
          try {
            const payload = {
              uid,
              ts: Date.now(),
              products: nextProducts ?? [],
              invoices: data.invoices,
              customers: !failed.customers ? data.customers : undefined,
              salesmen: nextSalesmen ?? undefined,
              expenses: nextExpenses ?? undefined,
              stockInvoices: nextStockInvoices ?? undefined,
              shopSettings: nextShopSnapshot ?? data.shopSettings ?? undefined,
            };
            const serialized = JSON.stringify(payload);
            if (serialized.length < 3_500_000) {
              localStorage.setItem(`hn_acct_cache_${uid}`, serialized);
            }
          } catch {
            // ignore quota errors
          }
        }

        const realWarnings = data.warnings.filter(
          (w) => !/failed to fetch|networkerror|load failed|table missing \(cached\)/i.test(w)
        );
        const totalRecords =
          data.products.length +
          data.invoices.length +
          data.customers.length +
          data.expenses.length +
          data.stockInvoices.length;
        if (totalRecords > 0) {
          silentTimeoutRetryUidRef.current = null;
          setSyncNotice(null);
        }
        if (!isSilent) {
          if (realWarnings.length > 0) {
            const firstWarn = realWarnings[0];
            if (/\btimeout\b/i.test(firstWarn)) {
              setSyncNotice(
                lang === 'bn'
                  ? 'নেট ধীরগতির কারণে সিঙ্ক হতে সময় লাগছে — আগের ডাটা নিরাপদ আছে। একটু পর আবার সিঙ্ক করুন।'
                  : 'Sync is taking longer due to slow network — your existing data is safe. Please try again.'
              );
            } else {
              setSyncNotice(firstWarn);
            }
          } else if (totalRecords === 0 && options?.notifySuccess) {
            const uidTag = uid.slice(0, 8);
            const bizTag = (data.businessId || bizId || '').slice(0, 8) || 'none';
            setSyncNotice(
              lang === 'bn'
                ? `এই আইডিতে কোনো ডাটা পাওয়া যায়নি (ID: ${uidTag} · Biz: ${bizTag})। আপনার টেবিল/RLS অথবা Business ID সংযোগ যাচাই করুন।`
                : `No records found for this account (ID: ${uidTag} · Biz: ${bizTag}).`
            );
          } else {
            setSyncNotice(null);
            if (options?.notifySuccess) {
              setActionNotice(
                lang === 'bn'
                  ? `সিঙ্ক সম্পন্ন! পণ্য: ${data.products.length}, বিক্রি: ${data.invoices.length}, স্টক: ${data.stockInvoices.length}, কাস্টমার: ${data.customers.length}`
                  : `Synced! Products: ${data.products.length}, Sales: ${data.invoices.length}, Stock: ${data.stockInvoices.length}, Customers: ${data.customers.length}`
              );
            }
          }
        } else if (realWarnings.length > 0 && totalRecords === 0) {
          // Surface real permission/RLS/column errors when no data could load after login
          const firstWarn = realWarnings[0];
          if (/\btimeout\b/i.test(firstWarn)) {
            if (liveRecordCountRef.current === 0) {
              if (silentTimeoutRetryUidRef.current !== requestUid) {
                silentTimeoutRetryUidRef.current = requestUid;
                if (silentRetryTimerRef.current) window.clearTimeout(silentRetryTimerRef.current);
                silentRetryTimerRef.current = window.setTimeout(() => {
                  if (activeSyncUserIdRef.current?.trim().toLowerCase() === requestUid) {
                    void syncFromSupabase(cfg, uid, bizId, { silent: true });
                  }
                }, 2000);
              } else {
                setSyncNotice(
                  lang === 'bn'
                    ? 'নেট ধীরগতির কারণে ডাটা লোড হতে সময় লাগছে। একটু পর সিঙ্ক বাটনে ক্লিক করুন।'
                    : 'Data is taking longer to load due to slow network. Please click Sync to retry.'
                );
              }
            }
          } else {
            setSyncNotice(firstWarn);
          }
        } else if (realWarnings.length === 0) {
          setSyncNotice(null);
        }
      } catch (err: any) {
        const msg = String(err?.message || '');
        if (!isSilent && !/failed to fetch|networkerror|load failed/i.test(msg)) {
          setSyncNotice(msg || 'Supabase sync error');
        }
      } finally {
        if (!isSilent) {
          setIsSyncing(false);
        }
        if (shouldShowLoading) {
          setIsLoadingData(false);
        }
      }
    },
    [supabaseConfig, session?.userId, session?.businessId, lang, pushNotifications]
  );

  const syncTimerRef = useRef<number | null>(null);
  const isLoggedIn = Boolean(session);
  const sessionUserId = session?.userId;
  const sessionBusinessId = session?.businessId;

  // Auto-sync & Debounced Realtime listener when connected to Supabase
  useEffect(() => {
    if (!supabaseConfig.enabled || !isLoggedIn) return;
    void syncFromSupabase(supabaseConfig, sessionUserId, sessionBusinessId, {
      silent: true,
      showLoading: liveRecordCountRef.current === 0,
    });

    const client = getSupabaseClient(supabaseConfig);
    if (!client) return;

    const scheduleSync = () => {
      // Avoid overwriting immediate optimistic state during an active local mutation window
      const elapsed = Date.now() - lastLocalWriteRef.current;
      const delay = elapsed < 600 ? 600 - elapsed : 120;
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = window.setTimeout(() => {
        void syncFromSupabase(supabaseConfig, sessionUserId, sessionBusinessId, { silent: true });
      }, delay);
    };

    const m = { ...DEFAULT_TABLE_MAPPING, ...(supabaseConfig.tableMapping || {}) };
    const uidFilter =
      sessionUserId && isUuid(sessionUserId) ? `user_id=eq.${sessionUserId}` : undefined;
    const bizFilter =
      sessionBusinessId && isUuid(sessionBusinessId) && sessionBusinessId !== sessionUserId
        ? `business_id=eq.${sessionBusinessId}`
        : undefined;
    const watchedTables = Array.from(
      new Set([
        m.products,
        m.sales,
        m.customers,
        m.shopSettings,
        m.expenses || 'expenses',
        m.stockInvoices || 'stock_invoices',
        'purchases',
        'stock_purchases',
        'stock_in',
      ])
    );
    const stockInvTableName = m.stockInvoices || 'stock_invoices';
    let channel = client.channel(`hisabnexa-live-sync-${sessionUserId || sessionBusinessId || 'anon'}`);

    const isRowForCurrentAccount = (rawRow: any): boolean => {
      if (!rawRow || typeof rawRow !== 'object' || !sessionUserId) return false;
      const targetUid = sessionUserId.trim().toLowerCase();
      const targetBiz = sessionBusinessId ? sessionBusinessId.trim().toLowerCase() : '';
      const ownerVals = [
        rawRow.user_id,
        rawRow.owner_id,
        rawRow.uid,
        rawRow.created_by,
        rawRow.merchant_id,
        rawRow.auth_id,
        rawRow.auth_user_id,
      ]
        .filter((v) => v !== undefined && v !== null && String(v).trim() !== '')
        .map((v) => String(v).trim().toLowerCase());
      if (ownerVals.length > 0) {
        return ownerVals.includes(targetUid);
      }
      if (targetBiz) {
        const tenantVals = [
          rawRow.business_id,
          rawRow.businessId,
          rawRow.shop_id,
          rawRow.shopId,
          rawRow.store_id,
          rawRow.storeId,
        ]
          .filter((v) => v !== undefined && v !== null && String(v).trim() !== '')
          .map((v) => String(v).trim().toLowerCase());
        return tenantVals.includes(targetBiz);
      }
      return false;
    };

    const handleIncomingSaleRow = (rawRow: any) => {
      if (!isRowForCurrentAccount(rawRow)) return;
      const normalized = normalizeSaleRow(rawRow);
      if (!normalized.id || seenInvoiceIdsRef.current.has(`sale:${normalized.id}`)) return;
      seenInvoiceIdsRef.current.add(`sale:${normalized.id}`);
      const summary = getInvoiceProductSummary(normalized, lang);
      // Mobile-app sale: ONLY show bottom-right toast + record in notifications (do NOT open InvoiceModal)
      setSaleToast({
        invoice: normalized,
        remainingSummary: `${summary.title} · ${normalized.customerName}`,
      });
      pushNotifications([
        {
          id: `sale:${normalized.id}`,
          type: 'sale',
          title:
            lang === 'bn'
              ? `নতুন বিক্রি (${normalized.invoiceNo})`
              : `New Sale (${normalized.invoiceNo})`,
          message: `${summary.title}${summary.extraCount > 0 ? ` +${formatCount(summary.extraCount, lang)}` : ''} · ${formatMoney(normalized.grandTotal, lang)} · ${normalized.customerName}`,
          timestamp: pickNotificationTimestamp(normalized.createdAt, new Date().toISOString()),
          read: false,
          source: 'mobile',
          invoiceId: normalized.id,
        },
      ]);
    };

    const handleIncomingStockRow = (rawRow: any) => {
      if (!isRowForCurrentAccount(rawRow)) return;
      const normalized = normalizeStockInvoiceRow(rawRow);
      if (!normalized.id || seenInvoiceIdsRef.current.has(`stock:${normalized.id}`)) return;
      seenInvoiceIdsRef.current.add(`stock:${normalized.id}`);
      const first = normalized.items[0];
      const summaryText = first
        ? [
            first.productName,
            `${formatQtyWithUnit(first.qty, first.unit, lang)}`,
            first.color ? `${lang === 'bn' ? 'কালার' : 'Color'}: ${first.color}` : '',
          ]
            .filter(Boolean)
            .join(' · ')
        : normalized.supplierName;
      setStockToast({ invoice: normalized, summaryText });
      pushNotifications([
        {
          id: `stock:${normalized.id}`,
          type: 'stock_invoice',
          title:
            lang === 'bn'
              ? `নতুন স্টক ইনভয়েস (${normalized.invoiceNo})`
              : `New Stock Invoice (${normalized.invoiceNo})`,
          message: first
            ? [
                first.productName,
                formatQtyWithUnit(first.qty, first.unit, lang),
                formatMoney(normalized.totalAmount, lang),
                normalized.supplierName || '',
              ]
                .filter(Boolean)
                .join(' · ')
            : `${formatMoney(normalized.totalAmount, lang)}${normalized.supplierName ? ` · ${normalized.supplierName}` : ''}`,
          timestamp: pickNotificationTimestamp(normalized.createdAt, new Date().toISOString()),
          read: false,
          source: 'mobile',
          invoiceId: normalized.id,
        },
      ]);
    };

    const isStockTable = (tbl: string) =>
      tbl === stockInvTableName ||
      tbl === 'purchases' ||
      tbl === 'stock_purchases' ||
      tbl === 'stock_in';

    if (uidFilter || bizFilter) {
      for (const tbl of watchedTables) {
        if (uidFilter) {
          channel = channel.on(
            'postgres_changes',
            { event: '*', schema: 'public', table: tbl, filter: uidFilter },
            (payload: any) => {
              if (payload?.eventType === 'INSERT') {
                if (tbl === m.sales) handleIncomingSaleRow(payload.new);
                if (isStockTable(tbl)) handleIncomingStockRow(payload.new);
              }
              scheduleSync();
            }
          );
        }
        if (bizFilter) {
          channel = channel.on(
            'postgres_changes',
            { event: '*', schema: 'public', table: tbl, filter: bizFilter },
            (payload: any) => {
              if (payload?.eventType === 'INSERT') {
                if (tbl === m.sales) handleIncomingSaleRow(payload.new);
                if (isStockTable(tbl)) handleIncomingStockRow(payload.new);
              }
              scheduleSync();
            }
          );
        }
      }
    }

    const isBroadcastForCurrentAccount = (payload: any): boolean => {
      if (!sessionUserId) return false;
      const pUid = payload?.userId ? String(payload.userId).trim().toLowerCase() : '';
      const pBiz = payload?.businessId ? String(payload.businessId).trim().toLowerCase() : '';
      if (pUid) return pUid === sessionUserId.trim().toLowerCase();
      if (pBiz && sessionBusinessId) return pBiz === sessionBusinessId.trim().toLowerCase();
      return false;
    };

    channel = channel
      .on('broadcast', { event: 'sale_invoice_created' }, ({ payload }: any) => {
        if (payload?.source === 'web' || !isBroadcastForCurrentAccount(payload)) return;
        if (payload?.invoice) {
          handleIncomingSaleRow(payload.invoice);
        }
        scheduleSync();
      })
      .on('broadcast', { event: 'stock_invoice_created' }, ({ payload }: any) => {
        if (payload?.source === 'web' || !isBroadcastForCurrentAccount(payload)) return;
        if (payload?.invoice) {
          handleIncomingStockRow(payload.invoice);
        }
        scheduleSync();
      })
      .on('broadcast', { event: 'product_updated' }, ({ payload }: any) => {
        if (payload?.source === 'web' || !isBroadcastForCurrentAccount(payload)) return;
        scheduleSync();
      })
      .on('broadcast', { event: 'shop_settings_updated' }, ({ payload }: any) => {
        if (payload?.source === 'web' || !isBroadcastForCurrentAccount(payload)) return;
        scheduleSync();
      });

    channel.subscribe();

    // Silent background auto-pull on focus, visibility, reconnect, or fast 10s interval (zero spinner/notice)
    let lastAutoPullAt = Date.now();
    const triggerAutoPull = (force = false) => {
      if (document.visibilityState === 'hidden') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const now = Date.now();
      if (!force && now - lastAutoPullAt < 2500) return;
      if (now - lastLocalWriteRef.current < 800) return;
      lastAutoPullAt = now;
      void syncFromSupabase(supabaseConfig, sessionUserId, sessionBusinessId, { silent: true });
    };

    const handleFocus = () => triggerAutoPull();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') triggerAutoPull();
    };
    const handleOnline = () => triggerAutoPull(true);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);
    const pollInterval = window.setInterval(() => triggerAutoPull(), 10000);

    return () => {
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearInterval(pollInterval);
      client.removeChannel(channel);
    };
  }, [supabaseConfig, isLoggedIn, sessionUserId, sessionBusinessId, syncFromSupabase, lang, pushNotifications]);



  // --- Auth Handlers ---

  const handleLogin = async (phone: string, password: string) => {
    const variants = normalizePhoneVariants(phone);

    if (supabaseConfig.enabled) {
      // Clear any previous account's data & auth tokens immediately before authenticating
      clearAllSupabaseAuthStorage();
      clearAllUserData();
      const res = await loginWithSupabase(supabaseConfig, phone, password);
      if (res.ok && res.session) {
        activeSyncUserIdRef.current = res.session.userId || null;
        setSession(res.session);
        setActiveTab('dashboard');
        if (res.shopSettings) {
          setShopSettings((prev) => ({ ...prev, ...res.shopSettings }));
        }
        // Single initial sync is triggered automatically by the session useEffect above.
        return { ok: true };
      }
      return {
        ok: false,
        error: res.error,
        needsLoginFixSql: res.needsLoginFixSql,
        diagnostics: res.diagnostics,
      };
    }

    const localSm = salesmen.find(
      (s) => variants.includes(s.phone.trim()) && s.password === password
    );
    if (localSm) {
      if (!localSm.active) {
        return {
          ok: false,
          error:
            lang === 'bn'
              ? 'এই সেলসম্যান অ্যাকাউন্টটি ব্লক করা আছে।'
              : 'This salesman account is blocked.',
        };
      }
      setSession({
        role: 'salesman',
        salesmanId: localSm.id,
        displayName: localSm.name,
        phone: localSm.phone,
        permissions: resolvePermissions('salesman', localSm.permissions),
      });
      return { ok: true };
    }

    return {
      ok: false,
      error:
        lang === 'bn'
          ? 'ব্যাকএন্ড Secrets-এ SUPABASE_URL ও SUPABASE_ANON_KEY সেট করা হয়নি, অথবা ডেমো দেখুন।'
          : 'SUPABASE_URL and SUPABASE_ANON_KEY are not set in Secrets yet, or use Demo Preview.',
    };
  };

  const handleLogout = async () => {
    clearAllSupabaseAuthStorage();
    clearAllUserData();
    setSession(null);
    setActiveTab('dashboard');
    setAuthChecking(false);
    if (supabaseConfig.enabled) {
      void signOutSupabase(supabaseConfig);
    }
  };

  // --- CRUD Handlers ---

  useEffect(() => {
    if (!actionNotice) return;
    const timer = window.setTimeout(() => setActionNotice(null), 3500);
    return () => window.clearTimeout(timer);
  }, [actionNotice]);

  const handleAddProductToCart = (product: Product) => {
    if (product.stockQty <= 0) {
      setActionNotice(
        lang === 'bn' ? `"${product.name}" এর স্টক শেষ!` : `"${product.name}" is out of stock!`
      );
      return;
    }

    const existing = posCart.find((item) => item.productId === product.id);
    if (existing && existing.qty >= product.stockQty) {
      setActionNotice(
        lang === 'bn'
          ? `"${product.name}" এর সবগুলো স্টক (${formatQtyWithUnit(
              product.stockQty,
              product.unit,
              lang
            )}) কার্টে আছে।`
          : `All ${formatQtyWithUnit(product.stockQty, product.unit, lang)} of "${
              product.name
            }" are already in the cart.`
      );
      return;
    }

    const addAmount = Math.min(1, roundStockQty(product.stockQty - (existing?.qty || 0)));

    setPosCart((prev) => {
      const prevItem = prev.find((item) => item.productId === product.id);
      if (prevItem) {
        if (prevItem.qty >= product.stockQty) return prev;
        const nextQty = roundStockQty(Math.min(product.stockQty, prevItem.qty + addAmount));
        return prev.map((item) =>
          item.productId === product.id
            ? {
                ...item,
                qty: nextQty,
                unit: product.unit || item.unit || 'piece',
                totalPrice: roundMoney(nextQty * item.unitPrice),
              }
            : item
        );
      }
      return [
        ...prev,
        {
          id: generateUuid(),
          productId: product.id,
          name: product.name,
          brand: product.brand,
          model: product.model,
          unit: product.unit || 'piece',
          qty: addAmount,
          unitPrice: product.sellingPrice,
          purchasePrice: product.purchasePrice,
          totalPrice: roundMoney(product.sellingPrice * addAmount),
        },
      ];
    });

    const nextRemaining = Math.max(
      0,
      roundStockQty(product.stockQty - ((existing?.qty || 0) + addAmount))
    );
    setActionNotice(
      lang === 'bn'
        ? `কার্টে যোগ হয়েছে: ${product.name} · বাকি স্টক: ${formatQtyWithUnit(
            nextRemaining,
            product.unit,
            lang
          )}`
        : `Added to cart: ${product.name} · Remaining: ${formatQtyWithUnit(
            nextRemaining,
            product.unit,
            lang
          )}`
    );
  };

  const handleSaveProduct = async (prod: Product): Promise<boolean> => {
    lastLocalWriteRef.current = Date.now();
    const prevProd = products.find((p) => p.id === prod.id);
    const stampedProd: Product = {
      ...prod,
      id: ensureUuid(prod.id),
      stockQty: Math.max(0, roundStockQty(prod.stockQty)),
      updatedAt: new Date().toISOString(),
    };
    setProducts((prev) => [stampedProd, ...prev.filter((p) => p.id !== stampedProd.id)]);
    saveProductColorStocks(stampedProd.id, stampedProd.colorStocks, session?.userId);
    saveProductColorImeis(stampedProd.id, stampedProd.colorImeis, session?.userId);

    // Auto-create a full Stock Invoice whenever a new product is added or stock qty increases
    const addedQty = prevProd
      ? roundStockQty(stampedProd.stockQty - (prevProd.stockQty || 0))
      : stampedProd.stockQty;
    let autoStockInvoice: StockInvoice | null = null;
    if (addedQty > 0) {
      const colorText = (stampedProd.colors || []).filter(Boolean).join(', ');
      const lineTotal = roundMoney((stampedProd.purchasePrice || 0) * addedQty);
      const effectiveSupplierName =
        (stampedProd.supplierName || '').trim() ||
        (lang === 'bn' ? 'নিজস্ব স্টক এন্ট্রি' : 'Direct Stock Entry');
      const effectiveSupplierPhone =
        (stampedProd.supplierPhone || '').trim() || effectiveShopSettings.phone || '';
      autoStockInvoice = {
        id: generateUuid(),
        invoiceNo: makeStockInvoiceNo(),
        purchaseDate: prevProd ? getTodayISO() : stampedProd.entryDate || getTodayISO(),
        createdAt: new Date().toISOString(),
        supplierName: effectiveSupplierName,
        supplierPhone: effectiveSupplierPhone,
        supplierAddress: effectiveShopSettings.address || '',
        items: [
          {
            id: generateUuid(),
            productId: stampedProd.id,
            productName: stampedProd.name,
            sku: stampedProd.sku || '',
            brand: stampedProd.brand || '',
            model: stampedProd.model || '',
            color: colorText,
            colorStocks: stampedProd.colorStocks,
            ram: stampedProd.ram || '',
            rom: stampedProd.rom || '',
            imeiOrSerial: stampedProd.imeiOrSerial || '',
            unit: stampedProd.unit || 'piece',
            qty: addedQty,
            unitPrice: roundMoney(stampedProd.purchasePrice || 0),
            totalPrice: lineTotal,
          },
        ],
        subtotal: lineTotal,
        discount: 0,
        totalAmount: lineTotal,
        paidAmount: lineTotal,
        dueAmount: 0,
        paymentStatus: 'paid',
        paymentMethod: 'CASH',
        notes: stampedProd.notes || '',
      };
      seenInvoiceIdsRef.current.add(`stock:${autoStockInvoice.id}`);
      setStockInvoices((prev) => [autoStockInvoice!, ...prev]);
      const clientForPreview = getSupabaseClient(supabaseConfig);
      if (!clientForPreview) {
        const summaryParts = [
          stampedProd.name,
          formatQtyWithUnit(addedQty, stampedProd.unit, lang),
          colorText ? `${lang === 'bn' ? 'কালার' : 'Color'}: ${colorText}` : '',
        ].filter(Boolean);
        setStockToast({
          invoice: autoStockInvoice,
          summaryText: summaryParts.join(' · '),
        });
        setAutoPrintStockInvoice(false);
        setActiveStockInvoice(autoStockInvoice);
      }
    }

    const client = getSupabaseClient(supabaseConfig);
    if (client) {
      const { error, savedId } = await smartUpsertRow(
        client,
        supabaseConfig.tableMapping.products,
        toProductRow(
          stampedProd,
          session?.userId,
          session?.businessId,
          supabaseConfig.tableMapping.products
        )
      );
      lastLocalWriteRef.current = Date.now();
      if (error) {
        setSyncNotice(`Products sync: ${error.message}`);
        return false;
      }
      if (savedId && savedId !== stampedProd.id) {
        saveProductColorStocks(savedId, stampedProd.colorStocks, session?.userId);
        removeProductColorStocks(stampedProd.id, session?.userId);
        saveProductColorImeis(savedId, stampedProd.colorImeis, session?.userId);
        removeProductColorImeis(stampedProd.id, session?.userId);
        setProducts((prev) =>
          prev.map((p) => (p.id === stampedProd.id ? { ...p, id: savedId } : p))
        );
      }
      if (autoStockInvoice) {
        const finalInv: StockInvoice =
          savedId && savedId !== stampedProd.id
            ? {
                ...autoStockInvoice,
                items: autoStockInvoice.items.map((it) => ({ ...it, productId: savedId })),
              }
            : autoStockInvoice;
        const colorText = (stampedProd.colors || []).filter(Boolean).join(', ');
        const summaryParts = [
          stampedProd.name,
          formatQtyWithUnit(addedQty, stampedProd.unit, lang),
          colorText ? `${lang === 'bn' ? 'কালার' : 'Color'}: ${colorText}` : '',
        ].filter(Boolean);
        setStockToast({
          invoice: finalInv,
          summaryText: summaryParts.join(' · '),
        });
        setAutoPrintStockInvoice(false);
        setActiveStockInvoice(finalInv);
        const stockInvTbl = supabaseConfig.tableMapping.stockInvoices || 'stock_invoices';
        const invRes = await smartUpsertRow(
          client,
          stockInvTbl,
          toStockInvoiceRow(finalInv, session?.userId, session?.businessId)
        );
        if (invRes.error) {
          setSyncNotice(`Stock Invoice sync: ${invRes.error.message}`);
        }
        void broadcastInvoiceEvent(
          client,
          'stock_invoice_created',
          { invoice: finalInv },
          session?.userId,
          session?.businessId
        );
      }
      void broadcastInvoiceEvent(
        client,
        'product_updated',
        { productId: savedId || stampedProd.id },
        session?.userId,
        session?.businessId
      );
      // Silent non-blocking background refresh so zero latency & zero "Syncing..." notice
      void syncFromSupabase(supabaseConfig, session?.userId, session?.businessId, { silent: true });
      setSyncNotice(null);
      setActionNotice(
        lang === 'bn'
          ? autoStockInvoice
            ? `"${stampedProd.name}" (${formatQtyWithUnit(addedQty, stampedProd.unit, lang)}) স্টকে যোগ হয়েছে ও ইনভয়েস তৈরি হয়েছে (${autoStockInvoice.invoiceNo})`
            : `"${stampedProd.name}" (${formatQtyWithUnit(stampedProd.stockQty, stampedProd.unit, lang)}) সেভ হয়েছে`
          : autoStockInvoice
          ? `"${stampedProd.name}" added & stock invoice created (${autoStockInvoice.invoiceNo})`
          : `"${stampedProd.name}" (${formatQtyWithUnit(stampedProd.stockQty, stampedProd.unit, lang)}) saved`
      );
      return true;
    }

    setActionNotice(
      lang === 'bn'
        ? autoStockInvoice
          ? `"${stampedProd.name}" স্টকে যোগ হয়েছে ও ইনভয়েস তৈরি হয়েছে (${autoStockInvoice.invoiceNo})`
          : `"${stampedProd.name}" (${formatQtyWithUnit(stampedProd.stockQty, stampedProd.unit, lang)}) স্টকে যোগ হয়েছে`
        : autoStockInvoice
        ? `"${stampedProd.name}" added & stock invoice created (${autoStockInvoice.invoiceNo})`
        : `"${stampedProd.name}" (${formatQtyWithUnit(stampedProd.stockQty, stampedProd.unit, lang)}) saved`
    );
    return true;
  };

  const handleDeleteProduct = async (id: string) => {
    lastLocalWriteRef.current = Date.now();
    const removedProd = products.find((p) => p.id === id);
    setProducts((prev) => prev.filter((p) => p.id !== id));
    const client = getSupabaseClient(supabaseConfig);
    if (client) {
      const { error, mode } = await smartDeleteProduct(
        client,
        supabaseConfig.tableMapping.products,
        id,
        session?.userId
      );
      lastLocalWriteRef.current = Date.now();
      if (error) {
        if (removedProd) {
          setProducts((prev) => [removedProd, ...prev.filter((p) => p.id !== id)]);
        }
        setSyncNotice(`Delete product: ${error.message}`);
      } else {
        setSyncNotice(null);
        if (removedProd) {
          setActionNotice(
            mode === 'archived'
              ? lang === 'bn'
                ? `"${removedProd.name}" তালিকা থেকে সরানো হয়েছে (পুরোনো বিক্রয় ইনভয়েস সংরক্ষিত আছে)`
                : `"${removedProd.name}" removed from stock (past invoices preserved)`
              : lang === 'bn'
              ? `"${removedProd.name}" মুছে ফেলা হয়েছে`
              : `"${removedProd.name}" deleted`
          );
        }
        removeProductColorStocks(id, session?.userId);
        void broadcastInvoiceEvent(
          client,
          'product_updated',
          { productId: id, deleted: true },
          session?.userId,
          session?.businessId
        );
        void syncFromSupabase(supabaseConfig, session?.userId, session?.businessId, { silent: true });
      }
    }
  };

  const handleAdjustStock = async (id: string, delta: number) => {
    lastLocalWriteRef.current = Date.now();
    const target = products.find((p) => p.id === id);
    if (!target) return;
    const nextQty = Math.max(0, roundStockQty(target.stockQty + delta));
    const adjustedProd: Product = {
      ...target,
      stockQty: nextQty,
      updatedAt: new Date().toISOString(),
    };

    setProducts((prev) => [adjustedProd, ...prev.filter((p) => p.id !== id)]);

    const client = getSupabaseClient(supabaseConfig);
    if (client) {
      const res = await fastUpdateStockQty(
        client,
        supabaseConfig.tableMapping.products,
        id,
        nextQty,
        session?.userId
      );
      if (res.error) {
        const upRes = await smartUpsertRow(
          client,
          supabaseConfig.tableMapping.products,
          toProductRow(
            adjustedProd,
            session?.userId,
            session?.businessId,
            supabaseConfig.tableMapping.products
          )
        );
        if (upRes.error) {
          setSyncNotice(upRes.error.message);
        } else {
          setSyncNotice(null);
        }
      } else {
        setSyncNotice(null);
      }
      lastLocalWriteRef.current = Date.now();
      void broadcastInvoiceEvent(
        client,
        'product_updated',
        { productId: id },
        session?.userId,
        session?.businessId
      );
      void syncFromSupabase(supabaseConfig, session?.userId, session?.businessId, { silent: true });
    }
  };

  const handleCreateSale = async (invoice: SaleInvoice) => {
    lastLocalWriteRef.current = Date.now();
    const cleanInvoice: SaleInvoice = {
      ...invoice,
      id: ensureUuid(invoice.id),
    };
    setInvoices((prev) => [cleanInvoice, ...prev]);

    // Deduct stock quantities cleanly with decimal precision (and matching per-color stock)
    const updatedProducts: Product[] = [];
    const nextProductList = products.map((p) => {
      const matchedItems = cleanInvoice.items.filter((it) => it.productId === p.id);
      const soldQty = matchedItems.reduce((sum, it) => sum + Number(it.qty || 0), 0);
      if (soldQty <= 0) return p;
      let nextColorStocks = p.colorStocks;
      if (nextColorStocks) {
        for (const it of matchedItems) {
          nextColorStocks = adjustProductColorStocks(nextColorStocks, it.variant, -Number(it.qty || 0));
        }
        saveProductColorStocks(p.id, nextColorStocks, session?.userId);
      }
      const nextProd: Product = {
        ...p,
        colorStocks: nextColorStocks,
        stockQty: Math.max(0, roundStockQty(p.stockQty - soldQty)),
        updatedAt: new Date().toISOString(),
      };
      updatedProducts.push(nextProd);
      return nextProd;
    });
    setProducts(nextProductList);

    const remainingSummary = updatedProducts
      .map((up) =>
        lang === 'bn'
          ? `${up.name}: বাকি ${formatQtyWithUnit(up.stockQty, up.unit, lang)}`
          : `${up.name}: ${formatQtyWithUnit(up.stockQty, up.unit, lang)} left`
      )
      .join(' · ');

    seenInvoiceIdsRef.current.add(`sale:${cleanInvoice.id}`);
    // Web sale: immediately open InvoiceModal AND show the bottom-right toast
    setAutoPrintInvoice(false);
    setActiveInvoice(cleanInvoice);
    setSaleToast({ invoice: cleanInvoice, remainingSummary });

    // Upsert customer record if phone or non-walkin name provided
    let customerToSync: Customer | null = null;
    const cleanCustPhone = (cleanInvoice.customerPhone || '').trim();
    const hasRealPhone = Boolean(cleanCustPhone && cleanCustPhone !== '-');
    if (
      hasRealPhone ||
      (cleanInvoice.customerName &&
        cleanInvoice.customerName !== 'নগদ কাস্টমার' &&
        cleanInvoice.customerName !== 'Walk-in Customer')
    ) {
      const existing = customers.find(
        (c) =>
          (hasRealPhone && c.phone && c.phone.trim() === cleanCustPhone) ||
          c.name.trim().toLowerCase() === cleanInvoice.customerName.trim().toLowerCase()
      );
      if (existing) {
        customerToSync = {
          ...existing,
          totalPurchases: roundMoney(existing.totalPurchases + cleanInvoice.grandTotal),
          totalDue: roundMoney(existing.totalDue + cleanInvoice.dueAmount),
        };
        setCustomers((prev) =>
          prev.map((c) => (c.id === existing.id ? customerToSync! : c))
        );
      } else {
        customerToSync = {
          id: generateUuid(),
          name: cleanInvoice.customerName,
          phone: cleanInvoice.customerPhone || '-',
          address: cleanInvoice.customerAddress || '',
          totalPurchases: cleanInvoice.grandTotal,
          totalDue: cleanInvoice.dueAmount,
          createdAt: new Date().toISOString(),
        };
        setCustomers((prev) => [customerToSync!, ...prev]);
      }
    }

    const client = getSupabaseClient(supabaseConfig);
    if (client) {
      const res = await completeSaleInSupabase(
        client,
        supabaseConfig,
        cleanInvoice,
        updatedProducts,
        customerToSync,
        session?.userId,
        session?.businessId
      );
      if (res.error) {
        setSyncNotice(res.error);
      }
      void broadcastInvoiceEvent(
        client,
        'sale_invoice_created',
        { invoice: cleanInvoice },
        session?.userId,
        session?.businessId
      );
      void syncFromSupabase(supabaseConfig, session?.userId, session?.businessId, { silent: true });
    }
  };

  const handleCreateManualSale = async (
    invoice: SaleInvoice,
    autoStockInvoice?: StockInvoice | null
  ) => {
    await handleCreateSale(invoice);
    if (!autoStockInvoice) return;

    lastLocalWriteRef.current = Date.now();
    const cleanStockInv: StockInvoice = {
      ...autoStockInvoice,
      id: ensureUuid(autoStockInvoice.id),
    };
    seenInvoiceIdsRef.current.add(`stock:${cleanStockInv.id}`);
    setStockInvoices((prev) => [cleanStockInv, ...prev]);
    setStockToast({
      invoice: cleanStockInv,
      summaryText:
        lang === 'bn'
          ? `ম্যানুয়াল ক্রয় (${cleanStockInv.items.length}টি পণ্য) · বিক্রি ${invoice.invoiceNo}`
          : `Manual purchase (${cleanStockInv.items.length} items) · Sale ${invoice.invoiceNo}`,
    });
    setActionNotice(
      lang === 'bn'
        ? `ম্যানুয়াল বিক্রি (${invoice.invoiceNo}) ও অটো ক্রয় ইনভয়েস (${cleanStockInv.invoiceNo}) সম্পন্ন হয়েছে।`
        : `Manual sale (${invoice.invoiceNo}) and purchase invoice (${cleanStockInv.invoiceNo}) created.`
    );

    const client = getSupabaseClient(supabaseConfig);
    if (client) {
      const stockInvTbl = supabaseConfig.tableMapping.stockInvoices || 'stock_invoices';
      const { error } = await smartUpsertRow(
        client,
        stockInvTbl,
        toStockInvoiceRow(cleanStockInv, session?.userId, session?.businessId)
      );
      if (error) {
        setSyncNotice(`Stock Invoice sync: ${error.message}`);
      }
      lastLocalWriteRef.current = Date.now();
      void broadcastInvoiceEvent(
        client,
        'stock_invoice_created',
        { invoice: cleanStockInv },
        session?.userId,
        session?.businessId
      );
    }
  };

  const handleUpdateSale = async (
    updatedInvoice: SaleInvoice,
    originalInvoice: SaleInvoice
  ) => {
    lastLocalWriteRef.current = Date.now();
    const cleanInvoice: SaleInvoice = {
      ...updatedInvoice,
      id: ensureUuid(updatedInvoice.id),
    };
    setInvoices((prev) =>
      prev.map((inv) => (inv.id === originalInvoice.id ? cleanInvoice : inv))
    );
    if (activeInvoice?.id === originalInvoice.id) {
      setActiveInvoice(cleanInvoice);
    }

    // Reconcile stock delta: restore old sold qty, deduct new sold qty
    const oldQtyByProd = new Map<string, number>();
    for (const it of originalInvoice.items) {
      if (!it.productId) continue;
      oldQtyByProd.set(
        it.productId,
        roundStockQty((oldQtyByProd.get(it.productId) || 0) + Number(it.qty || 0))
      );
    }
    const newQtyByProd = new Map<string, number>();
    for (const it of cleanInvoice.items) {
      if (!it.productId) continue;
      newQtyByProd.set(
        it.productId,
        roundStockQty((newQtyByProd.get(it.productId) || 0) + Number(it.qty || 0))
      );
    }
    const touchedIds = new Set<string>([
      ...oldQtyByProd.keys(),
      ...newQtyByProd.keys(),
    ]);
    const updatedProducts: Product[] = [];
    if (touchedIds.size > 0) {
      const nextProductList = products.map((p) => {
        if (!touchedIds.has(p.id)) return p;
        const oldQ = oldQtyByProd.get(p.id) || 0;
        const newQ = newQtyByProd.get(p.id) || 0;
        const delta = roundStockQty(newQ - oldQ);
        let nextColorStocks = p.colorStocks;
        let colorChanged = false;
        if (nextColorStocks) {
          const oldItems = originalInvoice.items.filter((it) => it.productId === p.id);
          const newItems = cleanInvoice.items.filter((it) => it.productId === p.id);
          const beforeJson = JSON.stringify(nextColorStocks);
          for (const it of oldItems) {
            nextColorStocks = adjustProductColorStocks(nextColorStocks, it.variant, Number(it.qty || 0));
          }
          for (const it of newItems) {
            nextColorStocks = adjustProductColorStocks(nextColorStocks, it.variant, -Number(it.qty || 0));
          }
          colorChanged = JSON.stringify(nextColorStocks) !== beforeJson;
          if (colorChanged) {
            saveProductColorStocks(p.id, nextColorStocks, session?.userId);
          }
        }
        if (Math.abs(delta) < 0.0001 && !colorChanged) return p;
        const nextProd: Product = {
          ...p,
          colorStocks: nextColorStocks,
          stockQty: Math.max(0, roundStockQty(p.stockQty - delta)),
          updatedAt: new Date().toISOString(),
        };
        updatedProducts.push(nextProd);
        return nextProd;
      });
      setProducts(nextProductList);
    }

    // Adjust customer purchase/due totals by the invoice difference
    let customerToSync: Customer | null = null;
    const totalDiff = roundMoney(cleanInvoice.grandTotal - originalInvoice.grandTotal);
    const dueDiff = roundMoney(cleanInvoice.dueAmount - originalInvoice.dueAmount);
    const cleanCustPhone = (cleanInvoice.customerPhone || '').trim();
    const hasRealPhone = Boolean(cleanCustPhone && cleanCustPhone !== '-');
    if (Math.abs(totalDiff) > 0.009 || Math.abs(dueDiff) > 0.009) {
      const existing = customers.find(
        (c) =>
          (cleanInvoice.customerId && c.id === cleanInvoice.customerId) ||
          (hasRealPhone && c.phone && c.phone.trim() === cleanCustPhone) ||
          c.name.trim().toLowerCase() === cleanInvoice.customerName.trim().toLowerCase()
      );
      if (existing) {
        customerToSync = {
          ...existing,
          totalPurchases: Math.max(0, roundMoney(existing.totalPurchases + totalDiff)),
          totalDue: Math.max(0, roundMoney(existing.totalDue + dueDiff)),
        };
        setCustomers((prev) =>
          prev.map((c) => (c.id === existing.id ? customerToSync! : c))
        );
      }
    }

    setActionNotice(
      lang === 'bn'
        ? `ইনভয়েস (${cleanInvoice.invoiceNo}) আপডেট হয়েছে এবং স্টক সমন্বয় করা হয়েছে।`
        : `Invoice (${cleanInvoice.invoiceNo}) updated and stock adjusted.`
    );

    const client = getSupabaseClient(supabaseConfig);
    if (client) {
      const res = await updateSaleInSupabase(
        client,
        supabaseConfig,
        cleanInvoice,
        updatedProducts,
        customerToSync,
        session?.userId,
        session?.businessId
      );
      if (res.error) {
        setSyncNotice(res.error);
      } else {
        setSyncNotice(null);
      }
      void broadcastInvoiceEvent(
        client,
        'product_updated',
        { invoiceId: cleanInvoice.id },
        session?.userId,
        session?.businessId
      );
    }
  };

  const handleDeleteInvoice = async (id: string) => {
    lastLocalWriteRef.current = Date.now();
    setInvoices((prev) => prev.filter((inv) => inv.id !== id));
    const client = getSupabaseClient(supabaseConfig);
    if (client) {
      let q = client.from(supabaseConfig.tableMapping.sales).delete().eq('id', id);
      if (isUuid(session?.userId)) q = q.eq('user_id', session!.userId!);
      await q;
    }
  };

  // --- Expenses CRUD ---
  const handleSaveExpense = async (expense: Expense) => {
    lastLocalWriteRef.current = Date.now();
    const cleanExp: Expense = {
      ...expense,
      id: ensureUuid(expense.id),
      updatedAt: new Date().toISOString(),
    };
    setExpenses((prev) => [cleanExp, ...prev.filter((e) => e.id !== cleanExp.id)]);

    const client = getSupabaseClient(supabaseConfig);
    if (client) {
      const expTbl = supabaseConfig.tableMapping.expenses || 'expenses';
      const { error } = await smartUpsertRow(
        client,
        expTbl,
        toExpenseRow(cleanExp, session?.userId, session?.businessId, expTbl)
      );
      if (error) {
        setSyncNotice(`Expenses sync: ${error.message}`);
      } else {
        setSyncNotice(null);
        setActionNotice(
          lang === 'bn'
            ? `"${cleanExp.name}" খরচ সেভ হয়েছে`
            : `Expense "${cleanExp.name}" saved`
        );
      }
    }
  };

  const handleDeleteExpense = async (id: string) => {
    lastLocalWriteRef.current = Date.now();
    setExpenses((prev) => prev.filter((e) => e.id !== id));
    const client = getSupabaseClient(supabaseConfig);
    if (client) {
      const expTbl = supabaseConfig.tableMapping.expenses || 'expenses';
      let q = client.from(expTbl).delete().eq('id', id);
      if (isUuid(session?.userId)) q = q.eq('user_id', session!.userId!);
      const { error } = await q;
      if (error) setSyncNotice(`Delete expense: ${error.message}`);
    }
  };

  // --- Stock Purchase & Stock Invoices CRUD ---
  const handleCompleteStockPurchase = async (
    invoice: StockInvoice,
    newProducts: Product[],
    updatedProducts: Product[]
  ) => {
    lastLocalWriteRef.current = Date.now();
    const allProdLookup = new Map<string, Product>();
    [...products, ...newProducts, ...updatedProducts].forEach((p) => {
      allProdLookup.set(p.id, p);
    });
    const cleanInv: StockInvoice = {
      ...invoice,
      id: ensureUuid(invoice.id),
      items: invoice.items.map((it) => {
        const prod = allProdLookup.get(it.productId);
        if (!prod) return it;
        return {
          ...it,
          brand: it.brand || prod.brand || '',
          model: it.model || prod.model || '',
          color: it.color || (prod.colors || []).filter(Boolean).join(', '),
          ram: it.ram || prod.ram || '',
          rom: it.rom || prod.rom || '',
          imeiOrSerial: it.imeiOrSerial || prod.imeiOrSerial || '',
        };
      }),
    };
    seenInvoiceIdsRef.current.add(`stock:${cleanInv.id}`);
    setStockInvoices((prev) => [cleanInv, ...prev]);

    setProducts((prev) => {
      const updatedMap = new Map(updatedProducts.map((p) => [p.id, p]));
      const replaced = prev.map((p) => updatedMap.get(p.id) || p);
      return [...newProducts, ...replaced];
    });

    const firstPurItem = cleanInv.items[0];
    setStockToast({
      invoice: cleanInv,
      summaryText: firstPurItem
        ? [
            firstPurItem.productName,
            formatQtyWithUnit(firstPurItem.qty, firstPurItem.unit, lang),
            firstPurItem.color ? `${lang === 'bn' ? 'কালার' : 'Color'}: ${firstPurItem.color}` : '',
          ]
            .filter(Boolean)
            .join(' · ')
        : cleanInv.supplierName,
    });
    setActionNotice(
      lang === 'bn'
        ? `স্টক ক্রয় সম্পন্ন হয়েছে (${cleanInv.invoiceNo}) — স্টক আপডেট করা হয়েছে।`
        : `Stock purchase completed (${cleanInv.invoiceNo}) — inventory updated.`
    );
    setAutoPrintStockInvoice(false);
    setActiveStockInvoice(cleanInv);

    const client = getSupabaseClient(supabaseConfig);
    if (client) {
      const m = supabaseConfig.tableMapping;
      const stockInvTbl = m.stockInvoices || 'stock_invoices';
      const invPromise = smartUpsertRow(
        client,
        stockInvTbl,
        toStockInvoiceRow(cleanInv, session?.userId, session?.businessId)
      ).then(({ error }) => {
        if (error) setSyncNotice(`Stock Invoice sync: ${error.message}`);
      });

      const productTaskFns: Array<() => Promise<any>> = [
        ...newProducts.map(
          (np) => () =>
            smartUpsertRow(
              client,
              m.products,
              toProductRow(np, session?.userId, session?.businessId, m.products)
            )
        ),
        ...updatedProducts.map(
          (up) => () =>
            fastUpdateStockQty(client, m.products, up.id, up.stockQty, session?.userId).then(
              (res) => {
                if (res.error) {
                  return smartUpsertRow(
                    client,
                    m.products,
                    toProductRow(up, session?.userId, session?.businessId, m.products)
                  );
                }
                return res;
              }
            )
        ),
      ];

      const results: any[] = [];
      const batchSize = 3;
      for (let i = 0; i < productTaskFns.length; i += batchSize) {
        const chunk = productTaskFns.slice(i, i + batchSize).map((fn) => fn());
        const chunkRes = await Promise.all(chunk);
        results.push(...chunkRes);
      }
      await invPromise;
      lastLocalWriteRef.current = Date.now();
      const firstProdErr = results.find((r) => r?.error)?.error?.message;
      if (firstProdErr) {
        setSyncNotice(`Products sync: ${firstProdErr}`);
      }
      void broadcastInvoiceEvent(
        client,
        'stock_invoice_created',
        { invoice: cleanInv },
        session?.userId,
        session?.businessId
      );
      void broadcastInvoiceEvent(
        client,
        'product_updated',
        { invoiceId: cleanInv.id },
        session?.userId,
        session?.businessId
      );
      // Silent non-blocking background pull (zero spinner/notice)
      void syncFromSupabase(supabaseConfig, session?.userId, session?.businessId, { silent: true });
    }
  };

  const handleDeleteStockInvoice = async (id: string) => {
    lastLocalWriteRef.current = Date.now();
    setStockInvoices((prev) => prev.filter((inv) => inv.id !== id));
    const client = getSupabaseClient(supabaseConfig);
    if (client) {
      const tbl = supabaseConfig.tableMapping.stockInvoices || 'stock_invoices';
      let q = client.from(tbl).delete().eq('id', id);
      if (isUuid(session?.userId)) q = q.eq('user_id', session!.userId!);
      const { error } = await q;
      if (error) setSyncNotice(`Delete stock invoice: ${error.message}`);
    }
  };

  const handleSaveCustomer = async (customer: Customer) => {
    lastLocalWriteRef.current = Date.now();
    setCustomers((prev) => [customer, ...prev]);
    const client = getSupabaseClient(supabaseConfig);
    if (client) {
      await smartUpsertRow(
        client,
        supabaseConfig.tableMapping.customers,
        toCustomerRow(customer, session?.userId, session?.businessId)
      );
    }
  };

  const handleAddDue = async (data: NewDueInput) => {
    lastLocalWriteRef.current = Date.now();
    const cleanName = data.customerName.trim();
    const cleanPhone = data.customerPhone.trim();
    const hasRealPhone = Boolean(cleanPhone && cleanPhone !== '-');
    const dueAmt = roundMoney(Math.max(0, data.amount));
    if (!cleanName || dueAmt <= 0) return;

    const existing = customers.find(
      (c) =>
        (hasRealPhone && c.phone && c.phone.trim() === cleanPhone) ||
        c.name.trim().toLowerCase() === cleanName.toLowerCase()
    );

    let savedCustomer: Customer;
    if (existing) {
      savedCustomer = {
        ...existing,
        phone: existing.phone && existing.phone !== '-' ? existing.phone : cleanPhone || '-',
        address: existing.address || data.customerAddress.trim() || data.note.trim(),
        totalDue: roundMoney((existing.totalDue || 0) + dueAmt),
      };
      setCustomers((prev) =>
        prev.map((c) => (c.id === existing.id ? savedCustomer : c))
      );
    } else {
      savedCustomer = {
        id: generateUuid(),
        name: cleanName,
        phone: cleanPhone || '-',
        address: data.customerAddress.trim() || data.note.trim(),
        totalPurchases: 0,
        totalDue: dueAmt,
        createdAt: new Date(`${data.date || getTodayISO()}T12:00:00`).toISOString(),
      };
      setCustomers((prev) => [savedCustomer, ...prev]);
    }

    setActionNotice(
      lang === 'bn'
        ? `${cleanName}-এর ${formatMoney(dueAmt, lang)} নতুন বাকি যোগ হয়েছে এবং বাকি লিস্টে সমন্বয় হয়েছে।`
        : `Added ${formatMoney(dueAmt, lang)} due for ${cleanName} to the customer due list.`
    );

    const client = getSupabaseClient(supabaseConfig);
    if (client) {
      await smartUpsertRow(
        client,
        supabaseConfig.tableMapping.customers,
        toCustomerRow(savedCustomer, session?.userId, session?.businessId)
      );
    }
  };

  const handleAddCashTransaction = (tx: CashTransaction) => {
    setCashTransactions((prev) => [tx, ...prev]);
    if (tx.type === 'cash_in') {
      setActionNotice(
        lang === 'bn'
          ? `ক্যাশে ${formatMoney(tx.amount, lang)} যোগ হয়েছে।`
          : `Added ${formatMoney(tx.amount, lang)} to cash box.`
      );
    } else if (tx.type === 'deposit') {
      setActionNotice(
        lang === 'bn'
          ? `${formatMoney(tx.amount, lang)} ক্যাশ জমা হয়েছে এবং আজকের ক্যাশ থেকে বাদ গেছে।`
          : `Deposited ${formatMoney(tx.amount, lang)} and deducted from cash box.`
      );
    }
  };

  const handleDeleteCashTransaction = (id: string) => {
    setCashTransactions((prev) => prev.filter((tx) => tx.id !== id));
    setActionNotice(
      lang === 'bn' ? 'ক্যাশ এন্ট্রি মুছে ফেলা হয়েছে।' : 'Cash entry deleted.'
    );
  };

  const handleCollectDue = async (payload: CollectDuePayload) => {
    lastLocalWriteRef.current = Date.now();
    const paidAmt = roundMoney(Math.max(0, Number(payload.amount) || 0));
    if (paidAmt <= 0) return;

    const normPhone = (raw?: string): string => {
      const digits = String(raw || '').replace(/\D/g, '');
      return digits.length > 11 ? digits.slice(-11) : digits;
    };
    const targetPhone = normPhone(payload.customerPhone);
    const targetName = payload.customerName.trim().toLowerCase();

    // 1. Update matching customer totalDue (so CustomersView automatically reflects paid status)
    let updatedCustomer: Customer | null = null;
    const matchedCust = customers.find(
      (c) =>
        (payload.customerId && c.id === payload.customerId) ||
        (targetPhone && normPhone(c.phone) === targetPhone) ||
        c.name.trim().toLowerCase() === targetName
    );
    const prevDue = matchedCust ? roundMoney(matchedCust.totalDue || 0) : 0;

    if (matchedCust) {
      updatedCustomer = {
        ...matchedCust,
        totalDue: roundMoney(Math.max(0, prevDue - paidAmt)),
      };
      setCustomers((prev) =>
        prev.map((c) => (c.id === matchedCust.id ? updatedCustomer! : c))
      );
    }

    // 2. Allocate repayment across linked due invoices (oldest first)
    const dueIdSet = new Set(payload.dueInvoiceIds || []);
    const candidateInvoices = invoices
      .filter((inv) => {
        if ((inv.dueAmount || 0) <= 0.01) return false;
        if (dueIdSet.size > 0) return dueIdSet.has(inv.id);
        const invPhone = normPhone(inv.customerPhone);
        return (
          (payload.customerId && inv.customerId === payload.customerId) ||
          (targetPhone && invPhone === targetPhone) ||
          (inv.customerName || '').trim().toLowerCase() === targetName
        );
      })
      .sort((a, b) => (a.saleDate || '').localeCompare(b.saleDate || ''));

    let remainingPayment = paidAmt;
    const updatedInvoices: SaleInvoice[] = [];
    const updatedInvoiceMap = new Map<string, SaleInvoice>();

    candidateInvoices.forEach((inv) => {
      if (remainingPayment <= 0) return;
      const curDue = roundMoney(Math.max(0, inv.dueAmount || 0));
      if (curDue <= 0) return;
      const applyAmt = roundMoney(Math.min(curDue, remainingPayment));
      remainingPayment = roundMoney(remainingPayment - applyAmt);
      const nextDue = roundMoney(Math.max(0, curDue - applyAmt));
      const nextPaid = roundMoney((inv.paidAmount || 0) + applyAmt);
      const nextInv: SaleInvoice = {
        ...inv,
        paidAmount: nextPaid,
        dueAmount: nextDue <= 0.01 ? 0 : nextDue,
      };
      updatedInvoices.push(nextInv);
      updatedInvoiceMap.set(nextInv.id, nextInv);
    });

    if (updatedInvoices.length > 0) {
      setInvoices((prev) =>
        prev.map((inv) => updatedInvoiceMap.get(inv.id) || inv)
      );
    }

    // 3. Record collected cash in Cash Box ledger
    const cashMethod: CashTransaction['method'] =
      payload.method === 'BKASH' ||
      payload.method === 'NAGAD' ||
      payload.method === 'BANK' ||
      payload.method === 'CASH'
        ? payload.method
        : payload.method === 'DUE'
        ? 'CASH'
        : 'OTHER';
    const collectedTx: CashTransaction = {
      id: generateUuid(),
      type: 'due_collected',
      amount: paidAmt,
      date: payload.date || getTodayISO(),
      method: cashMethod,
      accountName: payload.customerName,
      customerId: updatedCustomer?.id || payload.customerId,
      note:
        payload.note?.trim() ||
        (lang === 'bn'
          ? `${payload.customerName} বাকি পরিশোধ`
          : `Due collected from ${payload.customerName}`),
      createdAt: new Date().toISOString(),
    };
    setCashTransactions((prev) => [collectedTx, ...prev]);

    const invoiceRemainingSum = roundMoney(
      candidateInvoices.reduce((s, inv) => {
        const updated = updatedInvoiceMap.get(inv.id);
        return s + (updated ? updated.dueAmount : inv.dueAmount || 0);
      }, 0)
    );
    const remainingDue = updatedCustomer
      ? updatedCustomer.totalDue
      : invoiceRemainingSum;

    setActionNotice(
      lang === 'bn'
        ? remainingDue <= 0.01
          ? `${payload.customerName}-এর ${formatMoney(paidAmt, lang)} বাকি সম্পূর্ণ পরিশোধ হয়েছে।`
          : `${payload.customerName}-এর ${formatMoney(paidAmt, lang)} পরিশোধ হয়েছে। অবশিষ্ট বাকি: ${formatMoney(remainingDue, lang)}।`
        : remainingDue <= 0.01
        ? `Fully collected ${formatMoney(paidAmt, lang)} due from ${payload.customerName}.`
        : `Collected ${formatMoney(paidAmt, lang)} from ${payload.customerName}. Remaining due: ${formatMoney(remainingDue, lang)}.`
    );

    const client = getSupabaseClient(supabaseConfig);
    if (client) {
      if (updatedCustomer) {
        await smartUpsertRow(
          client,
          supabaseConfig.tableMapping.customers,
          toCustomerRow(updatedCustomer, session?.userId, session?.businessId)
        );
      }
      for (const inv of updatedInvoices) {
        await smartUpsertRow(
          client,
          supabaseConfig.tableMapping.sales,
          toSaleRow(inv, session?.userId, session?.businessId, supabaseConfig.tableMapping.sales)
        );
      }
    }
  };

  const handleAddSalesman = async (sm: Salesman) => {
    const normalized: Salesman = {
      ...sm,
      hidePhone: Boolean(sm.hidePhone),
      permissions: resolvePermissions('salesman', sm.permissions),
    };
    saveSalesmanMetaEntry(session?.userId, normalized);
    setSalesmen((prev) => [normalized, ...prev]);
    const client = getSupabaseClient(supabaseConfig);
    if (client) {
      lastLocalWriteRef.current = Date.now();
      await smartUpsertRow(
        client,
        supabaseConfig.tableMapping.salesmen,
        toSalesmanRow(normalized, session?.userId, session?.businessId)
      );
    }
  };

  const handleUpdateSalesman = async (sm: Salesman) => {
    const normalized: Salesman = {
      ...sm,
      hidePhone: Boolean(sm.hidePhone),
      permissions: resolvePermissions('salesman', sm.permissions),
    };
    saveSalesmanMetaEntry(session?.userId, normalized);
    setSalesmen((prev) => prev.map((s) => (s.id === normalized.id ? normalized : s)));
    const client = getSupabaseClient(supabaseConfig);
    if (client) {
      lastLocalWriteRef.current = Date.now();
      await smartUpsertRow(
        client,
        supabaseConfig.tableMapping.salesmen,
        toSalesmanRow(normalized, session?.userId, session?.businessId)
      );
    }
  };

  const handleToggleSalesman = async (id: string) => {
    let target: Salesman | null = null;
    setSalesmen((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        target = { ...s, active: !s.active };
        return target;
      })
    );
    if (target) {
      saveSalesmanMetaEntry(session?.userId, target);
    }
    const client = getSupabaseClient(supabaseConfig);
    if (client && target) {
      lastLocalWriteRef.current = Date.now();
      await smartUpsertRow(
        client,
        supabaseConfig.tableMapping.salesmen,
        toSalesmanRow(target, session?.userId, session?.businessId)
      );
    }
  };

  const handleToggleHideSalesmanPhone = async (id: string) => {
    let target: Salesman | null = null;
    setSalesmen((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        target = { ...s, hidePhone: !s.hidePhone };
        return target;
      })
    );
    if (target) {
      saveSalesmanMetaEntry(session?.userId, target);
    }
    const client = getSupabaseClient(supabaseConfig);
    if (client && target) {
      lastLocalWriteRef.current = Date.now();
      await smartUpsertRow(
        client,
        supabaseConfig.tableMapping.salesmen,
        toSalesmanRow(target, session?.userId, session?.businessId)
      );
    }
  };

  const handleDeleteSalesman = async (id: string) => {
    removeSalesmanMetaEntry(session?.userId, id);
    setSalesmen((prev) => prev.filter((s) => s.id !== id));
    const client = getSupabaseClient(supabaseConfig);
    if (client) {
      lastLocalWriteRef.current = Date.now();
      let q = client.from(supabaseConfig.tableMapping.salesmen).delete().eq('id', id);
      if (isUuid(session?.userId)) q = q.eq('user_id', session!.userId!);
      await q;
    }
  };

  const handleSaveShopSettings = async (settings: ShopSettings) => {
    setShopSettings(settings);
    try {
      if (session?.userId) {
        if (settings.logoUrl) {
          localStorage.setItem(`hn_shop_logo_${session.userId}`, settings.logoUrl);
        } else {
          localStorage.removeItem(`hn_shop_logo_${session.userId}`);
        }
      }
    } catch {
      // ignore storage errors
    }
    if (!supabaseConfig.enabled) {
      localStorage.setItem(STORAGE_KEYS.shop, JSON.stringify(settings));
    }
    const client = getSupabaseClient(supabaseConfig);
    if (client) {
      if (!isUuid(session?.userId)) {
        setSyncNotice(
          lang === 'bn'
            ? 'দোকানের তথ্য সেভ করতে আপনার অ্যাকাউন্টে লগইন করুন।'
            : 'Sign in with your account to save shop settings.'
        );
        return;
      }
      const { logoUrl: syncedLogoUrl, error } = await syncShopLogoAndSettings(
        client,
        settings,
        supabaseConfig.tableMapping.shopSettings,
        session?.userId,
        session?.businessId
      );
      if (syncedLogoUrl !== (settings.logoUrl || '')) {
        setShopSettings((prev) => ({ ...prev, logoUrl: syncedLogoUrl }));
        try {
          if (session?.userId) {
            if (syncedLogoUrl) {
              localStorage.setItem(`hn_shop_logo_${session.userId}`, syncedLogoUrl);
            } else {
              localStorage.removeItem(`hn_shop_logo_${session.userId}`);
            }
          }
        } catch {
          // ignore storage errors
        }
      }
      if (error) {
        setSyncNotice(
          lang === 'bn'
            ? `দোকান ও লোগো সেভ সমস্যা: ${error}`
            : `Shop logo/settings save error: ${error}`
        );
      } else {
        setSyncNotice(null);
        setActionNotice(
          lang === 'bn'
            ? 'দোকানের তথ্য ও লোগো সেভ হয়েছে।'
            : 'Shop settings and logo saved.'
        );
        void broadcastInvoiceEvent(
          client,
          'shop_settings_updated',
          { logoUrl: syncedLogoUrl },
          session?.userId,
          session?.businessId
        );
        void syncFromSupabase(supabaseConfig, session?.userId, session?.businessId, { silent: true });
      }
    }
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#FAF7F7] flex flex-col items-center justify-center gap-3 text-[#8C0D18]">
        <Loader2 className="w-8 h-8 animate-spin" />
        <p className="text-sm font-bold">
          {lang === 'bn' ? 'অ্যাকাউন্ট যাচাই হচ্ছে...' : 'Verifying your session...'}
        </p>
      </div>
    );
  }

  if (!session) {
    return (
      <AuthView
        lang={lang}
        onToggleLang={() => setLang((prev) => (prev === 'bn' ? 'en' : 'bn'))}
        supabaseConfig={supabaseConfig}
        onLogin={handleLogin}
        onDemoAccess={() => {
          if (!supabaseConfig.enabled) {
            setSession({ role: 'owner', displayName: 'Owner' });
          }
        }}
      />
    );
  }

  return (
    <>
      {/* Seamless Column-First App Shell: Full-width TopBar above Sidebar + Main Content */}
      <div className="no-print h-screen w-full overflow-hidden flex flex-col bg-[#FAF7F7] text-[#1F1214]">
        <TopBar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          lang={lang}
          onToggleLang={() => setLang((prev) => (prev === 'bn' ? 'en' : 'bn'))}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          isSupabaseConnected={supabaseConfig.enabled}
          isSyncing={isSyncing}
          onSyncNow={() =>
            syncFromSupabase(supabaseConfig, session?.userId, session?.businessId, {
              notifySuccess: true,
              forceRefresh: true,
              showLoading: products.length === 0 && invoices.length === 0,
            })
          }
          shopSettings={effectiveShopSettings}
          unreadNotifications={unreadNotificationCount}
          onOpenNotifications={handleOpenNotifications}
        />

        <div className="flex-1 flex min-h-0 overflow-hidden">
          <Sidebar
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            lang={lang}
            shopSettings={effectiveShopSettings}
            isSupabaseConnected={supabaseConfig.enabled}
            onOpenAddProduct={() => {
              setEditingProduct(null);
              setAddProductOpen(true);
            }}
            session={session}
            onSwitchRoleClick={() => setRoleModalOpen(true)}
            onLogout={handleLogout}
            mobileOpen={mobileMenuOpen}
            onCloseMobile={() => setMobileMenuOpen(false)}
          />

          <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
            {/* Bottom-Right Slide-In Invoice Notifications (Sale & Stock Entry — Web & Mobile) */}
            {(saleToast || stockToast) && (
              <div className="no-print fixed bottom-4 right-4 z-[60] flex flex-col-reverse gap-2.5 w-[356px] max-w-[calc(100vw-2rem)] pointer-events-none">
                {saleToast && (
                  <div
                    key={`sale-toast-${saleToast.invoice.id}`}
                    className="pointer-events-auto hn-toast-slide-in bg-[#8C0D18] text-white rounded-2xl shadow-2xl border border-white/20 px-4 py-3.5 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-xl bg-white/15 flex items-center justify-center shrink-0 mt-0.5">
                          <CheckCircle2 className="w-4.5 h-4.5 text-amber-300" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-extrabold tracking-tight">
                              {lang === 'bn' ? 'নতুন বিক্রয় ইনভয়েস' : 'New Sale Invoice'}
                            </span>
                            <span className="text-[10px] font-mono-num text-white/85 bg-black/20 px-1.5 py-0.5 rounded-md">
                              {saleToast.invoice.invoiceNo}
                            </span>
                          </div>
                          {(() => {
                            const summary = getInvoiceProductSummary(saleToast.invoice, lang);
                            return (
                              <div className="text-[12px] font-bold text-white/95 truncate mt-0.5 tabular-nums">
                                {summary.title}
                                {summary.extraCount > 0 ? ` +${formatCount(summary.extraCount, lang)}` : ''}
                                {' · '}
                                {formatMoney(saleToast.invoice.grandTotal, lang)}
                              </div>
                            );
                          })()}
                          {saleToast.remainingSummary && (
                            <div className="text-[11px] text-white/80 truncate tabular-nums">
                              {saleToast.remainingSummary}
                            </div>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSaleToast(null)}
                        className="p-1 rounded-full hover:bg-white/20 text-white/90 cursor-pointer shrink-0"
                        aria-label="Dismiss notification"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setAutoPrintInvoice(false);
                          setActiveInvoice(saleToast.invoice);
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-white text-[#8C0D18] hover:bg-[#FDF0F1] text-xs font-extrabold cursor-pointer transition-colors"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>{lang === 'bn' ? 'দেখুন' : 'View'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          printSaleInvoice(saleToast.invoice, effectiveShopSettings, lang, false, products);
                          setAutoPrintInvoice(false);
                          setActiveInvoice(saleToast.invoice);
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-300 text-[#1F1214] hover:bg-amber-200 text-xs font-extrabold cursor-pointer transition-colors"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>{lang === 'bn' ? 'প্রিন্ট' : 'Print'}</span>
                      </button>
                    </div>
                  </div>
                )}

                {stockToast && (
                  <div
                    key={`stock-toast-${stockToast.invoice.id}`}
                    className="pointer-events-auto hn-toast-slide-in bg-[#52050B] text-white rounded-2xl shadow-2xl border border-white/20 px-4 py-3.5 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-xl bg-white/15 flex items-center justify-center shrink-0 mt-0.5">
                          <Package className="w-4.5 h-4.5 text-emerald-200" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-extrabold tracking-tight">
                              {lang === 'bn' ? 'নতুন স্টক এন্ট্রি' : 'New Stock Entry'}
                            </span>
                            <span className="text-[10px] font-mono-num text-white/85 bg-black/20 px-1.5 py-0.5 rounded-md">
                              {stockToast.invoice.invoiceNo}
                            </span>
                          </div>
                          <div className="text-[12px] font-bold text-white/95 truncate mt-0.5 tabular-nums">
                            {formatMoney(stockToast.invoice.totalAmount, lang)}
                            {stockToast.invoice.supplierName ? ` · ${stockToast.invoice.supplierName}` : ''}
                          </div>
                          {stockToast.summaryText && (
                            <div className="text-[11px] text-white/80 truncate tabular-nums">
                              {stockToast.summaryText}
                            </div>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setStockToast(null)}
                        className="p-1 rounded-full hover:bg-white/20 text-white/90 cursor-pointer shrink-0"
                        aria-label="Dismiss stock notification"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setAutoPrintStockInvoice(false);
                          setActiveStockInvoice(stockToast.invoice);
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-white text-[#52050B] hover:bg-[#FDF0F1] text-xs font-extrabold cursor-pointer transition-colors"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>{lang === 'bn' ? 'দেখুন' : 'View'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          printStockInvoice(stockToast.invoice, effectiveShopSettings, lang, true, products);
                          setAutoPrintStockInvoice(false);
                          setActiveStockInvoice(stockToast.invoice);
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-300 text-[#1F1214] hover:bg-amber-200 text-xs font-extrabold cursor-pointer transition-colors"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>{lang === 'bn' ? 'প্রিন্ট' : 'Print'}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {actionNotice && (
              <div className="no-print bg-[#FDF0F1] border-b border-[#EED3D5] px-4 sm:px-6 py-2 text-xs text-[#8C0D18] font-bold flex items-center justify-between gap-3 shrink-0">
                <span>{actionNotice}</span>
                <div className="flex items-center gap-3 shrink-0">
                  {posCart.length > 0 && activeTab !== 'pos' && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('pos')}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#8C0D18] text-white text-[11px] font-bold cursor-pointer"
                    >
                      <span>{lang === 'bn' ? 'কার্ট ও বিক্রি' : 'Checkout'}</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActionNotice(null)}
                    className="underline cursor-pointer"
                  >
                    {lang === 'bn' ? 'বন্ধ' : 'Close'}
                  </button>
                </div>
              </div>
            )}

            {syncNotice && (
              <div className="no-print bg-amber-50 border-b border-amber-200 px-6 py-2 text-xs text-amber-900 flex items-center justify-between gap-4 shrink-0">
                <span>{syncNotice}</span>
                <button
                  type="button"
                  onClick={() => setSyncNotice(null)}
                  className="font-bold underline cursor-pointer shrink-0"
                >
                  {lang === 'bn' ? 'বন্ধ করুন' : 'Dismiss'}
                </button>
              </div>
            )}

            <main
              className={`no-print flex-1 overflow-y-auto ${
                activeTab === 'dashboard' ? 'p-4 sm:p-5' : 'p-4 sm:p-6 lg:p-7'
              }`}
            >
              {activeTab === 'dashboard' && (
                <DashboardView
                  lang={lang}
                  selectedDate={selectedDate}
                  onChangeDate={setSelectedDate}
                  products={products}
                  invoices={invoices}
                  stockInvoices={stockInvoices}
                  customers={customers}
                  expenses={expenses}
                  cashTransactions={cashTransactions}
                  session={session}
                  onNavigate={setActiveTab}
                  onOpenAddProduct={() => {
                    setEditingProduct(null);
                    setAddProductOpen(true);
                  }}
                  onOpenAddExpense={() => {
                    setOpenExpenseAddOnMount(true);
                    setActiveTab('monthly-expenses');
                  }}
                  onOpenInvoice={(inv) => {
                    setAutoPrintInvoice(false);
                    setActiveInvoice(inv);
                  }}
                  onOpenManualSale={() => setManualSaleOpen(true)}
                  onOpenAddDue={() => setAddDueOpen(true)}
                  onOpenProfitLoss={(mode) => {
                    setProfitViewMode(mode);
                    setActiveTab('monthly-profit');
                  }}
                  isLoadingData={isLoadingData}
                />
              )}

              {activeTab === 'pos' && canAccessTab('pos', session.role, sessionPermissions) && (
                <PosSellView
                  lang={lang}
                  selectedDate={selectedDate}
                  onChangeDate={setSelectedDate}
                  products={products}
                  invoices={invoices}
                  customers={customers}
                  cart={posCart}
                  onChangeCart={setPosCart}
                  session={session}
                  onCreateSale={handleCreateSale}
                  onOpenReports={() => setActiveTab('reports')}
                  onOpenInvoice={(inv) => {
                    setAutoPrintInvoice(false);
                    setActiveInvoice(inv);
                  }}
                  onEditInvoice={(inv) => setEditingInvoice(inv)}
                  onOpenManualSale={() => setManualSaleOpen(true)}
                />
              )}

              {activeTab === 'stock' && canAccessTab('stock', session.role, sessionPermissions) && (
                <StockView
                  lang={lang}
                  products={products}
                  cart={posCart}
                  session={session}
                  onOpenAddProduct={() => {
                    setEditingProduct(null);
                    setAddProductOpen(true);
                  }}
                  onOpenStockPurchase={() => setStockPurchaseOpen(true)}
                  onEditProduct={(p) => {
                    setEditingProduct(p);
                    setAddProductOpen(true);
                  }}
                  onDeleteProduct={handleDeleteProduct}
                  onAdjustStock={handleAdjustStock}
                  onAddToCart={handleAddProductToCart}
                  onGoToPos={() => setActiveTab('pos')}
                />
              )}

              {activeTab === 'reports' && canAccessTab('reports', session.role, sessionPermissions) && (
                <SalesReportView
                  lang={lang}
                  selectedDate={selectedDate}
                  onChangeDate={setSelectedDate}
                  invoices={invoices}
                  session={session}
                  onBack={() => setActiveTab('dashboard')}
                  onNewSale={() => setActiveTab('pos')}
                  onOpenInvoice={(inv) => {
                    setAutoPrintInvoice(false);
                    setActiveInvoice(inv);
                  }}
                />
              )}

              {activeTab === 'daily-report' && canAccessTab('daily-report', session.role, sessionPermissions) && (
                <DailyReportView
                  lang={lang}
                  selectedDate={selectedDate}
                  onChangeDate={setSelectedDate}
                  products={products}
                  invoices={invoices}
                  stockInvoices={stockInvoices}
                  expenses={expenses}
                  session={session}
                  shopSettings={effectiveShopSettings}
                  onBack={() => setActiveTab('dashboard')}
                  onOpenInvoice={(inv, printNow) => {
                    if (printNow) {
                      printSaleInvoice(inv, effectiveShopSettings, lang, false, products);
                    }
                    setAutoPrintInvoice(false);
                    setActiveInvoice(inv);
                  }}
                  onOpenStockInvoice={(inv, printNow) => {
                    if (printNow) {
                      printStockInvoice(inv, effectiveShopSettings, lang, true, products);
                    }
                    setAutoPrintStockInvoice(false);
                    setActiveStockInvoice(inv);
                  }}
                  onOpenAddExpense={() => {
                    setOpenExpenseAddOnMount(true);
                    setActiveTab('monthly-expenses');
                  }}
                />
              )}

              {activeTab === 'monthly-sales' && canAccessTab('monthly-sales', session.role, sessionPermissions) && (
                <MonthlySalesView
                  lang={lang}
                  invoices={invoices}
                  session={session}
                  shopSettings={effectiveShopSettings}
                  onBack={() => setActiveTab('dashboard')}
                  onOpenInvoice={(inv, printNow) => {
                    if (printNow) {
                      printSaleInvoice(inv, effectiveShopSettings, lang, false, products);
                    }
                    setAutoPrintInvoice(false);
                    setActiveInvoice(inv);
                  }}
                />
              )}

              {activeTab === 'monthly-profit' && canAccessTab('monthly-profit', session.role, sessionPermissions) && (
                <MonthlyProfitView
                  lang={lang}
                  invoices={invoices}
                  session={session}
                  shopSettings={effectiveShopSettings}
                  initialMode={profitViewMode}
                  onBack={() => setActiveTab('dashboard')}
                  onOpenInvoice={(inv, printNow) => {
                    if (printNow) {
                      printSaleInvoice(inv, effectiveShopSettings, lang, false, products);
                    }
                    setAutoPrintInvoice(false);
                    setActiveInvoice(inv);
                  }}
                />
              )}

              {activeTab === 'monthly-expenses' && canAccessTab('monthly-expenses', session.role, sessionPermissions) && (
                <MonthlyExpensesView
                  lang={lang}
                  expenses={expenses}
                  onBack={() => setActiveTab('dashboard')}
                  onSaveExpense={handleSaveExpense}
                  onDeleteExpense={handleDeleteExpense}
                  isOwner={session.role === 'owner'}
                  initialOpenAdd={openExpenseAddOnMount}
                  onConsumeInitialOpenAdd={() => setOpenExpenseAddOnMount(false)}
                />
              )}

              {activeTab === 'stock-invoices' && canAccessTab('stock-invoices', session.role, sessionPermissions) && (
                <StockInvoicesView
                  lang={lang}
                  stockInvoices={stockInvoices}
                  salesInvoices={invoices}
                  products={products}
                  session={session}
                  shopSettings={effectiveShopSettings}
                  onNavigate={setActiveTab}
                  onOpenStockPurchase={() => setStockPurchaseOpen(true)}
                  onOpenStockInvoice={(inv, printNow) => {
                    if (printNow) {
                      printStockInvoice(inv, effectiveShopSettings, lang, true, products);
                    }
                    setAutoPrintStockInvoice(false);
                    setActiveStockInvoice(inv);
                  }}
                  onDeleteStockInvoice={handleDeleteStockInvoice}
                />
              )}

              {(activeTab === 'sales-invoices' || activeTab === 'invoices') &&
                canAccessTab(activeTab, session.role, sessionPermissions) && (
                <InvoicesListView
                  lang={lang}
                  invoices={invoices}
                  stockInvoices={stockInvoices}
                  session={session}
                  shopSettings={effectiveShopSettings}
                  onNavigate={setActiveTab}
                  onOpenInvoice={(inv, printNow) => {
                    if (printNow) {
                      printSaleInvoice(inv, effectiveShopSettings, lang, false, products);
                    }
                    setAutoPrintInvoice(false);
                    setActiveInvoice(inv);
                  }}
                  onEditInvoice={(inv) => setEditingInvoice(inv)}
                  onDeleteInvoice={handleDeleteInvoice}
                />
              )}

              {activeTab === 'customers' && canAccessTab('customers', session.role, sessionPermissions) && (
                <CustomersView
                  lang={lang}
                  customers={customers}
                  invoices={invoices}
                  onSaveCustomer={handleSaveCustomer}
                  onOpenInvoice={(inv, autoPrint = false) => {
                    if (autoPrint) {
                      printSaleInvoice(inv, effectiveShopSettings, lang, false, products);
                    }
                    setAutoPrintInvoice(false);
                    setActiveInvoice(inv);
                  }}
                />
              )}

              {activeTab === 'due-list' && canAccessTab('due-list', session.role, sessionPermissions) && (
                <DueListView
                  lang={lang}
                  customers={customers}
                  invoices={invoices}
                  onBack={() => setActiveTab('dashboard')}
                  onOpenAddDue={() => setAddDueOpen(true)}
                  onCollectDue={handleCollectDue}
                  onOpenInvoice={(inv, autoPrint = false) => {
                    if (autoPrint) {
                      printSaleInvoice(inv, effectiveShopSettings, lang, false, products);
                    }
                    setAutoPrintInvoice(false);
                    setActiveInvoice(inv);
                  }}
                />
              )}

              {activeTab === 'cash-account' && canAccessTab('cash-account', session.role, sessionPermissions) && (
                <CashAccountView
                  lang={lang}
                  selectedDate={selectedDate}
                  onChangeDate={setSelectedDate}
                  invoices={invoices}
                  expenses={expenses}
                  cashTransactions={cashTransactions}
                  isOwner={session.role === 'owner'}
                  onBack={() => setActiveTab('dashboard')}
                  onAddCashTransaction={handleAddCashTransaction}
                  onDeleteCashTransaction={handleDeleteCashTransaction}
                />
              )}

              {activeTab === 'salesmen' && session.role === 'owner' && (
                <SalesmenView
                  lang={lang}
                  salesmen={salesmen}
                  onAddSalesman={handleAddSalesman}
                  onUpdateSalesman={handleUpdateSalesman}
                  onToggleActive={handleToggleSalesman}
                  onToggleHidePhone={handleToggleHideSalesmanPhone}
                  onDeleteSalesman={handleDeleteSalesman}
                  onLoginAsSalesman={(sm) => {
                    setSession({
                      userId: session.userId,
                      businessId: session.businessId,
                      shopName: session.shopName,
                      role: 'salesman',
                      salesmanId: sm.id,
                      displayName: sm.name,
                      phone: sm.phone,
                      permissions: resolvePermissions('salesman', sm.permissions),
                    });
                    setActiveTab('dashboard');
                  }}
                />
              )}

              {activeTab === 'notifications' && (
                <NotificationsView
                  lang={lang}
                  notifications={notifications}
                  onBack={() => setActiveTab('dashboard')}
                  onClearAll={handleClearNotifications}
                  onOpenNotification={(n) => {
                    const invNoMatch = n.title.match(/\(([^)]+)\)/)?.[1]?.trim() || '';

                    // 1. Sale notification -> open Sale Invoice popup directly
                    if (n.type === 'sale') {
                      const inv =
                        (n.invoiceId && invoices.find((item) => item.id === n.invoiceId)) ||
                        (saleToast && saleToast.invoice.id === n.invoiceId ? saleToast.invoice : null) ||
                        (invNoMatch
                          ? invoices.find((item) => item.invoiceNo === invNoMatch) || null
                          : null);
                      if (inv) {
                        setAutoPrintInvoice(false);
                        setActiveInvoice(inv);
                      } else {
                        setNotifPopup({
                          expense: null,
                          notification: n,
                          detailsTab: 'sales-invoices',
                          detailsLabel: lang === 'bn' ? 'বিক্রয় ইনভয়েস দেখুন' : 'View Sales Invoices',
                        });
                      }
                      return;
                    }

                    // 2. Expense notification -> open Expense detail popup with "View Details" button
                    if (n.type === 'expense') {
                      const targetExpId =
                        n.expenseId ||
                        (n.id.startsWith('expense:') ? n.id.slice('expense:'.length) : '');
                      const matchedExp = targetExpId
                        ? expenses.find((ex) => ex.id === targetExpId) || null
                        : null;
                      setNotifPopup({
                        expense: matchedExp,
                        notification: n,
                        detailsTab: 'monthly-expenses',
                        detailsLabel: lang === 'bn' ? 'বিস্তারিত দেখুন' : 'View Details',
                      });
                      return;
                    }

                    // 3. Stock / Product notification -> open ready-made Stock Invoice modal directly!
                    const titleProductName = n.title.includes(':')
                      ? n.title.split(':').slice(1).join(':').trim().toLowerCase()
                      : '';
                    const matchedProd =
                      (n.productId && products.find((p) => p.id === n.productId)) ||
                      (titleProductName
                        ? products.find((p) => (p.name || '').trim().toLowerCase() === titleProductName) || null
                        : null);
                    const lookupProdId = n.productId || matchedProd?.id || '';

                    let stockInv: StockInvoice | null =
                      (n.invoiceId && stockInvoices.find((item) => item.id === n.invoiceId)) ||
                      (stockToast && stockToast.invoice.id === n.invoiceId
                        ? stockToast.invoice
                        : null) ||
                      (invNoMatch
                        ? stockInvoices.find((item) => item.invoiceNo === invNoMatch) || null
                        : null);

                    if (!stockInv && lookupProdId) {
                      stockInv =
                        stockInvoices.find((inv) => inv.id === `auto-entry-${lookupProdId}`) ||
                        stockInvoices.find((inv) =>
                          inv.items.some((it) => it.productId === lookupProdId)
                        ) ||
                        null;
                    }

                    if (!stockInv && matchedProd) {
                      const qty = Math.max(1, Number(matchedProd.stockQty || 1));
                      const unitPrice = Number(matchedProd.purchasePrice || 0);
                      const totalAmount = roundMoney(unitPrice * qty);
                      const pDate = (matchedProd.entryDate || matchedProd.createdAt || getTodayISO()).slice(0, 10);
                      const shortId = String(matchedProd.id).replace(/-/g, '').slice(0, 5).toUpperCase();
                      stockInv = {
                        id: `auto-entry-${matchedProd.id}`,
                        invoiceNo: `STK-${pDate.replace(/-/g, '').slice(2)}-${shortId}`,
                        purchaseDate: pDate,
                        createdAt: matchedProd.createdAt || n.timestamp || new Date().toISOString(),
                        supplierName:
                          matchedProd.supplierName ||
                          (lang === 'bn' ? 'সরাসরি স্টক এন্ট্রি' : 'Direct Stock Entry'),
                        supplierPhone: matchedProd.supplierPhone || '',
                        items: [
                          {
                            id: `auto-item-${matchedProd.id}`,
                            productId: matchedProd.id,
                            productName: matchedProd.name || 'Product',
                            sku: matchedProd.sku || '',
                            brand: matchedProd.brand || '',
                            model: matchedProd.model || '',
                            color: (matchedProd.colors || []).filter(Boolean).join(', '),
                            colorStocks: matchedProd.colorStocks,
                            ram: matchedProd.ram || '',
                            rom: matchedProd.rom || '',
                            imeiOrSerial: matchedProd.imeiOrSerial || '',
                            unit: matchedProd.unit || 'piece',
                            qty,
                            unitPrice,
                            totalPrice: totalAmount,
                          },
                        ],
                        subtotal: totalAmount,
                        discount: 0,
                        totalAmount,
                        paidAmount: totalAmount,
                        dueAmount: 0,
                        paymentStatus: 'paid',
                        paymentMethod: 'CASH',
                        notes: matchedProd.notes || '',
                      };
                    }

                    if (stockInv) {
                      setAutoPrintStockInvoice(false);
                      setActiveStockInvoice(stockInv);
                    } else {
                      setNotifPopup({
                        expense: null,
                        notification: n,
                        detailsTab: 'stock',
                        detailsLabel: lang === 'bn' ? 'স্টক পেজ দেখুন' : 'View Stock Page',
                      });
                    }
                  }}
                />
              )}

              {activeTab === 'settings' && canAccessTab('settings', session.role, sessionPermissions) && (
                <SettingsView
                  lang={lang}
                  onSetLang={setLang}
                  session={session}
                  shopSettings={effectiveShopSettings}
                  onSaveShopSettings={handleSaveShopSettings}
                  supabaseConfig={supabaseConfig}
                  themeId={themeId}
                  onSelectTheme={setThemeId}
                />
              )}
            </main>
          </div>
        </div>
      </div>

      {/* Global Modals rendered outside no-print shell so window.print() captures Invoice cleanly */}
      <AddProductModal
        isOpen={addProductOpen}
        onClose={() => {
          setAddProductOpen(false);
          setEditingProduct(null);
        }}
        onSave={handleSaveProduct}
        lang={lang}
        editProduct={editingProduct}
        defaultLowStock={shopSettings.lowStockDefault}
        existingProducts={products}
      />

      <StockPurchaseModal
        isOpen={stockPurchaseOpen}
        onClose={() => setStockPurchaseOpen(false)}
        lang={lang}
        products={products}
        defaultLowStock={shopSettings.lowStockDefault}
        onCompletePurchase={handleCompleteStockPurchase}
      />

      <InvoiceModal
        invoice={activeInvoice}
        products={products}
        onClose={() => {
          setActiveInvoice(null);
          setAutoPrintInvoice(false);
        }}
        shopSettings={effectiveShopSettings}
        lang={lang}
        isOwner={session?.role === 'owner' || sessionPermissions.viewProfit}
        autoPrint={autoPrintInvoice}
        onAutoPrintHandled={() => setAutoPrintInvoice(false)}
      />

      <EditInvoiceModal
        invoice={editingInvoice}
        lang={lang}
        products={products}
        customers={customers}
        session={session}
        onClose={() => setEditingInvoice(null)}
        onSave={handleUpdateSale}
      />

      <StockInvoiceModal
        invoice={activeStockInvoice}
        products={products}
        onClose={() => {
          setActiveStockInvoice(null);
          setAutoPrintStockInvoice(false);
        }}
        shopSettings={effectiveShopSettings}
        lang={lang}
        autoPrint={autoPrintStockInvoice}
        onAutoPrintHandled={() => setAutoPrintStockInvoice(false)}
      />

      <NotificationDetailModal
        lang={lang}
        expense={notifPopup?.expense || null}
        notification={notifPopup?.notification || null}
        detailsLabel={notifPopup?.detailsLabel}
        onClose={() => setNotifPopup(null)}
        onViewDetails={
          notifPopup?.detailsTab ? () => setActiveTab(notifPopup.detailsTab!) : undefined
        }
      />

      <PrintFallbackModal lang={lang} />

      <ManualSaleModal
        isOpen={manualSaleOpen}
        onClose={() => setManualSaleOpen(false)}
        lang={lang}
        defaultDate={selectedDate}
        isOwner={session.role === 'owner' || sessionPermissions.viewProfit}
        customers={customers}
        salesmanId={session.salesmanId}
        salesmanName={session.displayName}
        onCreateSale={handleCreateManualSale}
      />

      <AddDueModal
        isOpen={addDueOpen}
        onClose={() => setAddDueOpen(false)}
        lang={lang}
        defaultDate={selectedDate}
        customers={customers}
        onSaveDue={handleAddDue}
      />



      <RoleSwitchModal
        isOpen={roleModalOpen}
        onClose={() => setRoleModalOpen(false)}
        session={session}
        salesmen={salesmen}
        onSwitchSession={(s) => {
          setSession(s);
          const nextPerms = getSessionPermissions(s);
          if (!canAccessTab(activeTab, s.role, nextPerms)) {
            setActiveTab('dashboard');
          }
        }}
        lang={lang}
      />
    </>
  );
}
