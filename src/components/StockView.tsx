import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Plus,
  Edit3,
  Trash2,
  Package,
  Minus,
  QrCode,
  ScanBarcode,
  ShoppingCart,
  ArrowRight,
  PackagePlus,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Check,
  X,
  AlertTriangle,
  CheckCircle2,
  Boxes,
  Layers,
  Ban,
  Wallet,
} from 'lucide-react';
import { ActiveSession, Language, Product, ProductCategoryId, SaleItem } from '../types';
import { PRODUCT_CATEGORIES } from '../data/electronicsCatalog';
import { ProductDeviceAvatar, getCategoryIconMeta } from './ProductDeviceIcon';
import {
  formatCount,
  formatDisplayDate,
  formatMoney,
  formatUnitLabel,
  getTodayISO,
  roundStockQty,
  TEXT,
} from '../data/translations';
import { ProductDetailsModal } from './ProductDetailsModal';
import { CalendarDatePicker } from './CalendarDatePicker';
import { getSessionPermissions } from '../utils/permissions';
import {
  getColorStockQty,
  getColorSwatchClass,
  getMergedProductColors,
  parseProductDisplay,
} from '../utils/productDisplay';

interface StockViewProps {
  lang: Language;
  products: Product[];
  cart: SaleItem[];
  session: ActiveSession;
  onOpenAddProduct: () => void;
  onOpenStockPurchase: () => void;
  onEditProduct: (product: Product) => void;
  onDeleteProduct: (id: string) => void;
  onAdjustStock: (id: string, delta: number) => void;
  onAddToCart: (product: Product) => void;
  onGoToPos: () => void;
}

type StockStatusTab = 'all' | 'available' | 'low' | 'out' | 'issue';
type StockSortMode = 'newest' | 'name' | 'qty_asc' | 'qty_desc' | 'value_desc';

const PAGE_SIZE = 25;

