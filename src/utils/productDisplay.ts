import { Product, SaleInvoice, StockInvoice, StockPurchaseItem } from '../types';

const BN_TO_EN_DIGITS: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

function toAsciiDigits(str: string): string {
  return String(str || '').replace(/[০-৯]/g, (d) => BN_TO_EN_DIGITS[d] || d);
}

export function normalizeMemToken(raw: string): string {
  const s = toAsciiDigits(raw)
    .replace(/জিবি|জ\.বি/gi, 'GB')
    .replace(/টিবি/gi, 'TB')
    .trim()
    .replace(/\s+/g, '');
  if (!s) return '';
  if (/^\d+$/.test(s)) return `${s}GB`;
  return s.toUpperCase();
}

const KNOWN_COLOR_PATTERN =
  /^(?:(?:midnight|starlight|phantom|space|dark|light|deep|sky|ocean|ice|pacific|alpine|sierra|natural|desert|cosmic|astral|lunar|solar|mist|frost|matte|glossy|velvet|metallic|electric|neon|royal|pearl|crystal|aurora|sunset|forest|emerald|mint|sage|olive|lime|sea|coral|peach|champagne|graphite|obsidian|onyx|porcelain|ivory|titanium|platinum|chrome|cobalt|cyan|aqua|teal|indigo|violet|lilac|lavender|magenta|maroon|burgundy|crimson|charcoal|slate|ash|sand|bronze|copper|coffee|mocha|cream|beige)\s+)*(?:black|white|blue|green|red|gold|silver|gr[ae]y|purple|violet|pink|rose|yellow|orange|brown|cyan|teal|navy|sky|mint|sage|emerald|olive|lavender|lilac|indigo|maroon|burgundy|crimson|coral|peach|champagne|graphite|obsidian|onyx|titanium|platinum|midnight|starlight|bronze|copper|cream|beige|ivory|porcelain|aqua|charcoal|slate|ash|coffee|কালো|সাদা|নীল|আকাশি|সবুজ|লাল|সোনালি|সোনালী|রূপালি|রূপালী|ধূসর|বেগুনি|গোলাপি|হলুদ|কমলা|বাদামি|খয়েরি|খয়েরি|মেরুন|টিল)$/i;

export function isKnownColorToken(raw: string): boolean {
  const clean = String(raw || '').trim().replace(/^[-–—•·|/,:;]+|[-–—•·|/,:;]+$/g, '').trim();
  if (!clean || clean.length > 28) return false;
  return KNOWN_COLOR_PATTERN.test(clean);
}

export function splitColorValues(input: unknown): string[] {
  const rawList: string[] = [];
  if (Array.isArray(input)) {
    input.forEach((v) => {
      if (typeof v === 'string') rawList.push(v);
      else if (v && typeof v === 'object') {
        const obj = v as Record<string, any>;
        const label = obj.color ?? obj.name ?? obj.label ?? obj.title ?? obj.value ?? '';
        if (label) rawList.push(String(label));
      }
    });
  } else if (typeof input === 'string') {
    rawList.push(input);
  }

  const seen = new Set<string>();
  const out: string[] = [];
  for (const chunk of rawList) {
    const parts = String(chunk || '')
      .split(/[,;|•·/\n&]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const part of parts) {
      // Avoid accidental spec tokens like "6GB" or "128GB" slipping into color list
      const asciiPart = toAsciiDigits(part);
      if (/^\d{1,4}\s*(?:GB|TB|MB|RAM|ROM)?$/i.test(asciiPart)) continue;
      if (/^\d{1,2}\s*[+/]\s*\d{2,4}\s*(?:GB|TB)?$/i.test(asciiPart)) continue;
      const key = part.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(part);
    }
  }
  return out;
}

export function getColorSwatchClass(rawColor: string): string {
  const c = String(rawColor || '').trim().toLowerCase();
  if (/black|midnight|obsidian|phantom|graphite|onyx|charcoal|কালো/.test(c)) return 'bg-zinc-950';
  if (/white|starlight|pearl|ivory|porcelain|সাদা/.test(c)) return 'bg-white border-zinc-400';
  if (/navy|cobalt|dark\s*blue/.test(c)) return 'bg-blue-900';
  if (/sky|ice|aqua|আকাশি/.test(c)) return 'bg-sky-400';
  if (/blue|ocean|azure|sierra|নীল/.test(c)) return 'bg-blue-600';
  if (/mint|sage|lime/.test(c)) return 'bg-emerald-300';
  if (/cyan|teal|টিল/.test(c)) return 'bg-teal-500';
  if (/green|emerald|olive|forest|alpine|সবুজ/.test(c)) return 'bg-green-600';
  if (/maroon|burgundy|মেরুন/.test(c)) return 'bg-rose-900';
  if (/red|crimson|coral|লাল/.test(c)) return 'bg-red-600';
  if (/champagne|cream|beige/.test(c)) return 'bg-amber-100 border-zinc-300';
  if (/gold|amber|সোনালি|সোনালী/.test(c)) return 'bg-amber-400';
  if (/silver|platinum|chrome|রূপালি|রূপালী/.test(c)) return 'bg-zinc-300 border-zinc-400';
  if (/titanium|natural|desert/.test(c)) return 'bg-stone-400';
  if (/gr[ae]y|slate|ash|space|ধূসর/.test(c)) return 'bg-zinc-500';
  if (/lavender|lilac/.test(c)) return 'bg-purple-300';
  if (/purple|violet|indigo|বেগুনি/.test(c)) return 'bg-purple-600';
  if (/pink|rose|magenta|গোলাপি/.test(c)) return 'bg-pink-500';
  if (/yellow|lemon|হলুদ/.test(c)) return 'bg-yellow-400';
  if (/orange|peach|sunset|কমলা/.test(c)) return 'bg-orange-500';
  if (/brown|bronze|copper|coffee|mocha|বাদামি|খয়েরি|খয়েরি/.test(c)) return 'bg-amber-800';
  return 'bg-[#8C0D18]';
}

export interface ParsedProductDisplay {
  displayName: string;
  ramLabel: string;
  romLabel: string;
  colors: string[];
  hasRamRom: boolean;
}

