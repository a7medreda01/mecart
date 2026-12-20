/**
 * أدوات ضريبة القيمة المضافة ورمز الاستجابة السريعة لهيئة الزكاة والضريبة والجمارك (ZATCA Phase 1 — TLV Base64).
 */
export interface ZatcaInvoiceData {
  sellerName: string;
  vatNumber: string;
  timestampIso: string;
  totalWithVat: number;
  vatTotal: number;
}

function encodeTlv(tag: number, value: string): Uint8Array {
  const encoder = new TextEncoder();
  const valueBytes = encoder.encode(value);
  const out = new Uint8Array(2 + valueBytes.length);
  out[0] = tag;
  out[1] = valueBytes.length;
  out.set(valueBytes, 2);
  return out;
}

export function buildZatcaTlvBase64(data: ZatcaInvoiceData): string {
  const parts = [
    encodeTlv(1, (data.sellerName || '').trim()),
    encodeTlv(2, (data.vatNumber || '').trim()),
    encodeTlv(3, data.timestampIso),
    encodeTlv(4, data.totalWithVat.toFixed(2)),
    encodeTlv(5, data.vatTotal.toFixed(2))
  ];
  const totalLen = parts.reduce((sum, p) => sum + p.length, 0);
  const merged = new Uint8Array(totalLen);
  let offset = 0;
  for (const p of parts) {
    merged.set(p, offset);
    offset += p.length;
  }
  let binary = '';
  for (let i = 0; i < merged.length; i++) {
    binary += String.fromCharCode(merged[i]);
  }
  return typeof btoa === 'function' ? btoa(binary) : '';
}

export function calculateVatAmount(
  total: number,
  taxRate: number,
  pricesIncludeTax: boolean
): number {
  if (!total || total <= 0 || !taxRate || taxRate <= 0) return 0;
  const rate = taxRate / 100;
  const vat = pricesIncludeTax
    ? total - total / (1 + rate)
    : total * rate;
  return Math.round(vat * 100) / 100;
}

export function zatcaQrImageUrl(tlvBase64: string, size = 160): string {
  if (!tlvBase64) return '';
  return `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&data=${encodeURIComponent(tlvBase64)}`;
}
