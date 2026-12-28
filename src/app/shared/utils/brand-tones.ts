/** درجات لون المتجر المستخدمة في لوحة التحكم، محسوبة بحيث يفضل الكلام واضح مع أي لون. */
export interface BrandTones {
  /** خلفية الأزرار والعناصر النشطة */
  fill: string;
  /** لون الكلام فوق fill */
  on: string;
  /** لون المتجر لما يتكتب بيه كلام على خلفية بيضا */
  text: string;
}

type Rgb = [number, number, number];

const DARK = '#1b1b1f';

function parse(hex: string): Rgb | null {
  const m = /^#([0-9a-f]{6})$/i.exec((hex || '').trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const toHex = (c: Rgb): string => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');

function luminance(c: Rgb): number {
  const [r, g, b] = c.map(v => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** نسبة التباين مع الأبيض */
const onWhite = (c: Rgb): number => 1.05 / (luminance(c) + 0.05);

export function brandTones(hex: string, fallback = '#0a3d62'): BrandTones {
  const base = parse(hex) ?? parse(fallback)!;

  let text = base;
  while (onWhite(text) < 4.5) text = text.map(v => v * 0.94) as Rgb;

  // لون قريب من الأبيض مش هيبان كزرار، فبنستخدم درجته الغامقة
  const fill = onWhite(base) < 1.25 ? text : base;
  return { fill: toHex(fill), on: onWhite(fill) >= 4 ? '#ffffff' : DARK, text: toHex(text) };
}