function extractRamRomFromText(text: string): { ram: string; rom: string; cleaned: string } {
  let ram = '';
  let rom = '';
  let working = toAsciiDigits(text)
    .replace(/\u00A0/g, ' ')
    .replace(/র[\u200D\u200C]?[যয়]্যাম|র‍্যাম|র্যাম|রেম/gi, ' RAM ')
    .replace(/রোম|রম|স্টোরেজ/gi, ' ROM ')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/জিবি|জ\.বি/gi, 'GB')
    .replace(/টিবি/gi, 'TB')
    .replace(/এমবি/gi, 'MB');

  const isValidRamNum = (n: number) => n >= 1 && n <= 64;
  const isValidRomNum = (n: number) => [1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048].includes(n);

  // Pattern 0a: Label-first "RAM: 8GB" / "RAM 8" / "ROM: 128GB" / "STORAGE 256"
  working = working.replace(
    /\bRAM\s*[:=\-–—]?\s*(\d{1,2})\s*(GB|G|TB|MB)?\b/gi,
    (full, nStr, unit) => {
      const n = Number(nStr);
      if (isValidRamNum(n)) {
        if (!ram) ram = `${nStr}${unit && /mb|tb/i.test(unit) ? unit.toUpperCase() : 'GB'}`;
        return ' ';
      }
      return full;
    }
  );
  working = working.replace(
    /\b(?:ROM|STORAGE|INTERNAL)\s*[:=\-–—]?\s*(\d{1,4})\s*(GB|G|TB|T)?\b/gi,
    (full, nStr, unit) => {
      const n = Number(nStr);
      if (isValidRomNum(n)) {
        const u = unit ? (unit.toUpperCase().startsWith('T') ? 'TB' : 'GB') : n <= 4 ? 'TB' : 'GB';
        if (!rom) rom = `${nStr}${u}`;
        return ' ';
      }
      return full;
    }
  );

  // Pattern 1: "6GB RAM 128GB ROM" / "6 GB RAM, 128 GB Storage"
  working = working.replace(
    /(\d{1,2}\s*(?:GB|G))\s*RAM\s*[/,+–—\-&\s]*(\d{1,4}\s*(?:GB|G|TB|T))\s*(?:ROM|STORAGE)?/gi,
    (_m, r1, r2) => {
      if (!ram) ram = r1.replace(/G$/i, 'GB');
      if (!rom) rom = r2.replace(/G$/i, 'GB').replace(/T$/i, 'TB');
      return ' ';
    }
  );

  // Pattern 2: "6/128GB", "6GB/128GB", "8+256GB", "8x128", "8_128", "6|128", "A15(6/128)"
  working = working.replace(
    /(?:^|[\s,•·|(\-–—])(\d{1,2})\s*(?:GB|G)?\s*[/+×xX:\\_\-–—|]\s*(\d{1,4})\s*(GB|G|TB|T)?(?=$|[\s,•·|)\]])/gi,
    (full, r1, r2, unit) => {
      const n1 = Number(r1);
      const n2 = Number(r2);
      const validPair = isValidRamNum(n1) && (isValidRomNum(n2) || (unit && n2 > n1));
      if (validPair && (unit || (n2 >= 16 || n2 <= 4))) {
        if (!ram) ram = `${r1}GB`;
        const normUnit = unit
          ? unit.toUpperCase().startsWith('T')
            ? 'TB'
            : 'GB'
          : n2 <= 4
          ? 'TB'
          : 'GB';
        if (!rom) rom = `${r2}${normUnit}`;
        return ' ';
      }
      return full;
    }
  );

  // Pattern 2b: "6GB 128GB" / "8 128GB" / "8GB 128" (space-separated pair)
  working = working.replace(
    /(?:^|[\s,•·|(\-–—])(\d{1,2})\s*(GB|G)?\s+(\d{2,4})\s*(GB|G|TB|T)?(?=$|[\s,•·|)\]])/gi,
    (full, r1, u1, r2, u2) => {
      const n1 = Number(r1);
      const n2 = Number(r2);
      const ramOk = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64].includes(n1);
      const romOk = [16, 32, 64, 128, 256, 512, 1024, 2048].includes(n2);
      if ((u1 || u2) && ramOk && romOk) {
        if (!ram) ram = `${r1}GB`;
        const normU2 = u2 ? (u2.toUpperCase().startsWith('T') ? 'TB' : 'GB') : 'GB';
        if (!rom) rom = `${r2}${normU2}`;
        return ' ';
      }
      return full;
    }
  );

  // Pattern 3: Standalone "6GB RAM" / "6G RAM" or "128GB ROM" / "256GB Storage"
  working = working.replace(/(\d{1,2}\s*(?:GB|G))\s*RAM/gi, (_m, r1) => {
    if (!ram) ram = r1.replace(/G$/i, 'GB');
    return ' ';
  });
  working = working.replace(/(\d{1,4}\s*(?:GB|G|TB|T))\s*(?:ROM|STORAGE)/gi, (_m, r2) => {
    if (!rom) rom = r2.replace(/G$/i, 'GB').replace(/T$/i, 'TB');
    return ' ';
  });

  // Pattern 4: Standalone "6 128" (common mobile shorthand like "Samsung A15 6 128")
  working = working.replace(
    /(?:^|\s)(2|3|4|6|8|12|16|24|32)\s+(32|64|128|256|512)(?=$|\s|[,•·|)])/g,
    (_m, r1, r2) => {
      if (!ram) ram = `${r1}GB`;
      if (!rom) rom = `${r2}GB`;
      return ' ';
    }
  );

  // Pattern 5: Standalone "128GB" / "256GB" / "512GB" / "1TB" (when clearly storage)
  working = working.replace(/(?:^|[\s,•·|(])(32|64|128|256|512)\s*(?:GB|G)(?=$|[\s,•·|)])/gi, (_m, r2) => {
    if (!rom) rom = `${r2}GB`;
    return ' ';
  });
  working = working.replace(/(?:^|[\s,•·|(])(1|2)\s*(?:TB|T)(?=$|[\s,•·|)])/gi, (_m, r2) => {
    if (!rom) rom = `${r2}TB`;
    return ' ';
  });

  // Pattern 6: Standalone small GB token when RAM is still missing (e.g. "Samsung A15 6GB")
  if (!ram) {
    working = working.replace(
      /(?:^|[\s,•·|(])(2|3|4|6|8|12|16|24)\s*(?:GB|G)(?=$|[\s,•·|)])/gi,
      (_m, r1) => {
        if (!ram) ram = `${r1}GB`;
        return ' ';
      }
    );
  }

  return { ram, rom, cleaned: working };
}

