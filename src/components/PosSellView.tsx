import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Plus,
  Minus,
  Trash2,
  FileText,
  ShoppingCart,
  ReceiptText,
  ScanBarcode,
  CheckCircle2,
  AlertCircle,
  Printer,
  TrendingUp,
  X,
  Palette,
  Eye,
  EyeOff,
  Pencil,
} from 'lucide-react';
import {
  ActiveSession,
  Customer,
  Language,
  PaymentMethod,
  Product,
  ProductCategoryId,
  SaleInvoice,
  SaleItem,
} from '../types';
import {
  formatCount,
  formatMoney,
  formatQtyWithUnit,
  formatShortDateTag,
  formatUnitLabel,
  roundMoney,
  roundStockQty,
  TEXT,
} from '../data/translations';
import { PRODUCT_CATEGORIES } from '../data/electronicsCatalog';
import { generateUuid } from '../services/supabaseService';
import { ProductDetailsModal } from './ProductDetailsModal';
import {
  getColorStockQty,
  getColorSwatchClass,
  getMergedProductColors,
  parseProductDisplay,
} from '../utils/productDisplay';
import { CalendarDatePicker } from './CalendarDatePicker';
import { ProductDeviceAvatar } from './ProductDeviceIcon';
import { getSessionPermissions } from '../utils/permissions';

interface PosSellViewProps {
  lang: Language;
  selectedDate: string;
  onChangeDate: (date: string) => void;
  products: Product[];
  invoices: SaleInvoice[];
  customers: Customer[];
  cart: SaleItem[];
  onChangeCart: React.Dispatch<React.SetStateAction<SaleItem[]>>;
  session: ActiveSession;
  onCreateSale: (invoice: SaleInvoice) => Promise<void> | void;
  onOpenReports: () => void;
  onOpenInvoice: (invoice: SaleInvoice) => void;
  onEditInvoice?: (invoice: SaleInvoice) => void;
  onOpenManualSale?: () => void;
}

function getProductColors(product: Product | undefined | null): string[] {
  if (!product) return [];
  return getMergedProductColors(product);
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
  if (product) {
    const { ramLabel, romLabel } = parseProductDisplay(product);
    const spec = [ramLabel, romLabel].filter(Boolean).join('/');
    if (spec && !cleanColor.toLowerCase().includes(spec.toLowerCase())) {
      parts.push(spec);
    }
  }
  return parts.join(' • ');
}

