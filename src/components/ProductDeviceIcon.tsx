import React from 'react';
import {
  Smartphone,
  Laptop,
  Monitor,
  Tv,
  Tablet,
  Watch,
  Headphones,
  PlugZap,
  Cable,
  BatteryCharging,
  Speaker,
  Mouse,
  Keyboard,
  Camera,
  Printer,
  Router,
  Package,
  Cpu,
} from 'lucide-react';
import type { Product, ProductCategoryId } from '../types';

export interface DeviceIconMeta {
  Icon: React.ComponentType<{ className?: string }>;
  bgClass: string;
  textClass: string;
  borderClass: string;
}

const CHARGER_RE =
  /charger|চার্জার|adapter|অ্যাডাপ্টার|adaptor|fast charge|pd charge|wall charge/i;
const CABLE_RE = /cable|কেবল|usb|type-c|type c|lightning|data line|otg/i;
const POWERBANK_RE = /power\s*bank|পাওয়ার\s*ব্যাংক|পাওয়ার\s*ব্যাংক|battery|ব্যাটারি/i;
const HEADPHONE_RE =
  /headphone|হেডফোন|earphone|ইয়ারফোন|ইয়ারফোন|earbud|airpod|headset|tws|neckband|handsfree|hands-free|buds/i;
const SPEAKER_RE = /speaker|স্পিকার|soundbar|সাউন্ডবার|woofer|subwoofer/i;
const MOUSE_RE = /\bmouse\b|মাউস/i;
const KEYBOARD_RE = /keyboard|কীবোর্ড|কি-বোর্ড/i;
const CAMERA_RE = /camera|ক্যামেরা|webcam|cctv|dslr/i;
const PRINTER_RE = /printer|প্রিন্টার|scanner|স্ক্যানার|toner/i;
const ROUTER_RE = /router|রাউটার|modem|wifi|wi-fi|mesh/i;
const TV_RE = /\btv\b|টিভি|television|smart tv|android tv|led tv|oled/i;
const LAPTOP_RE = /laptop|ল্যাপটপ|macbook|notebook|chromebook|ultrabook|thinkpad/i;
const COMPUTER_RE =
  /computer|কম্পিউটার|desktop|ডেস্কটপ|custom build|\bpc\b|casing|motherboard|cpu|processor|ram\b|ssd\b|graphics/i;
const MONITOR_RE = /monitor|মনিটর|display panel/i;
const TABLET_RE = /tablet|ট্যাবলেট|ipad|\btab\b/i;
const WATCH_RE = /smart\s*watch|স্মার্টওয়াচ|স্মার্টওয়াচ|\bwatch\b|ঘড়ি|ঘড়ি|band\s*\d/i;
const MOBILE_RE =
  /mobile|মোবাইল|smartphone|phone|ফোন|iphone|galaxy|redmi|poco|note\s*\d|oppo|vivo|realme|infinix|tecno|oneplus|nokia|pixel|symphony|itel|motorola|honor|nothing/i;

export function getCategoryIconMeta(category: ProductCategoryId): DeviceIconMeta {
  switch (category) {
    case 'mobile':
      return {
        Icon: Smartphone,
        bgClass: 'bg-sky-50',
        textClass: 'text-sky-700',
        borderClass: 'border-sky-200',
      };
    case 'laptop':
      return {
        Icon: Laptop,
        bgClass: 'bg-indigo-50',
        textClass: 'text-indigo-700',
        borderClass: 'border-indigo-200',
      };
    case 'computer':
      return {
        Icon: Cpu,
        bgClass: 'bg-slate-100',
        textClass: 'text-slate-700',
        borderClass: 'border-slate-200',
      };
    case 'monitor':
      return {
        Icon: Monitor,
        bgClass: 'bg-cyan-50',
        textClass: 'text-cyan-700',
        borderClass: 'border-cyan-200',
      };
    case 'tv':
      return {
        Icon: Tv,
        bgClass: 'bg-purple-50',
        textClass: 'text-purple-700',
        borderClass: 'border-purple-200',
      };
    case 'tablet':
      return {
        Icon: Tablet,
        bgClass: 'bg-teal-50',
        textClass: 'text-teal-700',
        borderClass: 'border-teal-200',
      };
    case 'smartwatch':
      return {
        Icon: Watch,
        bgClass: 'bg-rose-50',
        textClass: 'text-rose-700',
        borderClass: 'border-rose-200',
      };
    case 'accessories':
      return {
        Icon: Headphones,
        bgClass: 'bg-amber-50',
        textClass: 'text-amber-700',
        borderClass: 'border-amber-200',
      };
    default:
      return {
        Icon: Package,
        bgClass: 'bg-[#FDF0F1]',
        textClass: 'text-[#8C0D18]',
        borderClass: 'border-[#EFE3E4]',
      };
  }
}