export function extractRamRomFromRow(
  row: Record<string, any> | null | undefined
): { ram: string; rom: string } {
  if (!row || typeof row !== 'object') return { ram: '', rom: '' };
  let ram = '';
  let rom = '';

  const pickVal = (raw: unknown): string => {
    if (raw === undefined || raw === null) return '';
    if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return String(raw);
    if (typeof raw === 'string') return raw.trim();
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      const obj = raw as Record<string, unknown>;
      const inner = obj.value ?? obj.val ?? obj.label ?? obj.name ?? obj.size ?? obj.capacity;
      if (typeof inner === 'string' || typeof inner === 'number') return String(inner).trim();
    }
    return '';
  };

  const assignRam = (val: unknown) => {
    if (ram) return;
    const s = pickVal(val);
    if (!s || /^(?:null|undefined|n\/?a|none|-+)$/i.test(s)) return;
    const ascii = toAsciiDigits(s).replace(/জিবি|জ\.বি/gi, 'GB').replace(/এমবি/gi, 'MB').trim();
    // If someone stored "6/128GB" inside the ram field, split both
    const splitSpec = extractRamRomFromText(ascii);
    if (splitSpec.ram) ram = normalizeMemToken(splitSpec.ram);
    if (splitSpec.rom && !rom) rom = normalizeMemToken(splitSpec.rom);
    if (!ram && /\d/.test(ascii)) {
      const m = ascii.match(/^(\d{1,5})\s*(GB|G|TB|MB)?$/i);
      if (m) {
        const n = Number(m[1]);
        const unit = (m[2] || '').toUpperCase();
        if (unit === 'MB' && n >= 1024 && n % 1024 === 0) {
          ram = `${n / 1024}GB`;
        } else if (!unit && n >= 1024 && n % 1024 === 0 && n <= 65536) {
          ram = `${n / 1024}GB`;
        } else if (n >= 1 && n <= 64) {
          ram = `${n}${unit === 'MB' || unit === 'TB' ? unit : 'GB'}`;
        }
      }
    }
  };

  const assignRom = (val: unknown) => {
    if (rom) return;
    const s = pickVal(val);
    if (!s || /^(?:null|undefined|n\/?a|none|-+)$/i.test(s)) return;
    const ascii = toAsciiDigits(s).replace(/জিবি|জ\.বি/gi, 'GB').replace(/টিবি/gi, 'TB').trim();
    const splitSpec = extractRamRomFromText(ascii);
    if (splitSpec.ram && !ram) ram = normalizeMemToken(splitSpec.ram);
    if (splitSpec.rom) rom = normalizeMemToken(splitSpec.rom);
    if (!rom && /\d/.test(ascii)) {
      const m = ascii.match(/^(\d{1,4})\s*(GB|G|TB|T|MB)?$/i);
      if (m) {
        const n = Number(m[1]);
        const u = m[2] ? (m[2].toUpperCase().startsWith('T') ? 'TB' : m[2].toUpperCase() === 'MB' ? 'MB' : 'GB') : n <= 4 ? 'TB' : 'GB';
        rom = `${m[1]}${u}`;
      }
    }
  };

  const assignCombined = (val: unknown) => {
    if (ram && rom) return;
    const s = pickVal(val);
    if (!s) return;
    const spec = extractRamRomFromText(s);
    if (spec.ram && !ram) ram = normalizeMemToken(spec.ram);
    if (spec.rom && !rom) rom = normalizeMemToken(spec.rom);
  };

  const isRamKeyName = (key: string): boolean => {
    const low = key.trim().toLowerCase().replace(/[\u200B-\u200D\uFEFF]/g, '');
    if (/program|frame|param|diagram|telegram|instagram|brand|camera|panorama|scram/.test(low)) {
      return false;
    }
    if (/র[যয়]্যাম|র্যাম|রেম/.test(low)) return true;
    return /(?:^|[^a-z])ram(?:$|[^a-z]|gb|mb|tb|size|val|value|info|spec|cap|capacity|mem|memory|str|text|label|num)/.test(
      low
    );
  };

  const isRomKeyName = (key: string): boolean => {
    const low = key.trim().toLowerCase().replace(/[\u200B-\u200D\uFEFF]/g, '');
    if (/from|promo|chrom|brom/.test(low)) return false;
    if (/রোম|রম|স্টোরেজ/.test(low)) return true;
    return /(?:^|[^a-z])(?:rom|storage|internal_storage|internal_memory|hdd|ssd)(?:$|[^a-z]|gb|tb|size|val|value|info|spec|cap|capacity|mem|memory|str|text|label|num)/.test(
      low
    );
  };

  // 0. Check key-value spec pair objects like { key: "RAM", value: "8GB" } or { name: "ROM", val: "128GB" }
  const pairLabel = String(row.key ?? row.name ?? row.label ?? row.title ?? row.attribute ?? '').trim();
  const pairVal = row.value ?? row.val ?? row.data ?? row.content;
  if (pairLabel && pairVal !== undefined && pairVal !== null) {
    if (isRamKeyName(pairLabel)) assignRam(pairVal);
    if (isRomKeyName(pairLabel)) assignRom(pairVal);
  }

  // 1. Dynamic case-insensitive scan of ALL keys in row for RAM / ROM
  for (const [k, v] of Object.entries(row)) {
    if (v === undefined || v === null || v === '') continue;
    const low = k.toLowerCase();
    // Combined ram_rom / ramAndRom keys
    if (/ram.?rom|ram.?and.?rom/.test(low)) {
      assignCombined(v);
      continue;
    }
    if (isRamKeyName(k)) assignRam(v);
    if (isRomKeyName(k)) assignRom(v);
  }

  // 2. Direct RAM keys (explicit backup for numeric edge cases)
  for (const k of [
    'ram',
    'ram_gb',
    'ramGb',
    'ram_size',
    'ramSize',
    'memory_ram',
    'memoryRam',
    'ram_capacity',
    'ramCapacity',
    'ram_value',
    'device_ram',
    'phone_ram',
    'product_ram',
    'ram_label',
    'ram_info',
    'ram_text',
    'ram_mb',
    'mem_ram',
  ]) {
    assignRam(row[k]);
  }

  // 3. Direct ROM / Storage keys
  for (const k of [
    'rom',
    'storage',
    'rom_gb',
    'romGb',
    'storage_gb',
    'storageGb',
    'internal_storage',
    'internalStorage',
    'internal_memory',
    'internalMemory',
    'memory_rom',
    'memoryRom',
    'rom_size',
    'romSize',
    'storage_size',
    'storageSize',
    'storage_capacity',
    'rom_capacity',
    'device_rom',
    'device_storage',
    'product_rom',
    'disk',
    'rom_label',
    'storage_label',
  ]) {
    assignRom(row[k]);
  }

  // 4. Combined RAM/ROM keys (including arrays like ["8GB", "128GB"])
  for (const k of [
    'ram_rom',
    'ramRom',
    'ram_and_rom',
    'memory',
    'capacity',
    'variant',
    'variant_name',
    'variantName',
    'configuration',
    'config',
    'spec',
    'specification',
    'sku_variant',
    'size',
  ]) {
    const val = row[k];
    if (Array.isArray(val)) {
      val.forEach((item) => assignCombined(item));
    } else {
      assignCombined(val);
    }
  }

  // 5. Nested JSON objects & variant arrays
  for (const k of [
    'specs',
    'specifications',
    'attributes',
    'meta',
    'metadata',
    'details',
    'extra',
    'extras',
    'options',
    'variants',
    'product_variants',
    'color_variants',
    'stock_variants',
    'variant_list',
    'info',
    'properties',
    'custom_fields',
    'color_stocks',
    'colors',
  ]) {
    let val = row[k];
    if (!val) continue;
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        try {
          val = JSON.parse(trimmed);
        } catch {
          assignCombined(trimmed);
          val = null;
        }
      } else {
        assignCombined(trimmed);
        val = null;
      }
    }
    if (Array.isArray(val)) {
      for (const entry of val) {
        if (entry && typeof entry === 'object') {
          const nested = extractRamRomFromRow(entry as Record<string, any>);
          if (nested.ram && !ram) ram = nested.ram;
          if (nested.rom && !rom) rom = nested.rom;
        } else if (typeof entry === 'string') {
          assignCombined(entry);
        }
        if (ram && rom) break;
      }
    } else if (val && typeof val === 'object') {
      const nested = extractRamRomFromRow(val as Record<string, any>);
      if (nested.ram && !ram) ram = nested.ram;
      if (nested.rom && !rom) rom = nested.rom;
    }
    if (ram && rom) break;
  }

  // 6. Fallback text fields (name, model, title, description, notes)
  if (!ram || !rom) {
    for (const k of [
      'name',
      'product_name',
      'item_name',
      'title',
      'model',
      'model_name',
      'description',
      'notes',
      'note',
      'remark',
      'remarks',
    ]) {
      assignCombined(row[k]);
      if (ram && rom) break;
    }
  }

  // Final safety sweep: inspect any remaining string/object value containing "ram" / "র‍্যাম"
  if (!ram) {
    for (const [, v] of Object.entries(row)) {
      if (typeof v === 'string' && /ram|র[যয়]্যাম|র্যাম|রেম/i.test(v)) {
        const sp = extractRamRomFromText(v);
        if (sp.ram) {
          ram = normalizeMemToken(sp.ram);
          if (!rom && sp.rom) rom = normalizeMemToken(sp.rom);
          break;
        }
      }
    }
  }

  return { ram, rom };
}

