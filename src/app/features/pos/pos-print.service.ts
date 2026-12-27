import { Injectable } from '@angular/core';
import { CHANNEL_LABELS, PosBootstrap, PosBusinessDay, PosOrder, PosOrderLine, PosShift, PosShiftSummary } from './pos.models';
import { posStorageKey } from './pos-api.service';
import { dayLabel, getActiveStoreTimeZone, parseUtcDate, shiftLabel } from '../../shared/utils/date-utils';
import { INVOICE_CREDIT, printReceiptHtml, RECEIPT_SIDE_MARGIN_MM } from '../../shared/utils/receipt-print.util';
import qrcode from 'qrcode-generator';
import { buildZatcaTlvBase64, calculateVatAmount } from '../../shared/utils/zatca-qr';

export interface ReportOrderRow {
  id: number;
  seq?: number | null;
  no: string;
  ch: 'takeaway' | 'delivery' | 'dinein';
  src: 'pos' | 'online';
  st: number;
  cancelled?: boolean;
  pay: 'cash' | 'card' | 'online' | 'split';
  cust?: string | null;
  table?: string | null;
  driver?: string | null;
  total: number;
  at: string;
}

/** صنف في جدول الفاتورة أو بون التجهيز. `parts` = الاسم وتحته طريقة الطهي بنقطة سودا قبلها. */
export interface GridRow { parts: { name: string; prep?: string }[]; sub: string[]; qty: string; qtyUnit?: string; price: string; total: string }

/**
 * سطر في الإيصال. نفس الشكل بيترسم HTML (طباعة المتصفح) أو صورة (برنامج الطباعة).
 * الأنواع من `head` لـ `grid` بتاعة الفاتورة وبون التجهيز (خط Cairo)، والباقي للتقارير.
 */
export type ReceiptBlock =
  | { k: 't'; text: string; size?: 'xs' | 's' | 'm' | 'l' | 'xl'; bold?: boolean; align?: 'c' | 'r' | 'l' }
  | { k: 'row'; r: string; l: string; bold?: boolean; size?: 's' | 'm' | 'l' | 'xl' }
  | { k: 'tbl'; headers?: [string, string, string, string]; rows: { item: string; qty: string; price: string; total: string; sub?: string[] }[] }
  | { k: 'head'; text: string; size: HeadSize }
  | { k: 'band'; title: string; label?: string; value: string; unit?: string }
  | { k: 'pair'; r: string; l: string; unit?: string }
  | { k: 'info'; rows: { label: string; value: string; ltr?: boolean }[] }
  | { k: 'frame'; text: string; dashed?: boolean }
  | { k: 'grid'; rows: GridRow[]; kitchen?: boolean }
  | { k: 'line' }
  | { k: 'qr'; data: string; label?: string }
  | { k: 'hr' }
  /** `lines` = عدد سطور فاضية كاملة (من غيره مسافة صغيرة) */
  | { k: 'gap'; lines?: number };

type HeadSize = 'xs' | 's' | 'm' | 'l' | 'xl';

export interface PrinterSettings {
  /** browser = طابعة الجهاز عن طريق المتصفح، agent = برنامج الطباعة (USB/شبكة/بلوتوث) */
  mode: 'browser' | 'agent';
  /** هدف برنامج الطباعة: اسم طابعة ويندوز، أو IP، أو COM */
  target?: string;
  /** إعداد طابعة المطبخ على هذا الجهاز: inherit = من إعدادات الفرع، same = نفس طابعة الكاشير، agent = طابعة منفصلة */
  kitchenMode?: 'inherit' | 'same' | 'agent';
  /** هدف طابعة المطبخ عند اختيار طابعة منفصلة */
  kitchenTarget?: string;
  width: 80 | 58;
  agentUrl: string;
}

/** الفاتورة وبون التجهيز بياخدوا عرض الورق كله تقريباً (الطابعة نفسها بتسيب حافة فاضية من كل ناحية). */
const MODERN_SIDE_MARGIN_MM = 1;

/** عرض أعمدة الجدول %: الصنف، الكمية، السعر، الإجمالي. */
const TABLE_COLS = [47, 17, 16, 20];
const GRID_COLS = { invoice: [41, 18, 19, 22], kitchen: [46, 17, 17.5, 19.5] };

const isKitchen = (blocks: ReceiptBlock[]) => blocks.some(b => b.k === 'grid' && b.kitchen);
const isModern = (blocks: ReceiptBlock[]) => blocks.some(b => b.k === 'grid');
const sideMargin = (blocks: ReceiptBlock[], width: 80 | 58) => isModern(blocks) ? MODERN_SIDE_MARGIN_MM : RECEIPT_SIDE_MARGIN_MM[width];

/** مقاسات الفاتورة وبون التجهيز نسبةً لحجم الخط الأساسي، مشتركة بين الـ HTML والصورة. */
const MODERN_PX = { 80: 14, 58: 10 } as const;
const HEAD_EM: Record<HeadSize, number> = { xs: 0.8, s: 0.93, m: 1.05, l: 1.4, xl: 1.75 };
const GRID_EM = {
  invoice: { th: 1, name: 1.07, prep: 0.98, sub: 0.93, num: 1.04, unit: 0.8 },
  kitchen: { th: 0.95, name: 1.22, prep: 1.12, sub: 1.05, num: 1.08, unit: 0.86 }
};

const DEFAULT_SETTINGS: PrinterSettings = { mode: 'browser', width: 80, agentUrl: 'http://127.0.0.1:17777' };

export interface AgentStatus {
  ok: boolean;
  version?: string;
  printers?: string[];
  ports?: string[];
}

/**
 * الطباعة على طابعة حرارية 80مم.
 * - بون التجهيز: للمطبخ، بنفس شكل الفاتورة وبخط أكبر.
 * - الفاتورة: للعميل/الكاشير بالأسعار.
 * لو طابعة المطبخ "agent" البون بيروح لبرنامج الطباعة، غير كده بيطلع من طابعة الجهاز.
 */
@Injectable({ providedIn: 'root' })
export class PosPrintService {
  private readonly piecesByProduct = new Map<number, boolean>();

  syncMenu(products: { id: number; bc?: boolean }[]): void {
    this.piecesByProduct.clear();
    for (const p of products || []) {
      this.piecesByProduct.set(p.id, !!p.bc);
    }
  }

  get settings(): PrinterSettings {
    try {
      const raw = localStorage.getItem(posStorageKey('printer'));
      if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
      const isDesktop = typeof window !== 'undefined' && !!(window as any).__MECART_DESKTOP__;
      return isDesktop ? { ...DEFAULT_SETTINGS, mode: 'agent' } : { ...DEFAULT_SETTINGS };
    } catch { return { ...DEFAULT_SETTINGS }; }
  }

  saveSettings(s: PrinterSettings): void {
    try { localStorage.setItem(posStorageKey('printer'), JSON.stringify(s)); } catch { /* التخزين مقفول */ }
  }

  // ===================== محتوى الإيصالات =====================

  private money(v: number | null | undefined, currency: string): string {
    const n = Math.round((v ?? 0) * 100) / 100;
    const formatted = n.toLocaleString('en-US', { maximumFractionDigits: 2 });
    return currency ? `${formatted} ${currency}` : formatted;
  }

  private time(iso: string, tz?: string): string {
    try {
      return parseUtcDate(iso).toLocaleString('en-GB', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', hour12: true, timeZone: tz || getActiveStoreTimeZone() });
    } catch { return ''; }
  }

  private dateOnly(iso: string, tz?: string): string {
    try {
      const parts = new Intl.DateTimeFormat('en-GB', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        timeZone: tz || getActiveStoreTimeZone()
      }).formatToParts(parseUtcDate(iso));
      const d = parts.find(p => p.type === 'day')?.value ?? '';
      const m = parts.find(p => p.type === 'month')?.value ?? '';
      const y = parts.find(p => p.type === 'year')?.value ?? '';
      return d && m && y ? `${d}-${m}-${y}` : '';
    } catch { return ''; }
  }

