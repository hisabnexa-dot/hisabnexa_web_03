import { ActiveSession, NavTab, SalesmanPermissions, UserRole } from '../types';

export type SalesmanPermissionKey = keyof SalesmanPermissions;

export const ALL_PERMISSIONS_ON: SalesmanPermissions = {
  pos: true,
  manualSale: true,
  stock: true,
  addProduct: true,
  editProduct: true,
  stockPurchase: true,
  stockInvoices: true,
  salesInvoices: true,
  dueList: true,
  addDue: true,
  customers: true,
  expenses: true,
  cashAccount: true,
  dailyReport: true,
  monthlySales: true,
  reports: true,
  monthlyProfit: true,
  settings: true,
  viewCashAmount: true,
  viewStockValue: true,
  viewTotalSales: true,
  viewTotalPurchase: true,
  viewProfit: true,
  viewPurchasePrice: true,
  viewDueAmount: true,
  viewCustomerPhone: true,
};

export const ALL_PERMISSIONS_OFF: SalesmanPermissions = {
  pos: false,
  manualSale: false,
  stock: false,
  addProduct: false,
  editProduct: false,
  stockPurchase: false,
  stockInvoices: false,
  salesInvoices: false,
  dueList: false,
  addDue: false,
  customers: false,
  expenses: false,
  cashAccount: false,
  dailyReport: false,
  monthlySales: false,
  reports: false,
  monthlyProfit: false,
  settings: false,
  viewCashAmount: false,
  viewStockValue: false,
  viewTotalSales: false,
  viewTotalPurchase: false,
  viewProfit: false,
  viewPurchasePrice: false,
  viewDueAmount: false,
  viewCustomerPhone: false,
};

export const DEFAULT_SALESMAN_PERMISSIONS: SalesmanPermissions = {
  pos: true,
  manualSale: true,
  stock: true,
  addProduct: false,
  editProduct: false,
  stockPurchase: false,
  stockInvoices: false,
  salesInvoices: true,
  dueList: true,
  addDue: true,
  customers: true,
  expenses: false,
  cashAccount: false,
  dailyReport: true,
  monthlySales: false,
  reports: false,
  monthlyProfit: false,
  settings: false,
  viewCashAmount: false,
  viewStockValue: false,
  viewTotalSales: true,
  viewTotalPurchase: false,
  viewProfit: false,
  viewPurchasePrice: false,
  viewDueAmount: true,
  viewCustomerPhone: true,
};

export const SELL_ONLY_PERMISSIONS: SalesmanPermissions = {
  ...ALL_PERMISSIONS_OFF,
  pos: true,
  stock: true,
  salesInvoices: true,
  viewCustomerPhone: true,
};

export function resolvePermissions(
  role: UserRole,
  custom?: Partial<SalesmanPermissions> | null
): SalesmanPermissions {
  if (role === 'owner') return { ...ALL_PERMISSIONS_ON };
  return {
    ...DEFAULT_SALESMAN_PERMISSIONS,
    ...(custom || {}),
  };
}

export function getSessionPermissions(session?: ActiveSession | null): SalesmanPermissions {
  if (!session) return { ...ALL_PERMISSIONS_OFF };
  return resolvePermissions(session.role, session.permissions);
}

export function canAccessTab(
  tab: NavTab,
  role: UserRole,
  perms: SalesmanPermissions
): boolean {
  if (role === 'owner') return true;
  switch (tab) {
    case 'dashboard':
      return true;
    case 'pos':
      return perms.pos;
    case 'stock':
      return perms.stock;
    case 'stock-invoices':
      return perms.stockInvoices;
    case 'sales-invoices':
    case 'invoices':
      return perms.salesInvoices;
    case 'monthly-sales':
      return perms.monthlySales;
    case 'monthly-profit':
      return perms.monthlyProfit && perms.viewProfit;
    case 'monthly-expenses':
      return perms.expenses;
    case 'daily-report':
      return perms.dailyReport;
    case 'reports':
      return perms.reports;
    case 'cash-account':
      return perms.cashAccount;
    case 'due-list':
      return perms.dueList;
    case 'customers':
      return perms.customers;
    case 'salesmen':
      return false;
    case 'settings':
      return perms.settings;
    default:
      return true;
  }
}

export function countGrantedPermissions(perms?: Partial<SalesmanPermissions>): {
  granted: number;
  total: number;
} {
  const merged = resolvePermissions('salesman', perms);
  const keys = Object.keys(ALL_PERMISSIONS_ON) as SalesmanPermissionKey[];
  const granted = keys.filter((k) => Boolean(merged[k])).length;
  return { granted, total: keys.length };
}

export function maskPhoneNumber(phone?: string): string {
  const raw = String(phone || '').trim();
  if (!raw || raw === '-') return '-';
  if (raw.length <= 4) return '••••';
  return `${raw.slice(0, 3)}••••${raw.slice(-2)}`;
}