export const PosSellView: React.FC<PosSellViewProps> = ({
  lang,
  selectedDate,
  onChangeDate,
  products,
  invoices,
  customers,
  cart,
  onChangeCart,
  session,
  onCreateSale,
  onOpenReports,
  onOpenInvoice,
  onEditInvoice,
  onOpenManualSale,
}) => {
  const t = TEXT[lang];
  const isOwner = session.role === 'owner';
  const perms = useMemo(() => getSessionPermissions(session), [session]);
  const canSeeProfit = isOwner || perms.viewProfit;
  const canSeeCost = isOwner || perms.viewPurchasePrice;
  const canSeeReports = isOwner || perms.reports;
  const canManualSale = isOwner || perms.manualSale;
  const setCart = onChangeCart;

  // Hide buy price & profit behind dots by default (Eye toggle reveals/hides)
  const [showCostProfit, setShowCostProfit] = useState(false);

  // Full-height Product Picker Popup State
  const [pickerOpen, setPickerOpen] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<ProductCategoryId | 'all'>('all');
  const [visibleLimit, setVisibleLimit] = useState(120);
  const [selectedColorByProduct, setSelectedColorByProduct] = useState<Record<string, string>>({});

  // Barcode Camera Scanner State
  const [scanFeedback, setScanFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const inlineVideoRef = useRef<HTMLVideoElement | null>(null);
  const popupVideoRef = useRef<HTMLVideoElement | null>(null);
  const popupSearchInputRef = useRef<HTMLInputElement | null>(null);
  const cartPanelRef = useRef<HTMLDivElement | null>(null);
  const lastScannedAtRef = useRef<{ code: string; ts: number }>({ code: '', ts: 0 });
  const handleScanCodeSubmitRef = useRef<(raw: string) => void>(() => {});

  // Checkout / Cash Memo State
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [discount, setDiscount] = useState('0');
  const [paidAmount, setPaidAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [colorErrorItemIds, setColorErrorItemIds] = useState<string[]>([]);

  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);

  const selectedProduct = useMemo(
    () => (selectedProductId ? products.find((p) => p.id === selectedProductId) || null : null),
    [products, selectedProductId]
  );

  const productById = useMemo(() => {
    const map = new Map<string, Product>();
    products.forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  const availableCategories = useMemo(() => {
    const present = new Set<ProductCategoryId>();
    products.forEach((p) => {
      if (p.category) present.add(p.category);
    });
    return PRODUCT_CATEGORIES.filter((c) => present.has(c.id));
  }, [products]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim().toLowerCase());
      setVisibleLimit(120);
    }, 100);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!pickerOpen) return;
    window.setTimeout(() => popupSearchInputRef.current?.focus(), 40);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPickerOpen(false);
        setCameraOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pickerOpen]);

  const dayInvoices = useMemo(
    () => invoices.filter((i) => i.saleDate === selectedDate),
    [invoices, selectedDate]
  );

  const dailySummary = useMemo(() => {
    const total = dayInvoices.reduce((s, i) => s + i.grandTotal, 0);
    const cash = dayInvoices.reduce((s, i) => s + i.paidAmount, 0);
    const due = dayInvoices.reduce((s, i) => s + i.dueAmount, 0);
    const profit = dayInvoices.reduce((s, i) => s + i.profit, 0);
    const pcs = roundStockQty(
      dayInvoices.reduce(
        (s, i) => s + i.items.reduce((isum, it) => isum + Number(it.qty || 0), 0),
        0
      )
    );
    return { count: dayInvoices.length, total, cash, due, profit, pcs };
  }, [dayInvoices]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (activeCategory !== 'all' && p.category !== activeCategory) return false;
      if (!debouncedSearch) return true;
      const colorsStr = getProductColors(p).join(' ');
      return `${p.name} ${p.brand} ${p.model} ${p.sku || ''} ${p.barcode || ''} ${
        p.imeiOrSerial || ''
      } ${p.ram || ''} ${p.rom || ''} ${colorsStr}`
        .toLowerCase()
        .includes(debouncedSearch);
    });
  }, [products, debouncedSearch, activeCategory]);

  const visibleProducts = useMemo(
    () => filteredProducts.slice(0, visibleLimit),
    [filteredProducts, visibleLimit]
  );

  const getProductCartQtyTotal = (productId: string, list: SaleItem[] = cart): number => {
    return roundStockQty(
      list
        .filter((item) => item.productId === productId)
        .reduce((sum, item) => sum + Number(item.qty || 0), 0)
    );
  };

  const getSelectedColorForProduct = (product: Product): string => {
    const colors = getProductColors(product);
    if (colors.length === 0) return '';
    const picked = selectedColorByProduct[product.id];
    if (picked && colors.includes(picked)) return picked;
    // Leave color empty by default until the user explicitly selects one
    return '';
  };

  const closePickerAndCamera = () => {
    setPickerOpen(false);
    setCameraOpen(false);
    setSearchInput('');
    setDebouncedSearch('');
  };

  const addToCart = (
    product: Product,
    addQty = 1,
    explicitColor?: string,
    closePopupOnSuccess = false
  ) => {
    if (product.stockQty <= 0) {
      setScanFeedback({
        type: 'error',
        message:
          lang === 'bn'
            ? `"${product.name}" স্টক শেষ!`
            : `"${product.name}" is out of stock!`,
      });
      return false;
    }

    const totalInCartForProduct = getProductCartQtyTotal(product.id);
    if (totalInCartForProduct >= product.stockQty) {
      setScanFeedback({
        type: 'error',
        message:
          lang === 'bn'
            ? `"${product.name}" এর সবগুলো স্টক (${formatQtyWithUnit(
                product.stockQty,
                product.unit,
                lang
              )}) ইতিমধ্যেই বিলে যোগ হয়েছে!`
            : `All ${formatQtyWithUnit(product.stockQty, product.unit, lang)} of "${
                product.name
              }" are already in the bill!`,
      });
      return false;
    }

    const chosenColor =
      explicitColor !== undefined ? explicitColor : getSelectedColorForProduct(product);
    const variantLabel = buildVariantLabel(chosenColor, product);
    const availableToAdd = roundStockQty(product.stockQty - totalInCartForProduct);
    const qtyToAdd = roundStockQty(Math.min(availableToAdd, Math.max(0.001, addQty)));

    setCart((prev) => {
      const existing = prev.find(
        (item) =>
          item.productId === product.id &&
          String(item.variant || '').trim().toLowerCase() === variantLabel.trim().toLowerCase()
      );
      if (existing) {
        const nextQty = roundStockQty(existing.qty + qtyToAdd);
        return prev.map((item) =>
          item.id === existing.id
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
          variant: variantLabel || undefined,
          unit: product.unit || 'piece',
          qty: qtyToAdd,
          unitPrice: product.sellingPrice,
          purchasePrice: product.purchasePrice,
          totalPrice: roundMoney(product.sellingPrice * qtyToAdd),
        },
      ];
    });

    if (closePopupOnSuccess) {
      setSelectedColorByProduct((prev) => {
        if (!(product.id in prev)) return prev;
        const next = { ...prev };
        delete next[product.id];
        return next;
      });
      closePickerAndCamera();
    }
    return true;
  };

  const updateCartVariant = (itemId: string, nextColor: string) => {
    if (nextColor.trim()) {
      setColorErrorItemIds((prev) => prev.filter((id) => id !== itemId));
    }
    setCart((prev) => {
      const target = prev.find((it) => it.id === itemId);
      if (!target) return prev;
      const prod = target.productId ? productById.get(target.productId) : undefined;
      const nextVariant = buildVariantLabel(nextColor, prod);
      const duplicate = prev.find(
        (it) =>
          it.id !== itemId &&
          it.productId === target.productId &&
          String(it.variant || '').trim().toLowerCase() === nextVariant.trim().toLowerCase()
      );
      if (duplicate) {
        const mergedQty = roundStockQty(duplicate.qty + target.qty);
        return prev
          .filter((it) => it.id !== itemId)
          .map((it) =>
            it.id === duplicate.id
              ? {
                  ...it,
                  qty: mergedQty,
                  totalPrice: roundMoney(mergedQty * it.unitPrice),
                }
              : it
          );
      }
      return prev.map((it) =>
        it.id === itemId ? { ...it, variant: nextVariant || undefined } : it
      );
    });
  };

  const normalizeScanCode = (raw: string): string => {
    const cleaned = String(raw || '')
      .replace(/[\r\n\t]+/g, '')
      .trim();
    const bnDigits = '০১২৩৪৫৬৭৮৯';
    let out = '';
    for (let i = 0; i < cleaned.length; i++) {
      const ch = cleaned[i];
      const idx = bnDigits.indexOf(ch);
      out += idx >= 0 ? String(idx) : ch;
    }
    return out;
  };

  const findProductByCode = (raw: string): Product | undefined => {
    const code = normalizeScanCode(raw).toLowerCase();
    if (!code) return undefined;
    return products.find((p) => {
      const candidates = [p.barcode, p.sku, p.imeiOrSerial, p.id]
        .filter(Boolean)
        .map((v) => normalizeScanCode(String(v)).toLowerCase());
      return candidates.includes(code);
    });
  };

  const handleScanCodeSubmit = (rawValue: string) => {
    const trimmed = normalizeScanCode(rawValue);
    if (!trimmed) return;

    const match = findProductByCode(trimmed);
    if (!match) {
      setScanFeedback({
        type: 'error',
        message:
          lang === 'bn'
            ? `"${trimmed}" কোডের কোনো পণ্য স্টকে পাওয়া যায়নি`
            : `No product matched code "${trimmed}"`,
      });
      return;
    }

    const totalBefore = getProductCartQtyTotal(match.id);
    const chosenColor = getSelectedColorForProduct(match);
    // Automatically add to bill AND close popup + camera immediately
    const ok = addToCart(match, Math.min(1, match.stockQty), chosenColor, true);
    if (ok) {
      const colorTag = chosenColor ? ` [${chosenColor}]` : '';
      setScanFeedback({
        type: 'success',
        message:
          lang === 'bn'
            ? `${totalBefore > 0 ? 'পরিমাণ আপডেট হয়েছে' : 'বিলে যোগ হয়েছে'}: ${match.name}${colorTag} · ${formatMoney(match.sellingPrice, lang)}`
            : `${totalBefore > 0 ? 'Qty updated' : 'Added'}: ${match.name}${colorTag} · ${formatMoney(match.sellingPrice, lang)}`,
      });
    }
  };

  handleScanCodeSubmitRef.current = handleScanCodeSubmit;

  useEffect(() => {
    if (!scanFeedback) return;
    const timer = setTimeout(() => setScanFeedback(null), 3200);
    return () => clearTimeout(timer);
  }, [scanFeedback]);

  // Global USB HID keyboard-wedge barcode scanner listener (works silently without giant input box)
  useEffect(() => {
    let buffer = '';
    let lastKeyTs = 0;
    let fastStreak = 0;
    let idleTimer: number | null = null;

    const resetBuffer = () => {
      buffer = '';
      fastStreak = 0;
      if (idleTimer !== null) {
        window.clearTimeout(idleTimer);
        idleTimer = null;
      }
    };

    const isEditableTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target.isContentEditable
      );
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (isEditableTarget(e.target)) return;

      const now = Date.now();
      const gap = lastKeyTs ? now - lastKeyTs : Infinity;

      if (e.key === 'Enter' || e.key === 'Tab') {
        if (buffer.length >= 3 && gap <= 150) {
          e.preventDefault();
          const code = buffer;
          resetBuffer();
          handleScanCodeSubmitRef.current(code);
        } else {
          resetBuffer();
        }
        return;
      }

      if (e.key.length !== 1) return;

      if (gap > 120) {
        buffer = e.key;
        fastStreak = 1;
      } else {
        buffer += e.key;
        if (gap <= 80) {
          fastStreak += 1;
        }
      }
      lastKeyTs = now;

      if (idleTimer !== null) {
        window.clearTimeout(idleTimer);
        idleTimer = null;
      }

      if (fastStreak >= 4 && buffer.length >= 4) {
        idleTimer = window.setTimeout(() => {
          const code = buffer;
          resetBuffer();
          handleScanCodeSubmitRef.current(code);
        }, 200);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      resetBuffer();
    };
  }, []);

  // Camera barcode scanner (works inline on POS page OR inside the full-height popup)
  useEffect(() => {
    if (!cameraOpen) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    let rafId = 0;

    const getActiveVideo = () => (pickerOpen ? popupVideoRef.current : inlineVideoRef.current);

    const startCamera = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraError(
            lang === 'bn'
              ? 'ক্যামেরা সাপোর্ট পাওয়া যায়নি। USB/Bluetooth স্ক্যানার ব্যবহার করুন।'
              : 'Camera unavailable. Use a USB/Bluetooth scanner.'
          );
          return;
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        if (cancelled) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        const videoEl = getActiveVideo();
        if (videoEl) {
          videoEl.srcObject = stream;
          await videoEl.play().catch(() => undefined);
        }

        const DetectorCtor = (window as any).BarcodeDetector;
        if (!DetectorCtor) {
          setCameraError(
            lang === 'bn'
              ? 'এই ব্রাউজারে অটো ক্যামেরা স্ক্যানার নেই। USB বারকোড স্ক্যানার ব্যবহার করুন।'
              : 'Browser lacks BarcodeDetector API. Use a USB Barcode scanner.'
          );
          return;
        }

        const detector = new DetectorCtor({
          formats: ['code_128', 'code_39', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'qr_code'],
        });

        const loop = async () => {
          if (cancelled) return;
          try {
            const target = getActiveVideo();
            if (target && target.readyState >= 2) {
              const found = await detector.detect(target);
              if (found && found.length > 0 && found[0].rawValue) {
                const rawVal = String(found[0].rawValue).trim();
                const now = Date.now();
                if (
                  lastScannedAtRef.current.code !== rawVal ||
                  now - lastScannedAtRef.current.ts > 1200
                ) {
                  lastScannedAtRef.current = { code: rawVal, ts: now };
                  handleScanCodeSubmitRef.current(rawVal);
                }
              }
            }
          } catch {
            // ignore detection error
          }
          rafId = requestAnimationFrame(loop);
        };
        rafId = requestAnimationFrame(loop);
      } catch {
        setCameraError(
          lang === 'bn'
            ? 'ক্যামেরার অনুমতি মেলেনি। ব্রাউজার পারমিশন দিন অথবা USB স্ক্যানার ব্যবহার করুন।'
            : 'Camera permission denied. Allow camera or use USB scanner.'
        );
      }
    };

    startCamera();

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (stream) stream.getTracks().forEach((tr) => tr.stop());
    };
  }, [cameraOpen, pickerOpen, lang]);

  const updateCartQty = (id: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.id !== id) return item;
          const prod = item.productId ? productById.get(item.productId) : null;
          const otherQty = item.productId
            ? roundStockQty(
                prev
                  .filter((x) => x.id !== id && x.productId === item.productId)
                  .reduce((s, x) => s + x.qty, 0)
              )
            : 0;
          const maxQty = prod ? Math.max(0, roundStockQty(prod.stockQty - otherQty)) : 99999;
          const nextQty = roundStockQty(Math.min(maxQty, item.qty + delta));
          if (nextQty <= 0) return null;
          return {
            ...item,
            qty: nextQty,
            totalPrice: roundMoney(nextQty * item.unitPrice),
          };
        })
        .filter(Boolean) as SaleItem[]
    );
  };

  const setCartQtyExact = (id: string, rawVal: string) => {
    const parsed = Number(rawVal);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    setCart((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const prod = item.productId ? productById.get(item.productId) : null;
        const otherQty = item.productId
          ? roundStockQty(
              prev
                .filter((x) => x.id !== id && x.productId === item.productId)
                .reduce((s, x) => s + x.qty, 0)
            )
          : 0;
        const maxQty = prod ? Math.max(0, roundStockQty(prod.stockQty - otherQty)) : 99999;
        const clamped = roundStockQty(Math.min(maxQty, Math.max(0.001, parsed)));
        if (prod && parsed > maxQty) {
          setScanFeedback({
            type: 'error',
            message:
              lang === 'bn'
                ? `"${prod.name}" এর সর্বোচ্চ বাকি স্টক ${formatQtyWithUnit(
                    maxQty,
                    prod.unit,
                    lang
                  )}!`
                : `Maximum remaining stock for "${prod.name}" is ${formatQtyWithUnit(
                    maxQty,
                    prod.unit,
                    lang
                  )}.`,
          });
        }
        return {
          ...item,
          qty: clamped,
          totalPrice: roundMoney(clamped * item.unitPrice),
        };
      })
    );
  };

  const updateCartPrice = (id: string, price: number) => {
    const clean = Math.max(0, Number.isFinite(price) ? price : 0);
    setCart((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, unitPrice: clean, totalPrice: roundMoney(clean * item.qty) }
          : item
      )
    );
  };

  const updateCartCost = (id: string, cost: number) => {
    const clean = Math.max(0, Number.isFinite(cost) ? cost : 0);
    setCart((prev) =>
      prev.map((item) => (item.id === id ? { ...item, purchasePrice: clean } : item))
    );
  };

  const removeFromCart = (id: string) => {
    setCart((prev) => prev.filter((item) => item.id !== id));
  };

  const totalCartQty = useMemo(
    () => roundStockQty(cart.reduce((s, item) => s + item.qty, 0)),
    [cart]
  );
  const subtotal = useMemo(
    () => roundMoney(cart.reduce((s, item) => s + item.totalPrice, 0)),
    [cart]
  );
  const totalCartCost = useMemo(
    () => roundMoney(cart.reduce((s, item) => s + item.purchasePrice * item.qty, 0)),
    [cart]
  );
  const discountVal = Math.max(0, roundMoney(Number(discount) || 0));
  const grandTotal = Math.max(0, roundMoney(subtotal - discountVal));
  const estimatedProfit = roundMoney(grandTotal - totalCartCost);
  const paidVal =
    paidAmount === '' ? grandTotal : Math.max(0, roundMoney(Number(paidAmount) || 0));
  const dueVal = Math.max(0, roundMoney(grandTotal - paidVal));

  const handleCompleteSale = async () => {
    if (cart.length === 0 || isSubmitting) return;

    // Mandatory color check: if a product has color variants, user must pick a color before invoicing
    const missingColorItems = cart.filter((item) => {
      const prod = item.productId ? productById.get(item.productId) : undefined;
      const prodColors = getProductColors(prod);
      if (prodColors.length === 0) return false;
      return !extractSelectedColor(item.variant, prodColors);
    });
    if (missingColorItems.length > 0) {
      setColorErrorItemIds(missingColorItems.map((it) => it.id));
      const names = Array.from(new Set(missingColorItems.map((it) => it.name))).join(', ');
      setScanFeedback({
        type: 'error',
        message:
          lang === 'bn'
            ? `ইনভয়েস করার আগে "${names}" এর কালারটি সিলেক্ট করুন!`
            : `Please select a color for "${names}" before creating the invoice!`,
      });
      cartPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    const qtyByProd = new Map<string, number>();
    for (const item of cart) {
      if (!item.productId) continue;
      qtyByProd.set(
        item.productId,
        roundStockQty((qtyByProd.get(item.productId) || 0) + item.qty)
      );
    }
    for (const [pid, reqQty] of qtyByProd.entries()) {
      const prod = productById.get(pid);
      if (!prod) continue;
      if (reqQty > prod.stockQty + 0.0001) {
        setScanFeedback({
          type: 'error',
          message:
            lang === 'bn'
              ? `"${prod.name}" এর পর্যাপ্ত স্টক নেই (মজুদ: ${formatQtyWithUnit(
                  prod.stockQty,
                  prod.unit,
                  lang
                )})।`
              : `Insufficient stock for "${prod.name}" (available: ${formatQtyWithUnit(
                  prod.stockQty,
                  prod.unit,
                  lang
                )}).`,
        });
        return;
      }
    }

    setColorErrorItemIds([]);
    setIsSubmitting(true);
    try {
      const totalCost = roundMoney(cart.reduce((s, item) => s + item.purchasePrice * item.qty, 0));
      const profit = roundMoney(grandTotal - totalCost);
      const dateStamp = selectedDate.replace(/-/g, '').slice(2);
      const randCode = Math.random().toString(16).slice(2, 7).toUpperCase();
      const invoiceNo = `HN-${dateStamp}-${randCode}`;

      const matchedCust = customers.find(
        (c) => customerPhone.trim() && c.phone === customerPhone.trim()
      );

      const newInvoice: SaleInvoice = {
        id: generateUuid(),
        invoiceNo,
        saleDate: selectedDate,
        createdAt: new Date().toISOString(),
        customerId: matchedCust?.id || null,
        customerName:
          customerName.trim() || (lang === 'bn' ? 'নগদ কাস্টমার' : 'Walk-in Customer'),
        customerPhone: customerPhone.trim(),
        customerAddress: customerAddress.trim(),
        items: cart,
        subtotal,
        discount: discountVal,
        grandTotal,
        paidAmount: paidVal,
        dueAmount: dueVal,
        paymentMethod: dueVal > 0 && paidVal === 0 ? 'DUE' : paymentMethod,
        totalCost,
        profit,
        notes: notes.trim() || undefined,
        salesmanId: session.salesmanId || null,
        salesmanName: session.displayName,
      };

      await onCreateSale(newInvoice);
      setCart([]);
      setCustomerName('');
      setCustomerPhone('');
      setCustomerAddress('');
      setDiscount('0');
      setPaidAmount('');
      setNotes('');
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderCameraPreview = (refObj: React.RefObject<HTMLVideoElement | null>) =>
    cameraOpen ? (
      <div className="rounded-xl border border-[#EFE3E4] bg-black/95 p-3 space-y-2 text-white">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold">
            {lang === 'bn'
              ? 'বারকোড ক্যামেরার সামনে ধরুন — স্ক্যান হলেই অটো বিলে যোগ হয়ে যাবে'
              : 'Hold barcode in front of camera — auto-adds to bill & closes'}
          </span>
          <button
            type="button"
            onClick={() => setCameraOpen(false)}
            className="px-2.5 py-1 rounded bg-white/15 hover:bg-white/25 cursor-pointer font-bold"
          >
            {lang === 'bn' ? 'বন্ধ' : 'Close'}
          </button>
        </div>
        <video
          ref={refObj}
          muted
          playsInline
          className="w-full max-h-56 rounded-lg object-cover bg-black"
        />
        {cameraError && <div className="text-xs text-amber-300">{cameraError}</div>}
      </div>
    ) : null;

  const renderFeedbackBanner = () =>
    scanFeedback ? (
      <div
        className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 ${
          scanFeedback.type === 'success'
            ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
            : 'bg-red-50 border border-red-200 text-red-700'
        }`}
      >
        {scanFeedback.type === 'success' ? (
          <CheckCircle2 className="w-4 h-4 shrink-0" />
        ) : (
          <AlertCircle className="w-4 h-4 shrink-0" />
        )}
        <span>{scanFeedback.message}</span>
      </div>
    ) : null;

  const renderEyeToggleButton = (compact = false) =>
    canSeeCost || canSeeProfit ? (
      <button
        type="button"
        onClick={() => setShowCostProfit((v) => !v)}
        className={`inline-flex items-center gap-1 rounded-lg border text-xs font-bold cursor-pointer transition-colors ${
          compact ? 'px-2 py-1' : 'px-2.5 py-1.5'
        } ${
          showCostProfit
            ? 'bg-[#8C0D18] text-white border-[#8C0D18]'
            : 'bg-white text-[#5E4B4D] border-[#E5D6D7] hover:bg-[#FDF0F1]'
        }`}
        title={
          showCostProfit
            ? lang === 'bn'
              ? 'ক্রয়মূল্য ও লাভ লুকান'
              : 'Hide Cost & Profit'
            : lang === 'bn'
            ? 'ক্রয়মূল্য ও লাভ দেখুন'
            : 'Show Cost & Profit'
        }
        aria-label={showCostProfit ? 'Hide cost and profit' : 'Show cost and profit'}
      >
        {showCostProfit ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
        {!compact && (
          <span className="hidden sm:inline">
            {showCostProfit
              ? lang === 'bn'
                ? 'লুকান'
                : 'Hide'
              : lang === 'bn'
              ? 'ক্রয়/লাভ'
              : 'Cost/Profit'}
          </span>
        )}
      </button>
    ) : null;

  return (
    <div className="max-w-7xl mx-auto space-y-4 pb-24 lg:pb-8">
      {/* Top POS Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl sm:text-2xl font-bold text-[#1F1214]">{t.sellProduct}</h2>
        <CalendarDatePicker
          lang={lang}
          value={selectedDate}
          label={formatShortDateTag(selectedDate, lang)}
          onChange={onChangeDate}
          buttonClassName="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white border border-[#EFE3E4] text-sm font-bold text-[#1F1214] cursor-pointer hover:bg-[#FAF0F1]"
          align="right"
        />
      </div>

      {/* Daily Summary Banner (Compact) */}
      <div className="rounded-xl bg-[#FDECEC] border border-[#F6D3D5] px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div
          onClick={() => canSeeReports && onOpenReports()}
          className={`${canSeeReports ? 'cursor-pointer' : ''} space-y-0.5`}
        >
          <div className="text-xs sm:text-sm font-bold text-[#8C0D18] tabular-nums flex flex-wrap items-center gap-x-1.5">
            <span>
              {formatShortDateTag(selectedDate, lang)}{' '}
              {lang === 'bn' ? 'এর বিক্রি:' : 'Sales:'} {formatMoney(dailySummary.total, lang)}
            </span>
            {canSeeProfit && (
              <span className="text-[11px] font-semibold text-emerald-700 inline-flex items-center gap-1">
                ({lang === 'bn' ? 'লাভ:' : 'Profit:'}{' '}
                {showCostProfit ? formatMoney(dailySummary.profit, lang) : '••••••'})
              </span>
            )}
          </div>
          <div className="text-[11px] font-medium text-[#8C0D18]/80">
            {formatCount(dailySummary.count, lang)}
            {lang === 'bn'
              ? `টি ইনভয়েস (${formatCount(dailySummary.pcs, lang)} পরিমাণ)${canSeeReports ? ' · রিপোর্ট দেখতে ট্যাপ করুন' : ''}`
              : ` invoices (${formatCount(dailySummary.pcs, lang)} total qty)${canSeeReports ? ' — click for full report' : ''}`}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {renderEyeToggleButton(true)}
          {canSeeReports && (
            <button
              type="button"
              onClick={onOpenReports}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#8C0D18] hover:bg-[#700912] text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
            >
              <ReceiptText className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'রিপোর্ট' : 'Report'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Manual Sale Option Only (search & barcode bar removed as requested) */}
      {(canManualSale && onOpenManualSale) || (!pickerOpen && scanFeedback) ? (
        <div className="space-y-2">
          {canManualSale && onOpenManualSale && (
            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={() => onOpenManualSale()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FDF0F1] border border-[#EED3D5] text-[#8C0D18] hover:bg-[#FBE4E6] text-xs sm:text-sm font-bold cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>{lang === 'bn' ? 'ম্যানুয়াল বিক্রি' : 'Manual Sale'}</span>
              </button>
            </div>
          )}
          {!pickerOpen && renderFeedbackBanner()}
        </div>
      ) : null}

      {/* CLEAN FULL-WIDTH SALES BILL / CASH MEMO (No huge empty box!) */}
      <section
        ref={cartPanelRef}
        className="w-full bg-white border border-[#E8D6D8] rounded-3xl shadow-xs overflow-hidden"
      >
        {/* Bill Header */}
        <div className="px-5 py-3.5 bg-[#FCF8F8] border-b border-[#EFE3E4] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#8C0D18] text-white flex items-center justify-center shrink-0">
              <ShoppingCart className="w-4.5 h-4.5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-[#1F1214]">
                {lang === 'bn' ? 'বিক্রয় বিল (ক্যাশ মেমো)' : 'Sales Bill (Cash Memo)'}
              </h3>
              <div className="text-xs font-semibold text-[#6B5B5D] tabular-nums">
                {formatCount(cart.length, lang)} {lang === 'bn' ? 'টি পণ্য' : 'items'} ·{' '}
                {formatCount(totalCartQty, lang)} {lang === 'bn' ? 'পরিমাণ' : 'qty'} ·{' '}
                {formatShortDateTag(selectedDate, lang)}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {renderEyeToggleButton(true)}
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#8C0D18] hover:bg-[#700912] text-white text-xs sm:text-sm font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{lang === 'bn' ? 'পণ্য যোগ করুন' : 'Add Items'}</span>
            </button>

            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => setCart([])}
                className="px-3 py-2 rounded-xl border border-[#E5D4D6] bg-white hover:bg-red-50 hover:text-red-700 hover:border-red-200 text-xs font-bold text-[#6B5B5D] cursor-pointer"
              >
                {lang === 'bn' ? 'খালি করুন' : 'Clear'}
              </button>
            )}
          </div>
        </div>

        {/* Bill Rows Area — Stays Clean & Empty When No Items Are Added */}
        {cart.length > 0 && (
          <div className="p-4 sm:p-5">
            {/* Desktop / Tablet Full-Width Table */}
            <div className="hidden md:block border border-[#EFE3E4] rounded-2xl overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#FDF4F5] text-[#8C0D18] text-xs font-extrabold border-b border-[#EFE3E4]">
                    <th className="py-2.5 px-3.5 w-10">#</th>
                    <th className="py-2.5 px-3.5">
                      {lang === 'bn' ? 'পণ্য ও কালার / ভেরিয়েন্ট' : 'Product & Variant'}
                    </th>
                    <th className="py-2.5 px-3 text-center w-36">
                      {lang === 'bn' ? 'পরিমাণ' : 'Qty'}
                    </th>
                    <th className="py-2.5 px-3 text-right w-28">
                      {lang === 'bn' ? 'বিক্রয় দর' : 'Sell Rate'}
                    </th>
                    {canSeeCost && (
                      <th className="py-2.5 px-3 text-right w-28">
                        {lang === 'bn' ? 'ক্রয় দর' : 'Buy Cost'}
                      </th>
                    )}
                    {canSeeProfit && (
                      <th className="py-2.5 px-3 text-right w-24">
                        {lang === 'bn' ? 'লাভ' : 'Profit'}
                      </th>
                    )}
                    <th className="py-2.5 px-3.5 text-right w-28">
                      {lang === 'bn' ? 'মোট (৳)' : 'Total'}
                    </th>
                    <th className="py-2.5 px-2 w-10 text-center"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3E9EA] text-sm">
                  {cart.map((item, idx) => {
                    const prod = item.productId ? productById.get(item.productId) : undefined;
                    const prodColors = getProductColors(prod);
                    const lineProfit = roundMoney(
                      (item.unitPrice - item.purchasePrice) * item.qty
                    );
                    const unitShort = formatUnitLabel(item.unit, lang);
                    const totalForProd = item.productId
                      ? getProductCartQtyTotal(item.productId)
                      : item.qty;
                    const remainingTotal = prod
                      ? Math.max(0, roundStockQty(prod.stockQty - totalForProd))
                      : null;
                    const currentColor = extractSelectedColor(item.variant, prodColors);
                    const missingColor = prodColors.length > 0 && !currentColor;
                    const isColorErr = colorErrorItemIds.includes(item.id);

                    return (
                      <tr
                        key={item.id}
                        className={`transition-colors ${
                          isColorErr ? 'bg-red-50/70' : 'hover:bg-[#FCF9F9]'
                        }`}
                      >
                        <td className="py-3 px-3.5 font-bold text-[#8C0D18] tabular-nums">
                          {formatCount(idx + 1, lang)}
                        </td>
                        <td className="py-3 px-3.5">
                          <div className="flex items-start gap-2.5">
                            {prod && (
                              <ProductDeviceAvatar
                                product={prod}
                                sizeClass="w-9 h-9"
                                iconClass="w-4.5 h-4.5"
                                roundedClass="rounded-lg"
                              />
                            )}
                            <div className="min-w-0 space-y-1">
                              {(() => {
                                const parsedCart = parseProductDisplay({
                                  name: item.name,
                                  ram: prod?.ram || '',
                                  rom: prod?.rom || '',
                                  colors: prod?.colors || [],
                                });
                                return (
                                  <>
                                    <div className="font-extrabold text-[#1F1214] text-sm leading-snug">
                                      {parsedCart.displayName}{' '}
                                      <span className="text-xs font-normal text-[#7D6669]">
                                        ({unitShort})
                                      </span>
                                    </div>
                                    {parsedCart.hasRamRom && (
                                      <div className="text-[11px] text-[#5E4B4D] flex flex-wrap items-center gap-x-2">
                                        {parsedCart.ramLabel && (
                                          <span className="font-bold text-[#1F1214] tabular-nums">
                                            {lang === 'bn' ? 'র‍্যাম:' : 'RAM:'} {parsedCart.ramLabel}
                                          </span>
                                        )}
                                        {parsedCart.romLabel && (
                                          <span className="font-bold text-[#1F1214] tabular-nums">
                                            {lang === 'bn' ? 'রোম:' : 'ROM:'} {parsedCart.romLabel}
                                          </span>
                                        )}
                                      </div>
                                    )}
                                  </>
                                );
                              })()}
                              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                {remainingTotal !== null && (
                                  <span
                                    className={`font-semibold tabular-nums ${
                                      remainingTotal <= 0 ? 'text-red-600' : 'text-[#6B5B5D]'
                                    }`}
                                  >
                                    {lang === 'bn' ? 'বাকি:' : 'Left:'}{' '}
                                    {formatQtyWithUnit(remainingTotal, item.unit, lang)}
                                  </span>
                                )}
                                {prodColors.length > 0 ? (
                                  <span className="inline-flex flex-wrap items-center gap-1.5">
                                    <label
                                      className={`inline-flex items-center gap-1 font-bold ${
                                        missingColor ? 'text-red-700' : 'text-[#8C0D18]'
                                      }`}
                                    >
                                      <Palette className="w-3 h-3 shrink-0" />
                                      <select
                                        value={currentColor}
                                        onChange={(e) =>
                                          updateCartVariant(item.id, e.target.value)
                                        }
                                        className={`px-1.5 py-0.5 rounded border text-[11px] font-bold focus:outline-none cursor-pointer ${
                                          missingColor
                                            ? 'bg-red-50 border-red-400 text-red-700 ring-1 ring-red-300'
                                            : 'bg-[#FDF0F1] border-[#EED3D5] text-[#8C0D18]'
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
                                  </span>
                                ) : item.variant ? (
                                  <span className="font-semibold text-[#6B5B5D]">
                                    {item.variant}
                                  </span>
                                ) : null}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => updateCartQty(item.id, item.qty > 1 ? -1 : -0.5)}
                              className="w-7 h-7 rounded-lg bg-[#FDF0F1] hover:bg-[#F9DDE0] border border-[#EED3D5] text-[#8C0D18] flex items-center justify-center cursor-pointer"
                              aria-label="Decrease quantity"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <input
                              type="number"
                              step="any"
                              min="0.001"
                              value={item.qty}
                              onChange={(e) => setCartQtyExact(item.id, e.target.value)}
                              className="w-14 h-7 px-1 text-center text-xs font-extrabold tabular-nums bg-white border border-[#E3CFD1] rounded-lg"
                            />
                            <button
                              type="button"
                              onClick={() => updateCartQty(item.id, 1)}
                              className="w-7 h-7 rounded-lg bg-[#8C0D18] hover:bg-[#700912] text-white flex items-center justify-center cursor-pointer"
                              aria-label="Increase quantity"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right">
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={item.unitPrice}
                            onChange={(e) => updateCartPrice(item.id, Number(e.target.value))}
                            className="w-24 px-2 py-1 rounded-lg bg-white border border-[#E3CFD1] text-xs font-extrabold text-[#1F1214] text-right tabular-nums"
                          />
                        </td>
                        {canSeeCost && (
                          <td className="py-3 px-3 text-right">
                            {showCostProfit ? (
                              <input
                                type="number"
                                step="any"
                                min="0"
                                value={item.purchasePrice}
                                onChange={(e) => updateCartCost(item.id, Number(e.target.value))}
                                className="w-22 px-2 py-1 rounded-lg bg-[#FCF9F9] border border-[#E3CFD1] text-xs font-bold text-[#5E4B4D] text-right tabular-nums"
                              />
                            ) : (
                              <span className="text-xs font-bold text-[#9B8587] tracking-widest select-none">
                                ••••••
                              </span>
                            )}
                          </td>
                        )}
                        {canSeeProfit && (
                          <td
                            className={`py-3 px-3 text-right text-xs font-bold tabular-nums ${
                              !showCostProfit
                                ? 'text-[#9B8587] tracking-widest select-none'
                                : lineProfit >= 0
                                ? 'text-emerald-700'
                                : 'text-red-600'
                            }`}
                          >
                            {showCostProfit ? formatMoney(lineProfit, lang) : '••••••'}
                          </td>
                        )}
                        <td className="py-3 px-3.5 text-right font-extrabold text-[#8C0D18] text-sm tabular-nums">
                          {formatMoney(item.totalPrice, lang)}
                        </td>
                        <td className="py-3 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => removeFromCart(item.id)}
                            className="p-1.5 rounded-lg text-[#9B8587] hover:text-red-600 hover:bg-red-50 cursor-pointer"
                            aria-label="Remove item"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Bill Cards */}
            <div className="md:hidden space-y-2.5">
              {cart.map((item) => {
                const prod = item.productId ? productById.get(item.productId) : undefined;
                const prodColors = getProductColors(prod);
                const lineProfit = roundMoney(
                  (item.unitPrice - item.purchasePrice) * item.qty
                );
                const unitShort = formatUnitLabel(item.unit, lang);
                const currentColor = extractSelectedColor(item.variant, prodColors);
                const missingColor = prodColors.length > 0 && !currentColor;
                const isColorErr = colorErrorItemIds.includes(item.id);
                return (
                  <div
                    key={item.id}
                    className={`p-3 rounded-2xl border space-y-2 ${
                      isColorErr
                        ? 'bg-red-50/70 border-red-400'
                        : 'bg-[#FCF8F8] border-[#EFE3E4]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        {(() => {
                          const parsedMobile = parseProductDisplay({
                            name: item.name,
                            ram: prod?.ram || '',
                            rom: prod?.rom || '',
                            colors: prod?.colors || [],
                          });
                          return (
                            <>
                              <div className="text-sm font-extrabold text-[#1F1214] leading-snug">
                                {parsedMobile.displayName}{' '}
                                <span className="text-xs font-normal text-[#7D6669]">({unitShort})</span>
                              </div>
                              {parsedMobile.hasRamRom && (
                                <div className="text-[11px] text-[#5E4B4D] flex flex-wrap items-center gap-x-2">
                                  {parsedMobile.ramLabel && (
                                    <span className="font-bold text-[#1F1214] tabular-nums">
                                      {lang === 'bn' ? 'র‍্যাম:' : 'RAM:'} {parsedMobile.ramLabel}
                                    </span>
                                  )}
                                  {parsedMobile.romLabel && (
                                    <span className="font-bold text-[#1F1214] tabular-nums">
                                      {lang === 'bn' ? 'রোম:' : 'ROM:'} {parsedMobile.romLabel}
                                    </span>
                                  )}
                                </div>
                              )}
                            </>
                          );
                        })()}
                        {prodColors.length > 0 ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <label
                              className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                                missingColor ? 'text-red-700' : 'text-[#8C0D18]'
                              }`}
                            >
                              <Palette className="w-3 h-3" />
                              <select
                                value={currentColor}
                                onChange={(e) => updateCartVariant(item.id, e.target.value)}
                                className={`px-2 py-0.5 rounded border text-[11px] font-bold ${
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
                        ) : item.variant ? (
                          <div className="text-[11px] font-semibold text-[#6B5B5D]">
                            {item.variant}
                          </div>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        onClick={() => removeFromCart(item.id)}
                        className="text-[#9B8587] hover:text-red-600 p-1 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => updateCartQty(item.id, item.qty > 1 ? -1 : -0.5)}
                          className="w-7 h-7 rounded-lg bg-white border border-[#E7D7D8] flex items-center justify-center cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <input
                          type="number"
                          step="any"
                          min="0.001"
                          value={item.qty}
                          onChange={(e) => setCartQtyExact(item.id, e.target.value)}
                          className="w-14 h-7 px-1 text-center text-xs font-extrabold tabular-nums bg-white border border-[#E7D7D8] rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => updateCartQty(item.id, 1)}
                          className="w-7 h-7 rounded-lg bg-[#8C0D18] text-white flex items-center justify-center cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <span className="text-sm font-extrabold text-[#8C0D18] tabular-nums">
                        {formatMoney(item.totalPrice, lang)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#EFE3E4]/80 text-xs">
                      <label className="flex items-center gap-1">
                        <span className="text-[#7D6669] font-semibold">
                          {lang === 'bn' ? 'বিক্রয়:' : 'Sell:'}
                        </span>
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={item.unitPrice}
                          onChange={(e) => updateCartPrice(item.id, Number(e.target.value))}
                          className="w-20 px-2 py-0.5 rounded bg-white border border-[#E7D7D8] text-xs font-bold text-right tabular-nums"
                        />
                      </label>

                      {canSeeCost && (
                        <div className="flex items-center gap-1">
                          <span className="text-[#7D6669] font-semibold">
                            {lang === 'bn' ? 'ক্রয়:' : 'Buy:'}
                          </span>
                          {showCostProfit ? (
                            <input
                              type="number"
                              step="any"
                              min="0"
                              value={item.purchasePrice}
                              onChange={(e) => updateCartCost(item.id, Number(e.target.value))}
                              className="w-18 px-1.5 py-0.5 rounded bg-white border border-[#E7D7D8] text-xs font-bold text-right tabular-nums"
                            />
                          ) : (
                            <span className="text-[#9B8587] font-bold tracking-widest select-none">
                              ••••••
                            </span>
                          )}
                        </div>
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
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Full-Width Customer + Payment + Checkout Summary Grid */}
        <div className="px-4 sm:px-5 pb-5 pt-4 bg-[#FCF9F9] border-t border-[#EFE3E4] grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Customer Info, Notes & Payment Method */}
          <div className="lg:col-span-7 space-y-3.5">
            <div className="space-y-2.5">
              <div className="text-sm font-extrabold text-[#1F1214]">
                {lang === 'bn' ? 'কাস্টমারের তথ্য' : 'Customer Info'}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-[#6B5B5D] mb-1">
                    {lang === 'bn' ? 'কাস্টমারের নাম' : 'Customer Name'}
                  </label>
                  <input
                    type="text"
                    list="hn-pos-customers-list"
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
                    placeholder={lang === 'bn' ? 'নগদ কাস্টমার' : 'Walk-in Customer'}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E5D6D7] text-sm focus:outline-none focus:border-[#8C0D18]"
                  />
                  <datalist id="hn-pos-customers-list">
                    {customers.map((c) => (
                      <option key={c.id} value={c.name} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#6B5B5D] mb-1">
                    {lang === 'bn' ? 'মোবাইল নম্বর' : 'Phone Number'}
                  </label>
                  <input
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustomerPhone(val);
                      const found = customers.find((c) => c.phone === val.trim());
                      if (found && !customerName) setCustomerName(found.name);
                      if (found && found.address && !customerAddress) setCustomerAddress(found.address);
                    }}
                    placeholder="01XXXXXXXXX"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E5D6D7] text-sm font-mono-num focus:outline-none focus:border-[#8C0D18]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-[#6B5B5D] mb-1">
                    {lang === 'bn' ? 'ঠিকানা (ঐচ্ছিক)' : 'Address (Optional)'}
                  </label>
                  <input
                    type="text"
                    value={customerAddress}
                    onChange={(e) => setCustomerAddress(e.target.value)}
                    placeholder={lang === 'bn' ? 'ঠিকানা লিখুন' : 'Customer address'}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E5D6D7] text-sm focus:outline-none focus:border-[#8C0D18]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#6B5B5D] mb-1">
                    {lang === 'bn' ? 'নোট (ঐচ্ছিক)' : 'Note (Optional)'}
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={lang === 'bn' ? 'ওয়ারেন্টি বা বাড়তি তথ্য' : 'Warranty or note...'}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#E5D6D7] text-sm focus:outline-none focus:border-[#8C0D18]"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-sm font-extrabold text-[#1F1214]">
                {lang === 'bn' ? 'পেমেন্ট মাধ্যম' : 'Payment Method'}
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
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
                        setPaidAmount('0');
                      } else if (paidAmount === '0') {
                        setPaidAmount('');
                      }
                    }}
                    className={`py-2 px-3 rounded-xl text-xs font-bold cursor-pointer border transition-colors ${
                      paymentMethod === m.id
                        ? 'bg-[#8C0D18] text-white border-[#8C0D18]'
                        : 'bg-white text-[#4B393B] border-[#E5D6D7] hover:bg-[#FDF0F1]'
                    }`}
                  >
                    {lang === 'bn' ? m.bn : m.en}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Totals & Complete Sale */}
          <div className="lg:col-span-5 bg-white border border-[#E8D6D8] rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-[#5E4B4D] font-semibold">{t.subtotal}</span>
              <span className="font-extrabold tabular-nums text-[#1F1214]">
                {formatMoney(subtotal, lang)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="text-[#5E4B4D] font-semibold">
                {lang === 'bn' ? 'ডিসকাউন্ট (৳)' : 'Discount (৳)'}
              </span>
              <input
                type="number"
                min="0"
                step="any"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                className="w-28 px-3 py-1.5 rounded-lg border border-[#E5D6D7] text-right font-bold tabular-nums text-sm focus:outline-none focus:border-[#8C0D18]"
              />
            </div>

            <div className="flex items-center justify-between text-lg font-extrabold text-[#8C0D18] pt-2 border-t border-[#EFE3E4]">
              <span>{t.totalBill}</span>
              <span className="tabular-nums text-2xl">{formatMoney(grandTotal, lang)}</span>
            </div>

            {/* Eye-protected Cost & Profit Row (NEVER added to printed Cash Memo) */}
            {(canSeeCost || canSeeProfit) && (
              <div className="rounded-xl bg-[#FCF8F8] border border-[#E8D6D8] px-3 py-2 flex items-center justify-between gap-2 text-xs font-bold">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
                  {canSeeCost && (
                    <span className="text-[#4B393B] inline-flex items-center gap-1 tabular-nums">
                      <TrendingUp className="w-3.5 h-3.5 text-[#8C0D18] shrink-0" />
                      {lang === 'bn' ? 'ক্রয়:' : 'Cost:'}{' '}
                      <span className={!showCostProfit ? 'tracking-widest text-[#8C7577]' : ''}>
                        {showCostProfit ? formatMoney(totalCartCost, lang) : '••••••'}
                      </span>
                    </span>
                  )}
                  {canSeeProfit && (
                    <span
                      className={`tabular-nums ${
                        !showCostProfit
                          ? 'text-[#8C7577]'
                          : estimatedProfit >= 0
                          ? 'text-emerald-700'
                          : 'text-red-600'
                      }`}
                    >
                      {lang === 'bn' ? 'লাভ:' : 'Profit:'}{' '}
                      <span className={!showCostProfit ? 'tracking-widest' : ''}>
                        {showCostProfit ? formatMoney(estimatedProfit, lang) : '••••••'}
                      </span>
                    </span>
                  )}
                </div>
                {renderEyeToggleButton(true)}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-bold text-[#4B393B]">{t.paid} (৳)</label>
                  {cart.length > 0 && paidAmount !== '' && (
                    <button
                      type="button"
                      onClick={() => setPaidAmount('')}
                      className="text-[10px] font-bold text-[#8C0D18] underline cursor-pointer"
                    >
                      {lang === 'bn' ? 'সম্পূর্ণ' : 'Full'}
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={paidAmount}
                  onChange={(e) => setPaidAmount(e.target.value)}
                  placeholder={String(grandTotal)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E5D6D7] font-extrabold tabular-nums text-sm text-emerald-700 focus:outline-none focus:border-[#8C0D18]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#4B393B] mb-1">
                  {t.due} (৳)
                </label>
                <div
                  className={`w-full px-3 py-2 rounded-xl border font-extrabold tabular-nums text-sm ${
                    dueVal > 0
                      ? 'bg-red-50 border-red-200 text-red-700'
                      : 'bg-[#FAF7F7] border-[#EFE3E4] text-[#4B393B]'
                  }`}
                >
                  {formatMoney(dueVal, lang)}
                </div>
              </div>
            </div>

            {scanFeedback && scanFeedback.type === 'error' && (
              <div className="px-3 py-2 rounded-xl bg-red-50 border border-red-300 text-red-700 text-xs font-extrabold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{scanFeedback.message}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleCompleteSale}
              disabled={cart.length === 0 || isSubmitting}
              className="w-full py-3.5 px-5 rounded-2xl bg-[#8C0D18] hover:bg-[#700912] disabled:bg-gray-300 disabled:cursor-not-allowed text-white font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-sm"
            >
              <FileText className="w-4 h-4" />
              <span>
                {isSubmitting
                  ? lang === 'bn'
                    ? 'সংরক্ষণ হচ্ছে...'
                    : 'Completing Sale...'
                  : lang === 'bn'
                  ? 'বিক্রি সম্পন্ন ও ক্যাশ মেমো তৈরি করুন'
                  : 'Complete Sale & Generate Invoice'}
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Today's Sales List */}
      <section className="bg-white border border-[#EFE3E4] rounded-3xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F3E9EA] pb-3">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-[#1F1214]">
              {lang === 'bn'
                ? `আজকের বিক্রির লিস্ট (${formatShortDateTag(selectedDate, lang)})`
                : `Sales List (${formatShortDateTag(selectedDate, lang)})`}
            </h3>
            <p className="text-xs text-[#7D6669] tabular-nums">
              {formatCount(dailySummary.count, lang)} {lang === 'bn' ? 'টি ইনভয়েস' : 'Invoices'} ·{' '}
              {formatCount(dailySummary.pcs, lang)} {lang === 'bn' ? 'পরিমাণ' : 'Qty'} · {t.sales}:{' '}
              <strong className="text-[#8C0D18]">{formatMoney(dailySummary.total, lang)}</strong> ·{' '}
              {t.paid}:{' '}
              <strong className="text-emerald-700">{formatMoney(dailySummary.cash, lang)}</strong> ·{' '}
              {t.due}:{' '}
              <strong className="text-red-600">{formatMoney(dailySummary.due, lang)}</strong>
              {canSeeProfit && (
                <>
                  {' '}
                  · {t.netProfit}:{' '}
                  <strong className={showCostProfit ? 'text-emerald-700' : 'text-[#8C7577]'}>
                    {showCostProfit ? formatMoney(dailySummary.profit, lang) : '••••••'}
                  </strong>
                </>
              )}
            </p>
          </div>

          {canSeeReports && (
            <button
              type="button"
              onClick={onOpenReports}
              className="px-3.5 py-1.5 rounded-full bg-[#FDF0F1] border border-[#EED3D5] text-[#8C0D18] text-xs font-bold hover:bg-[#FBE4E6] cursor-pointer"
            >
              {lang === 'bn' ? 'বিস্তারিত রিপোর্ট' : 'Full Report'}
            </button>
          )}
        </div>

        {dayInvoices.length === 0 ? (
          <div className="py-6 text-center text-sm text-[#7D6669]">
            {lang === 'bn'
              ? 'এই তারিখে এখনো কোনো বিক্রি হয়নি।'
              : 'No sales recorded for this date yet.'}
          </div>
        ) : (
          <div className="divide-y divide-[#F3E9EA]">
            {dayInvoices.map((inv) => (
              <div
                key={inv.id}
                onClick={() => onOpenInvoice(inv)}
                className="py-3 px-2 hover:bg-[#FCF8F8] rounded-xl flex flex-wrap items-center justify-between gap-3 cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#FDF0F1] text-[#8C0D18] flex items-center justify-center shrink-0">
                    <FileText className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#1F1214] font-mono-num">
                      {inv.invoiceNo}{' '}
                      <span className="font-sans font-semibold text-[#4B393B]">
                        · {inv.customerName}
                      </span>
                    </div>
                    <div className="text-xs text-[#7D6669] truncate">
                      {inv.items
                        .map((it) => {
                          const vTag = it.variant ? ` [${it.variant}]` : '';
                          return `${it.name}${vTag} (${formatQtyWithUnit(it.qty, it.unit, lang)})`;
                        })
                        .join(', ')}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right">
                    <div className="text-sm font-extrabold text-[#8C0D18] tabular-nums">
                      {formatMoney(inv.grandTotal, lang)}
                    </div>
                    <div className="text-[11px] font-semibold text-[#7D6669] tabular-nums">
                      {inv.paymentMethod}
                      {inv.dueAmount > 0
                        ? ` · ${t.due}: ${formatMoney(inv.dueAmount, lang)}`
                        : canSeeProfit
                        ? ` · ${lang === 'bn' ? 'লাভ:' : 'Profit:'} ${
                            showCostProfit ? formatMoney(inv.profit, lang) : '••••••'
                          }`
                        : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {onEditInvoice && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onEditInvoice(inv);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FDF0F1] hover:bg-[#F9DCE0] border border-[#EED3D5] text-[#8C0D18] text-xs font-bold cursor-pointer"
                        title={lang === 'bn' ? 'ইনভয়েস এডিট করুন' : 'Edit Invoice'}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>{lang === 'bn' ? 'এডিট' : 'Edit'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenInvoice(inv);
                      }}
                      className="p-2 rounded-lg bg-[#FAF5F5] hover:bg-[#FDF0F1] text-[#8C0D18] cursor-pointer"
                      title={lang === 'bn' ? 'মেমো দেখুন ও প্রিন্ট' : 'View & Print Memo'}
                    >
                      <Printer className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Sticky Mobile / Tablet Checkout Bar */}
      {cart.length > 0 && !pickerOpen && (
        <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#EFE3E4] px-4 py-3 shadow-lg flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold text-[#7D6669]">
              {formatCount(totalCartQty, lang)} {lang === 'bn' ? 'পরিমাণ' : 'Qty'}
            </div>
            <div className="text-lg font-extrabold text-[#8C0D18] tabular-nums">
              {formatMoney(grandTotal, lang)}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => cartPanelRef.current?.scrollIntoView({ behavior: 'smooth' })}
              className="px-3.5 py-2.5 rounded-full border border-[#E7D7D8] text-[#8C0D18] text-xs font-bold cursor-pointer"
            >
              {lang === 'bn' ? 'বিল দেখুন' : 'View Bill'}
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleCompleteSale}
              className="px-4 py-2.5 rounded-full bg-[#8C0D18] disabled:bg-gray-300 text-white text-xs font-bold cursor-pointer shadow-sm"
            >
              {isSubmitting
                ? lang === 'bn'
                  ? 'হচ্ছে...'
                  : 'Saving...'
                : lang === 'bn'
                ? 'বিক্রি সম্পন্ন'
                : 'Complete Sale'}
            </button>
          </div>
        </div>
      )}

      {/* FULL-HEIGHT COMPACT SCROLLABLE PRODUCT PICKER POPUP */}
      {pickerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-1 sm:p-2.5"
          onClick={closePickerAndCamera}
        >
          <div
            className="w-full max-w-4xl h-[96vh] max-h-[96vh] bg-white rounded-2xl sm:rounded-3xl border border-[#E8D6D8] shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Compact Sticky Header */}
            <div className="px-4 py-3 bg-[#8C0D18] text-white flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-extrabold truncate">
                  {lang === 'bn'
                    ? `পণ্য নির্বাচন করুন (${formatCount(filteredProducts.length, lang)})`
                    : `Select Product (${formatCount(filteredProducts.length, lang)})`}
                </h3>
              </div>
              <button
                type="button"
                onClick={closePickerAndCamera}
                className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer shrink-0"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Compact Sticky Search + Barcode Scanner Button + Categories */}
            <div className="p-2.5 sm:p-3 bg-[#FCF8F8] border-b border-[#EFE3E4] space-y-2 shrink-0">
              <div className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 text-[#8C0D18] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    ref={popupSearchInputRef}
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && searchInput.trim()) {
                        e.preventDefault();
                        const exact = findProductByCode(searchInput);
                        if (exact) {
                          handleScanCodeSubmit(searchInput);
                        } else if (filteredProducts.length === 1) {
                          const only = filteredProducts[0];
                          addToCart(
                            only,
                            Math.min(1, only.stockQty),
                            getSelectedColorForProduct(only),
                            true
                          );
                        }
                      }
                    }}
                    placeholder={
                      lang === 'bn'
                        ? 'নাম, মডেল, RAM/ROM, কালার বা কোড লিখুন...'
                        : 'Search name, model, RAM/ROM, color...'
                    }
                    className="w-full pl-9 pr-8 py-2 rounded-xl bg-white border border-[#E3CFD1] text-xs sm:text-sm font-semibold focus:outline-none focus:border-[#8C0D18]"
                  />
                  {searchInput && (
                    <button
                      type="button"
                      onClick={() => setSearchInput('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8C7577] hover:text-[#8C0D18] cursor-pointer"
                      aria-label="Clear search"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setCameraError('');
                    setCameraOpen((v) => !v);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                    cameraOpen
                      ? 'bg-[#1F1214] text-white'
                      : 'bg-[#8C0D18] hover:bg-[#700912] text-white'
                  }`}
                >
                  <ScanBarcode className="w-4 h-4" />
                  <span>
                    {cameraOpen
                      ? lang === 'bn'
                        ? 'বন্ধ'
                        : 'Close'
                      : lang === 'bn'
                      ? 'বারকোড স্ক্যানার'
                      : 'Barcode Scanner'}
                  </span>
                </button>
              </div>

              {availableCategories.length > 1 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  <button
                    type="button"
                    onClick={() => setActiveCategory('all')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap cursor-pointer border transition-colors ${
                      activeCategory === 'all'
                        ? 'bg-[#8C0D18] text-white border-[#8C0D18]'
                        : 'bg-white text-[#4B393B] border-[#E5D6D7] hover:bg-[#FDF0F1]'
                    }`}
                  >
                    {lang === 'bn' ? 'সব' : 'All'} ({formatCount(products.length, lang)})
                  </button>
                  {availableCategories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setActiveCategory(cat.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap cursor-pointer border transition-colors ${
                        activeCategory === cat.id
                          ? 'bg-[#8C0D18] text-white border-[#8C0D18]'
                          : 'bg-white text-[#4B393B] border-[#E5D6D7] hover:bg-[#FDF0F1]'
                      }`}
                    >
                      {lang === 'bn' ? cat.bn : cat.en}
                    </button>
                  ))}
                </div>
              )}

              {renderFeedbackBanner()}
              {renderCameraPreview(popupVideoRef)}
            </div>

            {/* Compact Single-Column Vertical Scrollable Product List */}
            <div className="flex-1 overflow-y-auto min-h-0 bg-white divide-y divide-[#F0E5E6]">
              {visibleProducts.length === 0 ? (
                <div className="py-16 text-center text-xs sm:text-sm font-semibold text-[#7D6669]">
                  {lang === 'bn'
                    ? 'কোনো পণ্য পাওয়া যায়নি। অন্য নাম লিখে খুঁজুন।'
                    : 'No matching products found.'}
                </div>
              ) : (
                visibleProducts.map((p) => {
                  const parsed = parseProductDisplay(p);
                  const colors = getMergedProductColors(p);
                  const chosenColor = getSelectedColorForProduct(p);
                  const totalInCart = getProductCartQtyTotal(p.id);
                  const remainingQty = Math.max(0, roundStockQty(p.stockQty - totalInCart));
                  const outOfStock = p.stockQty <= 0;
                  const maxedOut = remainingQty <= 0;
                  const unitShort = formatUnitLabel(p.unit, lang);

                  return (
                    <div
                      key={p.id}
                      className={`px-3 sm:px-4 py-2.5 flex items-start justify-between gap-2.5 hover:bg-[#FCF8F8] transition-colors ${
                        outOfStock ? 'opacity-60' : ''
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => setSelectedProductId(p.id)}
                          className="shrink-0 cursor-pointer mt-0.5"
                          title={lang === 'bn' ? 'বিস্তারিত দেখুন' : 'View details'}
                        >
                          <ProductDeviceAvatar
                            product={p}
                            sizeClass="w-9 h-9"
                            iconClass="w-4 h-4"
                            roundedClass="rounded-lg"
                          />
                        </button>

                        <div className="min-w-0 flex-1 space-y-1">
                          {/* Line 1: Clean Product Name ONLY + Stock */}
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            <span className="text-[13px] font-bold text-[#1F1214] leading-snug">
                              {parsed.displayName}
                            </span>
                            <span
                              className={`text-[11px] font-bold tabular-nums ${
                                remainingQty <= 0 ? 'text-red-600' : 'text-[#8C0D18]'
                              }`}
                            >
                              {lang === 'bn' ? 'বাকি:' : 'Qty:'}{' '}
                              {formatQtyWithUnit(remainingQty, p.unit, lang)}
                            </span>
                            {totalInCart > 0 && (
                              <span className="text-[10px] font-bold text-emerald-700">
                                ({lang === 'bn' ? `বিলে ${formatCount(totalInCart, lang)}` : `${formatCount(totalInCart, lang)} in bill`})
                              </span>
                            )}
                          </div>

                          {/* Line 2: Brand + RAM & ROM below name + Sell Price */}
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px]">
                            {p.brand && (
                              <span className="font-semibold text-[#7D6669]">{p.brand}</span>
                            )}
                            {parsed.ramLabel && (
                              <span className="font-bold text-[#1F1214] tabular-nums">
                                {lang === 'bn' ? 'র‍্যাম:' : 'RAM:'} {parsed.ramLabel}
                              </span>
                            )}
                            {parsed.romLabel && (
                              <span className="font-bold text-[#1F1214] tabular-nums">
                                {lang === 'bn' ? 'রোম:' : 'ROM:'} {parsed.romLabel}
                              </span>
                            )}
                            <span className="text-xs font-extrabold text-[#8C0D18] tabular-nums">
                              {formatMoney(p.sellingPrice, lang)}/{unitShort}
                            </span>
                            {canSeeCost && showCostProfit && (
                              <span className="text-[10px] font-semibold text-[#7D6669] tabular-nums">
                                ({lang === 'bn' ? 'ক্রয়:' : 'Buy:'}{' '}
                                {formatMoney(p.purchasePrice, lang)})
                              </span>
                            )}
                          </div>

                          {/* Line 3: Divider + Color selector with real color swatch dots */}
                          {colors.length > 0 && (
                            <div className="pt-1 border-t border-[#EAE0E1] flex flex-wrap items-center gap-1">
                              <span className="text-[11px] font-semibold text-[#7D6669] mr-0.5">
                                {lang === 'bn' ? 'কালার:' : 'Color:'}
                              </span>
                              {colors.map((color) => {
                                const isActive = chosenColor === color;
                                const swatchCls = getColorSwatchClass(color);
                                const explicitQty = getColorStockQty(p, color);
                                const colorQty =
                                  explicitQty !== undefined
                                    ? explicitQty
                                    : colors.length === 1
                                    ? p.stockQty
                                    : undefined;
                                return (
                                  <button
                                    key={color}
                                    type="button"
                                    onClick={() =>
                                      setSelectedColorByProduct((prev) => ({
                                        ...prev,
                                        [p.id]: color,
                                      }))
                                    }
                                    className={`inline-flex items-center gap-1 pl-2 pr-1.5 py-0.5 rounded-full text-[10px] font-bold border cursor-pointer transition-colors ${
                                      isActive
                                        ? 'bg-[#8C0D18] text-white border-[#8C0D18]'
                                        : 'bg-[#FAF5F5] text-[#3B2A2C] border-[#E0CECF] hover:bg-[#FDF0F1]'
                                    }`}
                                  >
                                    <span
                                      className={`w-2.5 h-2.5 rounded-full border shrink-0 ${
                                        isActive ? 'border-white/70' : 'border-black/20'
                                      } ${swatchCls}`}
                                    />
                                    <span>{color}</span>
                                    {colorQty !== undefined && (
                                      <span
                                        className={`inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full text-[9px] font-extrabold tabular-nums ${
                                          isActive
                                            ? 'bg-white text-[#8C0D18]'
                                            : colorQty <= 0
                                            ? 'bg-red-100 text-red-700'
                                            : 'bg-[#8C0D18] text-white'
                                        }`}
                                      >
                                        {formatCount(colorQty, lang)}
                                      </span>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Compact Sell Button — Adds to Bill & Auto-Closes Popup! */}
                      {outOfStock ? (
                        <span className="px-2.5 py-1.5 rounded-lg bg-gray-100 text-gray-500 text-[11px] font-bold shrink-0">
                          {lang === 'bn' ? 'স্টক শেষ' : 'Out'}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            addToCart(p, Math.min(1, remainingQty), chosenColor, true)
                          }
                          disabled={maxedOut}
                          className="px-3 h-8 rounded-lg bg-[#8C0D18] hover:bg-[#700912] disabled:bg-gray-300 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <ShoppingCart className="w-3.5 h-3.5" />
                          <span>{lang === 'bn' ? 'বিক্রি' : 'Sell'}</span>
                        </button>
                      )}
                    </div>
                  );
                })
              )}

              {filteredProducts.length > visibleLimit && (
                <div className="p-3">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((v) => v + 120)}
                    className="w-full py-2 rounded-xl bg-[#FCF8F8] border border-[#EFE3E4] hover:border-[#8C0D18] text-xs font-bold text-[#8C0D18] cursor-pointer"
                  >
                    {lang === 'bn'
                      ? `আরও দেখুন (${formatCount(filteredProducts.length - visibleLimit, lang)}টি বাকি)`
                      : `Show more (${filteredProducts.length - visibleLimit} remaining)`}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <ProductDetailsModal
        lang={lang}
        product={selectedProduct}
        session={session}
        cartQty={selectedProduct ? getProductCartQtyTotal(selectedProduct.id) : 0}
        onClose={() => setSelectedProductId(null)}
        onAddToCart={(prod) => {
          const rem = Math.max(
            0,
            roundStockQty(prod.stockQty - getProductCartQtyTotal(prod.id))
          );
          if (rem > 0) {
            addToCart(prod, Math.min(1, rem), getSelectedColorForProduct(prod), true);
            setSelectedProductId(null);
          }
        }}
      />
    </div>
  );
};