  private timeOnly(iso: string, tz?: string): string {
    try {
      return parseUtcDate(iso).toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
        timeZone: tz || getActiveStoreTimeZone()
      });
    } catch { return ''; }
  }

  private orderNoBox(o: PosOrder): string {
    if (o.src === 'online') {
      const n = o.no || (o.seq ? String(o.seq) : '');
      if (!n) return '';
      return n.toUpperCase().startsWith('D-') ? n : `D-${n}`;
    }
    return o.seq ? String(o.seq) : (o.no || '');
  }

  private orderNo(o: PosOrder): string {
    if (o.src === 'online') {
      const n = o.no || (o.seq ? String(o.seq) : '');
      if (!n) return '';
      return n.toUpperCase().startsWith('D-') ? n : `D-${n}`;
    }
    return o.seq ? `#${o.seq}` : o.no;
  }

  private header(o: PosOrder): string {
    const ch = o.src === 'online' ? 'أونلاين' : CHANNEL_LABELS[o.ch];
    return o.ch === 'dinein' && o.table ? `${ch} - طاولة ${o.table}` : o.src === 'online' ? `${ch} - ${CHANNEL_LABELS[o.ch]}` : ch;
  }

  private parsePrepSplits(prep?: string | null): { count: string; name: string }[] | null {
    if (!prep || !prep.includes('+')) return null;
    const parts = prep.split(/\s*\+\s*/).map(p => p.trim()).filter(Boolean);
    if (parts.length < 2) return null;
    const out: { count: string; name: string }[] = [];
    for (const part of parts) {
      const m = part.match(/^(\d+)\s+(.+)$/);
      if (!m) return null;
      out.push({ count: m[1], name: m[2].trim() });
    }
    return out;
  }

  private gridRows(lines: PosOrderLine[], menuProducts?: { id: number; bc?: boolean }[]): GridRow[] {
    const menuLookup = new Map((menuProducts ?? []).map(p => [p.id, !!p.bc]));
    return lines.map(l => {
      const weighted = l.w != null && l.w > 0;
      const pieces = l.bc === true || (l.pid != null && (menuLookup.get(l.pid) ?? this.piecesByProduct.get(l.pid)) === true);
      const splits = this.parsePrepSplits(l.prep);
      const parts = splits
        ? splits.map(s => ({ name: `${s.count}\u200F x ${l.n}`, prep: s.name }))
        : [{ name: weighted && (l.q > 1 || pieces) ? `${l.q}\u200F x ${l.n}` : l.n, prep: l.prep || undefined }];
      return {
        parts,
        sub: [...(l.mods || []).map(m => `+ ${m}`), ...(l.note ? [`ملاحظة: ${l.note}`] : [])],
        qty: weighted ? (l.w! / 1000).toLocaleString('en-US', { maximumFractionDigits: 3 }) : `${l.q}`,
        qtyUnit: weighted ? 'كجم' : undefined,
        price: l.p ? this.money(l.p, '') : '-',
        total: this.money(l.t, '')
      };
    });
  }

  /** بون التجهيز للمطبخ. سطرين فاضيين فوق وتحت عشان البون يبقى أطول ويتمسك ويتعلق بسهولة. */
  kitchenTicket(o: PosOrder, lines?: PosOrderLine[], title?: string, modified = false): ReceiptBlock[] {
    const items = lines ?? o.lines ?? [];
    const blocks: ReceiptBlock[] = [
      { k: 'gap', lines: 2 },
      { k: 'head', text: modified ? '★ طلب معدّل ★' : title || 'بون تجهيز', size: 'l' },
      { k: 'band', title: this.header(o), label: 'رقم', value: this.orderNoBox(o) },
      { k: 'pair', r: this.dateOnly(o.at), l: this.timeOnly(o.at) }
    ];
    const who = [
      o.ch === 'delivery' || o.src === 'online' ? o.cust : null,
      o.ch === 'delivery' ? o.zone : null
    ].filter(Boolean).join(' - ');
    if (who) blocks.push({ k: 'frame', text: who });
    if (o.scheduledFor) blocks.push({ k: 'frame', text: `الموعد: ${this.time(o.scheduledFor)}` });
    blocks.push({ k: 'grid', rows: this.gridRows(items), kitchen: true });
    if (o.notes) blocks.push({ k: 'frame', text: `ملاحظة: ${o.notes}`, dashed: true });
    blocks.push({ k: 'pair', r: 'عدد الأصناف', l: String(items.length) });
    if (o.total > 0) blocks.push({ k: 'band', title: 'الإجمالي', value: this.money(o.total, '') });
    if (o.cashier) blocks.push({ k: 'head', text: `الكاشير: ${o.cashier}`, size: 'xs' });
    blocks.push({ k: 'gap', lines: 2 });
    return blocks;
  }

  /** فاتورة العميل (تدعم ضريبة القيمة المضافة ورمز ZATCA Phase 1 QR عند التفعيل). */
  invoice(o: PosOrder, boot: PosBootstrap, title = 'فاتورة'): ReceiptBlock[] {
    const c = boot.store.currency || 'ر.س';
    const tz = boot.store.timeZone;
    const isVat = !!boot.store.taxEnabled && (boot.store.taxRate ?? 0) > 0;
    const phone = boot.branch.phone || boot.store.phone;
    const blocks: ReceiptBlock[] = [
      { k: 'gap', lines: 2 },
      { k: 'head', text: boot.store.name, size: 'xl' },
      { k: 'head', text: boot.branch.name, size: 's' }
    ];
    if (phone) blocks.push({ k: 'head', text: phone, size: 's' });
    if (isVat && boot.store.vatNumber) blocks.push({ k: 'head', text: `الرقم الضريبي: ${boot.store.vatNumber}`, size: 's' });
    if (isVat) blocks.push({ k: 'head', text: 'فاتورة ضريبية مبسطة', size: 'm' });
    else if (title !== 'فاتورة') blocks.push({ k: 'head', text: title, size: 'm' });
    blocks.push(
      { k: 'band', title: this.header(o), label: 'رقم', value: this.orderNoBox(o) },
      { k: 'pair', r: this.dateOnly(o.at, tz), l: this.timeOnly(o.at, tz) }
    );
    if (o.ch === 'delivery') {
      const info: { label: string; value: string; ltr?: boolean }[] = [{ label: 'العميل', value: o.cust }];
      if (o.phone) info.push({ label: 'الجوال', value: o.phone, ltr: true });
      if (o.zone) info.push({ label: 'المنطقة', value: o.zone });
      if (o.addr) info.push({ label: 'العنوان', value: o.addr });
      if (o.driver) info.push({ label: 'المندوب', value: o.driver });
      blocks.push({ k: 'line' }, { k: 'info', rows: info });
    }
    const sum = (label: string, v: number): ReceiptBlock => ({ k: 'pair', r: label, l: this.money(v, ''), unit: c });
    blocks.push({ k: 'grid', rows: this.gridRows(o.lines ?? [], boot.menu?.products) }, sum('حساب الأصناف', o.sub));
    if (o.disc) blocks.push(sum('الخصم', -o.disc));
    if (o.fee) blocks.push(sum('التوصيل', o.fee));
    if (o.svc) blocks.push(sum(`الخدمة ${boot.settings.serviceChargePercent}%`, o.svc));
    let vatAmount = 0;
    if (isVat) {
      vatAmount = calculateVatAmount(o.total, boot.store.taxRate!, boot.store.pricesIncludeTax !== false);
      blocks.push(sum(`ضريبة القيمة المضافة ${boot.store.taxRate}%${boot.store.pricesIncludeTax !== false ? ' (شاملة)' : ''}`, vatAmount));
    }
    blocks.push({ k: 'band', title: 'المطلوب', value: this.money(o.total, ''), unit: c });
    // الدفع المقسّم
    if (o.paid && (o.cashPaid ?? 0) > 0 && (o.cardPaid ?? 0) > 0) {
      blocks.push(sum('مدفوع كاش', o.cashPaid!), sum('مدفوع بطاقة', o.cardPaid!));
    } else {
      blocks.push({ k: 'head', text: o.pay === 'online' ? 'مدفوع إلكترونياً' : o.paid ? (o.pay === 'card' ? 'الدفع: بطاقة' : 'الدفع: كاش') : o.ch === 'dinein' ? 'لم يتم السداد بعد' : o.pay === 'card' ? 'بطاقة عند الاستلام' : 'كاش عند الاستلام', size: 's' });
    }
    if (o.notes) blocks.push({ k: 'frame', text: `ملاحظة: ${o.notes}`, dashed: true });
    if (isVat && boot.store.vatNumber) {
      const tlv = buildZatcaTlvBase64({
        sellerName: boot.store.name,
        vatNumber: boot.store.vatNumber,
        timestampIso: parseUtcDate(o.at).toISOString(),
        totalWithVat: o.total,
        vatTotal: vatAmount
      });
      if (tlv) blocks.push({ k: 'gap' }, { k: 'qr', data: tlv, label: 'فاتورة إلكترونية متوافقة مع الزكاة والضريبة' });
    }
    // QR الموقع: العميل يمسحه ويطلب أونلاين
    const site = boot.store.siteUrl;
    if (site) {
      blocks.push(
        { k: 'line' },
        { k: 'head', text: 'اطلب أسرع أونلاين', size: 'l' },
        { k: 'head', text: 'امسح الكود بكاميرا الموبايل', size: 's' },
        { k: 'qr', data: site, label: site.replace(/^https?:\/\//, '') },
        { k: 'line' }
      );
    }
    // أول سطر في التذييل كبير، والباقي تحته أصغر
    const footer = (boot.settings.receiptFooter ?? '').split('\n').map(t => t.trim()).filter(Boolean);
    if (footer.length) blocks.push({ k: 'gap' });
    footer.forEach((text, i) => blocks.push({ k: 'head', text, size: i ? 'm' : 'l' }));
    if (o.cashier) blocks.push({ k: 'head', text: `الكاشير: ${o.cashier}`, size: 'xs' });
    // سطرين فاضيين وبعدهم توقيع الشركة بخط صغير جداً
    blocks.push({ k: 'gap', lines: 2 }, { k: 't', text: INVOICE_CREDIT, size: 'xs', align: 'c' });
    return blocks;
  }

  private detailedOrdersTable(orders: ReportOrderRow[], tz?: string): ReceiptBlock[] {
    const rows = orders.map(o => {
      const lbl = o.src === 'online'
        ? (o.no.toUpperCase().startsWith('D-') ? o.no : `D-${o.no}`)
        : (o.seq ? `#${o.seq}` : o.no);
      const extra = o.ch === 'dinein' && o.table ? `طاولة ${o.table}` : (o.cust || '');
      const item = extra ? `${lbl} · ${extra}` : lbl;
      const sub: string[] = [];
      const tm = this.timeOnly(o.at, tz);
      if (tm) sub.push(tm);
      if (o.driver) sub.push(`طيار: ${o.driver}`);
      if (o.cancelled) sub.push('★ ملغي');
      const chLbl = o.src === 'online' ? 'أونلاين' : CHANNEL_LABELS[o.ch];
      const payLbl = o.pay === 'split' ? 'مقسّم' : o.pay === 'card' ? 'فيزا' : o.pay === 'online' ? 'أونلاين' : 'كاش';
      return {
        item,
        qty: chLbl,
        price: payLbl,
        total: o.total.toLocaleString('en-US', { maximumFractionDigits: 2 }),
        sub
      };
    });
    return [
      { k: 'gap' },
      { k: 't', text: `تفاصيل الطلبات (${orders.length})`, size: 'm', bold: true, align: 'c' },
      { k: 'tbl', headers: ['الطلب', 'النوع', 'الدفع', 'الإجمالي'], rows }
    ];
  }

  /** إيصال فتح يوم العمل. */
  openDaySlip(day: PosBusinessDay, boot: PosBootstrap): ReceiptBlock[] {
    return [
      { k: 't', text: boot.store.name, size: 'l', bold: true, align: 'c' },
      { k: 't', text: 'فتح يوم العمل', size: 'l', bold: true, align: 'c' },
      { k: 't', text: `اليوم ${dayLabel(day.businessDate)}`, size: 'l', bold: true, align: 'c' },
      { k: 'hr' },
      { k: 'row', r: 'الفرع', l: boot.branch.name },
      { k: 'row', r: 'فتح اليوم', l: day.openedByName },
      { k: 'row', r: 'وقت الفتح', l: this.time(day.openedAt, boot.store.timeZone) }
    ];
  }

  /** إيصال فتح الوردية بعهدة الدرج، يمضي عليه الكاشير. */
  openShiftSlip(shift: PosShift, boot: PosBootstrap): ReceiptBlock[] {
    return [
      { k: 't', text: boot.store.name, size: 'l', bold: true, align: 'c' },
      { k: 't', text: 'فتح وردية', size: 'l', bold: true, align: 'c' },
      { k: 't', text: shiftLabel(shift), size: 'l', bold: true, align: 'c' },
      { k: 'hr' },
      { k: 'row', r: 'الفرع', l: boot.branch.name },
      { k: 'row', r: 'الجهاز', l: boot.device.name },
      { k: 'row', r: 'الكاشير', l: shift.openedByName },
      { k: 'row', r: 'وقت الفتح', l: this.time(shift.openedAt, boot.store.timeZone) },
      { k: 'hr' },
      { k: 'row', r: 'عهدة الافتتاح', l: this.money(shift.openingCash, boot.store.currency || 'ر.س'), bold: true, size: 'l' },
      { k: 'gap' },
      { k: 't', text: 'توقيع الكاشير: ................', size: 's', align: 'c' }
    ];
  }

  shiftReport(s: PosShiftSummary, boot: PosBootstrap, extra: { label?: string; openedAt: string; closedAt?: string; openedBy: string; counted?: number; diff?: number }, detailedOrders?: ReportOrderRow[]): ReceiptBlock[] {
    const c = boot.store.currency || 'ر.س';
    const tz = boot.store.timeZone;
    const b: ReceiptBlock[] = [
      { k: 't', text: boot.store.name, size: 'l', bold: true, align: 'c' },
      { k: 't', text: `تقرير إغلاق الوردية - ${boot.branch.name}`, size: 'm', bold: true, align: 'c' },
      ...(extra.label ? [{ k: 't', text: extra.label, size: 'm', bold: true, align: 'c' } as ReceiptBlock] : []),
      { k: 't', text: `${boot.device.name} - ${extra.openedBy}`, size: 's', align: 'c' },
      { k: 'row', r: 'من', l: this.time(extra.openedAt, tz), size: 's' }
    ];
    if (extra.closedAt) b.push({ k: 'row', r: 'إلى', l: this.time(extra.closedAt, tz), size: 's' });
    b.push(
      { k: 'hr' },
      { k: 'row', r: 'عدد الطلبات', l: String(s.ordersCount) }
    );
    if (boot.channels.includes('takeaway') || s.takeawaySales > 0) {
      b.push({ k: 'row', r: 'استلام', l: this.money(s.takeawaySales, c) });
    }
    b.push(
      { k: 'row', r: 'توصيل', l: this.money(s.deliverySales, c) },
      { k: 'row', r: 'صالة', l: this.money(s.dineInSales, c) },
      { k: 'row', r: 'أونلاين', l: this.money(s.onlineSales, c) },
      { k: 'row', r: 'إجمالي المبيعات', l: this.money(s.sales, c), bold: true },
      { k: 'hr' },
      { k: 'row', r: 'عهدة الافتتاح', l: this.money(s.openingCash, c) },
      { k: 'row', r: 'نقدي مباشر', l: this.money(s.cashSales, c) },
      { k: 'row', r: 'صافي تسويات المندوبين', l: this.money(s.driverSettlementsNet, c) },
      { k: 'row', r: 'عمولات منصرفة', l: this.money(s.driverCommissionsPaid, c), size: 's' },
      { k: 'row', r: 'مدفوعات البطاقة', l: this.money(s.cardSales, c) },
      { k: 'row', r: 'المتوقع في الدرج', l: this.money(s.expectedCash, c), bold: true, size: 'l' }
    );
    if (extra.counted !== undefined) {
      b.push({ k: 'row', r: 'المبلغ المعدود', l: this.money(extra.counted, c), bold: true });
      b.push({ k: 'row', r: 'الفرق', l: this.money(extra.diff ?? 0, c), bold: true });
    }
    if (s.cancelledCount) b.push({ k: 'hr' }, { k: 'row', r: `ملغاة (${s.cancelledCount})`, l: this.money(s.cancelledAmount, c), size: 's' });
    if (detailedOrders?.length) b.push(...this.detailedOrdersTable(detailedOrders, tz));
    return b;
  }

  businessDayReport(
    day: { id: number; businessDate?: string; openedAt: string; closedAt?: string; openedByName?: string; closedByName?: string },
    s: any,
    boot: PosBootstrap,
    detailedOrders?: ReportOrderRow[]
  ): ReceiptBlock[] {
    const c = boot.store.currency || 'ر.س';
    const tz = boot.store.timeZone;
    const b: ReceiptBlock[] = [
      { k: 't', text: boot.store.name, size: 'l', bold: true, align: 'c' },
      { k: 't', text: `تقرير غلق اليوم ${dayLabel(day.businessDate)} - ${boot.branch.name}`, size: 'm', bold: true, align: 'c' },
      { k: 'row', r: 'من', l: this.time(day.openedAt, tz), size: 's' }
    ];
    if (day.closedAt) b.push({ k: 'row', r: 'إلى', l: this.time(day.closedAt, tz), size: 's' });
    if (day.closedByName || day.openedByName) {
      b.push({ k: 't', text: `بواسطة: ${day.closedByName || day.openedByName}`, size: 's', align: 'c' });
    }
    b.push(
      { k: 'hr' },
      { k: 'row', r: 'عدد الورديات', l: String(s.shiftsCount ?? 0) },
      { k: 'row', r: 'عدد الطلبات', l: String(s.ordersCount ?? 0) },
      { k: 'row', r: 'طلبات ملغية', l: String(s.cancelledCount ?? 0) }
    );
    if (s.channels) {
      b.push(
        { k: 'hr' },
        { k: 'row', r: 'توصيل', l: this.money(s.channels.delivery, c) },
        { k: 'row', r: 'تيكاواي', l: this.money(s.channels.takeaway, c) },
        { k: 'row', r: 'صالة', l: this.money(s.channels.dinein, c) },
        { k: 'row', r: 'أونلاين', l: this.money(s.channels.online, c) }
      );
    }
    b.push(
      { k: 'hr' },
      { k: 'row', r: 'كاش', l: this.money(s.cashTotal, c) },
      { k: 'row', r: 'بطاقة', l: this.money(s.cardTotal, c) },
      { k: 'row', r: 'أونلاين', l: this.money(s.onlineTotal, c) },
      { k: 'row', r: 'رسوم التوصيل', l: this.money(s.deliveryFees, c) },
      { k: 'row', r: 'مستحقات المناديب', l: this.money(s.driverDues, c) },
      { k: 'row', r: 'صافي فرق الدرج', l: this.money(s.totalCashDiff, c) },
      { k: 'hr' },
      { k: 'row', r: 'إجمالي المبيعات', l: this.money(s.totalSales, c), bold: true, size: 'l' }
    );
    if (detailedOrders?.length) b.push(...this.detailedOrdersTable(detailedOrders, tz));
    return b;
  }

  settlementSlip(
    st: { driverName: string; ordersCount: number; cashCollected: number; commission: number; netToDrawer: number; settledAt: string; settledByName: string },
    boot: PosBootstrap,
    detailedOrders?: { seq?: number | null; orderNumber?: string; customer?: string; zone?: string; cash?: boolean; total: number; commission: number }[]
  ): ReceiptBlock[] {
    const c = boot.store.currency || 'ر.س';
    const b: ReceiptBlock[] = [
      { k: 't', text: 'تسوية مندوب توصيل', size: 'l', bold: true, align: 'c' },
      { k: 't', text: st.driverName, size: 'l', bold: true, align: 'c' },
      { k: 't', text: this.time(st.settledAt, boot.store.timeZone), size: 's', align: 'c' },
      { k: 'hr' },
      { k: 'row', r: 'عدد الطلبات', l: String(st.ordersCount) },
      { k: 'row', r: 'المبلغ المحصّل', l: this.money(st.cashCollected, c) },
      { k: 'row', r: 'العمولة', l: this.money(st.commission, c) },
      { k: 'row', r: 'الصافي المسلّم للدرج', l: this.money(st.netToDrawer, c), bold: true, size: 'l' }
    ];
    if (detailedOrders?.length) {
      b.push(
        { k: 'gap' },
        { k: 't', text: `تفاصيل الطلبات (${detailedOrders.length})`, size: 'm', bold: true, align: 'c' },
        {
          k: 'tbl',
          headers: ['الطلب / العميل', 'الدفع', 'الإجمالي', 'العمولة'],
          rows: detailedOrders.map(r => ({
            item: `${r.seq ?? r.orderNumber ?? ''}${r.customer ? ' · ' + r.customer : ''}`,
            qty: r.cash ? 'كاش' : 'أونلاين',
            price: (r.total ?? 0).toLocaleString('en-US', { maximumFractionDigits: 2 }),
            total: (r.commission ?? 0).toLocaleString('en-US', { maximumFractionDigits: 2 }),
            sub: r.zone ? [r.zone] : []
          }))
        }
      );
    }
    b.push(
      { k: 'gap' },
      { k: 't', text: `الكاشير: ${st.settledByName}`, size: 's', align: 'c' },
      { k: 't', text: 'توقيع المندوب: ................', size: 's', align: 'c' }
    );
    return b;
  }

  /** بون طولي لسجل طلبات الطيارين: كله بخط كبير وتقيل عشان يتقري بسهولة. */
  driverLogSlip(
    meta: { title: string; subtitle?: string },
    orders: { no: string; seq?: number | null; cust: string; zone?: string | null; total: number; commission: number; driver?: string | null }[],
    boot: PosBootstrap
  ): ReceiptBlock[] {
    const c = boot.store.currency || 'ج.م';
    const totalSales = orders.reduce((s, o) => s + (o.total || 0), 0);
    const totalComm = orders.reduce((s, o) => s + (o.commission || 0), 0);
    // رول 58مم ضيّق: التكبير الزيادة بيكسر الكلام، فبنكتفي بالخط التقيل
    const wide = this.settings.width !== 58;
    const rowSize = wide ? 'l' : 'm';
    const blocks: ReceiptBlock[] = [
      { k: 't', text: boot.store.name, size: wide ? 'xl' : 'l', bold: true, align: 'c' },
      { k: 't', text: meta.title || 'سجل طلبات الطيارين', size: rowSize, bold: true, align: 'c' }
    ];
    if (meta.subtitle) blocks.push({ k: 't', text: meta.subtitle, size: 'm', bold: true, align: 'c' });
    blocks.push({ k: 't', text: this.time(new Date().toISOString()), size: 'm', bold: true, align: 'c' }, { k: 'hr' });

    for (const o of orders) {
      const label = o.seq ? `D-${o.seq}` : o.no;
      blocks.push({ k: 'row', r: `${label} · ${o.cust}`, l: this.money(o.total, c), bold: true, size: rowSize });
      // المنطقة بس، من غير العنوان بالتفصيل
      if (o.zone) blocks.push({ k: 't', text: o.zone, size: 'm', bold: true, align: 'r' });
      const metaLine = [o.driver ? `الطيار: ${o.driver}` : '', `العمولة: ${this.money(o.commission, c)}`].filter(Boolean).join(' | ');
      blocks.push({ k: 't', text: metaLine, size: 'm', bold: true, align: 'r' });
      blocks.push({ k: 'hr' });
    }

    blocks.push(
      { k: 'row', r: 'عدد الأوردرات', l: String(orders.length), bold: true, size: rowSize },
      { k: 'row', r: 'إجمالي الأوردرات', l: this.money(totalSales, c), bold: true, size: rowSize },
      { k: 'row', r: 'إجمالي عمولة المندوب', l: this.money(totalComm, c), bold: true, size: rowSize },
      { k: 'row', r: 'الصافي', l: this.money(totalSales - totalComm, c), bold: true, size: wide ? 'xl' : 'm' }
    );
    return blocks;
  }

  // ===================== الطباعة =====================

  /**
   * يطبع مجموعة إيصالات. اللي رايح لطابعة الجهاز بيتجمع في أمر طباعة واحد (صفحة لكل إيصال)
   * عشان الكاشير مايدوسش "طباعة" أكتر من مرة.
   */
  async print(jobs: { blocks: ReceiptBlock[]; target?: 'device' | string }[]): Promise<{ ok: boolean; error?: string }> {
    const s = this.settings;
    const deviceJobs: ReceiptBlock[][] = [];
    let error: string | undefined;

    for (const job of jobs) {
      const toAgentTarget = job.target && job.target !== 'device' ? job.target : s.mode === 'agent' ? (s.target || 'default') : null;
      if (toAgentTarget) {
        try {
          await this.sendToAgent(job.blocks, toAgentTarget, s);
        } catch {
          // البرنامج مش شغال: نطبع على طابعة الجهاز بدل ما الطلب يضيع
          error = 'برنامج الطباعة مش شغال، الإيصال طلع على طابعة الجهاز.';
          deviceJobs.push(job.blocks);
        }
      } else {
        deviceJobs.push(job.blocks);
      }
    }

    if (deviceJobs.length) this.browserPrint(deviceJobs, s.width);
    return { ok: !error, error };
  }

  private browserPrint(pages: ReceiptBlock[][], width: 80 | 58): void {
    printReceiptHtml(this.toHtml(pages, width), width);
  }

  private esc(t: string): string {
    return t.replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]!));
  }

  /** خط Cairo المتسجل في ملفات البرنامج، بعنوان كامل عشان يشتغل جوه صفحة الطباعة (وأوفلاين). */
  private receiptFontCss(): string {
    const out: string[] = [];
    for (const sheet of Array.from(document.styleSheets ?? [])) {
      let rules: CSSRule[];
      try { rules = Array.from(sheet.cssRules); } catch { continue; } // ملف من موقع تاني
      const base = sheet.href || document.baseURI;
      for (const rule of rules) {
        if (!/^@font-face/.test(rule.cssText)) continue;
        const style = (rule as CSSFontFaceRule).style;
        if (!/^["']?Cairo["']?$/.test(style.getPropertyValue('font-family')) || !/^(700|800|bold)$/.test(style.getPropertyValue('font-weight'))) continue;
        out.push(rule.cssText.replace(/url\(["']?([^"')]+)["']?\)/g, (_, u) => `url("${new URL(u, base).href}")`));
      }
    }
    return out.join('\n');
  }

  toHtml(pages: ReceiptBlock[][], width: 80 | 58): string {
    const paper = width === 58 ? 48 : 72;
    // الرقم الطويل (زي 15,937.5) بيصغر على قد خانته بدل ما يدخل في اللي جنبه
    const fitNum = (text: string, basePx: number, bold: boolean, colPercent: number, margin: number = RECEIPT_SIDE_MARGIN_MM[width], unit = 'px'): string => {
      if (!/^[\d.,]+$/.test(text)) return '';
      const cellPadding = width === 58 ? 4 : 8;
      const room = (paper - margin * 2) * 96 / 25.4 * colPercent / 100 - cellPadding + 1;
      const digits = text.replace(/\D/g, '').length;
      const em = digits * (bold ? 0.64 : 0.55) + (text.length - digits) * 0.32;
      if (em * basePx <= room) return '';
      const px = Math.floor(room / em * 10) / 10;
      return ` style="font-size:${unit === 'px' ? px.toFixed(1) : (px / MODERN_PX[width]).toFixed(2)}${unit}"`;
    };
    const body = pages.map((blocks, i) => `<section class="rc${isModern(blocks) ? ' rc-m' : ''}${isKitchen(blocks) ? ' rc-k' : ''}${i < pages.length - 1 ? ' br' : ''}">${blocks.map(b => {
      switch (b.k) {
        case 'hr': return '<hr>';
        case 'gap': return b.lines ? `<div style="height:${b.lines * 20}px"></div>` : '<div class="gap"></div>';
        case 'qr': return `<div style="text-align:center;margin:6px 0"><img src="${this.qrImage(b.data)}" alt="QR" style="width:30mm;height:30mm;display:inline-block" />${b.label ? `<div style="font-size:10px;margin-top:2px">${this.esc(b.label)}</div>` : ''}</div>`;
        case 'row': return `<div class="row z-${b.size ?? 'm'}${b.bold ? ' b' : ''}"><span>${this.esc(b.r)}</span><span class="amt">${this.esc(b.l)}</span></div>`;
        case 'line': return '<div class="line"></div>';
        case 'head': return `<div class="h h-${b.size}">${this.esc(b.text)}</div>`;
        case 'band': return `<div class="band"><span class="bt">${this.esc(b.title)}</span><span class="bv">${b.label ? `${this.esc(b.label)} ` : ''}<b${b.label && b.value.length > 5 ? ' class="long"' : b.unit && b.value.length > 6 ? ' class="mid"' : ''}><bdi>${this.esc(b.value)}</bdi></b>${b.unit ? ` ${this.esc(b.unit)}` : ''}</span></div>`;
        case 'pair': return `<div class="pair"><span>${this.esc(b.r)}</span><span><b dir="ltr"><bdi>${this.esc(b.l)}</bdi></b>${b.unit ? ` <small>${this.esc(b.unit)}</small>` : ''}</span></div>`;
        case 'info': return `<div class="info">${b.rows.map(r => `<div><span>${this.esc(r.label)}</span><b>${r.ltr ? `<bdi dir="ltr">${this.esc(r.value)}</bdi>` : this.esc(r.value)}</b></div>`).join('')}</div>`;
        case 'frame': return `<div class="frame${b.dashed ? ' dashed' : ''}">${this.esc(b.text)}</div>`;
        case 'grid': {
          const mode = b.kitchen ? 'kitchen' : 'invoice';
          const cols = GRID_COLS[mode];
          const fit = (text: string, col: number) => fitNum(text, GRID_EM[mode].num * MODERN_PX[width], true, cols[col], MODERN_SIDE_MARGIN_MM, 'em');
          const rows = b.rows.map(r => `<tr><td class="g-it">` +
            r.parts.map(p => `<div class="g-pt"><div class="g-nm">${this.esc(p.name)}</div>${p.prep ? `<div class="g-pr">${this.esc(p.prep)}</div>` : ''}</div>`).join('') +
            `${r.sub.map(s => `<div class="g-sub">${this.esc(s)}</div>`).join('')}</td>` +
            `<td><b class="g-n"${fit(r.qty, 1)}>${this.esc(r.qty)}</b>${r.qtyUnit ? `<small>${this.esc(r.qtyUnit)}</small>` : ''}</td>` +
            `<td><span class="g-n"${fit(r.price, 2)}>${this.esc(r.price)}</span></td><td><b class="g-n"${fit(r.total, 3)}>${this.esc(r.total)}</b></td></tr>`).join('');
          return `<table class="grid ${b.kitchen ? 'k' : 'i'}"><thead><tr><th class="g-it">الصنف</th><th>كمية</th><th>سعر</th><th>إجمالي</th></tr></thead><tbody>${rows}</tbody></table>`;
        }
        case 'tbl': {
          const h = b.headers ?? ['الصنف', 'كمية', 'سعر', 'إجمالي'];
          const px = width === 58 ? 10 : 12.5;
          const rowsHtml = b.rows.map(r => `<tr>` +
            `<td class="c-it"><strong>${this.esc(r.item)}</strong>${(r.sub || []).map(s => `<div class="sub">${this.esc(s)}</div>`).join('')}</td>` +
            `<td class="c-q"><span class="q-val"${fitNum(r.qty, px, true, TABLE_COLS[1])}>${this.esc(r.qty)}</span></td>` +
            `<td class="c-p"${fitNum(r.price, px, false, TABLE_COLS[2])}>${this.esc(r.price)}</td>` +
            `<td class="c-t b"${fitNum(r.total, px, true, TABLE_COLS[3])}>${this.esc(r.total)}</td></tr>`).join('');
          return `<table class="rc-tbl"><thead><tr><th class="c-it">${this.esc(h[0])}</th><th class="c-q">${this.esc(h[1])}</th><th class="c-p">${this.esc(h[2])}</th><th class="c-t">${this.esc(h[3])}</th></tr></thead><tbody>${rowsHtml}</tbody></table>`;
        }
        default: return `<div class="t z-${b.size ?? 'm'} a-${b.align ?? 'r'}${b.bold ? ' b' : ''}">${this.esc(b.text)}</div>`;
      }
    }).join('')}</section>`).join('');
    return `<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>إيصال</title><style>
${pages.some(isModern) ? this.receiptFontCss() : ''}
@page{margin:0}
*{box-sizing:border-box;-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}
body{margin:0;font-family:Tahoma,Arial,sans-serif;color:#000;background:#fff;-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}
.rc{width:${paper}mm;margin:0 auto;padding:1mm ${RECEIPT_SIDE_MARGIN_MM[width]}mm 2mm}
.rc-m{font:700 ${MODERN_PX[width]}px/1.5 Cairo,Tahoma,Arial,sans-serif;padding-inline:${MODERN_SIDE_MARGIN_MM}mm}
${(Object.keys(HEAD_EM) as HeadSize[]).map(s => `.h-${s}{font-size:${HEAD_EM[s]}em}`).join('')}
.h{text-align:center;overflow-wrap:anywhere}.h-l,.h-xl{font-weight:800;line-height:1.4}
.band{background:#000;color:#fff;border-radius:5px;display:flex;justify-content:space-between;align-items:center;gap:.5em;padding:.1em .8em;margin:.45em 0 .3em;font-weight:800;break-inside:avoid}
.band .bt{font-size:1.4em;overflow-wrap:break-word;min-width:0}.band .bv{white-space:nowrap;font-size:1.25em}.band .bv b{font-size:1.5em;font-weight:800;line-height:1.35}.band .bv b.long{font-size:1em}.band .bv b.mid{font-size:1.2em}
.pair{display:flex;justify-content:space-between;align-items:baseline;gap:.6em;font-size:1.05em}.pair span:last-child{white-space:nowrap}.pair b{font-weight:800}.pair small{font-size:.75em}
.line{border-top:2px solid #000;margin:.3em 0}
.info div{display:flex;gap:.5em;align-items:baseline;padding:.1em 0}.info div+div{border-top:1px solid #000}.info span{width:4em;flex-shrink:0;font-size:.93em}.info b{font-weight:800;font-size:1.04em;overflow-wrap:anywhere;min-width:0}
.frame{border:2px solid #000;border-radius:5px;padding:.15em .6em;margin:.4em 0;font-weight:800;font-size:1.05em;overflow-wrap:anywhere}.frame.dashed{border-style:dashed}.rc-k .frame{font-size:1.25em}
.grid{width:100%;border-collapse:collapse;table-layout:fixed;border:2px solid #000;margin:.5em 0}
.grid th,.grid td{border:1.5px solid #000;text-align:center;vertical-align:middle;padding:.3em .1em;line-height:1.35}.grid tr{break-inside:avoid}
.grid .g-it{text-align:right;padding-inline:.4em .2em;overflow-wrap:anywhere}
${(['invoice', 'kitchen'] as const).map(m => {
      const p = m === 'kitchen' ? '.grid.k' : '.grid.i', e = GRID_EM[m];
      return `${p} th{font-size:${e.th}em;font-weight:800}${GRID_COLS[m].map((c, i) => `${p} th:nth-child(${i + 1}){width:${c}%}`).join('')}${p} .g-n{font-size:${e.num}em;direction:ltr}${p} .g-nm{font-size:${e.name}em;font-weight:800}${p} .g-pr{font-size:${e.prep}em;font-weight:800}${p} .g-sub{font-size:${e.sub}em}${p} small{display:block;font-size:${e.unit}em;line-height:1.1;direction:rtl}`;
    }).join('\n')}
.grid b{font-weight:800}.g-pr{display:flex;align-items:baseline;gap:.4em}.g-pr::before{content:'';width:.6em;height:.6em;border-radius:50%;background:#000;flex-shrink:0}
.g-pt+.g-pt{border-top:1.5px dotted #000;margin-top:.2em;padding-top:.2em}
.br{break-after:page;page-break-after:always}
.t{line-height:1.35;overflow-wrap:anywhere}
.a-c{text-align:center}.a-r{text-align:right}.a-l{text-align:left}
.z-xs{font-size:${width === 58 ? 6 : 8}px}.z-s{font-size:12px}.z-m{font-size:14px}.z-l{font-size:18.5px}.z-xl{font-size:30px}
.row.z-m{font-size:13.5px}.row.z-l{font-size:17px}.row.z-xl{font-size:22px}
.b{font-weight:700}
.row{display:flex;justify-content:space-between;gap:6px;line-height:1.45}
.amt{white-space:nowrap;direction:ltr}
.rc-tbl{width:100%;border-collapse:collapse;border:1px solid #555;font-size:12.5px;margin:5px 0;table-layout:fixed}
.rc-tbl th{border:1px solid #555;border-bottom:1.5px solid #222;background:#f6f6f6;padding:5px 4px;font-weight:700;font-size:12px;text-align:center}
.rc-tbl th.c-it{text-align:right}
.rc-tbl td{border-inline:1px solid #999;border-bottom:1px dotted #999;padding:6px 4px;vertical-align:middle}
.rc-tbl tbody tr:last-child td{border-bottom:1px solid #555}
.rc-tbl .c-it{text-align:right;width:47%;vertical-align:top;overflow-wrap:anywhere}
.rc-tbl .c-q{text-align:center;width:17%;direction:ltr}
.rc-tbl .c-p{text-align:center;width:16%;direction:ltr}
.rc-tbl .c-t{text-align:center;width:20%;direction:ltr}
.rc-tbl .q-val{font-weight:700;display:block;line-height:1.25}
.rc-tbl .sub{font-size:11.5px;color:#333;margin-top:2px;line-height:1.35}
hr{border:0;border-top:1px dotted #777;margin:5px 0}
.gap{height:8px}
${width === 58 ? `.rc-tbl{font-size:10px}.rc-tbl th{font-size:8.5px;padding:4px 1px}.rc-tbl td{padding:4px 2px}.rc-tbl th.c-it{padding-inline-start:3px}
.rc-tbl .sub{font-size:9px}
.z-l{font-size:16px}.row.z-l{font-size:13px}.row.z-m{font-size:12px}` : ''}
</style></head><body>${body}</body></html>`;
  }

  // ===================== برنامج الطباعة =====================

  async agentStatus(url = this.settings.agentUrl): Promise<AgentStatus> {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 2500);
      const res = await fetch(url.replace(/\/+$/, '') + '/status', { signal: ctrl.signal });
      clearTimeout(t);
      if (!res.ok) return { ok: false };
      return { ok: true, ...(await res.json()) };
    } catch { return { ok: false }; }
  }

  private async sendToAgent(blocks: ReceiptBlock[], target: string, s: PrinterSettings): Promise<void> {
    if (isModern(blocks)) {
      const sample = 'أب 0123';
      const fonts = Promise.all(['700', '800'].map(w => document.fonts?.load(`${w} 20px Cairo`, sample))).catch(() => undefined);
      await Promise.race([fonts, new Promise(resolve => setTimeout(resolve, 2000))]);
    }
    const raster = this.toRaster(blocks, s.width);
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    const res = await fetch(s.agentUrl.replace(/\/+$/, '') + '/print', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target, width: raster.width, height: raster.height, data: raster.data, cut: true }),
      signal: ctrl.signal
    });
    clearTimeout(t);
    if (!res.ok) throw new Error(await res.text());
  }

  /** بيتولّد على الجهاز عشان يشتغل أوفلاين. */
  private qrCode(data: string) {
    const qr = qrcode(0, 'M');
    qr.addData(data);
    qr.make();
    return qr;
  }

  private qrImage(data: string): string {
    return this.qrCode(data).createDataURL(8, 0);
  }

  /** يرسم الإيصال صورة أبيض وأسود (1 بت) بعرض الطابعة. المتصفح بيتكفل بالحروف العربي. */
  toRaster(blocks: ReceiptBlock[], width: 80 | 58): { width: number; height: number; data: string } {
    const is58 = width === 58;
    const W = is58 ? 384 : 576;
    // هامش جانبي (8 نقط = 1 مم)؛ فوق وتحت أقل حاجة لأن الطابعة بتسيب مسافة القص لوحدها
    const pad = sideMargin(blocks, width) * 8;
    const inner = W - pad * 2;
    const snap = (v: number) => Math.floor(v) + 0.5;
    const font = (size: string | undefined, bold?: boolean) => {
      const px = size === 'xl' ? 58 : size === 'l' ? 34 : size === 's' ? 22 : size === 'xs' ? (is58 ? 12 : 16) : 27;
      return { css: `${bold ? 'bold ' : ''}${px}px Tahoma, Arial, sans-serif`, px };
    };
    const pxFont = (px: number, bold?: boolean) => ({ css: `${bold ? 'bold ' : ''}${px}px Tahoma, Arial, sans-serif`, px });

    const measureCanvas = document.createElement('canvas');
    const mctx = measureCanvas.getContext('2d')!;
    type Draw = { y: number; h: number; fn: (ctx: CanvasRenderingContext2D, y: number) => void };
    const draws: Draw[] = [];
    let y = 4;

    const wrap = (text: string, maxW: number): string[] => {
      const limit = Math.max(24, maxW);
      const words = text.split(/\s+/).filter(Boolean);
      const out: string[] = [];
      let cur = '';
      const pushBroken = (token: string) => {
        let chunk = '';
        for (const ch of token) {
          const next = chunk + ch;
          if (mctx.measureText(next).width <= limit || !chunk) chunk = next;
          else { out.push(chunk); chunk = ch; }
        }
        if (chunk) cur = chunk;
      };
      for (const w of words) {
        const next = cur ? cur + ' ' + w : w;
        if (mctx.measureText(next).width <= limit) {
          cur = next;
        } else if (!cur) {
          pushBroken(w);
        } else {
          out.push(cur);
          cur = '';
          if (mctx.measureText(w).width <= limit) cur = w;
          else pushBroken(w);
        }
      }
      if (cur) out.push(cur);
      return out.length ? out : [''];
    };

    for (const b of blocks) {
      if (b.k === 'hr') {
        const yy = y + 6;
        draws.push({
          y: yy, h: 2, fn: (ctx, at) => {
            ctx.strokeStyle = '#000';
            ctx.setLineDash([3, 4]);
            ctx.beginPath();
            ctx.moveTo(pad, snap(at));
            ctx.lineTo(W - pad, snap(at));
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.setLineDash([]);
          }
        });
        y += 13;
      } else if (b.k === 'gap') {
        y += b.lines ? b.lines * 42 : 12;
      } else if (b.k === 'line' || b.k === 'head' || b.k === 'band' || b.k === 'pair' || b.k === 'info' || b.k === 'frame' || b.k === 'grid') {
        const d = this.drawModern(b, { mctx, W, pad, inner, wrap, em: MODERN_PX[width] * 8 * 25.4 / 96, kitchen: isKitchen(blocks) });
        draws.push({ y, h: d.h, fn: d.fn });
        y += d.h;
      } else if (b.k === 'row') {
        const f = b.size === 'xl' ? pxFont(44, b.bold) : font(b.size, b.bold);
        mctx.font = f.css;
        const lw = mctx.measureText(b.l).width;
        const lines = wrap(b.r, inner - lw - 12);
        const lh = Math.round(f.px * 1.35);
        const top = y;
        draws.push({
          y: top, h: lh * lines.length, fn: (ctx, at) => {
            ctx.font = f.css;
            ctx.direction = 'rtl'; ctx.textAlign = 'right';
            lines.forEach((ln, i) => ctx.fillText(ln, W - pad, at + f.px + i * lh));
            ctx.direction = 'ltr'; ctx.textAlign = 'left';
            ctx.fillText(b.l, pad, at + f.px);
          }
        });
        y += lh * lines.length;
      } else if (b.k === 'tbl') {
        const size = (w58: number, w80: number) => is58 ? w58 : w80;
        const fH = pxFont(size(15, 21), true);
        const fItem = pxFont(size(17, 23), true);
        const fSub = pxFont(size(14, 20), false);
        const fQty = pxFont(size(16, 22), true);
        const fPrice = pxFont(size(15, 21), false);
        const fTotal = pxFont(size(16, 22), true);

        const cellPadX = is58 ? 4 : 7;
        const cellPadY = is58 ? 7 : 10;
        const lhItem = Math.round(fItem.px * 1.32);
        const lhSub = Math.round(fSub.px * 1.32);
        const lhQty = Math.round(fQty.px * 1.2);

        const wItem = Math.round(inner * TABLE_COLS[0] / 100);
        const wQty = Math.round(inner * TABLE_COLS[1] / 100);
        const wPrice = Math.round(inner * TABLE_COLS[2] / 100);
        const wTotal = inner - wItem - wQty - wPrice;

        // الرقم الطويل بيصغر على قد خانته بدل ما يعدي على الخط
        const fitCss = (ctx: CanvasRenderingContext2D, text: string, f: { css: string; px: number }, bold: boolean, colW: number) => {
          ctx.font = f.css;
          const w = ctx.measureText(text).width;
          const room = colW - 6;
          return w > room ? pxFont(Math.floor(f.px * room / w), bold).css : f.css;
        };

        // الحدود من اليسار لليمين: الإجمالي | السعر | الكمية | الصنف
        const x0 = pad;
        const x1 = x0 + wTotal;
        const x2 = x1 + wPrice;
        const x3 = x2 + wQty;
        const x4 = W - pad;

        const h = b.headers ?? ['الصنف', 'كمية', 'سعر', 'إجمالي'];
        const headerH = is58 ? 30 : 38;

        const prepared = b.rows.map(r => {
          mctx.font = fItem.css;
          const itemLines = wrap(r.item, wItem - cellPadX * 2);
          mctx.font = fSub.css;
          const subLines = (r.sub || []).flatMap(s => wrap(s, wItem - cellPadX * 2));
          const textH = itemLines.length * lhItem + (subLines.length ? 3 + subLines.length * lhSub : 0);
          return { r, itemLines, subLines, textH, rowH: cellPadY * 2 + Math.max(textH, lhQty) };
        });

        const totalTableH = headerH + prepared.reduce((sum, p) => sum + p.rowH, 0);
        const top = y + 4;
        draws.push({
          y: top, h: totalTableH, fn: (ctx, at) => {
            ctx.fillStyle = '#000';
            ctx.strokeStyle = '#000';

            // صف العناوين
            ctx.textBaseline = 'middle';
            const hcY = at + Math.round(headerH / 2);
            ctx.font = fH.css;
            ctx.direction = 'rtl';
            ctx.textAlign = 'right';
            ctx.fillText(h[0], x4 - cellPadX, hcY);
            ctx.textAlign = 'center';
            ctx.fillText(h[1], (x2 + x3) / 2, hcY);
            ctx.fillText(h[2], (x1 + x2) / 2, hcY);
            ctx.fillText(h[3], (x0 + x1) / 2, hcY);

            // خط فاصل أسفل العناوين (أوضح قليلاً)
            ctx.setLineDash([]);
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(x0, snap(at + headerH));
            ctx.lineTo(x4, snap(at + headerH));
            ctx.stroke();

            // صفوف البيانات
            let cy = at + headerH;
            prepared.forEach((p, idx) => {
              const r = p.r;
              // الصنف والتفاصيل (محاذاة لليمين مع هامش هادئ)
              ctx.textBaseline = 'alphabetic';
              ctx.direction = 'rtl';
              ctx.textAlign = 'right';
              let ty = cy + Math.max(cellPadY, Math.round((p.rowH - p.textH) / 2));
              ctx.font = fItem.css;
              for (const ln of p.itemLines) {
                ctx.fillText(ln, x4 - cellPadX, ty + fItem.px - 2);
                ty += lhItem;
              }
              if (p.subLines.length) {
                ty += 3;
                ctx.font = fSub.css;
                for (const sl of p.subLines) {
                  ctx.fillText(sl, x4 - cellPadX, ty + fSub.px - 2);
                  ty += lhSub;
                }
              }

              // الكمية / السعر / الإجمالي في المنتصف عمودياً وأفقياً
              ctx.textBaseline = 'middle';
              ctx.textAlign = 'center';
              const midY = cy + p.rowH / 2;
              ctx.direction = 'ltr';
              ctx.font = fitCss(ctx, r.qty, fQty, true, wQty);
              ctx.fillText(r.qty, (x2 + x3) / 2, midY);

              ctx.direction = 'ltr';
              ctx.font = fitCss(ctx, r.price, fPrice, false, wPrice);
              ctx.fillText(r.price, (x1 + x2) / 2, midY);

              ctx.font = fitCss(ctx, r.total, fTotal, true, wTotal);
              ctx.fillText(r.total, (x0 + x1) / 2, midY);

              cy += p.rowH;
              // فواصل صفوف ناعمة ومنقّطة بين الصفوف
              if (idx < prepared.length - 1) {
                ctx.lineWidth = 1;
                ctx.setLineDash([3, 3]);
                ctx.beginPath();
                ctx.moveTo(x0, snap(cy));
                ctx.lineTo(x4, snap(cy));
                ctx.stroke();
                ctx.setLineDash([]);
              }
            });

            // الإطار الخارجي والفواصل الرأسية (رفيعة ومرتّبة)
            ctx.setLineDash([]);
            ctx.lineWidth = 1;
            ctx.strokeRect(snap(x0), snap(at), Math.round(x4 - x0), Math.round(totalTableH));
            for (const xv of [x1, x2, x3]) {
              ctx.beginPath();
              ctx.moveTo(snap(xv), snap(at));
              ctx.lineTo(snap(xv), snap(at + totalTableH));
              ctx.stroke();
            }
            ctx.textBaseline = 'alphabetic';
          }
        });
        y += totalTableH + 8;
      } else if (b.k === 'qr') {
        const qr = this.qrCode(b.data);
        const n = qr.getModuleCount();
        // حوالي 3 سم (8 نقط = 1 مم)، وكل مربع عدد صحيح من النقط عشان يتقري
        const cell = Math.max(1, Math.floor(Math.min(240, inner) / n));
        const size = cell * n;
        const label = b.label;
        const f = font('s', false);
        const totalH = 12 + size + 8 + (label ? Math.round(f.px * 1.4) : 0);
        draws.push({
          y, h: totalH, fn: (ctx, at) => {
            const x = Math.floor((W - size) / 2), top = Math.round(at) + 12;
            ctx.fillStyle = '#000';
            for (let r = 0; r < n; r++)
              for (let c = 0; c < n; c++)
                if (qr.isDark(r, c)) ctx.fillRect(x + c * cell, top + r * cell, cell, cell);
            if (!label) return;
            ctx.font = f.css;
            ctx.direction = 'rtl';
            ctx.textAlign = 'center';
            ctx.fillText(label, W / 2, top + size + 4 + f.px);
          }
        });
        y += totalH;
      } else if (b.k === 't') {
        const f = font(b.size, b.bold);
        mctx.font = f.css;
        const lines = wrap(b.text, inner);
        const lh = Math.round(f.px * 1.35);
        const align = b.align ?? 'r';
        const totalH = lh * lines.length;
        draws.push({
          y, h: totalH, fn: (ctx, at) => {
            ctx.font = f.css;
            ctx.direction = 'rtl';
            ctx.textAlign = align === 'c' ? 'center' : align === 'l' ? 'left' : 'right';
            const x = align === 'c' ? W / 2 : align === 'l' ? pad : W - pad;
            lines.forEach((ln, i) => ctx.fillText(ln, x, at + f.px + i * lh));
          }
        });
        y += totalH;
      }
    }
    const H = Math.ceil(y + 8);

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#000';
    ctx.strokeStyle = '#000';
    for (const d of draws) d.fn(ctx, d.y);

    const img = ctx.getImageData(0, 0, W, H).data;
    const bytesPerRow = W / 8;
    const bits = new Uint8Array(bytesPerRow * H);
    for (let row = 0; row < H; row++) {
      for (let col = 0; col < W; col++) {
        const i = (row * W + col) * 4;
        const lum = img[i] * 0.299 + img[i + 1] * 0.587 + img[i + 2] * 0.114;
        if (lum < 150) bits[row * bytesPerRow + (col >> 3)] |= 0x80 >> (col & 7);
      }
    }
    let bin = '';
    for (let i = 0; i < bits.length; i += 0x8000) bin += String.fromCharCode(...bits.subarray(i, i + 0x8000));
    return { width: W, height: H, data: btoa(bin) };
  }

  /** رسم أجزاء الفاتورة وبون التجهيز في الصورة، بنفس نسب الـ HTML. `em` = حجم الخط الأساسي بالنقط. */
  private drawModern(
    b: Extract<ReceiptBlock, { k: 'line' | 'head' | 'band' | 'pair' | 'info' | 'frame' | 'grid' }>,
    env: { mctx: CanvasRenderingContext2D; W: number; pad: number; inner: number; em: number; kitchen: boolean; wrap: (text: string, maxW: number) => string[] }
  ): { h: number; fn: (ctx: CanvasRenderingContext2D, y: number) => void } {
    const { mctx, W, pad, inner, em, wrap } = env;
    type Font = { css: string; px: number };
    const font = (size: number, weight = 800): Font => {
      const px = Math.max(8, Math.floor(size * em));
      return { css: `${weight} ${px}px Cairo, Tahoma, Arial, sans-serif`, px };
    };
    const right = W - pad;
    const widthOf = (text: string, f: Font) => { mctx.font = f.css; return mctx.measureText(text).width; };
    const lines = (text: string, f: Font, maxW: number) => { mctx.font = f.css; return wrap(text, maxW); };
    /** يكتب نص متوسّط رأسياً على `cy` */
    const put = (ctx: CanvasRenderingContext2D, text: string, x: number, cy: number, f: Font, align: CanvasTextAlign, dir: 'rtl' | 'ltr' = 'rtl') => {
      ctx.textBaseline = 'middle';
      ctx.font = f.css; ctx.direction = dir; ctx.textAlign = align;
      ctx.fillText(text, x, cy);
      ctx.textBaseline = 'alphabetic';
    };
    /** يصغّر الخط لو النص أعرض من المتاح */
    const shrink = (text: string, f: Font, size: number, room: number): Font => {
      const w = widthOf(text, f);
      return w > room ? font(size * room / w) : f;
    };

    switch (b.k) {
      case 'line':
        return { h: Math.round(em * 0.6) + 3, fn: (ctx, y) => ctx.fillRect(pad, y + Math.round(em * 0.3), inner, 3) };

      case 'head': {
        const f = font(HEAD_EM[b.size], b.size === 'l' || b.size === 'xl' ? 800 : 700);
        // أرقام التليفونات الملزوقة بشرطة تتقسم عند الشرطة مش من نص الرقم
        const ls = lines(widthOf(b.text, f) > inner ? b.text.replace(/-/g, ' - ') : b.text, f, inner);
        const lh = Math.round(f.px * 1.4);
        return { h: lh * ls.length, fn: (ctx, y) => ls.forEach((ln, i) => put(ctx, ln, W / 2, y + lh * (i + 0.5), f, 'center')) };
      }

      case 'band': {
        const padX = Math.round(em * 0.8);
        const fT = font(1.4);
        const fL = font(1.25);
        // رقم الأونلاين طويل: بيصغر عشان يسيب مكان لنوع الطلب
        const long = !!b.label && b.value.length > 5;
        const side = b.label ?? b.unit;
        const sideW = side ? widthOf(side, fL) + em * 0.35 : 0;
        const fV = shrink(b.value, font(long ? 1.25 : 1.88), long ? 1.25 : 1.88, b.label ? inner * 0.62 - sideW : inner - padX * 2 - sideW - widthOf(b.title, fT) - em * 0.6);
        const valW = widthOf(b.value, fV);
        const ls = lines(b.title, fT, inner - padX * 2 - valW - sideW - em * 0.5);
        const lh = Math.round(fT.px * 1.35);
        const boxH = Math.round(Math.max(lh * ls.length + em * 0.3, em * 2.5) + em * 0.2);
        const top = Math.round(em * 0.45);
        return {
          h: top + boxH + Math.round(em * 0.3), fn: (ctx, y) => {
            const at = y + top;
            const mid = at + boxH / 2;
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(pad, at, inner, boxH, 10); else ctx.rect(pad, at, inner, boxH);
            ctx.fill();
            ctx.fillStyle = '#fff';
            ls.forEach((ln, i) => put(ctx, ln, right - padX, mid + (i - (ls.length - 1) / 2) * lh, fT, 'right'));
            // "رقم 10": الكلمة على يمين الرقم، و"905 ج.م": العملة على شماله
            const unitW = b.label ? 0 : sideW;
            put(ctx, b.value, pad + padX + unitW, mid, fV, 'left', 'ltr');
            if (b.label) put(ctx, b.label, pad + padX + valW + em * 0.35, mid, fL, 'left');
            else if (b.unit) put(ctx, b.unit, pad + padX, mid, fL, 'left');
            ctx.fillStyle = '#000';
          }
        };
      }

      case 'pair': {
        const fR = font(1.05, 700);
        const fV = font(1.05);
        const fU = font(0.8, 700);
        const unitW = b.unit ? widthOf(b.unit, fU) + em * 0.3 : 0;
        const ls = lines(b.r, fR, inner - widthOf(b.l, fV) - unitW - em * 0.6);
        const lh = Math.round(fR.px * 1.5);
        return {
          h: lh * ls.length, fn: (ctx, y) => {
            ls.forEach((ln, i) => put(ctx, ln, right, y + lh * (i + 0.5), fR, 'right'));
            put(ctx, b.l, pad + unitW, y + lh / 2, fV, 'left', 'ltr');
            if (b.unit) put(ctx, b.unit, pad, y + lh / 2, fU, 'left');
          }
        };
      }

      case 'info': {
        const fL = font(0.93, 700);
        const fV = font(1.04);
        const lh = Math.round(fV.px * 1.48);
        const valueX = right - Math.round(em * 4.2);
        const padY = Math.round(em * 0.1);
        const rows = b.rows.map(r => ({ r, ls: r.ltr ? [r.value] : lines(r.value, fV, valueX - pad) }));
        return {
          h: rows.reduce((s, r) => s + lh * r.ls.length + padY * 2 + 1, 0), fn: (ctx, y) => {
            let cy = y + lh / 2;
            rows.forEach(({ r, ls }, i) => {
              if (i) ctx.fillRect(pad, Math.round(cy - lh / 2), inner, 1);
              cy += padY + 1;
              put(ctx, r.label, right, cy, fL, 'right');
              for (const ln of ls) { put(ctx, ln, valueX, cy, fV, 'right', r.ltr ? 'ltr' : 'rtl'); cy += lh; }
              cy += padY;
            });
          }
        };
      }

      case 'frame': {
        const f = font(env.kitchen ? 1.25 : 1.05);
        const padX = Math.round(em * 0.6);
        const ls = lines(b.text, f, inner - padX * 2);
        const lh = Math.round(f.px * 1.45);
        const boxH = lh * ls.length + Math.round(em * 0.4);
        const top = Math.round(em * 0.4);
        return {
          h: top + boxH + top, fn: (ctx, y) => {
            ctx.lineWidth = 3;
            if (b.dashed) ctx.setLineDash([10, 7]);
            ctx.strokeRect(pad + 1.5, y + top + 1.5, inner - 3, boxH - 3);
            ctx.setLineDash([]);
            ctx.lineWidth = 1;
            ls.forEach((ln, i) => put(ctx, ln, right - padX, y + top + em * 0.2 + lh * (i + 0.5), f, 'right'));
          }
        };
      }

      case 'grid': {
        const mode = b.kitchen ? 'kitchen' : 'invoice';
        const e = GRID_EM[mode];
        const fH = font(e.th), fNm = font(e.name), fPr = font(e.prep), fSub = font(e.sub, 700), fN = font(e.num), fP = font(e.num, 700), fU = font(e.unit, 700);
        const lhOf = (f: Font) => Math.round(f.px * 1.36);
        // الحدود من اليمين لليسار: الصنف | الكمية | السعر | الإجمالي
        const xs = [right];
        for (const c of GRID_COLS[mode].slice(0, 3)) xs.push(xs[xs.length - 1] - Math.round(inner * c / 100));
        xs.push(pad);
        const cx = (i: number) => (xs[i] + xs[i + 1]) / 2;
        const colW = (i: number) => xs[i] - xs[i + 1];
        const padX = Math.round(em * 0.4);
        const padY = Math.round(em * 0.3);
        const dot = Math.round(fPr.px * 0.3);
        const indent = dot * 2 + Math.round(fPr.px * 0.4);
        const textX = right - padX;
        const textW = colW(0) - padX * 1.5;
        const headH = lhOf(fH) + padY * 2;

        const rows = b.rows.map(r => {
          const texts: { t: string; f: Font; indent?: number; dot?: boolean; sep?: boolean }[] = [];
          r.parts.forEach((p, pi) => {
            lines(p.name, fNm, textW).forEach((t, i) => texts.push({ t, f: fNm, sep: pi > 0 && i === 0 }));
            if (p.prep) lines(p.prep, fPr, textW - indent).forEach((t, i) => texts.push({ t, f: fPr, indent, dot: i === 0 }));
          });
          for (const s of r.sub) lines(s, fSub, textW).forEach(t => texts.push({ t, f: fSub }));
          const textH = texts.reduce((s, t) => s + lhOf(t.f) + (t.sep ? 8 : 0), 0);
          return { r, texts, textH, h: padY * 2 + Math.max(textH, lhOf(fN) + (r.qtyUnit ? lhOf(fU) : 0)) };
        });
        const tableH = headH + rows.reduce((s, r) => s + r.h, 0);
        const top = Math.round(em * 0.5);
        return {
          h: top + tableH + top, fn: (ctx, y) => {
            const at = y + top;
            put(ctx, 'الصنف', textX, at + headH / 2, fH, 'right');
            ['كمية', 'سعر', 'إجمالي'].forEach((t, i) => put(ctx, t, cx(i + 1), at + headH / 2, shrink(t, fH, e.th, colW(i + 1) - 6), 'center'));
            let cy = at + headH;
            for (const { r, texts, textH, h } of rows) {
              ctx.fillRect(pad, cy - 1, inner, 2);
              const mid = cy + h / 2;
              let ty = mid - textH / 2;
              for (const t of texts) {
                if (t.sep) {
                  ctx.setLineDash([3, 4]);
                  ctx.beginPath(); ctx.moveTo(textX, Math.floor(ty + 3) + 0.5); ctx.lineTo(textX - textW, Math.floor(ty + 3) + 0.5); ctx.stroke();
                  ctx.setLineDash([]);
                  ty += 8;
                }
                const lh = lhOf(t.f);
                if (t.dot) { ctx.beginPath(); ctx.arc(textX - dot, ty + lh / 2, dot, 0, Math.PI * 2); ctx.fill(); }
                put(ctx, t.t, textX - (t.indent ?? 0), ty + lh / 2, t.f, 'right');
                ty += lh;
              }
              const unitShift = r.qtyUnit ? lhOf(fU) / 2 : 0;
              put(ctx, r.qty, cx(1), mid - unitShift, shrink(r.qty, fN, e.num, colW(1) - 8), 'center', 'ltr');
              if (r.qtyUnit) put(ctx, r.qtyUnit, cx(1), mid + lhOf(fN) / 2, fU, 'center');
              put(ctx, r.price, cx(2), mid, shrink(r.price, fP, e.num, colW(2) - 8), 'center', 'ltr');
              put(ctx, r.total, cx(3), mid, shrink(r.total, fN, e.num, colW(3) - 8), 'center', 'ltr');
              cy += h;
            }
            for (const x of xs.slice(1, 4)) ctx.fillRect(x - 1, at, 2, tableH);
            ctx.lineWidth = 3;
            ctx.strokeRect(pad + 1.5, at + 1.5, inner - 3, tableH - 3);
            ctx.lineWidth = 1;
          }
        };
      }
    }
  }

  /** إرسال نبضة فتح درج النقدية عبر برنامج الطباعة المحلي. */
  async openCashDrawer(): Promise<boolean> {
    const s = this.settings;
    if (s.mode !== 'agent' || !s.target?.trim()) return false;
    try {
      const res = await fetch(`${s.agentUrl.replace(/\/+$/, '')}/drawer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: s.target.trim() })
      });
      return res.ok;
    } catch {
      return false;
    }
  }
}
