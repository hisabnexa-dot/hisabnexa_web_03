import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Plus,
  Minus,
  Trash2,
  ShoppingBag,
  ShoppingCart,
  CheckCircle2,
  TrendingUp,
  TrendingDown,
  ReceiptText,
} from 'lucide-react';
import {
  Customer,
  Language,
  PaymentMethod,
  SaleInvoice,
  SaleItem,
  StockInvoice,
  StockPurchaseItem,
} from '../types';
import {
  formatCount,
  formatMoney,
  getTodayISO,
  roundMoney,
  roundStockQty,
} from '../data/translations';
import { generateUuid } from '../services/supabaseService';

interface ManualCartItem {
  id: string;
  name: string;
  qty: number;
  purchasePrice: number;
  unitPrice: number;
}

interface ManualSaleModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang: Language;
  defaultDate: string;
  isOwner: boolean;
  customers: Customer[];
  salesmanId?: string | null;
  salesmanName?: string;
  onCreateSale: (
    invoice: SaleInvoice,
    autoStockInvoice?: StockInvoice | null
  ) => Promise<void> | void;
}

function makeInvoiceNo(dateStr: string): string {
  const cleanDate = (dateStr || getTodayISO()).replace(/-/g, '').slice(2);
  const rand = Math.random().toString(16).slice(2, 7).toUpperCase();
  return `HN-${cleanDate}-${rand}`;
}

function makePurchaseInvoiceNo(dateStr: string): string {
  const cleanDate = (dateStr || getTodayISO()).replace(/-/g, '').slice(2);
  const rand = Math.random().toString(16).slice(2, 7).toUpperCase();
  return `PUR-${cleanDate}-${rand}`;
}