export function getDeviceIconMeta(
  product: Pick<Product, 'name' | 'model' | 'brand' | 'category'>
): DeviceIconMeta {
  const hay = `${product.name || ''} ${product.model || ''}`.trim();

  // Check specific accessory/device keywords first so chargers & headphones get exact icons even under "accessories" or "other"
  if (CHARGER_RE.test(hay)) {
    return {
      Icon: PlugZap,
      bgClass: 'bg-amber-50',
      textClass: 'text-amber-700',
      borderClass: 'border-amber-200',
    };
  }
  if (POWERBANK_RE.test(hay)) {
    return {
      Icon: BatteryCharging,
      bgClass: 'bg-emerald-50',
      textClass: 'text-emerald-700',
      borderClass: 'border-emerald-200',
    };
  }
  if (HEADPHONE_RE.test(hay)) {
    return {
      Icon: Headphones,
      bgClass: 'bg-fuchsia-50',
      textClass: 'text-fuchsia-700',
      borderClass: 'border-fuchsia-200',
    };
  }
  if (SPEAKER_RE.test(hay)) {
    return {
      Icon: Speaker,
      bgClass: 'bg-violet-50',
      textClass: 'text-violet-700',
      borderClass: 'border-violet-200',
    };
  }
  if (CABLE_RE.test(hay)) {
    return {
      Icon: Cable,
      bgClass: 'bg-orange-50',
      textClass: 'text-orange-700',
      borderClass: 'border-orange-200',
    };
  }
  if (MOUSE_RE.test(hay)) {
    return {
      Icon: Mouse,
      bgClass: 'bg-zinc-100',
      textClass: 'text-zinc-700',
      borderClass: 'border-zinc-200',
    };
  }
  if (KEYBOARD_RE.test(hay)) {
    return {
      Icon: Keyboard,
      bgClass: 'bg-zinc-100',
      textClass: 'text-zinc-700',
      borderClass: 'border-zinc-200',
    };
  }
  if (CAMERA_RE.test(hay)) {
    return {
      Icon: Camera,
      bgClass: 'bg-cyan-50',
      textClass: 'text-cyan-700',
      borderClass: 'border-cyan-200',
    };
  }
  if (PRINTER_RE.test(hay)) {
    return {
      Icon: Printer,
      bgClass: 'bg-slate-100',
      textClass: 'text-slate-700',
      borderClass: 'border-slate-200',
    };
  }
  if (ROUTER_RE.test(hay)) {
    return {
      Icon: Router,
      bgClass: 'bg-blue-50',
      textClass: 'text-blue-700',
      borderClass: 'border-blue-200',
    };
  }
  if (TV_RE.test(hay)) {
    return getCategoryIconMeta('tv');
  }
  if (LAPTOP_RE.test(hay)) {
    return getCategoryIconMeta('laptop');
  }
  if (MONITOR_RE.test(hay)) {
    return getCategoryIconMeta('monitor');
  }
  if (COMPUTER_RE.test(hay)) {
    return getCategoryIconMeta('computer');
  }
  if (TABLET_RE.test(hay)) {
    return getCategoryIconMeta('tablet');
  }
  if (WATCH_RE.test(hay)) {
    return getCategoryIconMeta('smartwatch');
  }
  if (product.category && product.category !== 'other') {
    return getCategoryIconMeta(product.category);
  }
  if (MOBILE_RE.test(`${hay} ${product.brand || ''}`)) {
    return getCategoryIconMeta('mobile');
  }
  return getCategoryIconMeta('other');
}

interface ProductDeviceAvatarProps {
  product: Pick<Product, 'name' | 'model' | 'brand' | 'category' | 'imageUrl'>;
  imgBroken?: boolean;
  onImageError?: () => void;
  sizeClass?: string;
  iconClass?: string;
  roundedClass?: string;
}

export const ProductDeviceAvatar: React.FC<ProductDeviceAvatarProps> = ({
  product,
  imgBroken = false,
  onImageError,
  sizeClass = 'w-8 h-8',
  iconClass = 'w-4 h-4',
  roundedClass = 'rounded-lg',
}) => {
  const showImage = Boolean(product.imageUrl && !imgBroken);
  const meta = getDeviceIconMeta(product);
  const { Icon } = meta;

  if (showImage) {
    return (
      <div
        className={`${sizeClass} ${roundedClass} bg-white flex items-center justify-center shrink-0 overflow-hidden border border-[#EFE3E4]`}
      >
        <img
          src={product.imageUrl}
          alt={product.name}
          className="w-full h-full object-cover"
          referrerPolicy="no-referrer"
          onError={onImageError}
        />
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} ${roundedClass} ${meta.bgClass} ${meta.textClass} border ${meta.borderClass} flex items-center justify-center shrink-0`}
    >
      <Icon className={iconClass} />
    </div>
  );
};