export function parseProductDisplay(
  product:
    | (Pick<Product, 'name' | 'ram' | 'rom' | 'colors'> & Partial<Pick<Product, 'model' | 'notes'>>)
    | null
    | undefined
): ParsedProductDisplay {
  const originalName = String(product?.name || '').trim();
  let ram = String(product?.ram || '').trim();
  let rom = String(product?.rom || '').trim();
  const colors = splitColorValues(product?.colors || []);
  const colorSet = new Set(colors.map((c) => c.toLowerCase()));

  const addColor = (clr: string) => {
    const clean = clr.trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (colorSet.has(key)) return;
    colorSet.add(key);
    colors.push(clean);
  };

  // Step 1: Remove ALL parenthesized/bracketed spec/color groups (e.g., "(6/128GB)", "(Black, Blue)", "(6GB RAM 128GB ROM)")
  let workingName = originalName.replace(/\s*([(\[])([^)\]]*)([)\]])\s*/g, (_full, _open, inner) => {
    const innerStr = String(inner || '').trim();
    if (!innerStr) return ' ';

    // Extract any RAM/ROM from bracket content
    const spec = extractRamRomFromText(innerStr);
    if (spec.ram && !ram) ram = spec.ram;
    if (spec.rom && !rom) rom = spec.rom;

    // Extract any colors from bracket content
    const tokens = spec.cleaned
      .split(/[,;|•·/&\n]+|\s+-\s+/)
      .map((t) => t.trim())
      .filter(Boolean);
    for (const tok of tokens) {
      if (isKnownColorToken(tok) || colorSet.has(tok.toLowerCase())) {
        addColor(tok);
      }
    }

    // Remove the bracketed segment so no bracketed specs/colors stay next to the product name
    return ' ';
  });

  // Step 2: Extract & remove inline un-bracketed RAM/ROM anywhere in the name
  const inlineSpec = extractRamRomFromText(workingName);
  if (inlineSpec.ram && !ram) ram = inlineSpec.ram;
  if (inlineSpec.rom && !rom) rom = inlineSpec.rom;
  workingName = inlineSpec.cleaned;

  // Step 3: Remove trailing/separated color tokens from the name (e.g. "Samsung A15 - Black, Blue" or "Samsung A15 Black")
  // First check segments after explicit separators (-, •, ·, |, /, ,)
  const sepParts = workingName.split(/\s*(?:[-–—•·|]|,\s*)\s*/).filter(Boolean);
  if (sepParts.length > 1) {
    const kept: string[] = [sepParts[0]];
    for (let i = 1; i < sepParts.length; i++) {
      const seg = sepParts[i].trim();
      const subTokens = seg.split(/[,/&\s]+/).filter(Boolean);
      const isAllColors =
        subTokens.length > 0 &&
        subTokens.every((t) => isKnownColorToken(t) || colorSet.has(t.toLowerCase()));
      if (isAllColors || isKnownColorToken(seg) || colorSet.has(seg.toLowerCase())) {
        seg
          .split(/[,/&]+/)
          .map((t) => t.trim())
          .filter(Boolean)
          .forEach((t) => addColor(t));
      } else {
        kept.push(seg);
      }
    }
    workingName = kept.join(' - ');
  }

  // Also strip trailing space-separated known color words (or colors already listed in product.colors)
  const words = workingName.split(/\s+/).filter(Boolean);
  while (words.length > 1) {
    const last = words[words.length - 1].replace(/^[,/•·|-]+|[,/•·|-]+$/g, '').trim();
    if (!last) {
      words.pop();
      continue;
    }
    if (isKnownColorToken(last) || colorSet.has(last.toLowerCase())) {
      addColor(last);
      words.pop();
    } else {
      break;
    }
  }
  workingName = words.join(' ');

  // Clean leftover stray separators and double spaces
  workingName = workingName
    .replace(/^[\s\-–—•·|/,;:]+|[\s\-–—•·|/,;:]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  // Step 4: If RAM/ROM still missing, inspect model/notes as fallback
  if ((!ram || !rom) && (product?.model || product?.notes)) {
    const fallbackSpec = extractRamRomFromText(`${product?.model || ''} ${product?.notes || ''}`);
    if (fallbackSpec.ram && !ram) ram = fallbackSpec.ram;
    if (fallbackSpec.rom && !rom) rom = fallbackSpec.rom;
  }

  const ramLabel = normalizeMemToken(ram);
  const romLabel = normalizeMemToken(rom);

  return {
    displayName: workingName || originalName || 'Unnamed Product',
    ramLabel,
    romLabel,
    colors,
    hasRamRom: Boolean(ramLabel || romLabel),
  };
}

