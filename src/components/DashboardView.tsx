import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Package,
  Calculator,
  ShoppingBag,
  Plus,
  ChevronDown,
  FileText,
  AlertTriangle,
  Wallet,
  TrendingUp,
  TrendingDown,
  Layers,
  CreditCard,
  Receipt,
  CalendarCheck2,
  ShoppingCart,
  PenSquare,
  Banknote,
} from 'lucide-react';
import {
  ActiveSession,
  CashTransaction,
  Customer,
  Expense,
  Language,
  NavTab,
  Product,
  SaleInvoice,
  StockInvoice,
} from '../types';
import {
  formatCount,
  formatDisplayDate,
  formatMoney,
  getInvoiceProductSummary,
  getTodayISO,
  roundMoney,
  roundStockQty,
  shiftISODate,
  TEXT,
  toLocalISODate,
} from '../data/translations';
import { CalendarDatePicker } from './CalendarDatePicker';
import { getSessionPermissions } from '../utils/permissions';

interface DashboardViewProps {
  lang: Language;
  selectedDate: string;
  onChangeDate: (date: string) => void;
  products: Product[];
  invoices: SaleInvoice[];
  stockInvoices?: StockInvoice[];
  customers: Customer[];
  expenses: Expense[];
  cashTransactions?: CashTransaction[];
  session: ActiveSession;
  onNavigate: (tab: NavTab) => void;
  onOpenAddProduct: () => void;
  onOpenAddExpense: () => void;
  onOpenInvoice: (invoice: SaleInvoice) => void;
  onOpenManualSale?: () => void;
  onOpenAddDue?: () => void;
  onOpenProfitLoss?: (mode: 'profit' | 'loss') => void;
  isLoadingData?: boolean;
}

type PeriodMode = 'daily' | 'weekly' | 'monthly' | 'all';

