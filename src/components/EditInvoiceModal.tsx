import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Plus,
  Minus,
  Trash2,
  Save,
  Palette,
  AlertCircle,
  Search,
  Eye,
  EyeOff,
  FileEdit,
} from 'lucide-react';
import {
  ActiveSession,
  Customer,
  Language,
  PaymentMethod,
  Product,
  SaleInvoice,
  SaleItem,
} from '../types';
import {
  formatCount,
  formatMoney,
  formatQtyWithUnit,
  formatUnitLabel,
  roundMoney,
  roundStockQty,
  TEXT,
} from '../data/translations';
import { generateUuid } from '../services/supabaseService';
import { getSessionPermissions } from '../utils/permissions';

interface EditInvoiceModalProps {
  invoice: SaleInvoice | null;
  lang: Language;
  products: Product[];
  customers: Customer[];
  session: ActiveSession;
  onClose: () => void;
  onSave: (updatedInvoice: SaleInvoice, originalInvoice: SaleInvoice) => Promise<void> | void;
}

function getProductColors(product: Product | undefined | null): string[] {
  if (!product || !Array.isArray(product.colors)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of product.colors) {
    const cleaned = String(raw || '').trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
  }
  return out;
}

function extractSelectedColor(variantStr: string | undefined, colors: string[]): string {
  if (!variantStr || colors.length === 0) return '';
  const tokens = variantStr
    .split(/[•|,;/]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  for (const color of colors) {
    const cLower = color.toLowerCase();
    if (tokens.includes(cLower)) return color;
  }
  for (const color of colors) {
    const cLower = color.toLowerCase();
    if (variantStr.trim().toLowerCase() === cLower) return color;
  }
  return '';
}

function buildVariantLabel(selectedColor?: string, product?: Product): string {
  const parts: string[] = [];
  const cleanColor = String(selectedColor || '').trim();
  if (cleanColor) parts.push(cleanColor);
  if (product?.ram || product?.rom) {
    const spec = [product.ram, product.rom].filter(Boolean).join('/');
    if (spec && !cleanColor.toLowerCase().includes(spec.toLowerCase())) {
      parts.push(spec);
    }
  }
  return parts.join(' • ');
}

export const EditInvoiceModal: React.FC<EditInvoiceModalProps> = ({
  invoice,
  lang,
  products,
  customers,
  session,
  onClose,
  onSave,
}) => {
  const t = TEXT[lang];
  const isOwner = session.role === 'owner';
  const perms = useMemo(() => getSessionPermissions(session), [session]);
  const canSeeCost = isOwner || perms.viewPurchasePrice;
  const canSeeProfit = isOwner || perms.viewProfit;

  const [saleDate, setSaleDate] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [items, setItems] = useState<SaleItem[]>([]);
  const [discount, setDiscount] = useState('0');
  const [paidAmount, setPaidAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [notes, setNotes] = useState('');
  const [showCostProfit, setShowCostProfit] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [colorErrorItemIds, setColorErrorItemIds] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [addSearch, setAddSearch] = useState('');
  const [showAddPicker, setShowAddPicker] = useState(false);

  const productById = useMemo(() => {
    const map = new Map<string, Product>();
    products.forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  const originalQtyByProduct = useMemo(() => {
    const map = new Map<string, number>();
    if (!invoice) return map;
    for (const it of invoice.items) {
      if (!it.productId) continue;
      map.set(it.productId, roundStockQty((map.get(it.productId) || 0) + Number(it.qty || 0)));
    }
    return map;
  }, [invoice]);

  useEffect(() => {
    if (!invoice) return;
    setSaleDate(invoice.saleDate || '');
    setCustomerName(invoice.customerName || '');
    setCustomerPhone(invoice.customerPhone || '');
    setCustomerAddress(invoice.customerAddress || '');
    setItems(invoice.items.map((it) => ({ ...it })));
    setDiscount(String(invoice.discount ?? 0));
    setPaidAmount(String(invoice.paidAmount ?? 0));
    setPaymentMethod(invoice.paymentMethod || 'CASH');
    setNotes(invoice.notes || '');
    setShowCostProfit(false);
    setErrorMsg('');
    setColorErrorItemIds([]);
    setAddSearch('');
    setShowAddPicker(false);
  }, [invoice]);

  useEffect(() => {
    if (!invoice) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [invoice, onClose]);

  const getMaxAvailableForProduct = (productId?: string | null): number => {
    if (!productId) return 99999;
    const prod = productById.get(productId);
    if (!prod) return 99999;
    const origQty = originalQtyByProduct.get(productId) || 0;
    return roundStockQty(Math.max(0, Number(prod.stockQty || 0) + origQty));
  };

  const getItemQtySum = (productId: string, list: SaleItem[] = items): number =>
    roundStockQty(
      list.filter((it) => it.productId === productId).reduce((s, it) => s + Number(it.qty || 0), 0)
    );

  const filteredAddProducts = useMemo(() => {
    const q = addSearch.trim().toLowerCase();
    return products
      .filter((p) => {
        if (!q) return true;
        return `${p.name} ${p.brand} ${p.model} ${p.ram || ''} ${p.rom || ''} ${(p.colors || []).join(' ')} ${p.barcode || ''} ${p.sku || ''}`
          .toLowerCase()
          .includes(q);
      })
      .slice(0, 40);
  }, [products, addSearch]);

  if (!invoice) return null;

  const subtotal = roundMoney(items.reduce((s, it) => s + Number(it.totalPrice || 0), 0));
  const totalCost = roundMoney(
    items.reduce((s, it) => s + Number(it.purchasePrice || 0) * Number(it.qty || 0), 0)
  );
  const discountVal = Math.max(0, roundMoney(Number(discount) || 0));
  const grandTotal = Math.max(0, roundMoney(subtotal - discountVal));
  const paidVal = paidAmount === '' ? grandTotal : Math.max(0, roundMoney(Number(paidAmount) || 0));
  const dueVal = Math.max(0, roundMoney(grandTotal - paidVal));
  const profit = roundMoney(grandTotal - totalCost);

  const handleAddProduct = (prod: Product) => {
    const maxAvail = getMaxAvailableForProduct(prod.id);
    const inList = getItemQtySum(prod.id);
    const rem = roundStockQty(maxAvail - inList);
    if (rem <= 0) {
      setErrorMsg(
        lang === 'bn'
          ? `"${prod.name}" এর আর স্টক বাকি নেই!`
          : `No more stock available for "${prod.name}"!`
      );
      return;
    }
    const addQty = Math.min(1, rem);
    const variantLabel = buildVariantLabel('', prod);
    setItems((prev) => [
      ...prev,
      {
        id: generateUuid(),
        productId: prod.id,
        name: prod.name,
        brand: prod.brand,
        model: prod.model,
        variant: variantLabel || undefined,
        unit: prod.unit || 'piece',
        qty: addQty,
        unitPrice: prod.sellingPrice,
        purchasePrice: prod.purchasePrice,
        totalPrice: roundMoney(prod.sellingPrice * addQty),
      },
    ]);
    setErrorMsg('');
    setShowAddPicker(false);
    setAddSearch('');
  };

  const handleUpdateQty = (itemId: string, nextQtyRaw: number) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== itemId) return it;
        const maxTotal = getMaxAvailableForProduct(it.productId);
        const otherQty = it.productId
          ? roundStockQty(
              prev
                .filter((x) => x.id !== itemId && x.productId === it.productId)
                .reduce((s, x) => s + x.qty, 0)
            )
          : 0;
        const maxForRow = Math.max(0, roundStockQty(maxTotal - otherQty));
        const clamped = roundStockQty(Math.min(maxForRow, Math.max(0.001, nextQtyRaw)));
        return {
          ...it,
          qty: clamped,
          totalPrice: roundMoney(clamped * it.unitPrice),
        };
      })
    );
  };

  const handleUpdatePrice = (itemId: string, nextPrice: number) => {
    const clean = Math.max(0, Number.isFinite(nextPrice) ? nextPrice : 0);
    setItems((prev) =>
      prev.map((it) =>
        it.id === itemId
          ? { ...it, unitPrice: clean, totalPrice: roundMoney(clean * it.qty) }
          : it
      )
    );
  };

  const handleUpdateCost = (itemId: string, nextCost: number) => {
    const clean = Math.max(0, Number.isFinite(nextCost) ? nextCost : 0);
    setItems((prev) =>
      prev.map((it) => (it.id === itemId ? { ...it, purchasePrice: clean } : it))
    );
  };

  const handleUpdateVariantColor = (itemId: string, nextColor: string) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== itemId) return it;
        const prod = it.productId ? productById.get(it.productId) : undefined;
        const nextVariant = buildVariantLabel(nextColor, prod);
        return { ...it, variant: nextVariant || undefined };
      })
    );
    if (nextColor.trim()) {
      setColorErrorItemIds((prev) => {
        const next = prev.filter((id) => id !== itemId);
        if (next.length === 0) setErrorMsg('');
        return next;
      });
    }
  };

  const handleRemoveItem = (itemId: string) => {
    setItems((prev) => prev.filter((it) => it.id !== itemId));
    setColorErrorItemIds((prev) => prev.filter((id) => id !== itemId));
  };

  const handleSubmit = async () => {
    if (isSaving) return;
    if (items.length === 0) {
      setErrorMsg(
        lang === 'bn'
          ? 'ইনভয়েসে কমপক্ষে ১টি পণ্য থাকতে হবে।'
          : 'Invoice must have at least 1 item.'
      );
      return;
    }

    // Mandatory color validation when product has colors
    const missingColorItems = items.filter((it) => {
      const prod = it.productId ? productById.get(it.productId) : undefined;
      const prodColors = getProductColors(prod);
      if (prodColors.length === 0) return false;
      return !extractSelectedColor(it.variant, prodColors);
    });
    if (missingColorItems.length > 0) {
      setColorErrorItemIds(missingColorItems.map((it) => it.id));
      const names = Array.from(new Set(missingColorItems.map((it) => it.name))).join(', ');
      setErrorMsg(
        lang === 'bn'
          ? `সেভ করার আগে "${names}" এর কালারটি সিলেক্ট করুন!`
          : `Please select a color for "${names}" before saving!`
      );
      return;
    }

    // Validate stock availability (current stock + original qty in this invoice)
    const reqByProd = new Map<string, number>();
    for (const it of items) {
      if (!it.productId) continue;
      reqByProd.set(it.productId, roundStockQty((reqByProd.get(it.productId) || 0) + it.qty));
    }
    for (const [pid, reqQty] of reqByProd.entries()) {
      const prod = productById.get(pid);
      if (!prod) continue;
      const maxAvail = getMaxAvailableForProduct(pid);
      if (reqQty > maxAvail + 0.0001) {
        setErrorMsg(
          lang === 'bn'
            ? `"${prod.name}" এর সর্বোচ্চ স্টক ${formatQtyWithUnit(maxAvail, prod.unit, lang)}!`
            : `Maximum available stock for "${prod.name}" is ${formatQtyWithUnit(maxAvail, prod.unit, lang)}.`
        );
        return;
      }
    }

    setErrorMsg('');
    setColorErrorItemIds([]);
    setIsSaving(true);
    try {
      const updatedInvoice: SaleInvoice = {
        ...invoice,
        saleDate: saleDate || invoice.saleDate,
        customerName:
          customerName.trim() || (lang === 'bn' ? 'নগদ কাস্টমার' : 'Walk-in Customer'),
        customerPhone: customerPhone.trim(),
        customerAddress: customerAddress.trim(),
        items,
        subtotal,
        discount: discountVal,
        grandTotal,
        paidAmount: paidVal,
        dueAmount: dueVal,
        paymentMethod: dueVal > 0 && paidVal === 0 ? 'DUE' : paymentMethod,
        totalCost,
        profit,
        notes: notes.trim() || undefined,
      };
      await onSave(updatedInvoice, invoice);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-xs flex items-center justify-center p-1.5 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[95vh] bg-white rounded-2xl sm:rounded-3xl border border-[#E8D6D8] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 bg-[#8C0D18] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileEdit className="w-5 h-5 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold truncate">
                {lang === 'bn' ? 'ইনভয়েস এডিট করুন' : 'Edit Invoice'}
              </h3>
              <div className="text-[11px] text-white/85 font-mono-num truncate">
                {invoice.invoiceNo} · {invoice.saleDate}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {(canSeeCost || canSeeProfit) && (
              <button
                type="button"
                onClick={() => setShowCostProfit((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-bold cursor-pointer"
                title={showCostProfit ? 'Hide cost & profit' : 'Show cost & profit'}
              >
                {showCostProfit ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {errorMsg && (
            <div className="px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-300 text-red-700 text-xs font-extrabold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Customer & Date Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-[#FCF8F8] border border-[#EFE3E4] rounded-2xl p-3.5">
            <div>
              <label className="block text-[11px] font-bold text-[#6B5B5D] mb-1">
                {lang === 'bn' ? 'তারিখ' : 'Date'}
              </label>
              <input
                type="date"
                value={saleDate}
                onChange={(e) => setSaleDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-white border border-[#E5D6D7] text-xs font-bold focus:outline-none focus:border-[#8C0D18]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#6B5B5D] mb-1">
                {lang === 'bn' ? 'কাস্টমারের নাম' : 'Customer Name'}
              </label>
              <input
                type="text"
                list="hn-edit-inv-customers"
                value={customerName}
                onChange={(e) => {
                  const val = e.target.value;
                  setCustomerName(val);
                  const found = customers.find(
                    (c) => c.name.trim().toLowerCase() === val.trim().toLowerCase()
                  );
                  if (found) {
                    if (found.phone && found.phone !== '-') setCustomerPhone(found.phone);
                    if (found.address) setCustomerAddress(found.address);
                  }
                }}
                className="w-full px-3 py-2 rounded-xl bg-white border border-[#E5D6D7] text-xs font-semibold focus:outline-none focus:border-[#8C0D18]"
              />
              <datalist id="hn-edit-inv-customers">
                {customers.map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#6B5B5D] mb-1">
                {lang === 'bn' ? 'মোবাইল নম্বর' : 'Phone'}
              </label>
              <input
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="01XXXXXXXXX"
                className="w-full px-3 py-2 rounded-xl bg-white border border-[#E5D6D7] text-xs font-mono-num focus:outline-none focus:border-[#8C0D18]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#6B5B5D] mb-1">
                {lang === 'bn' ? 'ঠিকানা' : 'Address'}
              </label>
              <input
                type="text"
                value={customerAddress}
                onChange={(e) => setCustomerAddress(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-white border border-[#E5D6D7] text-xs focus:outline-none focus:border-[#8C0D18]"
              />
            </div>
          </div>

          {/* Items Header + Add Product Button */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-extrabold text-[#1F1214]">
                {lang === 'bn'
                  ? `পণ্যসমূহ (${formatCount(items.length, lang)})`
                  : `Items (${items.length})`}
              </div>
              <button
                type="button"
                onClick={() => setShowAddPicker((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FDF0F1] border border-[#EED3D5] text-[#8C0D18] hover:bg-[#FBE4E6] text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {showAddPicker
                    ? lang === 'bn'
                      ? 'তালিকা বন্ধ'
                      : 'Close List'
                    : lang === 'bn'
                    ? 'আরও পণ্য যোগ'
                    : 'Add Item'}
                </span>
              </button>
            </div>

            {showAddPicker && (
              <div className="rounded-2xl border border-[#E8D6D8] bg-[#FCF8F8] p-3 space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#8C0D18] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={addSearch}
                    onChange={(e) => setAddSearch(e.target.value)}
                    placeholder={
                      lang === 'bn' ? 'পণ্য খুঁজুন...' : 'Search products to add...'
                    }
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white border border-[#E3CFD1] text-xs font-semibold focus:outline-none focus:border-[#8C0D18]"
                  />
                </div>
                <div className="max-h-48 overflow-y-auto divide-y divide-[#EFE3E4] bg-white rounded-xl border border-[#EFE3E4]">
                  {filteredAddProducts.length === 0 ? (
                    <div className="py-5 text-center text-xs text-[#7D6669]">
                      {lang === 'bn' ? 'কোনো পণ্য পাওয়া যায়নি' : 'No products found'}
                    </div>
                  ) : (
                    filteredAddProducts.map((p) => {
                      const avail = roundStockQty(
                        getMaxAvailableForProduct(p.id) - getItemQtySum(p.id)
                      );
                      return (
                        <div
                          key={p.id}
                          className="px-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-[#FCF8F8]"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-[#1F1214] truncate">{p.name}</div>
                            <div className="text-[11px] text-[#7D6669] tabular-nums">
                              {[p.ram, p.rom].filter(Boolean).join('/')}
                              {p.ram || p.rom ? ' · ' : ''}
                              {lang === 'bn' ? 'বাকি:' : 'Left:'}{' '}
                              {formatQtyWithUnit(Math.max(0, avail), p.unit, lang)} ·{' '}
                              {formatMoney(p.sellingPrice, lang)}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={avail <= 0}
                            onClick={() => handleAddProduct(p)}
                            className="px-2.5 py-1 rounded-lg bg-[#8C0D18] disabled:bg-gray-300 text-white text-[11px] font-bold cursor-pointer shrink-0"
                          >
                            {lang === 'bn' ? 'যোগ' : 'Add'}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* Editable Items List */}
            <div className="space-y-2">
              {items.length === 0 ? (
                <div className="py-6 text-center text-xs font-semibold text-[#7D6669] bg-[#FCF8F8] rounded-xl border border-[#EFE3E4]">
                  {lang === 'bn' ? 'কোনো পণ্য নেই।' : 'No items.'}
                </div>
              ) : (
                items.map((it) => {
                  const prod = it.productId ? productById.get(it.productId) : undefined;
                  const prodColors = getProductColors(prod);
                  const currentColor = extractSelectedColor(it.variant, prodColors);
                  const missingColor = prodColors.length > 0 && !currentColor;
                  const isColorErr = colorErrorItemIds.includes(it.id);
                  const unitShort = formatUnitLabel(it.unit, lang);
                  const lineProfit = roundMoney((it.unitPrice - it.purchasePrice) * it.qty);

                  return (
                    <div
                      key={it.id}
                      className={`p-3 rounded-2xl border space-y-2 ${
                        isColorErr
                          ? 'bg-red-50/70 border-red-400'
                          : 'bg-[#FCF8F8] border-[#EFE3E4]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <div className="text-xs sm:text-sm font-extrabold text-[#1F1214]">
                            {it.name}{' '}
                            <span className="text-[11px] font-normal text-[#7D6669]">
                              ({unitShort})
                            </span>
                          </div>
                          {prodColors.length > 0 ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <label
                                className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                                  missingColor ? 'text-red-700' : 'text-[#8C0D18]'
                                }`}
                              >
                                <Palette className="w-3.5 h-3.5 shrink-0" />
                                <select
                                  value={currentColor}
                                  onChange={(e) =>
                                    handleUpdateVariantColor(it.id, e.target.value)
                                  }
                                  className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold cursor-pointer focus:outline-none ${
                                    missingColor
                                      ? 'bg-red-50 border-red-400 text-red-700 ring-1 ring-red-300'
                                      : 'bg-white border-[#EED3D5] text-[#8C0D18]'
                                  }`}
                                >
                                  <option value="">
                                    {lang === 'bn'
                                      ? '-- কালার সিলেক্ট করুন --'
                                      : '-- Select color --'}
                                  </option>
                                  {prodColors.map((color) => (
                                    <option key={color} value={color}>
                                      {color}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              {isColorErr && missingColor && (
                                <span className="text-[10px] font-extrabold text-red-700">
                                  {lang === 'bn' ? 'কালার সিলেক্ট করুন!' : 'Select color!'}
                                </span>
                              )}
                            </div>
                          ) : it.variant ? (
                            <div className="text-[11px] font-semibold text-[#6B5B5D]">
                              {it.variant}
                            </div>
                          ) : null}
                        </div>

                        <button
                          type="button"
                          onClick={() => handleRemoveItem(it.id)}
                          className="p-1.5 rounded-lg text-[#9B8587] hover:text-red-600 hover:bg-red-50 cursor-pointer shrink-0"
                          aria-label="Remove item"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1.5 border-t border-[#EFE3E4]/80 text-xs">
                        {/* Qty */}
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateQty(it.id, it.qty > 1 ? it.qty - 1 : Math.max(0.001, it.qty - 0.5))
                            }
                            className="w-7 h-7 rounded-lg bg-white border border-[#E3CFD1] flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <input
                            type="number"
                            step="any"
                            min="0.001"
                            value={it.qty}
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              if (Number.isFinite(v) && v > 0) handleUpdateQty(it.id, v);
                            }}
                            className="w-14 h-7 px-1 text-center text-xs font-extrabold tabular-nums bg-white border border-[#E3CFD1] rounded-lg"
                          />
                          <button
                            type="button"
                            onClick={() => handleUpdateQty(it.id, it.qty + 1)}
                            className="w-7 h-7 rounded-lg bg-[#8C0D18] text-white flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {/* Sell Rate */}
                        <label className="flex items-center gap-1">
                          <span className="text-[#6B5B5D] font-semibold">
                            {lang === 'bn' ? 'দর:' : 'Rate:'}
                          </span>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={it.unitPrice}
                            onChange={(e) => handleUpdatePrice(it.id, Number(e.target.value))}
                            className="w-22 px-2 py-1 rounded-lg bg-white border border-[#E3CFD1] text-xs font-bold text-right tabular-nums"
                          />
                        </label>

                        {/* Buy Cost (Eye-protected) */}
                        {canSeeCost && (
                          <label className="flex items-center gap-1">
                            <span className="text-[#6B5B5D] font-semibold">
                              {lang === 'bn' ? 'ক্রয়:' : 'Buy:'}
                            </span>
                            {showCostProfit ? (
                              <input
                                type="number"
                                step="any"
                                min="0"
                                value={it.purchasePrice}
                                onChange={(e) => handleUpdateCost(it.id, Number(e.target.value))}
                                className="w-20 px-2 py-1 rounded-lg bg-white border border-[#E3CFD1] text-xs font-bold text-right tabular-nums"
                              />
                            ) : (
                              <span className="text-[#9B8587] font-bold tracking-widest select-none">
                                ••••••
                              </span>
                            )}
                          </label>
                        )}

                        {canSeeProfit && (
                          <span
                            className={`font-bold tabular-nums ${
                              !showCostProfit
                                ? 'text-[#9B8587] tracking-widest select-none'
                                : lineProfit >= 0
                                ? 'text-emerald-700'
                                : 'text-red-600'
                            }`}
                          >
                            {lang === 'bn' ? 'লাভ:' : 'Profit:'}{' '}
                            {showCostProfit ? formatMoney(lineProfit, lang) : '••••••'}
                          </span>
                        )}

                        <span className="text-sm font-extrabold text-[#8C0D18] tabular-nums ml-auto">
                          {formatMoney(it.totalPrice, lang)}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Payment Method & Totals */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-3 bg-[#FCF8F8] border border-[#EFE3E4] rounded-2xl p-3.5">
              <div>
                <div className="text-xs font-extrabold text-[#1F1214] mb-2">
                  {lang === 'bn' ? 'পেমেন্ট মাধ্যম' : 'Payment Method'}
                </div>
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
                        if (m.id === 'DUE') setPaidAmount('0');
                      }}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border cursor-pointer ${
                        paymentMethod === m.id
                          ? 'bg-[#8C0D18] text-white border-[#8C0D18]'
                          : 'bg-white text-[#4B393B] border-[#E5D6D7]'
                      }`}
                    >
                      {lang === 'bn' ? m.bn : m.en}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#6B5B5D] mb-1">
                  {lang === 'bn' ? 'নোট (ঐচ্ছিক)' : 'Notes (Optional)'}
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-[#E5D6D7] text-xs focus:outline-none focus:border-[#8C0D18]"
                />
              </div>
            </div>

            <div className="bg-white border border-[#E8D6D8] rounded-2xl p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#6B5B5D] font-semibold">{t.subtotal}</span>
                <span className="font-bold tabular-nums">{formatMoney(subtotal, lang)}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#6B5B5D] font-semibold">
                  {lang === 'bn' ? 'ডিসকাউন্ট (৳)' : 'Discount (৳)'}
                </span>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                  className="w-24 px-2 py-1 rounded-lg border border-[#E5D6D7] text-right font-bold tabular-nums"
                />
              </div>
              <div className="flex items-center justify-between text-base font-extrabold text-[#8C0D18] pt-2 border-t border-[#EFE3E4]">
                <span>{t.totalBill}</span>
                <span className="tabular-nums">{formatMoney(grandTotal, lang)}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <label>
                  <span className="block text-[11px] font-bold text-[#4B393B] mb-1">
                    {t.paid} (৳)
                  </span>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={paidAmount}
                    onChange={(e) => setPaidAmount(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-xl border border-[#E5D6D7] font-extrabold text-emerald-700 tabular-nums"
                  />
                </label>
                <div>
                  <span className="block text-[11px] font-bold text-[#4B393B] mb-1">
                    {t.due} (৳)
                  </span>
                  <div
                    className={`w-full px-2.5 py-1.5 rounded-xl border font-extrabold tabular-nums ${
                      dueVal > 0
                        ? 'bg-red-50 border-red-200 text-red-700'
                        : 'bg-[#FAF7F7] border-[#EFE3E4] text-[#4B393B]'
                    }`}
                  >
                    {formatMoney(dueVal, lang)}
                  </div>
                </div>
              </div>
              {canSeeProfit && (
                <div className="pt-1 flex items-center justify-between text-[11px] font-bold">
                  <span className="text-[#6B5B5D]">{lang === 'bn' ? 'মোট লাভ:' : 'Total Profit:'}</span>
                  <span
                    className={
                      !showCostProfit
                        ? 'text-[#9B8587] tracking-widest'
                        : profit >= 0
                        ? 'text-emerald-700'
                        : 'text-red-600'
                    }
                  >
                    {showCostProfit ? formatMoney(profit, lang) : '••••••'}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 bg-[#FCF8F8] border-t border-[#EFE3E4] flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white border border-[#E5D6D7] text-xs font-bold text-[#4B393B] hover:bg-[#FAF0F1] cursor-pointer"
          >
            {lang === 'bn' ? 'বাতিল' : 'Cancel'}
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSaving}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#8C0D18] hover:bg-[#700912] disabled:bg-gray-300 text-white text-xs font-extrabold cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>
              {isSaving
                ? lang === 'bn'
                  ? 'সংরক্ষণ হচ্ছে...'
                  : 'Saving...'
                : lang === 'bn'
                ? 'পরিবর্তন সেভ করুন'
                : 'Save Changes'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