function getColorStocksStorageKey(userId?: string): string {
  return `hisabnexa_color_stocks_${userId || 'default'}`;
}

export function normalizeColorStocksMap(raw: unknown): Record<string, number> | undefined {
  if (!raw) return undefined;
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    try {
      obj = JSON.parse(trimmed);
    } catch {
      return undefined;
    }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return undefined;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const color = String(k || '').trim();
    if (!color) continue;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) continue;
    out[color] = Math.round(n * 1000) / 1000;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function loadProductColorStocksMap(userId?: string): Record<string, Record<string, number>> {
  try {
    const raw = localStorage.getItem(getColorStocksStorageKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const result: Record<string, Record<string, number>> = {};
    for (const [prodId, mapVal] of Object.entries(parsed)) {
      const normalized = normalizeColorStocksMap(mapVal);
      if (normalized) result[prodId] = normalized;
    }
    return result;
  } catch {
    return {};
  }
}

export function saveProductColorStocks(
  productId: string,
  colorStocks: Record<string, number> | undefined,
  userId?: string
): void {
  if (!productId) return;
  try {
    const current = loadProductColorStocksMap(userId);
    const cleaned = normalizeColorStocksMap(colorStocks);
    if (cleaned) {
      current[productId] = cleaned;
    } else {
      delete current[productId];
    }
    localStorage.setItem(getColorStocksStorageKey(userId), JSON.stringify(current));
  } catch {
    // ignore storage quota errors
  }
}

export function removeProductColorStocks(productId: string, userId?: string): void {
  if (!productId) return;
  try {
    const current = loadProductColorStocksMap(userId);
    if (productId in current) {
      delete current[productId];
      localStorage.setItem(getColorStocksStorageKey(userId), JSON.stringify(current));
    }
  } catch {
    // ignore
  }
}

function sumColorStocksMap(map: Record<string, number> | undefined): number {
  if (!map) return 0;
  let total = 0;
  for (const v of Object.values(map)) {
    const n = Number(v);
    if (Number.isFinite(n) && n > 0) total += n;
  }
  return Math.round(total * 1000) / 1000;
}

function zeroColorStocksMap(map: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const k of Object.keys(map)) {
    out[k] = 0;
  }
  return out;
}

export function mergeProductColorStocks(products: Product[], userId?: string): Product[] {
  const cached = loadProductColorStocksMap(userId);
  return products.map((p) => {
    const fromRow = normalizeColorStocksMap(p.colorStocks);
    const totalStock = Number(p.stockQty);
    if (fromRow) {
      if (Number.isFinite(totalStock) && totalStock <= 0 && sumColorStocksMap(fromRow) > 0) {
        return { ...p, colorStocks: zeroColorStocksMap(fromRow) };
      }
      return { ...p, colorStocks: fromRow };
    }
    const fromCache = cached[p.id];
    if (fromCache) {
      if (Number.isFinite(totalStock) && totalStock <= 0) {
        return { ...p, colorStocks: zeroColorStocksMap(fromCache) };
      }
      // Do not resurrect stale cached color quantities after a mobile sale reduced stockQty
      if (Number.isFinite(totalStock) && sumColorStocksMap(fromCache) > totalStock + 0.001) {
        return p;
      }
      return { ...p, colorStocks: fromCache };
    }
    return p;
  });
}

export function reconcileProductColorStocksWithSales(
  products: Product[],
  invoices: SaleInvoice[]
): Product[] {
  if (!products.length) return products;
  // Index sold quantities per product + normalized color (newest first)
  const sortedSales = [...invoices].sort((a, b) => {
    const tb = new Date(b.createdAt || b.saleDate).getTime() || 0;
    const ta = new Date(a.createdAt || a.saleDate).getTime() || 0;
    return tb - ta;
  });
  const salesByProductId = new Map<string, Array<{ variant: string; qty: number }>>();
  for (const inv of sortedSales) {
    for (const it of inv.items || []) {
      const pid = String(it.productId || '').trim().toLowerCase();
      const qty = Number(it.qty) || 0;
      if (!pid || qty <= 0 || !it.variant) continue;
      const list = salesByProductId.get(pid) || [];
      list.push({ variant: String(it.variant), qty });
      salesByProductId.set(pid, list);
    }
  }

  return products.map((p) => {
    const map = normalizeColorStocksMap(p.colorStocks);
    if (!map) return p;
    const totalStock = Number(p.stockQty);
    if (!Number.isFinite(totalStock)) return { ...p, colorStocks: map };
    const currentSum = sumColorStocksMap(map);
    if (totalStock <= 0) {
      return currentSum > 0 ? { ...p, colorStocks: zeroColorStocksMap(map) } : { ...p, colorStocks: map };
    }
    if (currentSum <= totalStock + 0.001) {
      return { ...p, colorStocks: map };
    }
    // Excess exists (e.g. mobile sale decremented stock_qty from 2 -> 1 without updating color_stocks).
    // Deduct excess from the matching color(s) recorded on recent sales invoices.
    let excess = Math.round((currentSum - totalStock) * 1000) / 1000;
    const updated: Record<string, number> = { ...map };
    const colorKeys = Object.keys(updated);
    const sales = salesByProductId.get(String(p.id || '').trim().toLowerCase()) || [];
    for (const sale of sales) {
      if (excess <= 0.001) break;
      const extracted = extractColorFromVariant(sale.variant, colorKeys)
        .split(/[,]+/)[0]
        ?.trim()
        .toLowerCase();
      if (!extracted) continue;
      const matchedKey = colorKeys.find((k) => k.trim().toLowerCase() === extracted);
      if (!matchedKey) continue;
      const avail = Number(updated[matchedKey]) || 0;
      if (avail <= 0) continue;
      const deduct = Math.min(avail, sale.qty, excess);
      updated[matchedKey] = Math.max(0, Math.round((avail - deduct) * 1000) / 1000);
      excess = Math.round((excess - deduct) * 1000) / 1000;
    }
    return { ...p, colorStocks: updated };
  });
}

function getColorImeisStorageKey(userId?: string): string {
  return `hisabnexa_color_imeis_${userId || 'default'}`;
}