interface DashboardCardItem {
  key: string;
  title: string;
  value: string;
  subText: string;
  icon: React.ReactNode;
  iconWrapClass: string;
  valueClass?: string;
  valueSizeClass?: string;
  onClick: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  lang,
  selectedDate,
  onChangeDate,
  products,
  invoices,
  stockInvoices = [],
  customers,
  expenses,
  cashTransactions = [],
  session,
  onNavigate,
  onOpenAddProduct,
  onOpenAddExpense,
  onOpenInvoice,
  onOpenManualSale,
  onOpenAddDue,
  onOpenProfitLoss,
  isLoadingData = false,
}) => {
  const t = TEXT[lang];
  const [period, setPeriod] = useState<PeriodMode>('daily');
  const isOwner = session.role === 'owner';
  const perms = getSessionPermissions(session);

  const stats = useMemo(() => {
    const todayISO = getTodayISO();
    const currentMonth = todayISO.slice(0, 7);
    const currentYear = todayISO.slice(0, 4);

    const dateOnly = (primary?: string, fallback?: string): string => {
      const raw = (primary || fallback || '').trim();
      if (!raw) return '';
      if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
      return toLocalISODate(raw);
    };

    const isInPeriod = (dateStr: string) => {
      if (!dateStr) return false;
      if (period === 'daily') return dateStr === selectedDate;
      if (period === 'monthly') return dateStr.startsWith(selectedDate.slice(0, 7));
      if (period === 'weekly') {
        const minDate = shiftISODate(selectedDate, -6);
        return dateStr >= minDate && dateStr <= selectedDate;
      }
      return true;
    };

    const isInMonth = (dateStr: string) => Boolean(dateStr && dateStr.startsWith(currentMonth));
    const isInYear = (dateStr: string) => Boolean(dateStr && dateStr.startsWith(currentYear));

    // Product cost lookup for deriving profit/loss when mobile-app sales rows omitted `profit`
    const productCostById = new Map<string, number>();
    products.forEach((p) => {
      if (p.id && (Number(p.purchasePrice) || 0) > 0) {
        productCostById.set(String(p.id).toLowerCase(), Number(p.purchasePrice) || 0);
      }
    });

    const getEffectiveProfit = (inv: SaleInvoice): number => {
      const rawProfit = Number(inv.profit) || 0;
      if (rawProfit !== 0) return rawProfit;
      const itemsCost = (inv.items || []).reduce((sum, it) => {
        const itemCost =
          (Number(it.purchasePrice) || 0) > 0
            ? Number(it.purchasePrice)
            : it.productId
            ? productCostById.get(String(it.productId).toLowerCase()) || 0
            : 0;
        return sum + itemCost * Math.max(0, Number(it.qty) || 0);
      }, 0);
      const totalCost = (Number(inv.totalCost) || 0) > 0 ? Number(inv.totalCost) : itemsCost;
      if (totalCost > 0 && (Number(inv.grandTotal) || 0) > 0) {
        return roundMoney((Number(inv.grandTotal) || 0) - totalCost);
      }
      return 0;
    };

    // Track products already covered by `stock_invoices` items so we never double-count
    const coveredProductIds = new Set<string>();
    const linkedInvoiceTotalByDate = new Map<string, number>();
    const unlinkedInvoiceTotalByDate = new Map<string, number>();

    stockInvoices.forEach((si) => {
      const rawDate = si.purchaseDate || si.createdAt || '';
      if (!rawDate) return;
      const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : toLocalISODate(rawDate);
      if (!dateKey) return;
      const itemsSum = roundMoney(
        (si.items || []).reduce((s, it) => {
          const qty = Math.max(0, Number(it.qty) || 0);
          const unit = Number(it.unitPrice) || 0;
          const lineTotal = unit > 0 && qty > 0 ? roundMoney(unit * qty) : Number(it.totalPrice) || 0;
          return s + lineTotal;
        }, 0)
      );
      const expectedTotal = roundMoney(Math.max(0, itemsSum - (Number(si.discount) || 0)));
      const amt =
        itemsSum > 0
          ? roundMoney(Math.max(Number(si.totalAmount) || 0, expectedTotal))
          : Number(si.totalAmount) || 0;
      const hasItems = (si.items || []).length > 0;
      if (hasItems) {
        (si.items || []).forEach((it) => {
          if (it.productId) coveredProductIds.add(String(it.productId).toLowerCase());
        });
        linkedInvoiceTotalByDate.set(dateKey, roundMoney((linkedInvoiceTotalByDate.get(dateKey) || 0) + amt));
      } else {
        unlinkedInvoiceTotalByDate.set(dateKey, roundMoney((unlinkedInvoiceTotalByDate.get(dateKey) || 0) + amt));
      }
    });

    // Track non-manual sold quantity per product so un-invoiced products retain their real original purchase cost
    const soldQtyByProductId = new Map<string, Array<{ date: string; qty: number }>>();
    invoices.forEach((inv) => {
      const sDate = dateOnly(inv.saleDate, inv.createdAt);
      (inv.items || []).forEach((it) => {
        if (it.isManual || !it.productId) return;
        const pid = String(it.productId).toLowerCase();
        const qty = Math.max(0, Number(it.qty) || 0);
        if (qty <= 0) return;
        const arr = soldQtyByProductId.get(pid) || [];
        arr.push({ date: sDate, qty });
        soldQtyByProductId.set(pid, arr);
      });
    });

    const unlinkedProductPurchaseByDate = new Map<string, number>();
    products.forEach((p) => {
      const pid = String(p.id || '').toLowerCase();
      if (!pid || coveredProductIds.has(pid)) return;
      const unitBuy = Number(p.purchasePrice) || 0;
      if (unitBuy <= 0) return;
      const rawEntry = p.entryDate || p.createdAt || '';
      if (!rawEntry) return;
      const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(rawEntry) ? rawEntry : toLocalISODate(rawEntry);
      if (!dateKey) return;
      let originalQty = 0;
      if (typeof p.initialQty === 'number' && p.initialQty > 0) {
        originalQty = roundStockQty(p.initialQty);
      } else {
        const soldAfterEntry = (soldQtyByProductId.get(pid) || [])
          .filter((s) => !s.date || s.date >= dateKey)
          .reduce((sum, s) => sum + s.qty, 0);
        originalQty = roundStockQty(Math.max(0, Number(p.stockQty) || 0) + soldAfterEntry);
      }
      if (originalQty <= 0) return;
      const cost = roundMoney(unitBuy * originalQty);
      unlinkedProductPurchaseByDate.set(
        dateKey,
        roundMoney((unlinkedProductPurchaseByDate.get(dateKey) || 0) + cost)
      );
    });

    // Combine linked stock invoices + max(unlinked item-less invoices, un-invoiced stocked products) per date
    const allPurchaseDates = new Set<string>([
      ...linkedInvoiceTotalByDate.keys(),
      ...unlinkedInvoiceTotalByDate.keys(),
      ...unlinkedProductPurchaseByDate.keys(),
    ]);

    const calcPurchases = (matchDate: (d: string) => boolean) => {
      let total = 0;
      allPurchaseDates.forEach((d) => {
        if (!matchDate(d)) return;
        const linked = linkedInvoiceTotalByDate.get(d) || 0;
        const unlinkedInv = unlinkedInvoiceTotalByDate.get(d) || 0;
        const unlinkedProd = unlinkedProductPurchaseByDate.get(d) || 0;
        total += linked + Math.max(unlinkedInv, unlinkedProd);
      });
      return roundMoney(total);
    };

    // Helper: compute REAL live stock strictly from database `products` table
    const calcLiveStock = (matchDate: (d: string) => boolean) => {
      const matchedProds = products.filter(
        (p) => matchDate(dateOnly(p.entryDate, p.createdAt)) && (Number(p.stockQty) || 0) > 0
      );
      const qty = roundStockQty(
        matchedProds.reduce((sum, p) => sum + Math.max(0, Number(p.stockQty) || 0), 0)
      );
      const costValue = roundMoney(
        matchedProds.reduce(
          (sum, p) => sum + (Number(p.purchasePrice) || 0) * Math.max(0, Number(p.stockQty) || 0),
          0
        )
      );
      const sellValue = roundMoney(
        matchedProds.reduce(
          (sum, p) => sum + (Number(p.sellingPrice) || 0) * Math.max(0, Number(p.stockQty) || 0),
          0
        )
      );
      return {
        itemCount: matchedProds.length,
        qty,
        costValue,
        sellValue,
      };
    };

    // Helper: compute cumulative stock added in the current year (NEVER decreases when sold)
    const calcCumulativeYearStock = () => {
      const productMapById = new Map<string, typeof products[number]>();
      products.forEach((p) => {
        if (p.id) productMapById.set(String(p.id).toLowerCase(), p);
      });

      const invoicedQtyByProd = new Map<string, number>();
      const invoicedCostByProd = new Map<string, number>();
      const invoicedSellByProd = new Map<string, number>();
      let unlinkedYearQty = 0;
      let unlinkedYearCost = 0;
      let unlinkedYearSell = 0;
      const yearItemIds = new Set<string>();

      stockInvoices.forEach((si) => {
        const rawDate = si.purchaseDate || si.createdAt || '';
        if (!rawDate) return;
        const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : toLocalISODate(rawDate);
        if (!isInYear(dateKey)) return;

        (si.items || []).forEach((it) => {
          const qty = Math.max(0, Number(it.qty) || 0);
          if (qty <= 0) return;
          const unitBuy = Math.max(0, Number(it.unitPrice) || 0);
          const pid = it.productId ? String(it.productId).toLowerCase() : '';
          const matchedProd = pid ? productMapById.get(pid) : undefined;
          const unitSell = matchedProd ? Math.max(0, Number(matchedProd.sellingPrice) || 0) : unitBuy;

          if (matchedProd && pid) {
            yearItemIds.add(pid);
            invoicedQtyByProd.set(pid, roundStockQty((invoicedQtyByProd.get(pid) || 0) + qty));
            invoicedCostByProd.set(
              pid,
              roundMoney((invoicedCostByProd.get(pid) || 0) + qty * (unitBuy || matchedProd.purchasePrice || 0))
            );
            invoicedSellByProd.set(
              pid,
              roundMoney((invoicedSellByProd.get(pid) || 0) + qty * unitSell)
            );
          } else {
            const key = pid || `unlinked:${(it.productName || '').trim().toLowerCase()}:${si.id}`;
            yearItemIds.add(key);
            unlinkedYearQty = roundStockQty(unlinkedYearQty + qty);
            unlinkedYearCost = roundMoney(unlinkedYearCost + qty * unitBuy);
            unlinkedYearSell = roundMoney(unlinkedYearSell + qty * unitSell);
          }
        });
      });

      let qty = unlinkedYearQty;
      let costValue = unlinkedYearCost;
      let sellValue = unlinkedYearSell;

      products.forEach((p) => {
        const pid = String(p.id || '').toLowerCase();
        const rawEntry = p.entryDate || p.createdAt || '';
        const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(rawEntry) ? rawEntry : toLocalISODate(rawEntry);
        const liveQty = Math.max(0, Number(p.stockQty) || 0);
        const unitBuy = Math.max(0, Number(p.purchasePrice) || 0);
        const unitSell = Math.max(0, Number(p.sellingPrice) || 0);

        if (pid && invoicedQtyByProd.has(pid)) {
          const invQty = invoicedQtyByProd.get(pid) || 0;
          const extraQty = Math.max(0, roundStockQty(liveQty - invQty));
          qty = roundStockQty(qty + invQty + extraQty);
          costValue = roundMoney(costValue + (invoicedCostByProd.get(pid) || 0) + extraQty * unitBuy);
          sellValue = roundMoney(sellValue + (invoicedSellByProd.get(pid) || 0) + extraQty * unitSell);
          return;
        }

        if (!isInYear(dateKey)) return;

        const soldAfterEntry = pid
          ? (soldQtyByProductId.get(pid) || [])
              .filter((s) => !s.date || s.date >= dateKey)
              .reduce((sum, s) => sum + s.qty, 0)
          : 0;
        const reconstructedQty = roundStockQty(liveQty + soldAfterEntry);
        const initial = typeof p.initialQty === 'number' && p.initialQty > 0 ? roundStockQty(p.initialQty) : 0;
        const cumulativeQty = Math.max(initial, reconstructedQty, liveQty);
        if (cumulativeQty <= 0) return;

        if (pid) yearItemIds.add(pid);
        qty = roundStockQty(qty + cumulativeQty);
        costValue = roundMoney(costValue + cumulativeQty * unitBuy);
        sellValue = roundMoney(sellValue + cumulativeQty * unitSell);
      });

      return {
        itemCount: yearItemIds.size,
        qty,
        costValue,
        sellValue,
      };
    };

    // --- Red Hero Card (respects selectedDate & period selector) ---
    const periodInvoices = invoices.filter((inv) => isInPeriod(dateOnly(inv.saleDate, inv.createdAt)));
    const dailyInvoices = invoices.filter((inv) => dateOnly(inv.saleDate, inv.createdAt) === selectedDate);
    const periodSales = periodInvoices.reduce((sum, inv) => sum + (Number(inv.grandTotal) || 0), 0);
    const periodCash = periodInvoices.reduce((sum, inv) => sum + (Number(inv.paidAmount) || 0), 0);
    const periodDue = periodInvoices.reduce((sum, inv) => sum + Math.max(0, Number(inv.dueAmount) || 0), 0);
    const periodProfit = roundMoney(
      periodInvoices.reduce((sum, inv) => {
        const pf = getEffectiveProfit(inv);
        return sum + (pf > 0 ? pf : 0);
      }, 0)
    );
    const periodLoss = roundMoney(
      periodInvoices.reduce((sum, inv) => {
        const pf = getEffectiveProfit(inv);
        return sum + (pf < 0 ? Math.abs(pf) : 0);
      }, 0)
    );
    const periodPurchases = calcPurchases(isInPeriod);

    // --- Fixed Current Month & Current Year Stats (NOT affected by selectedDate) ---
    const thisMonthInvoices = invoices.filter((inv) => isInMonth(dateOnly(inv.saleDate, inv.createdAt)));
    const thisYearInvoices = invoices.filter((inv) => isInYear(dateOnly(inv.saleDate, inv.createdAt)));

    const thisMonthSales = thisMonthInvoices.reduce((sum, inv) => sum + (Number(inv.grandTotal) || 0), 0);
    const thisYearSales = thisYearInvoices.reduce((sum, inv) => sum + (Number(inv.grandTotal) || 0), 0);

    const thisMonthProfit = roundMoney(
      thisMonthInvoices.reduce((sum, inv) => {
        const pf = getEffectiveProfit(inv);
        return sum + (pf > 0 ? pf : 0);
      }, 0)
    );
    const thisYearProfit = roundMoney(
      thisYearInvoices.reduce((sum, inv) => {
        const pf = getEffectiveProfit(inv);
        return sum + (pf > 0 ? pf : 0);
      }, 0)
    );

    const thisMonthLoss = roundMoney(
      thisMonthInvoices.reduce((sum, inv) => {
        const pf = getEffectiveProfit(inv);
        return sum + (pf < 0 ? Math.abs(pf) : 0);
      }, 0)
    );
    const thisYearLoss = roundMoney(
      thisYearInvoices.reduce((sum, inv) => {
        const pf = getEffectiveProfit(inv);
        return sum + (pf < 0 ? Math.abs(pf) : 0);
      }, 0)
    );

    const thisMonthPurchases = calcPurchases(isInMonth);
    const thisYearPurchases = calcPurchases(isInYear);

    const monthStockStats = calcLiveStock(isInMonth);
    const yearStockStats = calcCumulativeYearStock();

    // Expenses: todayExpenses follows selectedDate; thisMonthExpenses stays on currentMonth
    const todayExpenseRows = expenses.filter((e) => dateOnly(e.expenseDate, e.createdAt) === selectedDate);
    const todayExpenses = todayExpenseRows.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    const thisMonthExpenses = expenses
      .filter((e) => isInMonth(dateOnly(e.expenseDate, e.createdAt)))
      .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

    // Dues
    const dailyDue = dailyInvoices.reduce((sum, inv) => sum + Math.max(0, inv.dueAmount || 0), 0);
    const monthDue = thisMonthInvoices.reduce(
      (sum, inv) => sum + Math.max(0, inv.dueAmount || 0),
      0
    );

    // Live Total Stock (for inner hero sub-card) — active in-stock products only
    const activeAllProducts = products.filter((p) => (p.stockQty || 0) > 0);
    const totalStockQty = roundStockQty(
      activeAllProducts.reduce((sum, p) => sum + Math.max(0, p.stockQty || 0), 0)
    );
    const totalStockCost = roundMoney(
      activeAllProducts.reduce((sum, p) => sum + (p.purchasePrice || 0) * Math.max(0, p.stockQty || 0), 0)
    );
    const totalStockSell = roundMoney(
      activeAllProducts.reduce((sum, p) => sum + (p.sellingPrice || 0) * Math.max(0, p.stockQty || 0), 0)
    );

    // Due Customers List (deduplicated across customers table & due sales invoices)
    interface DueCustomerEntry {
      key: string;
      name: string;
      phone: string;
      dueAmount: number;
      invoiceCount: number;
      latestDate: string;
      dueInvoices: SaleInvoice[];
    }
    const dueMap = new Map<string, DueCustomerEntry>();
    const isWalkIn = (name: string) => {
      const n = name.trim().toLowerCase();
      return !n || n === 'walk-in customer' || n === 'walk-in' || n === 'খুচরা কাস্টমার' || n === 'customer';
    };
    const customerKeyById = new Map<string, string>();
    const customerKeyByPhone = new Map<string, string>();

    customers.forEach((c) => {
      const phoneKey = (c.phone || '').trim().toLowerCase();
      const idKey = (c.id || '').trim().toLowerCase();
      const key = phoneKey || idKey || (c.name || '').trim().toLowerCase();
      if (!key) return;
      if (idKey) customerKeyById.set(idKey, key);
      if (phoneKey) customerKeyByPhone.set(phoneKey, key);
      if ((c.totalDue || 0) > 0) {
        dueMap.set(key, {
          key,
          name: c.name || (lang === 'bn' ? 'কাস্টমার' : 'Customer'),
          phone: c.phone || '',
          dueAmount: c.totalDue || 0,
          invoiceCount: 0,
          latestDate: c.createdAt ? c.createdAt.slice(0, 10) : '',
          dueInvoices: [],
        });
      }
    });

    const invDueByKey = new Map<
      string,
      { total: number; invoices: SaleInvoice[]; name: string; phone: string }
    >();
    invoices.forEach((inv) => {
      if ((inv.dueAmount || 0) <= 0) return;
      const cid = inv.customerId ? String(inv.customerId).trim().toLowerCase() : '';
      const phoneKey = (inv.customerPhone || '').trim().toLowerCase();
      const nameStr = (inv.customerName || '').trim();
      const mappedKey =
        (cid && customerKeyById.get(cid)) ||
        (phoneKey && customerKeyByPhone.get(phoneKey)) ||
        phoneKey ||
        cid ||
        (isWalkIn(nameStr) ? `walkin:${inv.id}` : nameStr.toLowerCase());
      const prev = invDueByKey.get(mappedKey) || {
        total: 0,
        invoices: [],
        name: nameStr || (lang === 'bn' ? 'খুচরা কাস্টমার' : 'Walk-in Customer'),
        phone: inv.customerPhone || '',
      };
      prev.total += inv.dueAmount;
      prev.invoices.push(inv);
      if (!prev.phone && inv.customerPhone) prev.phone = inv.customerPhone;
      invDueByKey.set(mappedKey, prev);
    });

    invDueByKey.forEach((invData, key) => {
      const existing = dueMap.get(key);
      const latestDate = invData.invoices.reduce(
        (max, inv) => (inv.saleDate > max ? inv.saleDate : max),
        existing?.latestDate || ''
      );
      if (existing) {
        existing.dueAmount = Math.max(existing.dueAmount, invData.total);
        existing.invoiceCount = invData.invoices.length;
        existing.dueInvoices = invData.invoices;
        existing.latestDate = latestDate;
        if (!existing.phone && invData.phone) existing.phone = invData.phone;
      } else {
        dueMap.set(key, {
          key,
          name: invData.name,
          phone: invData.phone,
          dueAmount: invData.total,
          invoiceCount: invData.invoices.length,
          latestDate,
          dueInvoices: invData.invoices,
        });
      }
    });

    const dueCustomers = Array.from(dueMap.values()).sort((a, b) => b.dueAmount - a.dueAmount);
    const totalCustomerDue = dueCustomers.reduce((s, c) => s + c.dueAmount, 0);
    const totalDueInvoicesCount = invoices.filter((inv) => (inv.dueAmount || 0) > 0).length;

    return {
      periodSales,
      periodCash,
      periodDue,
      periodPurchases,
      periodProfit,
      periodLoss,
      thisMonthSales,
      thisYearSales,
      thisMonthPurchases,
      thisYearPurchases,
      thisMonthStockValue: isOwner ? monthStockStats.costValue : monthStockStats.sellValue,
      thisYearStockValue: isOwner ? yearStockStats.costValue : yearStockStats.sellValue,
      thisMonthStockItems: monthStockStats.itemCount,
      thisMonthStockQty: monthStockStats.qty,
      thisYearStockQty: yearStockStats.qty,
      todayExpenses,
      thisMonthExpenses,
      todaySales: dailyInvoices.reduce((sum, inv) => sum + inv.grandTotal, 0),
      dailyDue,
      monthDue,
      thisMonthProfit,
      thisYearProfit,
      thisMonthLoss,
      thisYearLoss,
      totalStockQty,
      totalProductCount: activeAllProducts.length,
      totalStockCost,
      totalStockSell,
      dueCustomers,
      totalCustomerDue,
      totalDueInvoicesCount,
      dailyInvoices,
    };
  }, [invoices, products, stockInvoices, customers, expenses, period, selectedDate, isOwner, lang]);

  const cashSummary = useMemo(() => {
    const normalize = (primary?: string, fallback?: string) => {
      const raw = (primary || fallback || '').trim();
      if (!raw) return '';
      if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
      return toLocalISODate(raw);
    };
    const upToDate = (primary?: string, fallback?: string) => {
      const d = normalize(primary, fallback);
      return Boolean(d && d <= selectedDate);
    };
    const salesTotal = roundMoney(
      invoices.filter((i) => upToDate(i.saleDate, i.createdAt)).reduce((s, i) => s + (Number(i.grandTotal) || 0), 0)
    );
    const expTotal = roundMoney(
      expenses.filter((e) => upToDate(e.expenseDate, e.createdAt)).reduce((s, e) => s + (Number(e.amount) || 0), 0)
    );
    const cashIn = roundMoney(
      cashTransactions
        .filter((tx) => tx.type === 'cash_in' && upToDate(tx.date, tx.createdAt))
        .reduce((s, tx) => s + (Number(tx.amount) || 0), 0)
    );
    const dueCollected = roundMoney(
      cashTransactions
        .filter((tx) => tx.type === 'due_collected' && upToDate(tx.date, tx.createdAt))
        .reduce((s, tx) => s + (Number(tx.amount) || 0), 0)
    );
    const depositOut = roundMoney(
      cashTransactions
        .filter((tx) => tx.type === 'deposit' && upToDate(tx.date, tx.createdAt))
        .reduce((s, tx) => s + (Number(tx.amount) || 0), 0)
    );
    const currentCash = roundMoney(cashIn + salesTotal + dueCollected - expTotal - depositOut);
    return { currentCash, salesTotal };
  }, [invoices, expenses, cashTransactions, selectedDate]);

  const periodLabels: Record<PeriodMode, string> = {
    daily: t.daily,
    weekly: t.weekly,
    monthly: t.monthly,
    all: t.allTime,
  };

  const lowStockItems = useMemo(
    () => products.filter((p) => p.stockQty <= p.lowStockThreshold).slice(0, 6),
    [products]
  );

  const v = (text: string) => (isLoadingData ? '...' : text);

  const orderedCards = useMemo<DashboardCardItem[]>(() => {
    const yearLabel = lang === 'bn' ? 'বছর' : 'Year';
    const monthLabel = lang === 'bn' ? 'মাস' : 'Month';

    const list: DashboardCardItem[] = [
      // 1. এই মাসের মোট বিক্রি
      ...(perms.monthlySales || perms.viewTotalSales
        ? [
            {
              key: 'month-sales',
              title: lang === 'bn' ? 'এই মাসের মোট বিক্রি' : "This Month's Sales",
              value: perms.viewTotalSales ? v(formatMoney(stats.thisMonthSales, lang)) : '••••',
              subText: perms.viewTotalSales
                ? v(`${yearLabel}: ${formatMoney(stats.thisYearSales, lang)}`)
                : lang === 'bn'
                ? 'লুকানো'
                : 'Hidden',
              icon: <Calculator className="w-4.5 h-4.5" />,
              iconWrapClass: 'bg-[#FDF0F1] text-[#8C0D18]',
              onClick: () => perms.monthlySales && onNavigate('monthly-sales'),
            } as DashboardCardItem,
          ]
        : []),
      // 2. এই মাসের মোট ক্রয়
      ...(perms.stockInvoices || perms.viewTotalPurchase
        ? [
            {
              key: 'month-purchases',
              title: lang === 'bn' ? 'এই মাসের মোট ক্রয়' : "This Month's Purchases",
              value: perms.viewTotalPurchase
                ? v(formatMoney(stats.thisMonthPurchases, lang))
                : '••••',
              subText: perms.viewTotalPurchase
                ? v(`${yearLabel}: ${formatMoney(stats.thisYearPurchases, lang)}`)
                : lang === 'bn'
                ? 'লুকানো'
                : 'Hidden',
              icon: <ShoppingBag className="w-4.5 h-4.5" />,
              iconWrapClass: 'bg-amber-50 text-amber-700',
              onClick: () => perms.stockInvoices && onNavigate('stock-invoices'),
            } as DashboardCardItem,
          ]
        : []),
      // 3. এই মাসের মোট স্টক মূল্য
      ...(perms.viewStockValue
        ? [
            {
              key: 'month-stock-value',
              title: lang === 'bn' ? 'এই মাসের মোট স্টক মূল্য' : "This Month's Stock Value",
              value: v(
                formatMoney(
                  isOwner || perms.viewPurchasePrice
                    ? stats.thisMonthStockValue
                    : stats.totalStockSell,
                  lang
                )
              ),
              subText: v(
                `${yearLabel}: ${formatMoney(
                  isOwner || perms.viewPurchasePrice
                    ? stats.thisYearStockValue
                    : stats.totalStockSell,
                  lang
                )}`
              ),
              icon: <Wallet className="w-4.5 h-4.5" />,
              iconWrapClass: 'bg-[#FDF0F1] text-[#8C0D18]',
              onClick: () => perms.stock && onNavigate('stock'),
            } as DashboardCardItem,
          ]
        : []),
      // 4. এই মাসের মোট স্টক
      ...(perms.stock
        ? [
            {
              key: 'month-stock-items',
              title: lang === 'bn' ? 'এই মাসের মোট স্টক' : "This Month's Stock",
              value: v(
                `${formatCount(stats.thisMonthStockItems, lang)} ${lang === 'bn' ? 'আইটেম' : 'items'} • ${formatCount(
                  stats.thisMonthStockQty,
                  lang
                )} ${t.pcs}`
              ),
              subText: v(`${yearLabel}: ${formatCount(stats.thisYearStockQty, lang)} ${t.pcs}`),
              icon: <Layers className="w-4.5 h-4.5" />,
              iconWrapClass: 'bg-[#FDF0F1] text-[#8C0D18]',
              valueSizeClass: 'text-sm sm:text-[15px] whitespace-nowrap',
              onClick: () => onNavigate('stock'),
            } as DashboardCardItem,
          ]
        : []),
      // 5. দৈনিক খরচ
      ...(perms.expenses
        ? [
            {
              key: 'daily-expenses',
              title: lang === 'bn' ? 'দৈনিক খরচ' : 'Daily Expenses',
              value: v(formatMoney(stats.todayExpenses, lang)),
              subText: v(`${monthLabel}: ${formatMoney(stats.thisMonthExpenses, lang)}`),
              icon: <CreditCard className="w-4.5 h-4.5" />,
              iconWrapClass: 'bg-orange-50 text-orange-700',
              onClick: () => onNavigate('monthly-expenses'),
            } as DashboardCardItem,
          ]
        : []),
      // 6-7: This Month Profit & Loss
      ...(perms.viewProfit
        ? [
            {
              key: 'month-profit',
              title: lang === 'bn' ? 'এই মাসের লাভ' : "This Month's Profit",
              value: v(formatMoney(stats.thisMonthProfit, lang)),
              subText: v(`${yearLabel}: ${formatMoney(stats.thisYearProfit, lang)}`),
              icon: <TrendingUp className="w-4.5 h-4.5" />,
              iconWrapClass: 'bg-emerald-50 text-emerald-700',
              valueClass: 'text-emerald-700',
              onClick: () =>
                perms.monthlyProfit
                  ? onOpenProfitLoss
                    ? onOpenProfitLoss('profit')
                    : onNavigate('monthly-profit')
                  : undefined,
            } as DashboardCardItem,
            {
              key: 'month-loss',
              title: lang === 'bn' ? 'এই মাসের লস' : "This Month's Loss",
              value: v(formatMoney(stats.thisMonthLoss, lang)),
              subText: v(`${yearLabel}: ${formatMoney(stats.thisYearLoss, lang)}`),
              icon: <TrendingDown className="w-4.5 h-4.5" />,
              iconWrapClass: 'bg-red-50 text-red-600',
              valueClass: 'text-red-600',
              onClick: () =>
                perms.monthlyProfit
                  ? onOpenProfitLoss
                    ? onOpenProfitLoss('loss')
                    : onNavigate('monthly-profit')
                  : undefined,
            } as DashboardCardItem,
          ]
        : []),
      // 8. মোট বাকি
      ...(perms.dueList || perms.viewDueAmount
        ? [
            {
              key: 'total-due',
              title: lang === 'bn' ? 'মোট বাকি' : 'Total Due',
              value: perms.viewDueAmount ? v(formatMoney(stats.totalCustomerDue, lang)) : '••••',
              subText: perms.viewDueAmount
                ? v(`${lang === 'bn' ? 'আজকের বাকি' : "Today's due"}: ${formatMoney(stats.dailyDue, lang)}`)
                : lang === 'bn'
                ? 'লুকানো'
                : 'Hidden',
              icon: <Receipt className="w-4.5 h-4.5" />,
              iconWrapClass:
                stats.totalCustomerDue > 0 ? 'bg-red-50 text-red-600' : 'bg-emerald-50 text-emerald-700',
              valueClass: stats.totalCustomerDue > 0 ? 'text-red-600' : 'text-emerald-700',
              onClick: () => perms.dueList && onNavigate('due-list'),
            } as DashboardCardItem,
          ]
        : []),
      // For salesman when dailyReport allowed and grid is odd/missing profit
      ...(!isOwner && perms.dailyReport
        ? [
            {
              key: 'daily-report-summary',
              title: lang === 'bn' ? 'ডেইলি রিপোর্ট' : 'Daily Report',
              value: perms.viewTotalSales ? v(formatMoney(stats.todaySales, lang)) : '••••',
              subText: perms.expenses
                ? v(`${lang === 'bn' ? 'ব্যয়' : 'Exp'}: ${formatMoney(stats.todayExpenses, lang)}`)
                : lang === 'bn'
                ? 'রিপোর্ট দেখুন'
                : 'View report',
              icon: <CalendarCheck2 className="w-4.5 h-4.5" />,
              iconWrapClass: 'bg-[#FDF0F1] text-[#8C0D18]',
              valueClass: 'text-[#8C0D18]',
              onClick: () => onNavigate('daily-report'),
            } as DashboardCardItem,
          ]
        : []),
    ];

    return list;
  }, [stats, isOwner, perms, isLoadingData, lang, onNavigate, onOpenProfitLoss, t.pcs]);

  return (
    <div className="max-w-6xl mx-auto space-y-4">
      {/* Date Navigator Bar */}
      <div className="bg-white border border-[#EFE3E4] rounded-2xl px-4 py-2 flex items-center justify-between shadow-2xs">
        <button
          onClick={() => onChangeDate(shiftISODate(selectedDate, -1))}
          className="p-1.5 rounded-xl hover:bg-[#FAF0F1] text-[#3D2C2E] transition-colors cursor-pointer"
          aria-label="Previous day"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        <CalendarDatePicker
          lang={lang}
          value={selectedDate}
          label={formatDisplayDate(selectedDate, lang)}
          onChange={onChangeDate}
          buttonClassName="flex items-center gap-2.5 text-sm sm:text-base font-bold text-[#1F1214] cursor-pointer px-3 py-1 rounded-xl hover:bg-[#FAF5F5] transition-colors"
          align="center"
        />

        <button
          onClick={() => onChangeDate(shiftISODate(selectedDate, 1))}
          className="p-1.5 rounded-xl hover:bg-[#FAF0F1] text-[#3D2C2E] transition-colors cursor-pointer"
          aria-label="Next day"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {/* Hero Account Statement Card (follows selected Theme Color) */}
      <section className="hn-hero-card rounded-3xl bg-gradient-to-br from-[#52050B] via-[#7A0A14] to-[#99101C] text-white p-4 sm:p-5 shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="text-sm sm:text-base font-medium text-white/90">
            {formatDisplayDate(selectedDate, lang)} • {t.accountStatement}
          </div>

          <div className="relative">
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value as PeriodMode)}
              className="appearance-none bg-white/12 hover:bg-white/20 border border-white/20 text-white text-xs sm:text-sm font-semibold rounded-full pl-4 pr-8 py-1.5 cursor-pointer focus:outline-none"
            >
              {(['daily', 'weekly', 'monthly', 'all'] as PeriodMode[]).map((p) => (
                <option key={p} value={p} className="text-[#1F1214] bg-white">
                  {periodLabels[p]}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-white/80 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
          </div>
        </div>

        {(perms.viewTotalSales || perms.viewTotalPurchase || perms.viewProfit) && (
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3 text-center mb-4">
            {perms.viewTotalSales && (
              <div className="rounded-2xl bg-black/15 border border-white/10 px-3 py-2.5">
                <div className="text-[11px] sm:text-xs text-white/75 mb-0.5">
                  {period === 'daily'
                    ? lang === 'bn'
                      ? 'আজকের বিক্রি'
                      : "Today's Sales"
                    : lang === 'bn'
                    ? 'বিক্রি'
                    : 'Sales'}
                </div>
                <div className="text-lg sm:text-2xl font-extrabold tabular-nums tracking-tight text-white">
                  {isLoadingData ? '...' : formatMoney(stats.periodSales, lang)}
                </div>
              </div>
            )}

            {perms.viewTotalPurchase && (
              <button
                type="button"
                onClick={() => perms.stockInvoices && onNavigate('stock-invoices')}
                className="rounded-2xl bg-black/15 hover:bg-black/25 border border-white/10 px-3 py-2.5 text-center transition-colors cursor-pointer"
              >
                <div className="text-[11px] sm:text-xs text-white/75 mb-0.5">
                  {period === 'daily'
                    ? lang === 'bn'
                      ? 'আজকের ক্রয়'
                      : "Today's Purchase"
                    : lang === 'bn'
                    ? 'ক্রয়'
                    : 'Purchase'}
                </div>
                <div className="text-lg sm:text-2xl font-extrabold tabular-nums tracking-tight text-amber-200">
                  {isLoadingData ? '...' : formatMoney(stats.periodPurchases, lang)}
                </div>
              </button>
            )}

            {perms.viewProfit && (
              <>
                <div className="rounded-2xl bg-black/15 border border-white/10 px-3 py-2.5">
                  <div className="text-[11px] sm:text-xs text-white/75 mb-0.5">
                    {period === 'daily'
                      ? lang === 'bn'
                        ? 'আজকের লাভ'
                        : "Today's Profit"
                      : lang === 'bn'
                      ? 'লাভ'
                      : 'Profit'}
                  </div>
                  <div className="text-lg sm:text-2xl font-extrabold tabular-nums tracking-tight text-[#4ADE80]">
                    {isLoadingData ? '...' : formatMoney(stats.periodProfit, lang)}
                  </div>
                </div>

                <div className="rounded-2xl bg-black/15 border border-white/10 px-3 py-2.5">
                  <div className="text-[11px] sm:text-xs text-white/75 mb-0.5">
                    {period === 'daily'
                      ? lang === 'bn'
                        ? 'আজকের লস'
                        : "Today's Loss"
                      : lang === 'bn'
                      ? 'লস'
                      : 'Loss'}
                  </div>
                  <div className="text-lg sm:text-2xl font-extrabold tabular-nums tracking-tight text-[#FCA5A5]">
                    {isLoadingData ? '...' : formatMoney(stats.periodLoss, lang)}
                  </div>
                </div>
              </>
            )}

            {!isOwner && !perms.viewTotalPurchase && !perms.viewProfit && perms.viewCashAmount && (
              <div className="rounded-2xl bg-black/15 border border-white/10 px-3 py-2.5">
                <div className="text-[11px] sm:text-xs text-white/75 mb-0.5">{t.cashCollected}</div>
                <div className="text-lg sm:text-2xl font-extrabold tabular-nums tracking-tight text-[#4ADE80]">
                  {isLoadingData ? '...' : formatMoney(stats.periodCash, lang)}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Inner Live Cash Sub-card (theme-matched, permission-gated) */}
        {perms.viewCashAmount && (
          <button
            type="button"
            onClick={() => perms.cashAccount && onNavigate('cash-account')}
            className="w-full text-left rounded-2xl bg-white/15 hover:bg-white/22 border border-white/25 px-4 py-2.5 mb-2.5 flex items-center justify-between gap-4 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-white/18 border border-white/25 flex items-center justify-center shrink-0">
                <Banknote className="w-4.5 h-4.5 text-white" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-white truncate">
                  {lang === 'bn' ? 'এখন ক্যাশ' : 'Cash Now'}
                </div>
                {perms.viewTotalSales && (
                  <div className="text-[11px] text-white/80 tabular-nums truncate">
                    {lang === 'bn' ? 'মোট বিক্রি' : 'Total Sales'}:{' '}
                    {isLoadingData ? '...' : formatMoney(cashSummary.salesTotal, lang)}
                  </div>
                )}
              </div>
            </div>

            <div className="text-right shrink-0">
              <div className="text-lg sm:text-xl font-extrabold text-white tabular-nums tracking-tight">
                {isLoadingData ? '...' : formatMoney(cashSummary.currentCash, lang)}
              </div>
              {perms.cashAccount && (
                <div className="text-[10px] font-semibold text-white/75">
                  {lang === 'bn' ? 'হিসাব দেখুন →' : 'Open cash →'}
                </div>
              )}
            </div>
          </button>
        )}

        {/* Inner Total Stock Value Sub-card (permission-gated) */}
        {perms.stock && (
          <button
            onClick={() => onNavigate('stock')}
            className="w-full text-left rounded-2xl bg-black/20 hover:bg-black/25 border border-white/15 px-4 py-3 flex items-center justify-between gap-4 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#9F1522] border border-white/15 flex items-center justify-center shrink-0">
                <Package className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0">
                <div className="text-sm sm:text-base font-bold text-white truncate">
                  {perms.viewStockValue && (isOwner || perms.viewPurchasePrice)
                    ? t.totalStockValue
                    : t.productsInStock}
                </div>
                <div className="text-xs text-white/75 tabular-nums">
                  {isLoadingData
                    ? '...'
                    : `${formatCount(stats.totalStockQty, lang)} ${t.pcs} • ${formatCount(
                        stats.totalProductCount,
                        lang
                      )} ${t.items}`}
                </div>
              </div>
            </div>

            {perms.viewStockValue && (
              <div className="text-right shrink-0">
                {isOwner || perms.viewPurchasePrice ? (
                  <>
                    <div className="text-lg font-extrabold text-white tabular-nums">
                      {isLoadingData ? '...' : formatMoney(stats.totalStockCost, lang)}
                    </div>
                    <div className="text-xs font-semibold text-[#4ADE80] tabular-nums">
                      {t.sellingValue}{' '}
                      {isLoadingData ? '...' : formatMoney(stats.totalStockSell, lang)}
                    </div>
                  </>
                ) : (
                  <div className="text-lg font-extrabold text-[#4ADE80] tabular-nums">
                    {isLoadingData ? '...' : formatMoney(stats.totalStockSell, lang)}
                  </div>
                )}
              </div>
            )}
          </button>
        )}
      </section>

      {/* Uniform Summary Cards (4x2 for Owner, 3x2 for Salesman — all exact same size) */}
      <section
        className={`grid grid-cols-2 ${
          isOwner ? 'md:grid-cols-4' : 'md:grid-cols-3'
        } gap-3 items-stretch`}
      >
        {orderedCards.map((card) => (
          <button
            key={card.key}
            type="button"
            onClick={card.onClick}
            className="h-full min-h-[118px] bg-white border border-[#EFE3E4] hover:border-[#8C0D18] rounded-2xl p-3.5 sm:p-4 flex flex-col items-center justify-center text-center transition-colors cursor-pointer shadow-2xs"
          >
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center mb-2 shrink-0 ${card.iconWrapClass}`}
            >
              {card.icon}
            </div>
            <div className="text-xs font-semibold text-[#4B393B] leading-snug mb-1">
              {card.title}
            </div>
            <div
              className={`font-extrabold tabular-nums tracking-tight leading-tight ${
                card.valueSizeClass || 'text-base sm:text-lg'
              } ${card.valueClass || 'text-[#1F1214]'}`}
            >
              {card.value}
            </div>
            <div className="text-[11px] font-medium text-[#7D6669] tabular-nums mt-1 leading-snug max-w-full truncate">
              {card.subText}
            </div>
          </button>
        ))}
      </section>

      {/* Uniform Action Cards Row (permission-gated) */}
      {(perms.pos || perms.dailyReport || perms.manualSale || perms.addDue) && (
        <section className="grid grid-cols-2 md:grid-cols-4 gap-3 items-stretch">
          {perms.pos && (
            <button
              type="button"
              onClick={() => onNavigate('pos')}
              className="h-full min-h-[96px] bg-white hover:bg-[#FDF0F1] border border-[#EFE3E4] hover:border-[#8C0D18] rounded-2xl p-3.5 flex flex-col items-center justify-center text-center gap-1.5 cursor-pointer shadow-2xs transition-colors"
            >
              <div className="w-9 h-9 rounded-xl bg-[#FDF0F1] text-[#8C0D18] flex items-center justify-center shrink-0">
                <ShoppingCart className="w-4.5 h-4.5" />
              </div>
              <span className="text-xs sm:text-sm font-bold text-[#1F1214] leading-snug">
                {lang === 'bn' ? 'পণ্য বিক্রি করুন' : 'Sell Products'}
              </span>
            </button>
          )}

          {perms.dailyReport && (
            <button
              type="button"
              onClick={() => onNavigate('daily-report')}
              className="h-full min-h-[96px] bg-white hover:bg-[#FDF0F1] border border-[#EFE3E4] hover:border-[#8C0D18] rounded-2xl p-3.5 flex flex-col items-center justify-center text-center gap-1 cursor-pointer shadow-2xs transition-colors"
            >
              <div className="w-9 h-9 rounded-xl bg-[#FDF0F1] text-[#8C0D18] flex items-center justify-center shrink-0">
                <CalendarCheck2 className="w-4.5 h-4.5" />
              </div>
              <span className="text-xs sm:text-sm font-bold text-[#1F1214] leading-snug">
                {lang === 'bn' ? 'ডেইলি রিপোর্ট' : 'Daily Report'}
              </span>
              {perms.viewTotalSales && (
                <span className="text-[11px] font-medium text-[#7D6669] tabular-nums truncate max-w-full">
                  {isLoadingData
                    ? '...'
                    : `${lang === 'bn' ? 'বিক্রি' : 'Sale'}: ${formatMoney(stats.todaySales, lang)}`}
                </span>
              )}
            </button>
          )}

          {perms.manualSale && (
            <button
              type="button"
              onClick={onOpenManualSale}
              className="h-full min-h-[96px] bg-white hover:bg-[#FDF0F1] border border-[#EFE3E4] hover:border-[#8C0D18] rounded-2xl p-3.5 flex flex-col items-center justify-center text-center gap-1.5 cursor-pointer shadow-2xs transition-colors"
            >
              <div className="w-9 h-9 rounded-xl bg-[#FDF0F1] text-[#8C0D18] flex items-center justify-center shrink-0">
                <PenSquare className="w-4.5 h-4.5" />
              </div>
              <span className="text-xs sm:text-sm font-bold text-[#1F1214] leading-snug">
                {lang === 'bn' ? 'হাতে বিক্রি যোগ করি' : 'Add Manual Sale'}
              </span>
            </button>
          )}

          {perms.addDue && (
            <button
              type="button"
              onClick={onOpenAddDue}
              className="h-full min-h-[96px] bg-white hover:bg-[#FEF2F2] border border-[#EFE3E4] hover:border-red-400 rounded-2xl p-3.5 flex flex-col items-center justify-center text-center gap-1.5 cursor-pointer shadow-2xs transition-colors"
            >
              <div className="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                <CreditCard className="w-4.5 h-4.5" />
              </div>
              <span className="text-xs sm:text-sm font-bold text-[#1F1214] leading-snug">
                {lang === 'bn' ? 'নতুন বাকি যোগ করি' : 'Add New Due'}
              </span>
            </button>
          )}
        </section>
      )}

      {/* Quick Actions & Today's Activity Split */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Recent Invoices for Selected Date */}
        <div className="bg-white border border-[#EFE3E4] rounded-2xl p-4">
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2 className="text-sm sm:text-base font-bold text-[#1F1214]">
              {lang === 'bn' ? 'আজকের বিক্রির ইনভয়েসসমূহ' : "Selected Date's Invoices"} (
              {formatCount(stats.dailyInvoices.length, lang)})
            </h2>
            <button
              onClick={() => onNavigate('pos')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#8C0D18] hover:bg-[#730912] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'নতুন বিক্রি' : 'New Sale'}</span>
            </button>
          </div>

          {stats.dailyInvoices.length === 0 ? (
            <div className="py-6 text-center text-sm text-[#7D6669]">
              {lang === 'bn'
                ? 'এই তারিখে কোনো বিক্রি রেকর্ড করা হয়নি।'
                : 'No sales recorded on this date.'}
            </div>
          ) : (
            <div className="divide-y divide-[#F3E9EA] max-h-[210px] overflow-y-auto pr-1">
              {stats.dailyInvoices.map((inv) => {
                const summary = getInvoiceProductSummary(inv, lang);
                const isLoss = inv.profit < 0;
                return (
                  <button
                    key={inv.id}
                    onClick={() => onOpenInvoice(inv)}
                    className="w-full py-2.5 flex items-center justify-between gap-3 hover:bg-[#FCF7F7] px-2 rounded-lg transition-colors text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-[#FDF0F1] text-[#8C0D18] flex items-center justify-center shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#1F1214] truncate">
                          {summary.title}
                          {summary.extraCount > 0 && (
                            <span className="ml-1.5 text-[11px] font-semibold text-[#8C0D18]">
                              +{formatCount(summary.extraCount, lang)}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#7D6669] truncate">
                          <span className="font-mono-num text-[#8C0D18]/80">{inv.invoiceNo}</span>
                          {' · '}
                          {inv.customerName}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-extrabold text-[#1F1214] tabular-nums">
                        {formatMoney(inv.grandTotal, lang)}
                      </div>
                      {isOwner ? (
                        <div
                          className={`text-[11px] font-semibold tabular-nums ${
                            isLoss ? 'text-red-600' : 'text-emerald-700'
                          }`}
                        >
                          {isLoss
                            ? `${lang === 'bn' ? 'লস' : 'Loss'}: ${formatMoney(Math.abs(inv.profit), lang)}`
                            : `${lang === 'bn' ? 'লাভ' : 'Profit'}: ${formatMoney(inv.profit, lang)}`}
                        </div>
                      ) : (
                        <div className="text-[11px] font-semibold text-emerald-700">
                          {inv.paymentMethod}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Low Stock Alert & Quick Product Entry */}
        <div className="bg-white border border-[#EFE3E4] rounded-2xl p-4">
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2 className="text-sm sm:text-base font-bold text-[#1F1214] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span>{lang === 'bn' ? 'কম স্টক সতর্কতা' : 'Low Stock Alerts'}</span>
            </h2>
            <div className="flex items-center gap-2">
              <button
                onClick={onOpenAddExpense}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FDF0F1] hover:bg-[#FBE4E6] text-[#8C0D18] text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{lang === 'bn' ? 'খরচ' : 'Expense'}</span>
              </button>
              <button
                onClick={onOpenAddProduct}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#8C0D18] text-[#8C0D18] hover:bg-[#FDF0F1] text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{lang === 'bn' ? 'পণ্য যোগ করুন' : 'Add Product'}</span>
              </button>
            </div>
          </div>

          {lowStockItems.length === 0 ? (
            <div className="py-6 text-center text-sm text-[#7D6669]">
              {lang === 'bn' ? 'সব পণ্যের পর্যাপ্ত স্টক রয়েছে।' : 'All products are well stocked.'}
            </div>
          ) : (
            <div className="divide-y divide-[#F3E9EA] max-h-[190px] overflow-y-auto pr-1">
              {lowStockItems.map((prod) => (
                <div
                  key={prod.id}
                  className="py-2.5 px-2 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#1F1214] truncate">{prod.name}</div>
                    <div className="text-xs text-[#7D6669] truncate">
                      {prod.brand} · {formatMoney(prod.sellingPrice, lang)}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`text-xs font-bold tabular-nums ${
                        prod.stockQty <= 0 ? 'text-red-600' : 'text-amber-700'
                      }`}
                    >
                      {prod.stockQty <= 0
                        ? lang === 'bn'
                          ? 'স্টক শেষ'
                          : 'Out of stock'
                        : `${formatCount(prod.stockQty, lang)} ${t.pcs}`}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