export const StockView: React.FC<StockViewProps> = ({
  lang,
  products,
  cart,
  session,
  onOpenAddProduct,
  onOpenStockPurchase,
  onEditProduct,
  onDeleteProduct,
  onAdjustStock,
  onAddToCart,
  onGoToPos,
}) => {
  const t = TEXT[lang];
  const isOwner = session.role === 'owner';
  const perms = useMemo(() => getSessionPermissions(session), [session]);
  const canSeeCost = isOwner || perms.viewPurchasePrice;
  const canSeeStockValue = isOwner || perms.viewStockValue;
  const canAddProduct = isOwner || perms.addProduct;
  const canEditProduct = isOwner || perms.editProduct;
  const canStockPurchase = isOwner || perms.stockPurchase;
  const canAdjustStock = canEditProduct || canStockPurchase;
  const canSell = isOwner || perms.pos;

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [brandFilter, setBrandFilter] = useState<string>('all');
  const [catFilter, setCatFilter] = useState<'all' | ProductCategoryId>('all');
  const [brandMenuOpen, setBrandMenuOpen] = useState(false);
  const [catMenuOpen, setCatMenuOpen] = useState(false);
  const brandMenuRef = useRef<HTMLDivElement | null>(null);
  const catMenuRef = useRef<HTMLDivElement | null>(null);
  const [stockFilter, setStockFilter] = useState<StockStatusTab>('all');
  const [minQty, setMinQty] = useState('');
  const [maxQty, setMaxQty] = useState('');
  const [monthFilter, setMonthFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [sortBy, setSortBy] = useState<StockSortMode>('newest');
  const [page, setPage] = useState(1);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (brandMenuRef.current && !brandMenuRef.current.contains(event.target as Node)) {
        setBrandMenuOpen(false);
      }
      if (catMenuRef.current && !catMenuRef.current.contains(event.target as Node)) {
        setCatMenuOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setBrandMenuOpen(false);
        setCatMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const selectedProduct = useMemo(
    () => (selectedProductId ? products.find((p) => p.id === selectedProductId) || null : null),
    [products, selectedProductId]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim().toLowerCase());
      setPage(1);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const overview = useMemo(() => {
    let totalQty = 0;
    let totalPurchaseVal = 0;
    let totalSellingVal = 0;
    let availableCount = 0;
    let lowCount = 0;
    let outCount = 0;

    for (const p of products) {
      const qty = Math.max(0, Number(p.stockQty) || 0);
      totalQty += qty;
      totalPurchaseVal += (Number(p.purchasePrice) || 0) * qty;
      totalSellingVal += (Number(p.sellingPrice) || 0) * qty;
      if (qty <= 0) {
        outCount += 1;
      } else if (qty <= (Number(p.lowStockThreshold) || 0)) {
        lowCount += 1;
      } else {
        availableCount += 1;
      }
    }

    return {
      totalProducts: products.length,
      totalQty: roundStockQty(totalQty),
      totalPurchaseVal,
      totalSellingVal,
      availableCount,
      lowCount,
      outCount,
    };
  }, [products]);

  const cartStats = useMemo(() => {
    const qty = roundStockQty(cart.reduce((s, it) => s + it.qty, 0));
    const total = cart.reduce((s, it) => s + it.totalPrice, 0);
    return { qty, total };
  }, [cart]);

  const brandOptions = useMemo(() => {
    const map = new Map<string, { label: string; count: number }>();
    for (const p of products) {
      const rawBrand = (p.brand || '').trim();
      if (!rawBrand) continue;
      const key = rawBrand.toLowerCase();
      const prev = map.get(key);
      if (prev) {
        prev.count += 1;
      } else {
        map.set(key, { label: rawBrand, count: 1 });
      }
    }
    return Array.from(map.entries())
      .map(([key, val]) => ({ key, label: val.label, count: val.count }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [products]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of products) {
      counts[p.category] = (counts[p.category] || 0) + 1;
    }
    return counts;
  }, [products]);

  const selectedBrandLabel = useMemo(() => {
    if (brandFilter === 'all') return lang === 'bn' ? 'সকল ব্র্যান্ড' : 'All Brands';
    return brandOptions.find((b) => b.key === brandFilter)?.label || brandFilter;
  }, [brandFilter, brandOptions, lang]);

  const selectedCategoryMeta = useMemo(
    () => (catFilter === 'all' ? null : PRODUCT_CATEGORIES.find((c) => c.id === catFilter) || null),
    [catFilter]
  );

  const filtered = useMemo(() => {
    const minVal = minQty !== '' ? Number(minQty) : null;
    const maxVal = maxQty !== '' ? Number(maxQty) : null;

    const list = products.filter((p) => {
      if (brandFilter !== 'all' && (p.brand || '').trim().toLowerCase() !== brandFilter) {
        return false;
      }
      if (catFilter !== 'all' && p.category !== catFilter) return false;
      if (stockFilter === 'available' && p.stockQty <= 0) return false;
      if (stockFilter === 'low' && !(p.stockQty > 0 && p.stockQty <= p.lowStockThreshold)) {
        return false;
      }
      if (stockFilter === 'out' && p.stockQty > 0) return false;
      if (stockFilter === 'issue' && !p.issue) return false;

      if (minVal !== null && Number.isFinite(minVal) && p.stockQty < minVal) return false;
      if (maxVal !== null && Number.isFinite(maxVal) && p.stockQty > maxVal) return false;
      if (monthFilter && !(p.entryDate || '').startsWith(monthFilter)) return false;
      if (dateFilter && p.entryDate !== dateFilter) return false;

      if (debouncedSearch) {
        const hay = `${p.name} ${p.brand} ${p.model} ${p.sku || ''} ${p.barcode || ''} ${
          p.imeiOrSerial || ''
        } ${p.issue || ''}`.toLowerCase();
        if (!hay.includes(debouncedSearch)) return false;
      }
      return true;
    });

    if (sortBy === 'name') {
      return [...list].sort((a, b) => a.name.localeCompare(b.name));
    }
    if (sortBy === 'qty_asc') {
      return [...list].sort((a, b) => a.stockQty - b.stockQty);
    }
    if (sortBy === 'qty_desc') {
      return [...list].sort((a, b) => b.stockQty - a.stockQty);
    }
    if (sortBy === 'value_desc') {
      return [...list].sort(
        (a, b) => b.purchasePrice * b.stockQty - a.purchasePrice * a.stockQty
      );
    }
    return list;
  }, [products, debouncedSearch, brandFilter, catFilter, stockFilter, minQty, maxQty, sortBy, monthFilter, dateFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, safePage]);

  const filteredSummary = useMemo(() => {
    const qty = roundStockQty(filtered.reduce((s, p) => s + p.stockQty, 0));
    const cost = filtered.reduce((s, p) => s + p.purchasePrice * p.stockQty, 0);
    const sell = filtered.reduce((s, p) => s + p.sellingPrice * p.stockQty, 0);
    return { qty, cost, sell };
  }, [filtered]);

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      {/* Header & CTA */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#1F1214]">{t.stockProducts}</h2>
          <p className="text-xs sm:text-sm text-[#7D6669] tabular-nums">
            {formatCount(filtered.length, lang)} {t.items} · {formatCount(filteredSummary.qty, lang)}{' '}
            {lang === 'bn' ? 'মোট পরিমাণ' : 'Total Qty'}
            {canSeeStockValue && ` · ${t.totalStockValue}: ${formatMoney(filteredSummary.cost, lang)}`}
            {canSeeStockValue && ` · ${t.sellingValue}: ${formatMoney(filteredSummary.sell, lang)}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canStockPurchase && (
            <button
              type="button"
              onClick={onOpenStockPurchase}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-[#8C0D18] text-[#8C0D18] hover:bg-[#FDF0F1] text-sm font-semibold cursor-pointer whitespace-nowrap"
            >
              <PackagePlus className="w-4 h-4" />
              <span>{lang === 'bn' ? 'স্টক ক্রয় / ইনভয়েস' : 'Stock Purchase'}</span>
            </button>
          )}

          {canAddProduct && (
            <button
              type="button"
              onClick={onOpenAddProduct}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#8C0D18] hover:bg-[#700912] text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{t.addProduct}</span>
            </button>
          )}
        </div>
      </div>

      {/* 6 Top Overview Cards */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <button
          type="button"
          onClick={() => {
            setStockFilter('all');
            setPage(1);
          }}
          className={`bg-white border rounded-2xl p-3.5 text-left transition-colors cursor-pointer ${
            stockFilter === 'all' ? 'border-[#8C0D18]' : 'border-[#EFE3E4] hover:border-[#8C0D18]'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-[#7D6669] mb-1">
            <span>{lang === 'bn' ? 'মোট পণ্য' : 'Total Products'}</span>
            <Boxes className="w-4 h-4 text-[#8C0D18]" />
          </div>
          <div className="text-xl font-extrabold text-[#1F1214] tabular-nums">
            {formatCount(overview.totalProducts, lang)}
          </div>
        </button>

        <div className="bg-white border border-[#EFE3E4] rounded-2xl p-3.5">
          <div className="flex items-center justify-between text-xs text-[#7D6669] mb-1">
            <span>{lang === 'bn' ? 'মোট স্টক পরিমাণ' : 'Total Quantity'}</span>
            <Layers className="w-4 h-4 text-[#8C0D18]" />
          </div>
          <div className="text-xl font-extrabold text-[#1F1214] tabular-nums">
            {formatCount(overview.totalQty, lang)}
          </div>
        </div>

        <div className="bg-white border border-[#EFE3E4] rounded-2xl p-3.5">
          <div className="flex items-center justify-between text-xs text-[#7D6669] mb-1">
            <span>{t.totalStockValue}</span>
            <Wallet className="w-4 h-4 text-[#8C0D18]" />
          </div>
          <div className="text-lg font-extrabold text-[#8C0D18] tabular-nums truncate">
            {canSeeStockValue ? formatMoney(overview.totalPurchaseVal, lang) : '••••'}
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setStockFilter('available');
            setPage(1);
          }}
          className={`bg-white border rounded-2xl p-3.5 text-left transition-colors cursor-pointer ${
            stockFilter === 'available'
              ? 'border-emerald-600'
              : 'border-[#EFE3E4] hover:border-emerald-600'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-[#7D6669] mb-1">
            <span>{lang === 'bn' ? 'পর্যাপ্ত স্টক' : 'In Stock'}</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl font-extrabold text-emerald-700 tabular-nums">
            {formatCount(overview.availableCount, lang)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setStockFilter('low');
            setPage(1);
          }}
          className={`bg-white border rounded-2xl p-3.5 text-left transition-colors cursor-pointer ${
            stockFilter === 'low'
              ? 'border-amber-600'
              : 'border-[#EFE3E4] hover:border-amber-600'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-[#7D6669] mb-1">
            <span>{lang === 'bn' ? 'কম স্টক' : 'Low Stock'}</span>
            <AlertTriangle className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-xl font-extrabold text-amber-700 tabular-nums">
            {formatCount(overview.lowCount, lang)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setStockFilter('out');
            setPage(1);
          }}
          className={`bg-white border rounded-2xl p-3.5 text-left transition-colors cursor-pointer ${
            stockFilter === 'out' ? 'border-red-600' : 'border-[#EFE3E4] hover:border-red-600'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-[#7D6669] mb-1">
            <span>{lang === 'bn' ? 'স্টক শেষ' : 'Out of Stock'}</span>
            <Ban className="w-4 h-4 text-red-600" />
          </div>
          <div className="text-xl font-extrabold text-red-600 tabular-nums">
            {formatCount(overview.outCount, lang)}
          </div>
        </button>
      </section>

      {/* Quick Cart Checkout Bar when items added from Stock */}
      {cart.length > 0 && (
        <div className="rounded-2xl bg-[#8C0D18] text-white px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-2.5 text-sm font-bold tabular-nums">
            <ShoppingCart className="w-4 h-4 shrink-0" />
            <span>
              {lang === 'bn'
                ? `কার্টে ${formatCount(cartStats.qty, lang)} পরিমাণ পণ্য যুক্ত আছে · মোট বিল: ${formatMoney(cartStats.total, lang)}`
                : `${formatCount(cartStats.qty, lang)} qty in cart · Subtotal: ${formatMoney(cartStats.total, lang)}`}
            </span>
          </div>
          <button
            type="button"
            onClick={onGoToPos}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white text-[#8C0D18] hover:bg-[#FDF0F1] text-xs font-extrabold cursor-pointer"
          >
            <span>{lang === 'bn' ? 'বিক্রি ও বিল করুন' : 'Go to Checkout'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Filters, Quantity Range, Sorting & Search */}
      <div className="bg-white border border-[#EFE3E4] rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-[#8C7577] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t.search}
              className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#FCF9F9] border border-[#EFE3E4] text-sm focus:outline-none focus:border-[#8C0D18]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#FAF5F5] rounded-xl border border-[#EFE3E4]">
            {(
              [
                { id: 'all', bn: 'সব', en: 'All' },
                { id: 'available', bn: 'মজুদ আছে', en: 'Available' },
                { id: 'low', bn: 'কম স্টক', en: 'Low' },
                { id: 'out', bn: 'স্টক শেষ', en: 'Out' },
                { id: 'issue', bn: 'সমস্যা', en: 'Issues' },
              ] as const
            ).map((tab) => (
              <button
                type="button"
                key={tab.id}
                onClick={() => {
                  setStockFilter(tab.id);
                  setPage(1);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  stockFilter === tab.id
                    ? 'bg-[#8C0D18] text-white'
                    : 'text-[#4B393B] hover:text-[#1F1214]'
                }`}
              >
                {lang === 'bn' ? tab.bn : tab.en}
              </button>
            ))}
          </div>
        </div>

        {/* Brand & Category Vertical Scrollable Dropdowns (Side-by-Side) + Qty Range + Sort */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            {/* Brand Dropdown (First / Left) */}
            <div ref={brandMenuRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setBrandMenuOpen((v) => !v);
                  setCatMenuOpen(false);
                }}
                className={`inline-flex items-center justify-between gap-2 min-w-[148px] px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                  brandFilter !== 'all'
                    ? 'bg-[#8C0D18] text-white border-[#8C0D18]'
                    : 'bg-[#FCF9F9] text-[#1F1214] border-[#E7D7D8] hover:bg-[#FAF0F1]'
                }`}
                aria-expanded={brandMenuOpen}
                aria-haspopup="listbox"
              >
                <span className="truncate max-w-[140px]">{selectedBrandLabel}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                    brandMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {brandMenuOpen && (
                <div
                  role="listbox"
                  className="absolute left-0 top-full mt-1.5 z-40 w-56 max-h-64 overflow-y-auto rounded-xl bg-white border border-[#E5D6D7] shadow-xl py-1"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setBrandFilter('all');
                      setBrandMenuOpen(false);
                      setPage(1);
                    }}
                    className={`w-full px-3 py-2 text-left text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      brandFilter === 'all'
                        ? 'bg-[#FDF0F1] text-[#8C0D18] font-bold'
                        : 'text-[#1F1214] hover:bg-[#FAF5F5]'
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      {brandFilter === 'all' ? (
                        <Check className="w-3.5 h-3.5 text-[#8C0D18] shrink-0" />
                      ) : (
                        <span className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>{lang === 'bn' ? 'সকল ব্র্যান্ড' : 'All Brands'}</span>
                    </span>
                    <span className="text-[11px] text-[#7D6669] tabular-nums">
                      {formatCount(products.length, lang)}
                    </span>
                  </button>

                  {brandOptions.length > 0 ? (
                    brandOptions.map((b) => {
                      const active = brandFilter === b.key;
                      return (
                        <button
                          type="button"
                          key={b.key}
                          onClick={() => {
                            setBrandFilter(b.key);
                            setBrandMenuOpen(false);
                            setPage(1);
                          }}
                          className={`w-full px-3 py-2 text-left text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                            active
                              ? 'bg-[#FDF0F1] text-[#8C0D18] font-bold'
                              : 'text-[#1F1214] hover:bg-[#FAF5F5]'
                          }`}
                        >
                          <span className="flex items-center gap-2 truncate">
                            {active ? (
                              <Check className="w-3.5 h-3.5 text-[#8C0D18] shrink-0" />
                            ) : (
                              <span className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span className="truncate">{b.label}</span>
                          </span>
                          <span className="text-[11px] text-[#7D6669] tabular-nums">
                            {formatCount(b.count, lang)}
                          </span>
                        </button>
                      );
                    })
                  ) : (
                    <div className="px-3 py-2 text-xs text-[#7D6669]">
                      {lang === 'bn' ? 'কোনো ব্র্যান্ড নেই' : 'No brands yet'}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Category Dropdown (Second / Side-by-Side) */}
            <div ref={catMenuRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setCatMenuOpen((v) => !v);
                  setBrandMenuOpen(false);
                }}
                className={`inline-flex items-center justify-between gap-2 min-w-[144px] px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                  catFilter !== 'all'
                    ? 'bg-[#8C0D18] text-white border-[#8C0D18]'
                    : 'bg-[#FCF9F9] text-[#1F1214] border-[#E7D7D8] hover:bg-[#FAF0F1]'
                }`}
                aria-expanded={catMenuOpen}
                aria-haspopup="listbox"
              >
                <span className="inline-flex items-center gap-1.5 truncate max-w-[140px]">
                  {selectedCategoryMeta &&
                    (() => {
                      const CatIcon = getCategoryIconMeta(selectedCategoryMeta.id).Icon;
                      return <CatIcon className="w-3.5 h-3.5 shrink-0" />;
                    })()}
                  <span className="truncate">
                    {selectedCategoryMeta
                      ? lang === 'bn'
                        ? selectedCategoryMeta.bn
                        : selectedCategoryMeta.en
                      : lang === 'bn'
                      ? 'সব ধরন'
                      : 'All Types'}
                  </span>
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                    catMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {catMenuOpen && (
                <div
                  role="listbox"
                  className="absolute left-0 top-full mt-1.5 z-40 w-56 max-h-64 overflow-y-auto rounded-xl bg-white border border-[#E5D6D7] shadow-xl py-1"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setCatFilter('all');
                      setCatMenuOpen(false);
                      setPage(1);
                    }}
                    className={`w-full px-3 py-2 text-left text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      catFilter === 'all'
                        ? 'bg-[#FDF0F1] text-[#8C0D18] font-bold'
                        : 'text-[#1F1214] hover:bg-[#FAF5F5]'
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <Package className="w-3.5 h-3.5 text-[#8C0D18] shrink-0" />
                      <span>{lang === 'bn' ? 'সবগুলো' : 'All Categories'}</span>
                    </span>
                    <span className="text-[11px] text-[#7D6669] tabular-nums">
                      {formatCount(products.length, lang)}
                    </span>
                  </button>

                  {PRODUCT_CATEGORIES.map((c) => {
                    const active = catFilter === c.id;
                    const meta = getCategoryIconMeta(c.id);
                    const CatIcon = meta.Icon;
                    const count = categoryCounts[c.id] || 0;
                    return (
                      <button
                        type="button"
                        key={c.id}
                        onClick={() => {
                          setCatFilter(c.id);
                          setCatMenuOpen(false);
                          setPage(1);
                        }}
                        className={`w-full px-3 py-2 text-left text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#FDF0F1] text-[#8C0D18] font-bold'
                            : 'text-[#1F1214] hover:bg-[#FAF5F5]'
                        }`}
                      >
                        <span className="flex items-center gap-2 truncate">
                          <span
                            className={`w-5 h-5 rounded-md ${meta.bgClass} ${meta.textClass} flex items-center justify-center shrink-0`}
                          >
                            <CatIcon className="w-3 h-3" />
                          </span>
                          <span className="truncate">{lang === 'bn' ? c.bn : c.en}</span>
                        </span>
                        <span className="flex items-center gap-1.5 text-[11px] text-[#7D6669] tabular-nums shrink-0">
                          {active && <Check className="w-3 h-3 text-[#8C0D18]" />}
                          {formatCount(count, lang)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {(brandFilter !== 'all' || catFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setBrandFilter('all');
                  setCatFilter('all');
                  setPage(1);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#FDF0F1] text-[#8C0D18] hover:bg-[#F9DDE0] text-xs font-bold cursor-pointer"
                title={lang === 'bn' ? 'ফিল্টার মুছুন' : 'Clear filters'}
              >
                <X className="w-3 h-3" />
                <span>{lang === 'bn' ? 'মুছুন' : 'Clear'}</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="month"
              value={monthFilter}
              onChange={(e) => {
                setMonthFilter(e.target.value);
                setDateFilter('');
                setPage(1);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-[#FCF9F9] border border-[#EFE3E4] font-semibold text-[#4B393B]"
              title={lang === 'bn' ? 'মাস অনুযায়ী স্টক ফিল্টার' : 'Filter stock by month'}
            />

            <CalendarDatePicker
              lang={lang}
              value={dateFilter || getTodayISO()}
              label={
                dateFilter
                  ? formatDisplayDate(dateFilter, lang)
                  : lang === 'bn'
                  ? 'তারিখ বেছে নিন'
                  : 'Pick Date'
              }
              onChange={(d) => {
                setDateFilter(d);
                setMonthFilter('');
                setPage(1);
              }}
              buttonClassName={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                dateFilter
                  ? 'bg-[#FDF0F1] border-[#8C0D18] text-[#8C0D18]'
                  : 'bg-[#FCF9F9] border-[#EFE3E4] text-[#4B393B] hover:bg-[#FAF0F1]'
              }`}
              align="left"
            />

            {(monthFilter || dateFilter) && (
              <button
                type="button"
                onClick={() => {
                  setMonthFilter('');
                  setDateFilter('');
                  setPage(1);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-[#FDF0F1] text-[#8C0D18] font-bold cursor-pointer"
              >
                {lang === 'bn' ? 'সব তারিখ' : 'All Dates'}
              </button>
            )}

            <input
              type="number"
              step="any"
              min="0"
              value={minQty}
              onChange={(e) => {
                setMinQty(e.target.value);
                setPage(1);
              }}
              placeholder={lang === 'bn' ? 'সর্বনিম্ন' : 'Min Qty'}
              className="w-22 px-2.5 py-1.5 rounded-lg bg-[#FCF9F9] border border-[#EFE3E4] tabular-nums"
            />
            <span className="text-[#7D6669]">-</span>
            <input
              type="number"
              step="any"
              min="0"
              value={maxQty}
              onChange={(e) => {
                setMaxQty(e.target.value);
                setPage(1);
              }}
              placeholder={lang === 'bn' ? 'সর্বোচ্চ' : 'Max Qty'}
              className="w-22 px-2.5 py-1.5 rounded-lg bg-[#FCF9F9] border border-[#EFE3E4] tabular-nums"
            />
            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as StockSortMode);
                setPage(1);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-[#FCF9F9] border border-[#EFE3E4] font-semibold text-[#4B393B]"
            >
              <option value="newest">{lang === 'bn' ? 'নতুন আগে' : 'Newest First'}</option>
              <option value="name">{lang === 'bn' ? 'নাম (A-Z)' : 'Name (A-Z)'}</option>
              <option value="qty_asc">{lang === 'bn' ? 'কম পরিমাণ আগে' : 'Lowest Qty'}</option>
              <option value="qty_desc">{lang === 'bn' ? 'বেশি পরিমাণ আগে' : 'Highest Qty'}</option>
              {canSeeStockValue && (
                <option value="value_desc">
                  {lang === 'bn' ? 'বেশি স্টক মূল্য' : 'Highest Value'}
                </option>
              )}
            </select>
          </div>
        </div>
      </div>

      {/* Responsive 10-column Product Table */}
      <div className="bg-white border border-[#EFE3E4] rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-16 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-[#FDF0F1] text-[#8C0D18] flex items-center justify-center mx-auto">
              <Package className="w-6 h-6" />
            </div>
            <div className="text-sm font-semibold text-[#4B393B]">
              {lang === 'bn' ? 'কোনো পণ্য পাওয়া যায়নি' : 'No products found'}
            </div>
            {canAddProduct && (
              <button
                type="button"
                onClick={onOpenAddProduct}
                className="px-4 py-2 rounded-xl bg-[#8C0D18] text-white text-xs font-semibold cursor-pointer"
              >
                + {t.addProduct}
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#FDF0F1] text-[#8C0D18] text-[11px] font-bold border-b border-[#EFE3E4]">
                  <th className="py-2 px-3">{lang === 'bn' ? 'পণ্যের নাম' : 'Product Name'}</th>
                  <th className="py-2 px-2.5">{lang === 'bn' ? 'কোড / SKU' : 'Code / SKU'}</th>
                  <th className="py-2 px-2.5">{lang === 'bn' ? 'ধরন' : 'Category'}</th>
                  {canSeeCost && (
                    <th className="py-2 px-2.5 text-right">{lang === 'bn' ? 'ক্রয় দর' : 'Purchase'}</th>
                  )}
                  <th className="py-2 px-2.5 text-right">{lang === 'bn' ? 'বিক্রয় দর' : 'Selling'}</th>
                  <th className="py-2 px-2.5 text-center">{lang === 'bn' ? 'পরিমাণ' : 'Available Qty'}</th>
                  <th className="py-2 px-2.5 text-center">{lang === 'bn' ? 'একক' : 'Unit'}</th>
                  {canSeeStockValue && (
                    <th className="py-2 px-2.5 text-right">
                      {lang === 'bn' ? 'স্টক মূল্য' : 'Stock Value'}
                    </th>
                  )}
                  <th className="py-2 px-2.5">{lang === 'bn' ? 'অবস্থা' : 'Status'}</th>
                  <th className="py-2 px-3 text-right">{lang === 'bn' ? 'অ্যাকশন' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3E9EA] text-[13px]">
                {paginatedRows.map((p) => {
                  const inCart = cart.find((c) => c.productId === p.id);
                  const remainingQty = Math.max(0, roundStockQty(p.stockQty - (inCart?.qty || 0)));
                  const canAdd = remainingQty > 0;
                  const unitLabel = formatUnitLabel(p.unit, lang);
                  const stockVal = (p.purchasePrice || 0) * (p.stockQty || 0);
                  const catMeta = PRODUCT_CATEGORIES.find((c) => c.id === p.category);
                  const categoryLabel = catMeta
                    ? lang === 'bn'
                      ? catMeta.bn
                      : catMeta.en
                    : p.category;

                  let statusText = lang === 'bn' ? 'মজুদ আছে' : 'Available';
                  let statusClass = 'text-emerald-700';
                  if (p.stockQty <= 0) {
                    statusText = lang === 'bn' ? 'স্টক শেষ' : 'Out of Stock';
                    statusClass = 'text-red-600';
                  } else if (p.stockQty <= p.lowStockThreshold) {
                    statusText = lang === 'bn' ? 'কম স্টক' : 'Low Stock';
                    statusClass = 'text-amber-700';
                  }

                  return (
                    <tr
                      key={p.id}
                      onClick={() => setSelectedProductId(p.id)}
                      className={`transition-colors cursor-pointer hover:bg-[#FFF6F6] ${
                        canAdd ? '' : 'opacity-85'
                      } ${inCart ? 'bg-[#FFF9F9]' : ''}`}
                      title={lang === 'bn' ? 'বিস্তারিত দেখতে ক্লিক করুন' : 'Click to view details'}
                    >
                      <td className="py-2 px-3 align-top">
                        {(() => {
                          const {
                            displayName,
                            ramLabel,
                            romLabel,
                            hasRamRom,
                          } = parseProductDisplay(p);
                          const colorList = getMergedProductColors(p);
                          return (
                            <div className="flex items-start gap-2.5">
                              <ProductDeviceAvatar
                                product={p}
                                imgBroken={Boolean(brokenImages[p.id])}
                                onImageError={() =>
                                  setBrokenImages((prev) => ({ ...prev, [p.id]: true }))
                                }
                                sizeClass="w-8 h-8 shrink-0 mt-0.5"
                                iconClass="w-4 h-4"
                                roundedClass="rounded-lg"
                              />
                              <div className="min-w-0 flex-1 max-w-[260px]">
                                {/* 1. Product Name (clean, without inline RAM/ROM) */}
                                <div className="font-bold text-[#1F1214] leading-snug break-words">
                                  {displayName}
                                </div>

                                {/* 2. Brand + RAM & ROM line below name */}
                                {(p.brand || hasRamRom) && (
                                  <div className="mt-0.5 text-[11px] text-[#5E4B4D] flex flex-wrap items-center gap-x-2 gap-y-0.5 leading-snug">
                                    {p.brand && (
                                      <span className="font-semibold text-[#7D6669]">{p.brand}</span>
                                    )}
                                    {ramLabel && (
                                      <span className="font-bold text-[#1F1214] tabular-nums">
                                        {lang === 'bn' ? 'র‍্যাম:' : 'RAM:'} {ramLabel}
                                      </span>
                                    )}
                                    {romLabel && (
                                      <span className="font-bold text-[#1F1214] tabular-nums">
                                        {lang === 'bn' ? 'রোম:' : 'ROM:'} {romLabel}
                                      </span>
                                    )}
                                  </div>
                                )}

                                {/* 3. Framed Colors Box (4-sided border) + Cart/Issue below */}
                                {(colorList.length > 0 || inCart || p.issue) && (
                                  <div className="mt-1.5 space-y-1">
                                    {colorList.length > 0 && (
                                      <div className="rounded-lg border border-[#DECED0] bg-[#FCF9F9] px-2 py-1.5 space-y-1">
                                        <div className="text-[10px] font-bold text-[#6B5356] leading-none">
                                          {lang === 'bn' ? 'কালার' : 'Color'}
                                        </div>
                                        <div className="flex flex-wrap items-center gap-1 text-[11px]">
                                          {colorList.map((clr, idx) => {
                                            const swatchCls = getColorSwatchClass(clr);
                                            const explicitQty = getColorStockQty(p, clr);
                                            const colorQty =
                                              explicitQty !== undefined
                                                ? explicitQty
                                                : colorList.length === 1
                                                ? p.stockQty
                                                : undefined;
                                            return (
                                              <span
                                                key={`${clr}-${idx}`}
                                                className="inline-flex items-center gap-1 pl-1.5 pr-1 py-0.5 rounded-full bg-white border border-[#E5D6D7] text-[10px] font-semibold text-[#3B2A2C] leading-none"
                                              >
                                                <span
                                                  className={`w-2 h-2 rounded-full border border-black/15 shrink-0 ${swatchCls}`}
                                                />
                                                <span>{clr}</span>
                                                {colorQty !== undefined && (
                                                  <span
                                                    className={`ml-0.5 inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full text-[9px] font-extrabold tabular-nums ${
                                                      colorQty <= 0
                                                        ? 'bg-red-100 text-red-700'
                                                        : 'bg-[#8C0D18] text-white'
                                                    }`}
                                                    title={
                                                      lang === 'bn'
                                                        ? `${clr} স্টক: ${formatCount(colorQty, lang)}`
                                                        : `${clr} stock: ${formatCount(colorQty, lang)}`
                                                    }
                                                  >
                                                    {formatCount(colorQty, lang)}
                                                  </span>
                                                )}
                                              </span>
                                            );
                                          })}
                                        </div>
                                      </div>
                                    )}
                                    {(inCart || p.issue) && (
                                      <div className="flex flex-wrap items-center gap-x-2 text-[10px] leading-snug">
                                        {inCart && (
                                          <span className="font-bold text-[#8C0D18] tabular-nums">
                                            {lang === 'bn'
                                              ? `কার্টে ${formatCount(inCart.qty, lang)}`
                                              : `Cart ${formatCount(inCart.qty, lang)}`}
                                          </span>
                                        )}
                                        {p.issue && (
                                          <span className="font-semibold text-amber-800">
                                            {lang === 'bn' ? 'ইস্যু:' : 'Issue:'} {p.issue}
                                          </span>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })()}
                      </td>

                      <td className="py-1.5 px-2.5 text-[11px] font-mono-num text-[#4B393B] whitespace-nowrap">
                        {p.barcode || p.sku ? (
                          <span className="inline-flex items-center gap-1">
                            {p.codeType === 'qr' ? (
                              <QrCode className="w-3 h-3 text-[#8C0D18] shrink-0" />
                            ) : (
                              <ScanBarcode className="w-3 h-3 text-[#8C0D18] shrink-0" />
                            )}
                            <span>{p.barcode || p.sku}</span>
                          </span>
                        ) : (
                          '-'
                        )}
                      </td>

                      <td className="py-1.5 px-2.5 text-[11px] font-semibold text-[#4B393B] whitespace-nowrap">
                        {categoryLabel}
                      </td>

                      {canSeeCost && (
                        <td className="py-1.5 px-2.5 text-right font-semibold tabular-nums text-[#4B393B] whitespace-nowrap">
                          {formatMoney(p.purchasePrice, lang)}
                        </td>
                      )}

                      <td className="py-1.5 px-2.5 text-right font-extrabold tabular-nums text-[#8C0D18] whitespace-nowrap">
                        {formatMoney(p.sellingPrice, lang)}
                      </td>

                      <td className="py-1.5 px-2.5" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-center gap-1">
                          {canAdjustStock && (
                            <button
                              type="button"
                              onClick={() => onAdjustStock(p.id, -1)}
                              className="w-6 h-6 rounded-md border border-[#E7D7D8] hover:bg-[#FAF0F1] flex items-center justify-center cursor-pointer"
                              title="-1"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                          )}
                          <span
                            className={`min-w-[36px] text-center font-bold tabular-nums text-xs ${
                              remainingQty <= 0
                                ? 'text-red-600'
                                : remainingQty <= p.lowStockThreshold
                                ? 'text-amber-700'
                                : 'text-[#1F1214]'
                            }`}
                          >
                            {formatCount(remainingQty, lang)}
                          </span>
                          {canAdjustStock && (
                            <button
                              type="button"
                              onClick={() => onAdjustStock(p.id, 1)}
                              className="w-6 h-6 rounded-md border border-[#E7D7D8] hover:bg-[#FAF0F1] flex items-center justify-center cursor-pointer"
                              title="+1"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </td>

                      <td className="py-1.5 px-2.5 text-center text-[11px] font-semibold text-[#4B393B] whitespace-nowrap">
                        {unitLabel}
                      </td>

                      {canSeeStockValue && (
                        <td className="py-1.5 px-2.5 text-right font-bold tabular-nums text-[#1F1214] whitespace-nowrap">
                          {formatMoney(stockVal, lang)}
                        </td>
                      )}

                      <td className="py-1.5 px-2.5 text-[11px] font-bold whitespace-nowrap">
                        <span className={statusClass}>{statusText}</span>
                      </td>

                      <td className="py-1.5 px-3 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1">
                          {canSell && (
                            <button
                              type="button"
                              disabled={!canAdd}
                              onClick={() => onAddToCart(p)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#8C0D18] hover:bg-[#700912] disabled:bg-gray-200 disabled:text-gray-400 text-white text-[11px] font-bold cursor-pointer"
                              title={lang === 'bn' ? 'বিক্রিতে যোগ করুন' : 'Add to Sell'}
                            >
                              <ShoppingCart className="w-3 h-3" />
                              <span>{lang === 'bn' ? 'বিক্রি' : 'Sell'}</span>
                            </button>
                          )}
                          {canEditProduct && (
                            <button
                              type="button"
                              onClick={() => onEditProduct(p)}
                              className="p-1 rounded-lg hover:bg-[#FDF0F1] text-[#4B393B] hover:text-[#8C0D18] cursor-pointer"
                              title={lang === 'bn' ? 'সম্পাদনা' : 'Edit'}
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canEditProduct && (
                            <button
                              type="button"
                              onClick={() => onDeleteProduct(p.id)}
                              className="p-1 rounded-lg hover:bg-red-50 text-[#7D6669] hover:text-red-600 cursor-pointer"
                              title={lang === 'bn' ? 'মুছে ফেলুন' : 'Delete'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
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

      <ProductDetailsModal
        lang={lang}
        product={selectedProduct}
        session={session}
        cartQty={
          selectedProduct
            ? cart.find((c) => c.productId === selectedProduct.id)?.qty || 0
            : 0
        }
        onClose={() => setSelectedProductId(null)}
        onAddToCart={onAddToCart}
        onEditProduct={onEditProduct}
      />
    </div>
  );
};
