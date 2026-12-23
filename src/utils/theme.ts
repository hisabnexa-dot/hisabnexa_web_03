export type ThemeId =
  | 'red'
  | 'rose'
  | 'coral'
  | 'blue'
  | 'sky'
  | 'slate-blue'
  | 'purple'
  | 'yellow'
  | 'green'
  | 'teal';

export interface AppThemeOption {
  id: ThemeId;
  nameBn: string;
  nameEn: string;
  swatch: string;
  primary: string;
  dark: string;
  deep: string;
  mid: string;
  light: string;
  soft: string;
  softHover: string;
  border: string;
  onPrimary: string;
  isLightTheme?: boolean;
}

export const APP_THEMES: AppThemeOption[] = [
  {
    id: 'red',
    nameBn: 'ক্লাসিক মেরুন',
    nameEn: 'Classic Maroon',
    swatch: '#8C0D18',
    primary: '#8C0D18',
    dark: '#730B14',
    deep: '#6B121B',
    mid: '#8C0D18',
    light: '#AD2B37',
    soft: '#FDF2F3',
    softHover: '#F9E3E5',
    border: '#F0D5D8',
    onPrimary: '#FFFFFF',
  },
  {
    id: 'rose',
    nameBn: 'সফট রোজ রেড',
    nameEn: 'Soft Rose Red',
    swatch: '#C04A60',
    primary: '#C04A60',
    dark: '#A63B50',
    deep: '#963448',
    mid: '#C04A60',
    light: '#DC6D82',
    soft: '#FDF2F5',
    softHover: '#F9E1E8',
    border: '#F0D1DA',
    onPrimary: '#FFFFFF',
  },
  {
    id: 'coral',
    nameBn: 'কোরাল রেড',
    nameEn: 'Warm Coral',
    swatch: '#C95B48',
    primary: '#C95B48',
    dark: '#B04B3A',
    deep: '#A14232',
    mid: '#C95B48',
    light: '#E07A67',
    soft: '#FDF4F2',
    softHover: '#FAE4DF',
    border: '#F2D5CE',
    onPrimary: '#FFFFFF',
  },
  {
    id: 'blue',
    nameBn: 'সুইট ব্লু',
    nameEn: 'Sweet Blue',
    swatch: '#3B82F6',
    primary: '#3B82F6',
    dark: '#2563EB',
    deep: '#2563EB',
    mid: '#3B82F6',
    light: '#60A5FA',
    soft: '#EFF6FF',
    softHover: '#DBEAFE',
    border: '#BFDBFE',
    onPrimary: '#FFFFFF',
  },
  {
    id: 'sky',
    nameBn: 'স্কাই ব্লু',
    nameEn: 'Sky Blue',
    swatch: '#0EA5E9',
    primary: '#0284C7',
    dark: '#0369A1',
    deep: '#0369A1',
    mid: '#0EA5E9',
    light: '#38BDF8',
    soft: '#F0F9FF',
    softHover: '#E0F2FE',
    border: '#BAE6FD',
    onPrimary: '#FFFFFF',
  },
  {
    id: 'slate-blue',
    nameBn: 'স্লেট ব্লু',
    nameEn: 'Slate Blue',
    swatch: '#4A6FA5',
    primary: '#4A6FA5',
    dark: '#3B5B8A',
    deep: '#35527C',
    mid: '#4A6FA5',
    light: '#6D91C4',
    soft: '#F2F6FB',
    softHover: '#E2EAF5',
    border: '#CBD9EC',
    onPrimary: '#FFFFFF',
  },
  {
    id: 'purple',
    nameBn: 'সফট পার্পল',
    nameEn: 'Soft Purple',
    swatch: '#7C5CBF',
    primary: '#7C5CBF',
    dark: '#694BA8',
    deep: '#5F429B',
    mid: '#7C5CBF',
    light: '#9D82D6',
    soft: '#F6F3FC',
    softHover: '#ECE6F9',
    border: '#DCD1F3',
    onPrimary: '#FFFFFF',
  },
  {
    id: 'yellow',
    nameBn: 'অরিজিনাল ইয়েলো',
    nameEn: 'Original Yellow',
    swatch: '#FACC15',
    primary: '#FACC15',
    dark: '#EAB308',
    deep: '#F59E0B',
    mid: '#FACC15',
    light: '#FDE047',
    soft: '#FEFCE8',
    softHover: '#FEF08A',
    border: '#FDE68A',
    onPrimary: '#231A00',
    isLightTheme: true,
  },
  {
    id: 'green',
    nameBn: 'সফট গ্রিন',
    nameEn: 'Soft Green',
    swatch: '#2D8A68',
    primary: '#2D8A68',
    dark: '#237154',
    deep: '#1F684D',
    mid: '#2D8A68',
    light: '#47A885',
    soft: '#F1FAF6',
    softHover: '#DCF2E9',
    border: '#BFE6D7',
    onPrimary: '#FFFFFF',
  },
  {
    id: 'teal',
    nameBn: 'কাম টিল',
    nameEn: 'Calm Teal',
    swatch: '#2A8C82',
    primary: '#2A8C82',
    dark: '#21736A',
    deep: '#1C655E',
    mid: '#2A8C82',
    light: '#49ABA1',
    soft: '#F0FAF9',
    softHover: '#D9F2EF',
    border: '#BBE6E1',
    onPrimary: '#FFFFFF',
  },
];

const THEME_STORAGE_KEY = 'hn_app_theme_color';

export function getSavedTheme(): ThemeId {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'amber') return 'yellow';
    if (raw === 'indigo') return 'slate-blue';
    if (APP_THEMES.some((t) => t.id === raw)) {
      return raw as ThemeId;
    }
  } catch {
    // ignore storage errors
  }
  return 'red';
}

export function applyTheme(themeId: ThemeId): void {
  const found = APP_THEMES.find((t) => t.id === themeId) || APP_THEMES[0];
  try {
    localStorage.setItem(THEME_STORAGE_KEY, found.id);
  } catch {
    // ignore storage errors
  }
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-theme', found.id);
  root.setAttribute('data-theme-tone', found.isLightTheme ? 'light' : 'dark');
  root.style.setProperty('--hn-primary', found.primary);
  root.style.setProperty('--hn-dark', found.dark);
  root.style.setProperty('--hn-deep', found.deep);
  root.style.setProperty('--hn-mid', found.mid);
  root.style.setProperty('--hn-light', found.light);
  root.style.setProperty('--hn-soft', found.soft);
  root.style.setProperty('--hn-soft-hover', found.softHover);
  root.style.setProperty('--hn-border', found.border);
  root.style.setProperty('--hn-on-primary', found.onPrimary);
  root.style.setProperty('--hn-icon-accent', found.isLightTheme ? '#A16207' : found.primary);
}
