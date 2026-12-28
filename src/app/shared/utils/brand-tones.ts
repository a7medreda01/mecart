/** درجات لون المتجر المستخدمة في لوحة التحكم، محسوبة بحيث يفضل الكلام واضح مع أي لون. */
export interface BrandTones {
  /** خلفية الأزرار والعناصر النشطة */
  fill: string;
  /** أول درجة في تدرّج الأزرار، أفتح من fill */
  light: string;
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

function toHsl([r, g, b]: Rgb): [number, number, number] {
  const [x, y, z] = [r / 255, g / 255, b / 255];
  const max = Math.max(x, y, z), min = Math.min(x, y, z), d = max - min;
  const l = (max + min) / 2;
  if (!d) return [0, 0, l];
  const h = max === x ? ((y - z) / d + 6) % 6 : max === y ? (z - x) / d + 2 : (x - y) / d + 4;
  return [h * 60, d / (1 - Math.abs(2 * l - 1)), l];
}

function fromHsl(h: number, s: number, l: number): Rgb {
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return [f(0), f(8), f(4)];
}

/** نفس لون المتجر بس أنضر: الكحلي الغامق يبقى أزرق واضح، والأسود يفضل فحمي. */
function lively(base: Rgb): Rgb {
  const [h, s, l] = toHsl(base);
  if (s < 0.12) return l < 0.2 ? fromHsl(228, 0.1, 0.2) : base;
  const sat = Math.max(s, 0.6);
  let light = l;
  while (light < 0.6 && onWhite(fromHsl(h, sat, light + 0.01)) >= 4.6) light += 0.01;
  return light === l ? base : fromHsl(h, sat, light);
}

export function brandTones(hex: string, fallback = '#0a3d62'): BrandTones {
  const base = lively(parse(hex) ?? parse(fallback)!);

  let text = base;
  while (onWhite(text) < 4.5) text = text.map(v => v * 0.94) as Rgb;

  // لون قريب من الأبيض مش هيبان كزرار، فبنستخدم درجته الغامقة
  const fill = onWhite(base) < 1.25 ? text : base;
  const [h, s, l] = toHsl(fill);
  const light = fromHsl(h, s, Math.min(0.92, l + (onWhite(fill) >= 4 ? 0.09 : 0.14)));
  return { fill: toHex(fill), light: toHex(light), on: onWhite(fill) >= 4 ? '#ffffff' : DARK, text: toHex(text) };
}