export function normalizeColorImeisMap(raw: unknown): Record<string, string[]> | undefined {
  if (!raw) return undefined;
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    try {
      obj = JSON.parse(trimmed);
    } catch {
      return undefined;
    }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return undefined;
  const out: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const color = String(k || '').trim();
    if (!color) continue;
    let list: string[] = [];
    if (Array.isArray(v)) {
      list = v.map((item) => String(item ?? '').trim()).filter(Boolean);
    } else if (typeof v === 'string') {
      list = v
        .split(/[,;\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);
    }
    if (list.length > 0) {
      out[color] = Array.from(new Set(list));
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function loadProductColorImeisMap(userId?: string): Record<string, Record<string, string[]>> {
  try {
    const raw = localStorage.getItem(getColorImeisStorageKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const result: Record<string, Record<string, string[]>> = {};
    for (const [prodId, mapVal] of Object.entries(parsed)) {
      const normalized = normalizeColorImeisMap(mapVal);
      if (normalized) result[prodId] = normalized;
    }
    return result;
  } catch {
    return {};
  }
}

export function saveProductColorImeis(
  productId: string,
  colorImeis: Record<string, string[]> | undefined,
  userId?: string
): void {
  if (!productId) return;
  try {
    const current = loadProductColorImeisMap(userId);
    const cleaned = normalizeColorImeisMap(colorImeis);
    if (cleaned) {
      current[productId] = cleaned;
    } else {
      delete current[productId];
    }
    localStorage.setItem(getColorImeisStorageKey(userId), JSON.stringify(current));
  } catch {
    // ignore storage quota errors
  }
}

export function removeProductColorImeis(productId: string, userId?: string): void {
  if (!productId) return;
  try {
    const current = loadProductColorImeisMap(userId);
    if (productId in current) {
      delete current[productId];
      localStorage.setItem(getColorImeisStorageKey(userId), JSON.stringify(current));
    }
  } catch {
    // ignore
  }
}

export function mergeProductColorImeis(products: Product[], userId?: string): Product[] {
  const cached = loadProductColorImeisMap(userId);
  if (!Object.keys(cached).length) return products;
  return products.map((p) => {
    const fromRow = normalizeColorImeisMap(p.colorImeis);
    if (fromRow) return { ...p, colorImeis: fromRow };
    const fromCache = cached[p.id];
    if (fromCache) return { ...p, colorImeis: fromCache };
    return p;
  });
}

export function getColorImeis(
  product: Pick<Product, 'colorImeis'> | null | undefined,
  color: string
): string[] {
  const map = product?.colorImeis;
  if (!map || !color) return [];
  const target = color.trim().toLowerCase();
  for (const [k, v] of Object.entries(map)) {
    if (k.trim().toLowerCase() === target && Array.isArray(v)) {
      return v.map((s) => String(s || '').trim()).filter(Boolean);
    }
  }
  return [];
}

export function getColorStockQty(
  product: (Pick<Product, 'colorStocks'> & { stockQty?: number }) | null | undefined,
  color: string
): number | undefined {
  const map = product?.colorStocks;
  if (!map || !color) return undefined;
  const target = color.trim().toLowerCase();
  const totalStock = product?.stockQty;
  const hasFiniteTotal = typeof totalStock === 'number' && Number.isFinite(totalStock);
  if (hasFiniteTotal) {
    if (totalStock <= 0) {
      const hasKey = Object.keys(map).some((k) => k.trim().toLowerCase() === target);
      return hasKey ? 0 : undefined;
    }
    // Never display contradictory per-color counts when their sum exceeds total stockQty
    if (sumColorStocksMap(map) > totalStock + 0.001) {
      return undefined;
    }
  }
  for (const [k, v] of Object.entries(map)) {
    if (k.trim().toLowerCase() === target) {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(0, Math.round(n * 1000) / 1000) : undefined;
    }
  }
  return undefined;
}

export function parseColorStockPairsFromString(
  raw: unknown,
  requireKnownColor = false
): Record<string, number> | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('{') || trimmed.startsWith('[')) return undefined;

  const out: Record<string, number> = {};
  const unitSuffix = '(?:pcs?|pieces?|qty|units?|পিস|টি|টা)?';
  const segments = trimmed.split(/[\n,;|•·]+/).map((s) => s.trim()).filter(Boolean);

  for (const seg of segments) {
    // Strip optional leading list numbering like "1. " or "১) "
    const cleanSeg = seg.replace(/^[0-9০-৯]+[.)]\s*/, '').trim();
    if (!cleanSeg) continue;

    // Pattern A: "Black: 5", "Black - 5 pcs", "Black = 5", "কালো: ৫ পিস"
    let match = cleanSeg.match(
      new RegExp(`^([^:=\\-–—()\\d][^:=\\-–—()]{0,28}?)\\s*[:=\\-–—]+\\s*([0-9০-৯]+(?:\\.[0-9০-৯]+)?)\\s*${unitSuffix}$`, 'i')
    );
    // Pattern B: "Black (5)", "Black (5 pcs)"
    if (!match) {
      match = cleanSeg.match(
        new RegExp(`^([^:=\\-–—()\\d][^:=\\-–—()]{0,28}?)\\s*\\(\\s*([0-9০-৯]+(?:\\.[0-9০-৯]+)?)\\s*${unitSuffix}\\s*\\)$`, 'i')
      );
    }
    // Pattern C: "Black 5 pcs" / "Black 5 পিস" (only when explicit unit suffix is present)
    if (!match) {
      match = cleanSeg.match(
        /^([^:=\-–—()\d][^:=\-–—()]{0,28}?)\s+([0-9০-৯]+(?:\.[0-9০-৯]+)?)\s*(?:pcs?|pieces?|qty|units?|পিস|টি|টা)$/i
      );
    }
    if (!match) continue;

    const rawColor = match[1].replace(/^(?:color|colour|কালার|রঙ)\s*[:=-]?\s*/i, '').trim();
    if (!rawColor || rawColor.length > 28) continue;
    if (/^\d+\s*(?:GB|TB|MB|RAM|ROM)?$/i.test(toAsciiDigits(rawColor))) continue;
    if (requireKnownColor && !isKnownColorToken(rawColor)) continue;
    if (/^(?:ram|rom|storage|qty|quantity|total|price|sku|imei|sn|serial|model|brand|id|sl|no)$/i.test(rawColor)) {
      continue;
    }

    const n = Number(toAsciiDigits(match[2]));
    if (!Number.isFinite(n) || n < 0) continue;
    out[rawColor] = Math.round(n * 1000) / 1000;
  }

  return Object.keys(out).length > 0 ? out : undefined;
}

export function extractColorStocksFromRow(row: Record<string, any> | null | undefined): Record<string, number> | undefined {
  if (!row || typeof row !== 'object') return undefined;
  // 1. Direct map columns (JSON object or JSON string)
  const mapKeys = [
    'color_stocks',
    'colorStocks',
    'color_stock',
    'colorStock',
    'colors_stock',
    'colorsStock',
    'variant_stocks',
    'variantStocks',
    'variants_stock',
    'colour_stocks',
    'colourStocks',
    'stock_by_color',
    'stockByColor',
    'color_quantities',
    'colorQuantities',
    'color_qty',
    'colorQty',
    'color_counts',
    'colorCounts',
    'color_map',
    'colorMap',
    'color_inventory',
    'colorInventory',
    'stock_details',
    'stockDetails',
    'stock_breakdown',
    'stockBreakdown',
    'variant_quantities',
    'variantQuantities',
  ];
  for (const key of mapKeys) {
    const rawVal = row[key];
    if (!rawVal) continue;
    const parsed = normalizeColorStocksMap(rawVal);
    if (parsed) return parsed;
    if (typeof rawVal === 'string') {
      const fromStr = parseColorStockPairsFromString(rawVal, false);
      if (fromStr) return fromStr;
    }
  }

  // 2. Object arrays or nested maps inside colors / variants / color_variants / options / attributes / meta
  const out: Record<string, number> = {};
  const keyLookup = new Map<string, string>();
  const addQty = (rawColor: unknown, rawQty: unknown) => {
    const color = String(rawColor || '').trim();
    if (!color) return;
    if (/^\d+\s*(?:GB|TB|MB|RAM|ROM)?$/i.test(toAsciiDigits(color))) return;
    if (rawQty === undefined || rawQty === null || rawQty === '') return;
    const n = Number(toAsciiDigits(String(rawQty)));
    if (!Number.isFinite(n) || n < 0) return;
    const low = color.toLowerCase();
    const existingKey = keyLookup.get(low);
    if (existingKey) {
      out[existingKey] = Math.round((out[existingKey] + n) * 1000) / 1000;
    } else {
      keyLookup.set(low, color);
      out[color] = Math.round(n * 1000) / 1000;
    }
  };
  const addEntry = (entry: any) => {
    if (typeof entry === 'string') {
      const pair = parseColorStockPairsFromString(entry, false);
      if (pair) {
        Object.entries(pair).forEach(([k, v]) => addQty(k, v));
      }
      return;
    }
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return;
    const rawColor =
      entry.color ??
      entry.colour ??
      entry.color_name ??
      entry.colorName ??
      entry.colour_name ??
      entry.variant_name ??
      entry.variantName ??
      entry.name ??
      entry.label ??
      entry.title ??
      entry.value ??
      '';
    const rawQty =
      entry.stock ??
      entry.stock_qty ??
      entry.stockQty ??
      entry.current_stock ??
      entry.currentStock ??
      entry.remaining_stock ??
      entry.remaining_qty ??
      entry.qty ??
      entry.quantity ??
      entry.available_qty ??
      entry.availableQty ??
      entry.in_stock ??
      entry.inStock ??
      entry.on_hand ??
      entry.total_stock ??
      entry.pcs ??
      entry.pieces ??
      entry.piece ??
      entry.count ??
      entry.balance ??
      entry.amount;
    addQty(rawColor, rawQty);
  };

  for (const arrKey of [
    'colors',
    'colours',
    'color',
    'colour',
    'variants',
    'product_variants',
    'color_variants',
    'colorVariants',
    'available_colors',
    'stock_variants',
    'stock_items',
    'stock_entries',
    'color_list',
    'colorList',
    'variant_list',
    'options',
    'attributes',
    'specs',
    'details',
    'meta',
    'metadata',
  ]) {
    let val = row[arrKey];
    if (!val) continue;
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
        try {
          val = JSON.parse(trimmed);
        } catch {
          val = null;
        }
      } else {
        const isColorField = /color|colour/i.test(arrKey);
        const fromStr = parseColorStockPairsFromString(trimmed, !isColorField);
        if (fromStr) {
          Object.entries(fromStr).forEach(([k, v]) => addQty(k, v));
        }
        val = null;
      }
    }
    if (Array.isArray(val)) {
      val.forEach(addEntry);
    } else if (val && typeof val === 'object') {
      // Check if meta/details wraps color_stocks inside
      for (const mk of mapKeys) {
        if ((val as any)[mk]) {
          const inner = normalizeColorStocksMap((val as any)[mk]);
          if (inner) Object.entries(inner).forEach(([k, v]) => addQty(k, v));
        }
      }
      if (Object.keys(out).length === 0) {
        const nestedMap = normalizeColorStocksMap(val);
        if (nestedMap) {
          Object.entries(nestedMap).forEach(([k, v]) => addQty(k, v));
        }
      }
    }
  }

  if (Object.keys(out).length > 0) return out;

  // 3. Conservative fallback: explicit "Black: 5" / "Blue - 3 pcs" lines inside notes or description
  for (const textKey of ['notes', 'note', 'description', 'remark', 'remarks']) {
    const parsed = parseColorStockPairsFromString(row[textKey], true);
    if (parsed) return parsed;
  }

  return undefined;
}

