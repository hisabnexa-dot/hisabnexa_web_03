export type Language = 'bn' | 'en';

export type NavTab =
  | 'dashboard'
  | 'pos'
  | 'stock'
  | 'reports'
  | 'daily-report'
  | 'monthly-sales'
  | 'monthly-profit'
  | 'monthly-expenses'
  | 'stock-invoices'
  | 'sales-invoices'
  | 'invoices'
  | 'salesmen'
  | 'customers'
  | 'due-list'
  | 'cash-account'
  | 'notifications'
  | 'settings';

export type ProductCategoryId =
  | 'mobile'
  | 'laptop'
  | 'computer'
  | 'monitor'
  | 'tv'
  | 'tablet'
  | 'smartwatch'
  | 'accessories'
  | 'other';

export type ProductUnit =
  | 'piece'
  | 'kg'
  | 'gram'
  | 'liter'
  | 'ml'
  | 'packet'
  | 'box';

export interface Product {
  id: string;
  sku?: string;
  codeType?: 'none' | 'barcode' | 'qr';
  barcode?: string;
  category: ProductCategoryId;
  brand: string;
  model: string;
  name: string;
  unit?: ProductUnit;
  ram?: string;
  rom?: string;
  colors: string[];
  colorStocks?: Record<string, number>;
  colorImeis?: Record<string, string[]>;
  supplierName?: string;
  supplierPhone?: string;
  imeiOrSerial?: string;
  purchasePrice: number;
  sellingPrice: number;
  stockQty: number;
  initialQty?: number;
  lowStockThreshold: number;
  entryDate: string; // YYYY-MM-DD
  imageUrl?: string;
  issue?: string;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface SaleItem {
  id: string;
  productId?: string | null;
  name: string;
  brand?: string;
  model?: string;
  variant?: string;
  unit?: ProductUnit;
  qty: number;
  unitPrice: number;
  purchasePrice: number;
  totalPrice: number;
  isManual?: boolean;
}

export type PaymentMethod = 'CASH' | 'BKASH' | 'NAGAD' | 'CARD' | 'BANK' | 'DUE';

export interface SaleInvoice {
  id: string;
  invoiceNo: string; // e.g., HN-261218-4FE79
  saleDate: string; // YYYY-MM-DD
  createdAt: string;
  customerId?: string | null;
  customerName: string;
  customerPhone: string;
  customerAddress?: string;
  items: SaleItem[];
  subtotal: number;
  discount: number;
  grandTotal: number;
  paidAmount: number;
  dueAmount: number;
  paymentMethod: PaymentMethod;
  totalCost: number;
  profit: number;
  salesmanId?: string | null;
  salesmanName?: string;
  notes?: string;
}

export type ExpenseCategory =
  | 'rent'
  | 'utilities'
  | 'salary'
  | 'transport'
  | 'maintenance'
  | 'marketing'
  | 'stock_purchase'
  | 'other';

export interface Expense {
  id: string;
  expenseDate: string; // YYYY-MM-DD
  name: string;
  category: ExpenseCategory;
  description?: string;
  amount: number;
  paymentMethod: PaymentMethod;
  createdAt: string;
  updatedAt?: string;
}

export interface StockPurchaseItem {
  id: string;
  productId: string;
  productName: string;
  sku?: string;
  brand?: string;
  model?: string;
  color?: string;
  colorStocks?: Record<string, number>;
  ram?: string;
  rom?: string;
  imeiOrSerial?: string;
  unit: ProductUnit;
  qty: number;
  unitPrice: number;
  totalPrice: number;
}

export type InvoicePaymentStatus = 'paid' | 'partial' | 'due';

export interface StockInvoice {
  id: string;
  invoiceNo: string; // e.g., PUR-261218-4FE79
  purchaseDate: string; // YYYY-MM-DD
  createdAt: string;
  supplierName: string;
  supplierPhone: string;
  supplierAddress?: string;
  items: StockPurchaseItem[];
  subtotal: number;
  discount: number;
  totalAmount: number;
  paidAmount: number;
  dueAmount: number;
  paymentStatus: InvoicePaymentStatus;
  paymentMethod: PaymentMethod;
  notes?: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  address?: string;
  totalPurchases: number;
  totalDue: number;
  createdAt: string;
}

export interface SalesmanPermissions {
  // Feature & page permissions
  pos: boolean;
  manualSale: boolean;
  stock: boolean;
  addProduct: boolean;
  editProduct: boolean;
  stockPurchase: boolean;
  stockInvoices: boolean;
  salesInvoices: boolean;
  dueList: boolean;
  addDue: boolean;
  customers: boolean;
  expenses: boolean;
  cashAccount: boolean;
  dailyReport: boolean;
  monthlySales: boolean;
  reports: boolean;
  monthlyProfit: boolean;
  settings: boolean;
  // Sensitive numeric & privacy visibility permissions
  viewCashAmount: boolean;
  viewStockValue: boolean;
  viewTotalSales: boolean;
  viewTotalPurchase: boolean;
  viewProfit: boolean;
  viewPurchasePrice: boolean;
  viewDueAmount: boolean;
  viewCustomerPhone: boolean;
}

export interface Salesman {
  id: string;
  name: string;
  phone: string;
  password: string;
  active: boolean;
  hidePhone?: boolean;
  permissions?: Partial<SalesmanPermissions>;
  createdAt: string;
}

export interface ShopSettings {
  shopName: string;
  phone: string;
  address: string;
  brandAppName: string;
  logoText: string;
  logoUrl?: string;
  currencySymbol: string;
  lowStockDefault: number;
}

export interface SupabaseTableMapping {
  products: string;
  sales: string;
  customers: string;
  salesmen: string;
  shopSettings: string;
  expenses?: string;
  stockInvoices?: string;
}

export interface SupabaseConfig {
  projectUrl: string;
  publishableKey: string;
  enabled: boolean;
  tableMapping: SupabaseTableMapping;
}

export interface DiscoveredTable {
  name: string;
  columns: string[];
}

export type UserRole = 'owner' | 'salesman';

export interface ActiveSession {
  role: UserRole;
  userId?: string;
  businessId?: string;
  salesmanId?: string;
  displayName: string;
  shopName?: string;
  phone?: string;
  permissions?: Partial<SalesmanPermissions>;
}

export type CashTxType = 'cash_in' | 'deposit' | 'due_collected';

export type CashDepositMethod = 'BANK' | 'BKASH' | 'NAGAD' | 'ROCKET' | 'CASH' | 'OTHER';

export interface CashTransaction {
  id: string;
  date: string; // YYYY-MM-DD
  type: CashTxType;
  amount: number;
  method: CashDepositMethod;
  accountName?: string; // Bank name or recipient/provider label
  accountNumber?: string; // bKash / Nagad / Rocket / Bank account number
  txId?: string; // Optional transaction ID
  documentUrl?: string; // Optional receipt photo (data URL)
  note?: string; // Optional note or customer name
  customerId?: string;
  createdAt: string;
}

export type AppNotificationType =
  | 'sale'
  | 'stock_invoice'
  | 'stock_update'
  | 'product_added'
  | 'product_updated'
  | 'expense';

export interface AppNotification {
  id: string;
  type: AppNotificationType;
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  source: 'mobile' | 'web';
  invoiceId?: string;
  productId?: string;
  expenseId?: string;
}