export const ManualSaleModal: React.FC<ManualSaleModalProps> = ({
  isOpen,
  onClose,
  lang,
  defaultDate,
  isOwner,
  customers,
  salesmanId,
  salesmanName,
  onCreateSale,
}) => {
  const isBn = lang === 'bn';
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  // Add-item builder inputs (always in pcs / 'piece')
  const [draftName, setDraftName] = useState('');
  const [draftBuyPrice, setDraftBuyPrice] = useState('');
  const [draftSellPrice, setDraftSellPrice] = useState('');
  const [draftQty, setDraftQty] = useState('1');
  const [draftError, setDraftError] = useState('');

  // Local standalone cart (never touches POS quick cart)
  const [cartItems, setCartItems] = useState<ManualCartItem[]>([]);

  // Customer & Billing fields
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [discount, setDiscount] = useState('');
  const [paidInput, setPaidInput] = useState('');
  const [paidTouched, setPaidTouched] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [saleDate, setSaleDate] = useState(defaultDate || getTodayISO());
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setDraftName('');
    setDraftBuyPrice('');
    setDraftSellPrice('');
    setDraftQty('1');
    setDraftError('');
    setCartItems([]);
    setCustomerName('');
    setCustomerPhone('');
    setCustomerAddress('');
    setDiscount('');
    setPaidInput('');
    setPaidTouched(false);
    setPaymentMethod('CASH');
    setSaleDate(defaultDate || getTodayISO());
    setNotes('');
    setError('');
    setSaving(false);
    window.setTimeout(() => nameInputRef.current?.focus(), 60);
  }, [isOpen, defaultDate]);

  // Live preview of the item being typed
  const draftPreview = useMemo(() => {
    const qty = Math.max(0, Number(draftQty) || 0);
    const buy = Math.max(0, Number(draftBuyPrice) || 0);
    const sell = Math.max(0, Number(draftSellPrice) || 0);
    const lineTotal = roundMoney(qty * sell);
    const lineCost = roundMoney(qty * buy);
    const lineProfit = roundMoney(lineTotal - lineCost);
    const ready = draftName.trim().length > 0 && sell > 0 && qty > 0;
    return { qty, buy, sell, lineTotal, lineCost, lineProfit, ready };
  }, [draftName, draftBuyPrice, draftSellPrice, draftQty]);

  const totals = useMemo(() => {
    const totalPcs = roundStockQty(cartItems.reduce((s, it) => s + it.qty, 0));
    const subtotal = roundMoney(cartItems.reduce((s, it) => s + it.qty * it.unitPrice, 0));
    const totalCost = roundMoney(cartItems.reduce((s, it) => s + it.qty * it.purchasePrice, 0));
    const disc = Math.max(0, Math.min(subtotal, roundMoney(Number(discount) || 0)));
    const grandTotal = roundMoney(Math.max(0, subtotal - disc));
    const paidAmount = paidTouched
      ? Math.max(0, Math.min(grandTotal, roundMoney(Number(paidInput) || 0)))
      : grandTotal;
    const dueAmount = roundMoney(Math.max(0, grandTotal - paidAmount));
    const profit = roundMoney(grandTotal - totalCost);
    const purchaseItemsCount = cartItems.filter((it) => it.purchasePrice > 0).length;
    return {
      totalPcs,
      subtotal,
      totalCost,
      disc,
      grandTotal,
      paidAmount,
      dueAmount,
      profit,
      purchaseItemsCount,
    };
  }, [cartItems, discount, paidInput, paidTouched]);

  if (!isOpen) return null;

  const handleAddDraftToCart = (): ManualCartItem | null => {
    setDraftError('');
    setError('');
    const name = draftName.trim();
    const sellPrice = roundMoney(Math.max(0, Number(draftSellPrice) || 0));
    const buyPrice = roundMoney(Math.max(0, Number(draftBuyPrice) || 0));
    const qty = roundStockQty(Number(draftQty) || 0);

    if (!name) {
      setDraftError(isBn ? 'পণ্যের নাম লিখুন।' : 'Enter product name.');
      nameInputRef.current?.focus();
      return null;
    }
    if (sellPrice <= 0) {
      setDraftError(isBn ? 'সঠিক বিক্রি প্রাইস লিখুন।' : 'Enter a valid selling price.');
      return null;
    }
    if (qty <= 0) {
      setDraftError(isBn ? 'সঠিক পরিমাণ (পিস) লিখুন।' : 'Enter a valid quantity.');
      return null;
    }

    const newItem: ManualCartItem = {
      id: generateUuid(),
      name,
      qty,
      purchasePrice: buyPrice,
      unitPrice: sellPrice,
    };

    setCartItems((prev) => [...prev, newItem]);
    setDraftName('');
    setDraftBuyPrice('');
    setDraftSellPrice('');
    setDraftQty('1');
    setDraftError('');
    window.setTimeout(() => nameInputRef.current?.focus(), 20);
    return newItem;
  };

  const handleDraftKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAddDraftToCart();
    }
  };

  const updateCartItem = (id: string, patch: Partial<ManualCartItem>) => {
    setCartItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const stepCartQty = (id: string, delta: number) => {
    setCartItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        const nextQty = roundStockQty(Math.max(1, it.qty + delta));
        return { ...it, qty: nextQty };
      })
    );
  };

  const removeCartItem = (id: string) => {
    setCartItems((prev) => prev.filter((it) => it.id !== id));
  };

  const handleSelectExistingCustomer = (name: string) => {
    setCustomerName(name);
    const found = customers.find(
      (c) => c.name.trim().toLowerCase() === name.trim().toLowerCase()
    );
    if (found) {
      if (found.phone && found.phone !== '-') setCustomerPhone(found.phone);
      if (found.address) setCustomerAddress(found.address);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setDraftError('');

    let itemsToBill = cartItems;
    // If user typed a valid complete item in the builder without clicking +, include it cleanly
    const hasDraftText =
      draftName.trim().length > 0 ||
      Number(draftSellPrice) > 0 ||
      Number(draftBuyPrice) > 0;
    if (hasDraftText && draftPreview.ready) {
      const autoAdded: ManualCartItem = {
        id: generateUuid(),
        name: draftName.trim(),
        qty: roundStockQty(Number(draftQty) || 1),
        purchasePrice: roundMoney(Math.max(0, Number(draftBuyPrice) || 0)),
        unitPrice: roundMoney(Math.max(0, Number(draftSellPrice) || 0)),
      };
      itemsToBill = [...cartItems, autoAdded];
    } else if (itemsToBill.length === 0) {
      setError(
        isBn
          ? 'প্রথমে অন্তত একটি পণ্যের নাম, বিক্রি প্রাইস ও পরিমাণ দিয়ে কার্টে যোগ করুন।'
          : 'Add at least one product with name, sell price, and quantity to the cart.'
      );
      nameInputRef.current?.focus();
      return;
    }

    const validItems = itemsToBill.filter(
      (it) => it.name.trim() && it.unitPrice > 0 && it.qty > 0
    );
    if (validItems.length === 0) {
      setError(
        isBn
          ? 'কার্টে কোনো সঠিক পণ্য নেই। নাম, পরিমাণ ও বিক্রি প্রাইস যাচাই করুন।'
          : 'No valid items in cart. Check name, quantity, and sell price.'
      );
      return;
    }

    const saleItems: SaleItem[] = validItems.map((it) => {
      const qty = roundStockQty(it.qty);
      const unitPrice = roundMoney(it.unitPrice);
      const purchasePrice = Math.max(0, roundMoney(it.purchasePrice));
      return {
        id: generateUuid(),
        productId: '',
        name: it.name.trim(),
        qty,
        unit: 'piece',
        purchasePrice,
        unitPrice,
        totalPrice: roundMoney(qty * unitPrice),
        isManual: true,
      };
    });

    const effectiveDate = saleDate || getTodayISO();
    const nowIso = new Date().toISOString();
    const subtotal = roundMoney(saleItems.reduce((s, it) => s + it.totalPrice, 0));
    const totalCost = roundMoney(
      saleItems.reduce((s, it) => s + it.purchasePrice * it.qty, 0)
    );
    const disc = Math.max(0, Math.min(subtotal, roundMoney(Number(discount) || 0)));
    const grandTotal = roundMoney(Math.max(0, subtotal - disc));
    const paidAmount = paidTouched
      ? Math.max(0, Math.min(grandTotal, roundMoney(Number(paidInput) || 0)))
      : grandTotal;
    const dueAmount = roundMoney(Math.max(0, grandTotal - paidAmount));
    const profit = roundMoney(grandTotal - totalCost);

    const finalCustomerName =
      customerName.trim() || (isBn ? 'নগদ কাস্টমার' : 'Walk-in Customer');

    const matchedCust = customers.find(
      (c) => customerPhone.trim() && c.phone === customerPhone.trim()
    );

    const effectivePaymentMethod: PaymentMethod =
      dueAmount > 0 && paidAmount === 0 ? 'DUE' : paymentMethod;

    const invoice: SaleInvoice = {
      id: generateUuid(),
      invoiceNo: makeInvoiceNo(effectiveDate),
      saleDate: effectiveDate,
      createdAt: nowIso,
      customerId: matchedCust?.id || null,
      customerName: finalCustomerName,
      customerPhone: customerPhone.trim(),
      customerAddress: customerAddress.trim(),
      items: saleItems,
      subtotal,
      discount: disc,
      grandTotal,
      paidAmount,
      dueAmount,
      totalCost,
      profit,
      paymentMethod: effectivePaymentMethod,
      notes: notes.trim() || (isBn ? 'হাতে যোগ করা বিক্রি' : 'Manual sale'),
      salesmanId: salesmanId || null,
      salesmanName,
    };

    // Automatically build linked Purchase (StockInvoice) for manual items with buy cost > 0
    const purchaseItems: StockPurchaseItem[] = saleItems
      .filter((it) => it.purchasePrice > 0)
      .map((it) => ({
        id: generateUuid(),
        productId: '',
        productName: it.name,
        unit: 'piece',
        qty: it.qty,
        unitPrice: roundMoney(it.purchasePrice),
        totalPrice: roundMoney(it.purchasePrice * it.qty),
      }));

    let autoStockInvoice: StockInvoice | null = null;
    if (purchaseItems.length > 0) {
      const purchaseTotal = roundMoney(
        purchaseItems.reduce((s, it) => s + it.totalPrice, 0)
      );
      autoStockInvoice = {
        id: generateUuid(),
        invoiceNo: makePurchaseInvoiceNo(effectiveDate),
        purchaseDate: effectiveDate,
        createdAt: nowIso,
        supplierName: isBn ? 'ম্যানুয়াল ক্রয় (হাতে বিক্রি)' : 'Manual Purchase',
        supplierPhone: '',
        supplierAddress: '',
        items: purchaseItems,
        subtotal: purchaseTotal,
        discount: 0,
        totalAmount: purchaseTotal,
        paidAmount: purchaseTotal,
        dueAmount: 0,
        paymentStatus: 'paid',
        paymentMethod: effectivePaymentMethod === 'DUE' ? 'CASH' : effectivePaymentMethod,
        notes: isBn
          ? `ম্যানুয়াল বিক্রি ইনভয়েস: ${invoice.invoiceNo} (${finalCustomerName})`
          : `Auto purchase from manual sale: ${invoice.invoiceNo} (${finalCustomerName})`,
      };
    }

    setSaving(true);
    try {
      await onCreateSale(invoice, autoStockInvoice);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl lg:max-w-5xl max-h-[92vh] bg-white rounded-2xl border border-[#E5D8D9] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-[#8C0D18] text-white px-5 py-3.5 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-extrabold truncate">
                {isBn ? 'ম্যানুয়াল বিক্রি কার্ট' : 'Manual Sale Cart'}
              </h3>
              <p className="text-[11px] sm:text-xs text-white/80 truncate">
                {isBn
                  ? 'একাধিক পণ্য কার্টে যোগ করে একসাথে বিল করুন — ক্রয় মূল্য দিলে অটো ক্রয় ইনভয়েসও তৈরি হবে'
                  : 'Add multiple custom items to this cart — items with buy cost auto-create a purchase invoice'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-white/15 cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 min-h-0"
        >
          {/* Left Column: Add-Item Form + Standalone Local Cart */}
          <div className="lg:col-span-7 p-4 sm:p-5 space-y-4 border-b lg:border-b-0 lg:border-r border-[#EFE3E4] flex flex-col">
            {error && (
              <div className="rounded-xl bg-red-50 border border-red-200 text-red-700 px-3.5 py-2.5 text-xs font-bold">
                {error}
              </div>
            )}

            {/* Add-Item Builder Card */}
            <div className="rounded-2xl border border-[#EED3D5] bg-[#FDF6F6] p-3.5 sm:p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs sm:text-sm font-extrabold text-[#8C0D18] flex items-center gap-1.5">
                  <Plus className="w-4 h-4" />
                  <span>{isBn ? 'কার্টে নতুন পণ্য যোগ করুন' : 'Add Product to Cart'}</span>
                </div>
                <span className="text-[11px] font-semibold text-[#7D6669]">
                  {isBn ? 'Enter চাপলেই কার্টে যোগ হবে' : 'Press Enter to add'}
                </span>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#4B393B] mb-1">
                  {isBn ? 'প্রোডাক্টের নাম *' : 'Product Name *'}
                </label>
                <input
                  ref={nameInputRef}
                  type="text"
                  value={draftName}
                  onChange={(e) => {
                    setDraftName(e.target.value);
                    if (draftError) setDraftError('');
                  }}
                  onKeyDown={handleDraftKeyDown}
                  placeholder={
                    isBn
                      ? 'যেমন: চার্জার, ব্যাক কভার, হেডফোন...'
                      : 'e.g. Charger, Back Cover, Headphone...'
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E3CFD1] text-sm font-semibold focus:outline-none focus:border-[#8C0D18]"
                />
              </div>

              <div
                className={`grid gap-2.5 items-end ${
                  isOwner
                    ? 'grid-cols-2 sm:grid-cols-12'
                    : 'grid-cols-2 sm:grid-cols-12'
                }`}
              >
                {isOwner && (
                  <div className="sm:col-span-3">
                    <label className="block text-[11px] font-bold text-[#4B393B] mb-1">
                      {isBn ? 'কেনা প্রাইস (৳)' : 'Buy Price (৳)'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={draftBuyPrice}
                      onChange={(e) => setDraftBuyPrice(e.target.value)}
                      onKeyDown={handleDraftKeyDown}
                      placeholder="0"
                      className="w-full px-3 py-2.5 rounded-xl bg-white border border-[#E3CFD1] text-sm font-bold font-mono-num focus:outline-none focus:border-[#8C0D18]"
                    />
                  </div>
                )}

                <div className={isOwner ? 'sm:col-span-3' : 'sm:col-span-5'}>
                  <label className="block text-[11px] font-bold text-[#4B393B] mb-1">
                    {isBn ? 'বিক্রি প্রাইস (৳) *' : 'Sell Price (৳) *'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={draftSellPrice}
                    onChange={(e) => {
                      setDraftSellPrice(e.target.value);
                      if (draftError) setDraftError('');
                    }}
                    onKeyDown={handleDraftKeyDown}
                    placeholder="0"
                    className="w-full px-3 py-2.5 rounded-xl bg-white border border-[#E3CFD1] text-sm font-extrabold text-[#8C0D18] font-mono-num focus:outline-none focus:border-[#8C0D18]"
                  />
                </div>

                <div className={isOwner ? 'sm:col-span-3' : 'sm:col-span-4'}>
                  <label className="block text-[11px] font-bold text-[#4B393B] mb-1">
                    {isBn ? 'কত পিস *' : 'Qty (pcs) *'}
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    value={draftQty}
                    onChange={(e) => setDraftQty(e.target.value)}
                    onKeyDown={handleDraftKeyDown}
                    placeholder="1"
                    className="w-full px-3 py-2.5 rounded-xl bg-white border border-[#E3CFD1] text-sm font-bold text-center font-mono-num focus:outline-none focus:border-[#8C0D18]"
                  />
                </div>

                <div className="sm:col-span-3">
                  <button
                    type="button"
                    onClick={handleAddDraftToCart}
                    className="w-full h-[42px] rounded-xl bg-[#8C0D18] hover:bg-[#700912] text-white text-sm font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-xs transition-colors"
                    title={isBn ? 'কার্টে যোগ করুন' : 'Add to cart'}
                  >
                    <Plus className="w-4 h-4 stroke-[2.5]" />
                    <span>{isBn ? 'যোগ' : 'Add'}</span>
                  </button>
                </div>
              </div>

              {(draftError || draftPreview.sell > 0) && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs">
                  {draftError ? (
                    <span className="font-bold text-red-600">{draftError}</span>
                  ) : (
                    <span className="font-semibold text-[#5E4B4D] tabular-nums">
                      {isBn ? 'মোট বিক্রি:' : 'Line Total:'}{' '}
                      <strong className="text-[#1F1214]">
                        {formatMoney(draftPreview.lineTotal, lang)}
                      </strong>
                      {isOwner && draftPreview.buy > 0 && (
                        <>
                          {' · '}
                          {isBn ? 'কেনা:' : 'Cost:'}{' '}
                          <strong className="text-[#1F1214]">
                            {formatMoney(draftPreview.lineCost, lang)}
                          </strong>
                        </>
                      )}
                    </span>
                  )}
                  {isOwner && !draftError && draftPreview.sell > 0 && (
                    <span
                      className={`font-extrabold tabular-nums ${
                        draftPreview.lineProfit >= 0 ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {draftPreview.lineProfit >= 0
                        ? isBn
                          ? 'লাভ: '
                          : 'Profit: '
                        : isBn
                        ? 'লস: '
                        : 'Loss: '}
                      {formatMoney(Math.abs(draftPreview.lineProfit), lang)}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Local Cart List */}
            <div className="flex-1 flex flex-col min-h-[180px] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-extrabold text-[#1F1214]">
                  <ShoppingCart className="w-4 h-4 text-[#8C0D18]" />
                  <span>{isBn ? 'কার্টের পণ্য তালিকা' : 'Cart Items'}</span>
                  <span className="px-2 py-0.5 rounded-md bg-[#FDF0F1] text-[#8C0D18] text-xs font-extrabold tabular-nums">
                    {formatCount(cartItems.length, lang)}{' '}
                    {isBn ? 'টি পণ্য' : 'items'} · {formatCount(totals.totalPcs, lang)}{' '}
                    {isBn ? 'পিস' : 'pcs'}
                  </span>
                </div>
                {cartItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCartItems([])}
                    className="text-[11px] font-bold text-[#7D6669] hover:text-red-600 underline cursor-pointer"
                  >
                    {isBn ? 'সব মুছুন' : 'Clear All'}
                  </button>
                )}
              </div>

              {cartItems.length === 0 ? (
                <div className="flex-1 rounded-2xl border border-dashed border-[#DFC9CB] bg-[#FCF9F9] flex flex-col items-center justify-center p-6 text-center text-[#7D6669]">
                  <ShoppingCart className="w-8 h-8 mb-2 opacity-35" />
                  <div className="text-sm font-bold text-[#4B393B]">
                    {isBn ? 'কার্ট এখনো খালি আছে' : 'Cart is empty'}
                  </div>
                  <div className="text-xs mt-1">
                    {isBn
                      ? 'উপরে পণ্যের নাম, কেনা/বিক্রি প্রাইস ও পিস দিয়ে "+" বাটনে চাপুন'
                      : 'Enter name, buy/sell price and pcs above, then click "+ Add"'}
                  </div>
                </div>
              ) : (
                <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
                  {cartItems.map((item, idx) => {
                    const lineTotal = roundMoney(item.qty * item.unitPrice);
                    const lineCost = roundMoney(item.qty * item.purchasePrice);
                    const lineProfit = roundMoney(lineTotal - lineCost);
                    return (
                      <div
                        key={item.id}
                        className="rounded-xl border border-[#EAE0E1] bg-white p-3 space-y-2 hover:border-[#D7BCC0] transition-colors"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-6 h-6 rounded-lg bg-[#FDF0F1] text-[#8C0D18] text-xs font-extrabold flex items-center justify-center shrink-0 tabular-nums">
                              {formatCount(idx + 1, lang)}
                            </span>
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-[#1F1214] truncate">
                                {item.name}
                              </div>
                              {isOwner && (
                                <div className="text-[11px] font-semibold tabular-nums flex items-center gap-2 flex-wrap">
                                  <span className="text-[#7D6669]">
                                    {isBn ? 'মোট কেনা:' : 'Cost:'}{' '}
                                    {formatMoney(lineCost, lang)}
                                  </span>
                                  <span
                                    className={`font-bold ${
                                      lineProfit >= 0 ? 'text-emerald-700' : 'text-red-600'
                                    }`}
                                  >
                                    {lineProfit >= 0
                                      ? isBn
                                        ? 'লাভ: '
                                        : 'Profit: '
                                      : isBn
                                      ? 'লস: '
                                      : 'Loss: '}
                                    {formatMoney(Math.abs(lineProfit), lang)}
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-sm font-extrabold text-[#8C0D18] tabular-nums">
                              {formatMoney(lineTotal, lang)}
                            </span>
                            <button
                              type="button"
                              onClick={() => removeCartItem(item.id)}
                              className="p-1.5 rounded-lg text-[#8C7577] hover:text-red-600 hover:bg-red-50 cursor-pointer"
                              aria-label="Remove item"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F3EAEB]">
                          {/* Qty - / + Controls */}
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => stepCartQty(item.id, -1)}
                              className="w-7 h-7 rounded-lg bg-[#FDF0F1] hover:bg-[#F9DDE0] border border-[#EED3D5] text-[#8C0D18] flex items-center justify-center cursor-pointer"
                              aria-label="Decrease quantity"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <input
                              type="number"
                              min="0.01"
                              step="any"
                              value={item.qty}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                if (Number.isFinite(v) && v > 0) {
                                  updateCartItem(item.id, { qty: roundStockQty(v) });
                                }
                              }}
                              className="w-14 h-7 text-center text-xs font-extrabold rounded-lg border border-[#E3CFD1] bg-[#FCF9F9] tabular-nums"
                            />
                            <button
                              type="button"
                              onClick={() => stepCartQty(item.id, 1)}
                              className="w-7 h-7 rounded-lg bg-[#8C0D18] hover:bg-[#700912] text-white flex items-center justify-center cursor-pointer"
                              aria-label="Increase quantity"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                            <span className="text-[11px] font-semibold text-[#7D6669] ml-0.5">
                              {isBn ? 'পিস' : 'pcs'}
                            </span>
                          </div>

                          {/* Editable Buy & Sell Prices */}
                          <div className="flex items-center gap-2 text-xs">
                            {isOwner && (
                              <label className="flex items-center gap-1 text-[#6B5B5D] font-semibold">
                                <span>{isBn ? 'কেনা:' : 'Buy:'}</span>
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  value={item.purchasePrice}
                                  onChange={(e) =>
                                    updateCartItem(item.id, {
                                      purchasePrice: Math.max(
                                        0,
                                        roundMoney(Number(e.target.value) || 0)
                                      ),
                                    })
                                  }
                                  className="w-20 px-2 py-1 rounded-lg border border-[#E3CFD1] bg-[#FCF9F9] text-right font-bold tabular-nums"
                                />
                              </label>
                            )}
                            <label className="flex items-center gap-1 text-[#6B5B5D] font-semibold">
                              <span>{isBn ? 'বিক্রি:' : 'Sell:'}</span>
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={item.unitPrice}
                                onChange={(e) =>
                                  updateCartItem(item.id, {
                                    unitPrice: Math.max(
                                      0,
                                      roundMoney(Number(e.target.value) || 0)
                                    ),
                                  })
                                }
                                className="w-20 px-2 py-1 rounded-lg border border-[#E3CFD1] bg-[#FCF9F9] text-right font-extrabold text-[#8C0D18] tabular-nums"
                              />
                            </label>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Customer, Billing, Live Summary & Submit */}
          <div className="lg:col-span-5 p-4 sm:p-5 bg-[#FCF9F9] flex flex-col justify-between gap-4">
            <div className="space-y-3.5">
              {/* Customer Info */}
              <div className="space-y-2.5">
                <div className="text-xs font-extrabold text-[#4B393B]">
                  {isBn ? 'কাস্টমার ও তারিখ' : 'Customer & Date'}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B5B5D] mb-1">
                      {isBn ? 'কাস্টমারের নাম' : 'Customer Name'}
                    </label>
                    <input
                      type="text"
                      list="hn-manual-sale-customers"
                      value={customerName}
                      onChange={(e) => handleSelectExistingCustomer(e.target.value)}
                      placeholder={isBn ? 'নগদ কাস্টমার' : 'Walk-in Customer'}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-[#E5D6D7] text-sm focus:outline-none focus:border-[#8C0D18]"
                    />
                    <datalist id="hn-manual-sale-customers">
                      {customers.map((c) => (
                        <option key={c.id} value={c.name} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B5B5D] mb-1">
                      {isBn ? 'মোবাইল নম্বর' : 'Phone'}
                    </label>
                    <input
                      type="tel"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="01XXXXXXXXX"
                      className="w-full px-3 py-2 rounded-xl bg-white border border-[#E5D6D7] text-sm font-mono-num focus:outline-none focus:border-[#8C0D18]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B5B5D] mb-1">
                      {isBn ? 'ঠিকানা (ঐচ্ছিক)' : 'Address (Optional)'}
                    </label>
                    <input
                      type="text"
                      value={customerAddress}
                      onChange={(e) => setCustomerAddress(e.target.value)}
                      placeholder={isBn ? 'ঠিকানা লিখুন' : 'Address'}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-[#E5D6D7] text-sm focus:outline-none focus:border-[#8C0D18]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B5B5D] mb-1">
                      {isBn ? 'তারিখ' : 'Date'}
                    </label>
                    <input
                      type="date"
                      value={saleDate}
                      onChange={(e) => setSaleDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-[#E5D6D7] text-sm font-mono-num focus:outline-none focus:border-[#8C0D18]"
                    />
                  </div>
                </div>
              </div>

              {/* Payment Controls */}
              <div className="space-y-2.5 pt-2 border-t border-[#EAE0E1]">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B5B5D] mb-1">
                      {isBn ? 'ডিসকাউন্ট / ছাড় (৳)' : 'Discount (৳)'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={discount}
                      onChange={(e) => setDiscount(e.target.value)}
                      placeholder="0"
                      className="w-full px-3 py-2 rounded-xl bg-white border border-[#E5D6D7] text-sm font-bold font-mono-num focus:outline-none focus:border-[#8C0D18]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#6B5B5D] mb-1">
                      {isBn ? 'নগদ আদায় (৳)' : 'Paid Amount (৳)'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={paidTouched ? paidInput : String(totals.grandTotal || '')}
                      onChange={(e) => {
                        setPaidTouched(true);
                        setPaidInput(e.target.value);
                      }}
                      placeholder="0"
                      className="w-full px-3 py-2 rounded-xl bg-white border border-[#E5D6D7] text-sm font-extrabold text-emerald-700 font-mono-num focus:outline-none focus:border-[#8C0D18]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#6B5B5D] mb-1">
                    {isBn ? 'পেমেন্ট মাধ্যম' : 'Payment Method'}
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'CASH', bn: 'ক্যাশ', en: 'Cash' },
                        { id: 'BKASH', bn: 'বিকাশ', en: 'bKash' },
                        { id: 'NAGAD', bn: 'নগদ', en: 'Nagad' },
                        { id: 'CARD', bn: 'কার্ড', en: 'Card' },
                        { id: 'BANK', bn: 'ব্যাংক', en: 'Bank' },
                        { id: 'DUE', bn: 'বাকি', en: 'Due' },
                      ] as { id: PaymentMethod; bn: string; en: string }[]
                    ).map((m) => (
                      <button
                        type="button"
                        key={m.id}
                        onClick={() => {
                          setPaymentMethod(m.id);
                          if (m.id === 'DUE') {
                            setPaidTouched(true);
                            setPaidInput('0');
                          } else if (paidTouched && Number(paidInput) === 0) {
                            setPaidTouched(false);
                          }
                        }}
                        className={`py-1.5 px-2 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                          paymentMethod === m.id
                            ? 'bg-[#8C0D18] text-white border-[#8C0D18]'
                            : 'bg-white text-[#4B393B] border-[#E5D6D7] hover:bg-[#FDF0F1]'
                        }`}
                      >
                        {isBn ? m.bn : m.en}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#6B5B5D] mb-1">
                    {isBn ? 'নোট (ঐচ্ছিক)' : 'Notes (Optional)'}
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={
                      isBn ? 'কোনো বাড়তি তথ্য থাকলে লিখুন' : 'Optional note...'
                    }
                    className="w-full px-3 py-2 rounded-xl bg-white border border-[#E5D6D7] text-sm focus:outline-none focus:border-[#8C0D18]"
                  />
                </div>
              </div>

              {/* Live Summary Box */}
              <div className="rounded-2xl border border-[#E8D6D8] bg-white p-3.5 space-y-2 text-sm">
                {isOwner && (
                  <div className="flex items-center justify-between text-xs font-semibold text-[#6B5B5D]">
                    <span>{isBn ? 'মোট ক্রয় মূল্য' : 'Total Buy Cost'}</span>
                    <span className="font-bold text-[#1F1214] tabular-nums">
                      {formatMoney(totals.totalCost, lang)}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between text-xs font-semibold text-[#6B5B5D]">
                  <span>{isBn ? 'সর্বমোট বিক্রি' : 'Subtotal'}</span>
                  <span className="font-bold text-[#1F1214] tabular-nums">
                    {formatMoney(totals.subtotal, lang)}
                  </span>
                </div>

                {totals.disc > 0 && (
                  <div className="flex items-center justify-between text-xs font-semibold text-[#6B5B5D]">
                    <span>{isBn ? 'ছাড় / ডিসকাউন্ট' : 'Discount'}</span>
                    <span className="font-bold text-red-600 tabular-nums">
                      - {formatMoney(totals.disc, lang)}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between pt-2 border-t border-[#F0E6E7] text-base font-extrabold text-[#8C0D18]">
                  <span>{isBn ? 'সর্বমোট বিল' : 'Grand Total'}</span>
                  <span className="text-xl tabular-nums">
                    {formatMoney(totals.grandTotal, lang)}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1 text-center">
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 py-1.5 px-2">
                    <div className="text-[10px] font-bold text-emerald-700">
                      {isBn ? 'নগদ আদায়' : 'Paid'}
                    </div>
                    <div className="text-sm font-extrabold text-emerald-800 tabular-nums">
                      {formatMoney(totals.paidAmount, lang)}
                    </div>
                  </div>
                  <div
                    className={`rounded-xl border py-1.5 px-2 ${
                      totals.dueAmount > 0
                        ? 'bg-red-50 border-red-200'
                        : 'bg-[#F8F5F5] border-[#EAE0E1]'
                    }`}
                  >
                    <div
                      className={`text-[10px] font-bold ${
                        totals.dueAmount > 0 ? 'text-red-700' : 'text-[#6B5B5D]'
                      }`}
                    >
                      {isBn ? 'বাকি' : 'Due'}
                    </div>
                    <div
                      className={`text-sm font-extrabold tabular-nums ${
                        totals.dueAmount > 0 ? 'text-red-700' : 'text-[#1F1214]'
                      }`}
                    >
                      {formatMoney(totals.dueAmount, lang)}
                    </div>
                  </div>
                </div>

                {isOwner && cartItems.length > 0 && (
                  <div
                    className={`rounded-xl border px-3 py-2 flex items-center justify-between text-xs font-extrabold ${
                      totals.profit >= 0
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-red-50 border-red-200 text-red-700'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      {totals.profit >= 0 ? (
                        <TrendingUp className="w-4 h-4" />
                      ) : (
                        <TrendingDown className="w-4 h-4" />
                      )}
                      {totals.profit >= 0
                        ? isBn
                          ? 'মোট লাভ'
                          : 'Total Profit'
                        : isBn
                        ? 'মোট লস'
                        : 'Total Loss'}
                    </span>
                    <span className="text-sm tabular-nums">
                      {formatMoney(Math.abs(totals.profit), lang)}
                    </span>
                  </div>
                )}

                {isOwner && totals.purchaseItemsCount > 0 && (
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#6B5B5D] pt-0.5">
                    <ReceiptText className="w-3.5 h-3.5 text-[#8C0D18] shrink-0" />
                    <span>
                      {isBn
                        ? 'ক্রয় ইনভয়েসে অটো যোগ হবে (মোট ক্রয়ে হিসাব যুক্ত হবে)'
                        : 'Auto-creates a linked Purchase Invoice for total buy cost'}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Footer Submit Buttons */}
            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-3 rounded-xl border border-[#DFCFD1] bg-white hover:bg-[#FAF4F4] text-sm font-bold text-[#4B393B] cursor-pointer"
              >
                {isBn ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#8C0D18] hover:bg-[#700912] disabled:opacity-65 text-white text-sm font-extrabold cursor-pointer shadow-sm transition-colors"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {saving
                    ? isBn
                      ? 'সেভ হচ্ছে...'
                      : 'Saving...'
                    : isBn
                    ? 'বিক্রি সম্পন্ন ও ইনভয়েস তৈরি করুন'
                    : 'Complete Sale & Create Invoice'}
                </span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