export function getMergedProductColors(
  product: Pick<Product, 'name' | 'ram' | 'rom' | 'colors' | 'colorStocks'> | null | undefined
): string[] {
  if (!product) return [];
  const parsed = parseProductDisplay(product).colors;
  const seen = new Set(parsed.map((c) => c.trim().toLowerCase()));
  const out = [...parsed];
  if (product.colorStocks && typeof product.colorStocks === 'object') {
    for (const k of Object.keys(product.colorStocks)) {
      const clean = k.trim();
      if (!clean) continue;
      const low = clean.toLowerCase();
      if (seen.has(low)) continue;
      seen.add(low);
      out.push(clean);
    }
  }
  return out;
}

export function extractColorFromVariant(variant: string | undefined, knownColors: string[] = []): string {
  const raw = String(variant || '').trim();
  if (!raw) return '';

  // Remove RAM/ROM segments from variant text so only color remains
  const stripped = extractRamRomFromText(raw).cleaned;
  const tokens = stripped
    .split(/[,;|•·/\n&]+|\s+-\s+/)
    .map((t) => t.replace(/^(?:color|colour|কালার|রঙ)\s*[:=-]?\s*/i, '').trim())
    .filter(Boolean);

  const knownLower = new Set(knownColors.map((c) => c.trim().toLowerCase()));
  const matched = tokens.filter((t) => isKnownColorToken(t) || knownLower.has(t.toLowerCase()));
  if (matched.length > 0) return matched.join(', ');

  // Fallback: return non-empty leftover tokens that don't look like pure numbers/RAM/ROM
  const fallback = tokens.filter((t) => !/^\d+\s*(?:GB|TB|MB|RAM|ROM)?$/i.test(toAsciiDigits(t)));
  return fallback.join(', ');
}

export function adjustProductColorStocks(
  colorStocks: Record<string, number> | undefined,
  variantOrColor: string | undefined,
  deltaQty: number
): Record<string, number> | undefined {
  if (!colorStocks || !Object.keys(colorStocks).length || !variantOrColor || !deltaQty) {
    return colorStocks;
  }
  const colorKeys = Object.keys(colorStocks);
  const targetColor = extractColorFromVariant(variantOrColor, colorKeys)
    .split(/[,]+/)[0]
    ?.trim()
    .toLowerCase();
  if (!targetColor) return colorStocks;

  const matchedKey = colorKeys.find((k) => k.trim().toLowerCase() === targetColor);
  if (!matchedKey) return colorStocks;

  const nextVal = Math.max(0, Math.round(((Number(colorStocks[matchedKey]) || 0) + deltaQty) * 1000) / 1000);
  return { ...colorStocks, [matchedKey]: nextVal };
}

export interface InvoiceItemDisplayDetails {
  displayName: string;
  ramLabel: string;
  romLabel: string;
  colorLabel: string;
  extraMeta: string[];
}

export function extractInvoiceItemDetails(
  item: {
    name?: string;
    productName?: string;
    brand?: string;
    model?: string;
    variant?: string;
    color?: string;
    ram?: string;
    rom?: string;
    imeiOrSerial?: string;
    sku?: string;
  },
  linkedProduct?: Product | null
): InvoiceItemDisplayDetails {
  const rawName = String(item.name || item.productName || '').trim();
  const parsedName = parseProductDisplay({
    name: rawName,
    ram: item.ram || linkedProduct?.ram || '',
    rom: item.rom || linkedProduct?.rom || '',
    model: item.model || linkedProduct?.model || '',
    notes: linkedProduct?.notes || '',
    colors: item.color ? splitColorValues(item.color) : linkedProduct?.colors || [],
  });

  // Also parse variant field for RAM/ROM/color if present (common on sale invoices)
  let ramLabel = parsedName.ramLabel;
  let romLabel = parsedName.romLabel;
  let colorLabel = '';

  const variantStr = String(item.variant || '').trim();
  if (variantStr) {
    const variantSpec = extractRamRomFromText(variantStr);
    if (variantSpec.ram && !ramLabel) ramLabel = normalizeMemToken(variantSpec.ram);
    if (variantSpec.rom && !romLabel) romLabel = normalizeMemToken(variantSpec.rom);
    colorLabel = extractColorFromVariant(variantStr, parsedName.colors);
  }

  // If explicit color field exists (stock invoice), prefer it
  if (!colorLabel && item.color) {
    const cleaned = splitColorValues(item.color);
    if (cleaned.length > 0) colorLabel = cleaned.join(', ');
  }

  // If name itself contained extracted colors and no variant/color override, use those
  if (!colorLabel && !variantStr && parsedName.colors.length > 0) {
    // Only display colors extracted from the item itself or explicit item.color
    const ownColors = parseProductDisplay({
      name: rawName,
      ram: '',
      rom: '',
      colors: [],
    }).colors;
    if (ownColors.length > 0) colorLabel = ownColors.join(', ');
  }

  const extraMeta: string[] = [];
  if (item.imeiOrSerial) extraMeta.push(`IMEI/SN: ${item.imeiOrSerial}`);
  if (item.sku) extraMeta.push(`SKU: ${item.sku}`);

  return {
    displayName: parsedName.displayName,
    ramLabel,
    romLabel,
    colorLabel,
    extraMeta,
  };
}

export interface ColorStockEntry {
  color: string;
  qty?: number;
}

export function getStockItemColorEntries(
  item: Pick<StockPurchaseItem, 'color' | 'colorStocks' | 'qty' | 'productName' | 'ram' | 'rom'>,
  linkedProduct?: Product | null
): ColorStockEntry[] {
  const itemPairs =
    normalizeColorStocksMap(item.colorStocks) ??
    parseColorStockPairsFromString(item.color, false);
  const prodStocks = normalizeColorStocksMap(linkedProduct?.colorStocks);

  const mergedColors: string[] = [];
  const seen = new Set<string>();
  const addColor = (raw: string) => {
    // Strip trailing ": 5" / "- 5 pcs" / "(5)" if present when adding display label
    const clean = String(raw || '')
      .replace(/^[0-9০-৯]+[.)]\s*/, '')
      .replace(/\s*(?:[:=\-–—]+\s*[0-9০-৯]+.*|\(\s*[0-9০-৯]+.*\))$/, '')
      .trim();
    if (!clean) return;
    const low = clean.toLowerCase();
    if (seen.has(low)) return;
    seen.add(low);
    mergedColors.push(clean);
  };

  if (itemPairs) {
    Object.keys(itemPairs).forEach(addColor);
  }
  if (item.color) {
    splitColorValues(item.color).forEach(addColor);
  }
  if (prodStocks && mergedColors.length === 0) {
    Object.keys(prodStocks).forEach(addColor);
  }
  if (mergedColors.length === 0 && linkedProduct) {
    getMergedProductColors(linkedProduct).forEach(addColor);
  }
  if (mergedColors.length === 0 && item.productName) {
    parseProductDisplay({ name: item.productName, ram: '', rom: '', colors: [] }).colors.forEach(addColor);
  }

  const lookupQty = (map: Record<string, number> | undefined, color: string): number | undefined => {
    if (!map) return undefined;
    const target = color.trim().toLowerCase();
    for (const [k, v] of Object.entries(map)) {
      if (k.trim().toLowerCase() === target) {
        const n = Number(v);
        return Number.isFinite(n) ? Math.max(0, Math.round(n * 1000) / 1000) : undefined;
      }
    }
    return undefined;
  };

  return mergedColors.map((color) => {
    const qFromItem = lookupQty(itemPairs, color);
    const qFromProd = lookupQty(prodStocks, color);
    const fallbackSingle =
      qFromItem === undefined &&
      qFromProd === undefined &&
      mergedColors.length === 1 &&
      Number(item.qty) > 0
        ? Math.round(Number(item.qty) * 1000) / 1000
        : undefined;
    return {
      color,
      qty: qFromItem ?? qFromProd ?? fallbackSingle,
    };
  });
}

export function getStockInvoiceCornerSkus(
  invoice: Pick<StockInvoice, 'items'>,
  products: Product[] = []
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const it of invoice.items || []) {
    const linked = it.productId ? products.find((p) => p.id === it.productId) : undefined;
    const raw = String(it.sku || linked?.sku || '').trim();
    if (!raw) continue;
    const key = raw.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(raw);
  }
  return out;
}


