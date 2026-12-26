import { Injectable } from '@angular/core';
import { CHANNEL_LABELS, PosBootstrap, PosBusinessDay, PosOrder, PosOrderLine, PosShift, PosShiftSummary } from './pos.models';
import { posStorageKey } from './pos-api.service';
import { dayLabel, getActiveStoreTimeZone, parseUtcDate, shiftLabel } from '../../shared/utils/date-utils';
import { INVOICE_CREDIT, printReceiptHtml, RECEIPT_SIDE_MARGIN_MM } from '../../shared/utils/receipt-print.util';
import { buildZatcaTlvBase64, calculateVatAmount, zatcaQrImageUrl } from '../../shared/utils/zatca-qr';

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

/**
 * سطر في الإيصال. نفس الشكل بيترسم HTML (طباعة المتصفح) أو صورة (برنامج الطباعة).
 * `big` = خط أكبر لبون التجهيز عشان يتقري من بعيد في المطبخ.
 * `wide` = خانة السعر والإجمالي أعرض وبخط أكبر (الفاتورة).
 */
export type ReceiptBlock =
  | { k: 't'; text: string; size?: 'xs' | 's' | 'm' | 'l' | 'xl'; bold?: boolean; align?: 'c' | 'r' | 'l'; invert?: boolean }
  | { k: 'row'; r: string; l: string; bold?: boolean; size?: 's' | 'm' | 'l' | 'xl' }
  | { k: 'meta3'; numLabel: string; numValue: string; timeLabel: string; timeValue: string; dateLabel: string; dateValue: string; big?: boolean }
  | { k: 'box'; rows: { label: string; value: string; bold?: boolean; ltr?: boolean }[]; big?: boolean }
  | { k: 'kitem'; title: string; qty: string; price?: string; prep?: string | null; mods?: string[]; note?: string | null }
  | { k: 'tbl'; headers?: [string, string, string, string]; rows: { item: string; itemLines?: string[]; qty: string; qtyUnit?: string; price: string; total: string; sub?: string[] }[]; big?: boolean; wide?: boolean }
  | { k: 'qr'; data: string; label?: string }
  | { k: 'hr' }
  /** `lines` = عدد سطور فاضية كاملة (من غيره مسافة صغيرة) */
  | { k: 'gap'; lines?: number };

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

/** بون التجهيز (الخط الكبير) بياخد عرض الورق كله تقريباً. */
const BIG_SIDE_MARGIN_MM = 1;

/** عرض أعمدة الجدول %: الصنف، الكمية، السعر، الإجمالي. */
const TABLE_COLS = { normal: [47, 17, 16, 20], big: [47, 16, 16.5, 20.5], wide: [43, 16, 20, 21] };
const tableCols = (b: { big?: boolean; wide?: boolean }) => b.big ? TABLE_COLS.big : b.wide ? TABLE_COLS.wide : TABLE_COLS.normal;

const isBig = (blocks: ReceiptBlock[]) => blocks.some(b => 'big' in b && b.big);
const sideMargin = (blocks: ReceiptBlock[], width: 80 | 58) => isBig(blocks) ? BIG_SIDE_MARGIN_MM : RECEIPT_SIDE_MARGIN_MM[width];

const DEFAULT_SETTINGS: PrinterSettings = { mode: 'browser', width: 80, agentUrl: 'http://127.0.0.1:17777' };

export interface AgentStatus {
  ok: boolean;
  version?: string;
  printers?: string[];
  ports?: string[];
}

/**
 * الطباعة على طابعة حرارية 80مم.
 * - بون التجهيز: للمطبخ، بخط كبير ومن غير أسعار.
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

  private buildTableRows(lines: PosOrderLine[], menuProducts?: { id: number; bc?: boolean }[]): { item: string; itemLines?: string[]; qty: string; qtyUnit?: string; price: string; total: string; sub?: string[] }[] {
    let menuLookup: Map<number, boolean> | undefined;
    if (menuProducts?.length) {
      menuLookup = new Map<number, boolean>();
      for (const p of menuProducts) menuLookup.set(p.id, !!p.bc);
    }
    return lines.map(l => {
      const isWeighted = l.w != null && l.w > 0;
      const qty = isWeighted
        ? Number((l.w! / 1000).toFixed(3)).toLocaleString('en-US', { maximumFractionDigits: 3 })
        : `${l.q}`;
      const qtyUnit = isWeighted ? 'كجم' : undefined;
      const allowPieces = l.bc === true || (l.pid != null && (menuLookup?.get(l.pid) ?? this.piecesByProduct.get(l.pid)) === true);
      const isCounted = isWeighted && (l.q > 1 || allowPieces);
      const splits = this.parsePrepSplits(l.prep);
      let item = l.n;
      let itemLines: string[] | undefined;
      const sub: string[] = [];

      if (splits) {
        itemLines = splits.map(s => `${s.count}\u200F x ${l.n} ${s.name}`);
        item = itemLines[0];
      } else if (isCounted) {
        itemLines = [l.prep ? `${l.q}\u200F x ${l.n} ${l.prep}` : `${l.q}\u200F x ${l.n}`];
        item = itemLines[0];
      } else {
        if (l.prep) sub.push(`• ${l.prep}`);
      }

      for (const m of l.mods || []) sub.push(`+ ${m}`);
      if (l.note) sub.push(`ملاحظة: ${l.note}`);
      return {
        item,
        itemLines,
        qty,
        qtyUnit,
        price: l.p ? l.p.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '-',
        total: l.t.toLocaleString('en-US', { maximumFractionDigits: 2 }),
        sub
      };
    });
  }

  /** إيصال التجهيز للمطبخ بجدول مربعات منظّم وصفوف ناعمة وهادئة. */
  kitchenTicket(o: PosOrder, lines?: PosOrderLine[], title?: string, modified = false, currency = ''): ReceiptBlock[] {
    const itemsList = lines ?? o.lines ?? [];
    // سطرين فاضيين فوق وتحت عشان البون يبقى أطول ويتمسك ويتعلق بسهولة
    const blocks: ReceiptBlock[] = [{ k: 'gap', lines: 2 }];
    if (modified) {
      blocks.push(
        { k: 't', text: '★ طلب معدّل ★', size: 'l', bold: true, align: 'c' },
        { k: 't', text: this.header(o), size: 'l', bold: true, align: 'c' }
      );
    } else if (title) {
      blocks.push(
        { k: 't', text: title, size: 'l', bold: true, align: 'c' },
        { k: 't', text: this.header(o), size: 'l', bold: true, align: 'c' }
      );
    } else {
      blocks.push({ k: 't', text: `تجهيز ${this.header(o)}`, size: 'l', bold: true, align: 'c' });
    }
    blocks.push({ k: 'meta3', numLabel: 'رقم', numValue: this.orderNoBox(o), timeLabel: 'توقيت', timeValue: this.timeOnly(o.at), dateLabel: 'تاريخ', dateValue: this.dateOnly(o.at), big: true });

    const infoRows: { label: string; value: string; bold?: boolean; ltr?: boolean }[] = [];
    if ((o.ch === 'delivery' || o.src === 'online') && o.cust) {
      const zone = o.ch === 'delivery' && o.zone ? ` - ${o.zone}` : '';
      infoRows.push({ label: 'العميل', value: o.cust + zone, bold: true });
    } else if (o.ch === 'delivery' && o.zone) {
      infoRows.push({ label: 'المنطقة', value: o.zone });
    }
    if (o.cashier) {
      infoRows.push({ label: 'الكاشير', value: o.cashier });
    }
    if (o.scheduledFor) {
      infoRows.push({ label: 'موعد الجدولة', value: this.time(o.scheduledFor), bold: true });
    }
    if (infoRows.length) {
      blocks.push({ k: 'box', rows: infoRows, big: true });
    }

    blocks.push(
      { k: 'tbl', headers: ['الصنف', 'كمية', 'سعر', 'إجمالي'], rows: this.buildTableRows(itemsList), big: true },
      { k: 'row', r: 'عدد الأصناف', l: String(itemsList.length), size: 'm' }
    );
    if (o.total > 0) {
      blocks.push({ k: 'row', r: 'الإجمالي', l: this.money(o.total, currency), bold: true, size: 'l' });
    }
    if (o.notes) {
      blocks.push({ k: 'box', rows: [{ label: 'ملاحظات الطلب', value: o.notes, bold: true }], big: true });
    }
    blocks.push({ k: 'gap', lines: 2 });
    return blocks;
  }

  /** فاتورة العميل (تدعم ضريبة القيمة المضافة ورمز ZATCA Phase 1 QR عند التفعيل). */
  invoice(o: PosOrder, boot: PosBootstrap, title = 'فاتورة'): ReceiptBlock[] {
    const c = boot.store.currency || 'ر.س';
    const tz = boot.store.timeZone;
    const isVat = !!boot.store.taxEnabled && (boot.store.taxRate ?? 0) > 0;
    const blocks: ReceiptBlock[] = [
      { k: 't', text: boot.store.name, size: 'l', bold: true, align: 'c' },
      { k: 't', text: boot.branch.name, size: 's', align: 'c' }
    ];
    if (boot.branch.phone || boot.store.phone) blocks.push({ k: 't', text: (boot.branch.phone || boot.store.phone)!, size: 's', align: 'c' });
    if (isVat && boot.store.vatNumber) {
      blocks.push({ k: 't', text: `الرقم الضريبي: ${boot.store.vatNumber}`, size: 's', align: 'c', bold: true });
    }
    blocks.push(
      { k: 'hr' },
      { k: 't', text: isVat ? 'فاتورة ضريبية مبسطة' : title, size: 'm', bold: true, align: 'c' },
      { k: 't', text: this.header(o), size: 's', bold: true, align: 'c' },
      { k: 'meta3', numLabel: 'رقم', numValue: this.orderNoBox(o), timeLabel: 'توقيت', timeValue: this.timeOnly(o.at, tz), dateLabel: 'تاريخ', dateValue: this.dateOnly(o.at, tz) }
    );
    if (o.cashier) {
      blocks.push({ k: 'row', r: `الكاشير: ${o.cashier}`, l: '', size: 's' });
    }
    if (o.ch === 'delivery') {
      const infoRows: { label: string; value: string; bold?: boolean; ltr?: boolean }[] = [
        { label: 'العميل', value: o.cust, bold: true }
      ];
      if (o.phone) infoRows.push({ label: 'الجوال', value: o.phone, bold: true, ltr: true });
      if (o.zone) infoRows.push({ label: 'المنطقة', value: o.zone });
      if (o.addr) infoRows.push({ label: 'العنوان', value: o.addr });
      if (o.driver) infoRows.push({ label: 'مندوب التوصيل', value: o.driver });
      blocks.push({ k: 'box', rows: infoRows });
    }
    blocks.push({ k: 'tbl', headers: ['الصنف', 'كمية', 'سعر', 'إجمالي'], rows: this.buildTableRows(o.lines ?? [], boot.menu?.products), wide: true });
    blocks.push({ k: 'row', r: 'الإجمالي الفرعي', l: this.money(o.sub, c) });
    if (o.disc) blocks.push({ k: 'row', r: 'الخصم', l: '- ' + this.money(o.disc, c) });
    if (o.fee) blocks.push({ k: 'row', r: 'رسوم التوصيل', l: this.money(o.fee, c) });
    if (o.svc) blocks.push({ k: 'row', r: `رسوم الخدمة ${boot.settings.serviceChargePercent}%`, l: this.money(o.svc, c) });
    let vatAmount = 0;
    if (isVat) {
      vatAmount = calculateVatAmount(o.total, boot.store.taxRate!, boot.store.pricesIncludeTax !== false);
      blocks.push({
        k: 'row',
        r: `ضريبة القيمة المضافة (${boot.store.taxRate}%)${boot.store.pricesIncludeTax !== false ? ' شاملة' : ''}`,
        l: this.money(vatAmount, c),
        size: 's'
      });
    }
    blocks.push(
      { k: 'hr' },
      { k: 'row', r: 'الإجمالي المطلوب', l: this.money(o.total, c), bold: true, size: 'l' }
    );
    // الدفع المقسّم
    if (o.paid && (o.cashPaid ?? 0) > 0 && (o.cardPaid ?? 0) > 0) {
      blocks.push({ k: 'row', r: 'نقداً', l: this.money(o.cashPaid, c), size: 's' });
      blocks.push({ k: 'row', r: 'بطاقة', l: this.money(o.cardPaid, c), size: 's' });
    } else {
      blocks.push({ k: 't', text: o.pay === 'online' ? 'مدفوع إلكترونياً' : o.paid ? (o.pay === 'card' ? 'الدفع: بطاقة' : 'الدفع: نقداً') : o.ch === 'dinein' ? 'لم يتم السداد بعد' : o.pay === 'card' ? 'بطاقة عند الاستلام' : 'نقداً عند الاستلام', size: 's', align: 'c' });
    }
    if (o.notes) blocks.push({ k: 'box', rows: [{ label: 'ملاحظات', value: o.notes }] });
    if (isVat && boot.store.vatNumber) {
      const tlv = buildZatcaTlvBase64({
        sellerName: boot.store.name,
        vatNumber: boot.store.vatNumber,
        timestampIso: parseUtcDate(o.at).toISOString(),
        totalWithVat: o.total,
        vatTotal: vatAmount
      });
      if (tlv) {
        blocks.push({ k: 'gap' }, { k: 'qr', data: tlv, label: 'فاتورة إلكترونية متوافقة مع الزكاة والضريبة' });
      }
    }
    if (boot.settings.receiptFooter) blocks.push({ k: 'gap' }, { k: 't', text: boot.settings.receiptFooter, size: 's', align: 'c' });
    // سطر فاضي وبعده توقيع الشركة بخط صغير جداً
    blocks.push({ k: 'gap' }, { k: 'gap' }, { k: 't', text: INVOICE_CREDIT, size: 'xs', align: 'c' });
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

  toHtml(pages: ReceiptBlock[][], width: 80 | 58): string {
    const paper = width === 58 ? 48 : 72;
    // الرقم الطويل (زي 15,937.5) بيصغر على قد خانته بدل ما يدخل في اللي جنبه
    const fitNum = (text: string, basePx: number, bold: boolean, colPercent: number, big: boolean): string => {
      if (!/^[\d.,]+$/.test(text)) return '';
      const margin = big ? BIG_SIDE_MARGIN_MM : RECEIPT_SIDE_MARGIN_MM[width];
      const cellPadding = width === 58 ? 4 : big ? 6 : 8;
      const room = (paper - margin * 2) * 96 / 25.4 * colPercent / 100 - cellPadding + 1;
      const digits = text.replace(/\D/g, '').length;
      const em = digits * (bold ? 0.64 : 0.55) + (text.length - digits) * 0.32;
      return em * basePx > room ? ` style="font-size:${(Math.floor(room / em * 10) / 10).toFixed(1)}px"` : '';
    };
    const body = pages.map((blocks, i) => `<section class="rc${isBig(blocks) ? ' rc-big' : ''}${i < pages.length - 1 ? ' br' : ''}">${blocks.map(b => {
      switch (b.k) {
        case 'hr': return '<hr>';
        case 'gap': return b.lines ? `<div style="height:${b.lines * 20}px"></div>` : '<div class="gap"></div>';
        case 'qr': return `<div style="text-align:center;margin:6px 0"><img src="${zatcaQrImageUrl(b.data, 130)}" alt="ZATCA QR" style="width:120px;height:120px;display:inline-block" />${b.label ? `<div style="font-size:10px;margin-top:2px">${this.esc(b.label)}</div>` : ''}</div>`;
        case 'row': return `<div class="row z-${b.size ?? 'm'}${b.bold ? ' b' : ''}"><span>${this.esc(b.r)}</span><span class="amt">${this.esc(b.l)}</span></div>`;
        case 'meta3':
          return `<div class="meta3${b.big ? ' big' : ''}">` +
            `<div class="mc"><span class="ml">${this.esc(b.numLabel)}</span><span class="meta-num">${this.esc(b.numValue)}</span></div>` +
            `<div class="mc"><span class="ml">${this.esc(b.timeLabel)}</span><span class="mv">${this.esc(b.timeValue)}</span></div>` +
            `<div class="mc"><span class="ml">${this.esc(b.dateLabel)}</span><span class="mv">${this.esc(b.dateValue)}</span></div>` +
            `</div>`;
        case 'box':
          return `<div class="rc-box${b.big ? ' big' : ''}">${b.rows.map(r =>
            `<div class="bx-row${r.bold ? ' b' : ''}"><span>${this.esc(r.label)}: </span><span${r.ltr ? ' dir="ltr" class="bx-ltr"' : ''}>${this.esc(r.value)}</span></div>`
          ).join('')}</div>`;
        case 'kitem': {
          const priceHtml = b.price ? `<span class="ki-price">${this.esc(b.price)}</span>` : '';
          const prepHtml = b.prep ? `<div class="ki-prep">▶ ${this.esc(b.prep)}</div>` : '';
          const modsHtml = (b.mods || []).map(m => `<div class="ki-mod">+ ${this.esc(m)}</div>`).join('');
          const noteHtml = b.note ? `<div class="ki-note">★ ملاحظة: ${this.esc(b.note)}</div>` : '';
          return `<div class="ki"><div class="ki-top"><span class="ki-main"><span class="ki-qty">${this.esc(b.qty)}</span><span class="ki-name">${this.esc(b.title)}</span></span>${priceHtml}</div>${prepHtml}${modsHtml}${noteHtml}</div>`;
        }
        case 'tbl': {
          const h = b.headers ?? ['الصنف', 'كمية', 'سعر', 'إجمالي'];
          const cols = tableCols(b);
          const px = width === 58 ? (b.big ? 11.5 : 10) : b.big ? 15 : 12.5;
          const moneyPx = b.wide ? (width === 58 ? 12 : 15) : px;
          const rowsHtml = b.rows.map(r => {
            const itemHtml = r.itemLines?.length
              ? r.itemLines.map(ln => `<div class="it-split">${this.esc(ln)}</div>`).join('')
              : `<strong>${this.esc(r.item)}</strong>`;
            return `<tr>` +
              `<td class="c-it">${itemHtml}${(r.sub || []).map(s => `<div class="sub">${this.esc(s)}</div>`).join('')}</td>` +
              `<td class="c-q"><span class="q-val"${fitNum(r.qty, px, true, cols[1], !!b.big)}>${this.esc(r.qty)}</span>${r.qtyUnit ? `<span class="q-unit">${this.esc(r.qtyUnit)}</span>` : ''}</td>` +
              `<td class="c-p"${fitNum(r.price, moneyPx, false, cols[2], !!b.big)}>${this.esc(r.price)}</td>` +
              `<td class="c-t b"${fitNum(r.total, moneyPx, true, cols[3], !!b.big)}>${this.esc(r.total)}</td>` +
              `</tr>`;
          }).join('');
          return `<table class="rc-tbl${b.big ? ' big' : b.wide ? ' wide' : ''}"><thead><tr><th class="c-it">${this.esc(h[0])}</th><th class="c-q">${this.esc(h[1])}</th><th class="c-p">${this.esc(h[2])}</th><th class="c-t">${this.esc(h[3])}</th></tr></thead><tbody>${rowsHtml}</tbody></table>`;
        }
        default: return `<div class="t z-${b.size ?? 'm'} a-${b.align ?? 'r'}${b.bold ? ' b' : ''}${b.invert ? ' inv' : ''}">${this.esc(b.text)}</div>`;
      }
    }).join('')}</section>`).join('');
    return `<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>إيصال</title><style>
@page{margin:0}
*{box-sizing:border-box;-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}
body{margin:0;font-family:Tahoma,Arial,sans-serif;color:#000;background:#fff;-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}
.rc{width:${paper}mm;margin:0 auto;padding:1mm ${RECEIPT_SIDE_MARGIN_MM[width]}mm 2mm}
.rc-big{padding-inline:${BIG_SIDE_MARGIN_MM}mm}
.br{break-after:page;page-break-after:always}
.t{line-height:1.35;overflow-wrap:anywhere}
.inv{background:#000;color:#fff;border:1.5px solid #000;padding:4px 8px;border-radius:4px;letter-spacing:0.3px}
.a-c{text-align:center}.a-r{text-align:right}.a-l{text-align:left}
.z-xs{font-size:${width === 58 ? 6 : 8}px}.z-s{font-size:12px}.z-m{font-size:14px}.z-l{font-size:18.5px}.z-xl{font-size:30px}
.row.z-m{font-size:13.5px}.row.z-l{font-size:17px}.row.z-xl{font-size:22px}
.b{font-weight:700}
.row{display:flex;justify-content:space-between;gap:6px;line-height:1.45}
.amt{white-space:nowrap;direction:ltr}
.meta3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:4px;margin:4px 0 6px;align-items:center}
.meta3 .mc{display:flex;flex-direction:column;align-items:center;gap:2px}
.meta3 .ml{font-size:11.5px;color:#444;font-weight:700}
.meta3 .mv{font-size:13px;font-weight:700;direction:ltr;white-space:nowrap}
.meta-num{border:1px solid #222;border-radius:4px;padding:2px 10px;font-size:15.5px;font-weight:700;display:inline-block;direction:ltr;white-space:nowrap;line-height:1.25}
.rc-box{border:1px solid #777;border-radius:5px;padding:5px 7px;margin:4px 0;font-size:12.5px;line-height:1.45}
.rc-box .bx-row{margin:1px 0;overflow-wrap:anywhere}
.rc-box .bx-ltr{display:inline-block;unicode-bidi:isolate}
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
.rc-tbl .q-unit{display:block;font-size:10.5px;color:#444;direction:rtl;font-weight:400;line-height:1.2}
.rc-tbl .sub{font-size:11.5px;color:#333;margin-top:2px;line-height:1.35}
.rc-tbl .it-split{font-size:14.5px;font-weight:800;line-height:1.4}
.rc-tbl .it-split+.it-split{border-top:1px dotted #ccc;margin-top:3px;padding-top:3px}
${['it', 'q', 'p', 't'].map((c, i) => `.rc-tbl.big .c-${c}{width:${TABLE_COLS.big[i]}%}.rc-tbl.wide .c-${c}{width:${TABLE_COLS.wide[i]}%}`).join('')}
.rc-tbl.wide td.c-p,.rc-tbl.wide td.c-t{font-size:${width === 58 ? 12 : 15}px}
${width === 58 ? `.meta3.big .ml{font-size:10px}.meta3.big .mv{font-size:10.5px}.meta3.big .meta-num{font-size:14px}
.rc-box.big{font-size:12px}
.rc-tbl.big{font-size:11.5px}.rc-tbl.big th{font-size:9.5px}.rc-tbl.big .sub{font-size:10.5px}.rc-tbl.big .q-unit{font-size:9px}.rc-tbl.big .it-split{font-size:12.5px}` : `.meta3.big .ml{font-size:13px}.meta3.big .mv{font-size:14.5px}.meta3.big .meta-num{font-size:19px}
.rc-box.big{font-size:15px}
.rc-tbl.big{font-size:15px}.rc-tbl.big th{font-size:13.5px;padding:5px 3px}.rc-tbl.big td{padding:6px 3px}
.rc-tbl.big .sub{font-size:13.5px}.rc-tbl.big .q-unit{font-size:12px}.rc-tbl.big .c-it strong,.rc-tbl.big .it-split{font-size:16px}`}
.ki{border-bottom:1px dotted #666;padding:6px 2px;margin:0;page-break-inside:avoid}
.ki-top{display:flex;justify-content:space-between;align-items:baseline;gap:8px}
.ki-main{display:flex;align-items:baseline;gap:7px;min-width:0}
.ki-name{font-size:15px;font-weight:700;line-height:1.3}
.ki-price{font-size:13.5px;font-weight:700;white-space:nowrap;direction:ltr}
.ki-qty{background:#000;color:#fff;font-size:12px;font-weight:700;padding:1px 6px;border-radius:3px;white-space:nowrap;direction:ltr;flex-shrink:0}
.ki-prep{font-size:12.5px;font-weight:700;margin-top:3px;margin-right:34px;border-right:2.5px solid #000;padding-right:5px}
.ki-mod{font-size:12px;margin-top:2px;margin-right:34px;padding-right:6px}
.ki-note{font-size:12px;font-weight:700;margin-top:3px;margin-right:34px;padding:2px 5px;border:1px dashed #000}
hr{border:0;border-top:1px dotted #777;margin:5px 0}
.gap{height:8px}
${width === 58 ? `.meta3{gap:2px;grid-template-columns:auto auto auto;justify-content:space-between}
.meta3 .ml{font-size:9px}.meta3 .mv{font-size:9.5px}.meta-num{font-size:12px;padding:1px 7px}
.rc-box{font-size:10.5px;padding:4px 5px}
.rc-tbl{font-size:10px}.rc-tbl th{font-size:8.5px;padding:4px 1px}.rc-tbl td{padding:4px 2px}.rc-tbl th.c-it{padding-inline-start:3px}
.rc-tbl .sub{font-size:9px}.rc-tbl .q-unit{font-size:8px}.rc-tbl .it-split{font-size:11px}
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
      } else if (b.k === 'meta3') {
        const fLbl = pxFont(is58 ? 15 : b.big ? 23 : 20, true);
        const fVal = pxFont(is58 ? (b.big ? 18 : 17) : b.big ? 27 : 23, true);
        const fNum = pxFont(is58 ? (b.big ? 25 : 21) : b.big ? 34 : 27, true);
        const colW = inner / 3;
        const cNumX = pad + colW * 2.5;
        const cTimeX = pad + colW * 1.5;
        const cDateX = pad + colW * 0.5;
        mctx.font = fNum.css;
        const numBoxW = Math.min(colW - 10, Math.max(is58 ? 58 : 78, mctx.measureText(b.numValue).width + (is58 ? 20 : 28)));
        const numBoxH = is58 ? (b.big ? 34 : 30) : b.big ? 46 : 38;
        const lblH = Math.round(fLbl.px * 1.35);
        const totalH = lblH + numBoxH + 12;
        const top = y + 4;
        draws.push({
          y: top, h: totalH, fn: (ctx, at) => {
            const lblY = at + Math.round(lblH / 2);
            const valCenterY = at + lblH + 4 + Math.round(numBoxH / 2);
            ctx.fillStyle = '#000';
            ctx.strokeStyle = '#000';
            ctx.textBaseline = 'middle';

            ctx.font = fLbl.css;
            ctx.direction = 'rtl';
            ctx.textAlign = 'center';
            ctx.fillText(b.numLabel, cNumX, lblY);
            ctx.fillText(b.timeLabel, cTimeX, lblY);
            ctx.fillText(b.dateLabel, cDateX, lblY);

            const bx = snap(cNumX - numBoxW / 2);
            const by = snap(at + lblH + 4);
            ctx.lineWidth = 1;
            ctx.strokeRect(bx, by, Math.round(numBoxW), numBoxH);

            ctx.direction = 'ltr';
            ctx.textAlign = 'center';
            ctx.font = fNum.css;
            ctx.fillText(b.numValue, cNumX, valCenterY + 1);
            ctx.font = fVal.css;
            ctx.fillText(b.timeValue, cTimeX, valCenterY);
            ctx.fillText(b.dateValue, cDateX, valCenterY);

            ctx.textBaseline = 'alphabetic';
          }
        });
        y += totalH + 6;
      } else if (b.k === 'box') {
        const boxPx = is58 ? (b.big ? 21 : 17) : b.big ? 28 : 22;
        const fB = pxFont(boxPx, false);
        const fBB = pxFont(boxPx, true);
        const boxPadX = is58 ? 8 : 12;
        const boxPadY = is58 ? 7 : 9;
        const lh = Math.round(fB.px * 1.4);
        const innerBoxW = inner - boxPadX * 2;
        type BoxItem = { lines: string[]; bold: boolean; ltr?: boolean; labelPrefix?: string; value?: string };
        const rendered: BoxItem[] = [];
        let contentH = 0;
        for (const r of b.rows) {
          mctx.font = r.bold ? fBB.css : fB.css;
          if (r.ltr) {
            const prefix = `${r.label}: `;
            const pw = mctx.measureText(prefix).width;
            if (pw + mctx.measureText(r.value).width <= innerBoxW) {
              rendered.push({ lines: [], bold: !!r.bold, ltr: true, labelPrefix: prefix, value: r.value });
              contentH += lh;
            } else {
              rendered.push({ lines: [prefix.trim()], bold: !!r.bold });
              rendered.push({ lines: [r.value], bold: !!r.bold, ltr: true });
              contentH += lh * 2;
            }
          } else {
            const lines = wrap(`${r.label}: ${r.value}`, innerBoxW);
            rendered.push({ lines, bold: !!r.bold });
            contentH += lines.length * lh;
          }
        }
        const totalH = boxPadY * 2 + contentH;
        const top = y + 4;
        draws.push({
          y: top, h: totalH, fn: (ctx, at) => {
            ctx.strokeStyle = '#000';
            ctx.fillStyle = '#000';
            ctx.lineWidth = 1;
            ctx.strokeRect(snap(pad), snap(at), Math.round(inner), Math.round(totalH));
            let cy = at + boxPadY;
            for (const item of rendered) {
              ctx.font = item.bold ? fBB.css : fB.css;
              if (item.ltr && item.labelPrefix && item.value) {
                ctx.direction = 'rtl';
                ctx.textAlign = 'right';
                ctx.fillText(item.labelPrefix, W - pad - boxPadX, cy + fB.px);
                const pw = ctx.measureText(item.labelPrefix).width;
                ctx.direction = 'ltr';
                ctx.textAlign = 'right';
                ctx.fillText(item.value, W - pad - boxPadX - pw, cy + fB.px);
                cy += lh;
              } else if (item.ltr) {
                ctx.direction = 'ltr';
                ctx.textAlign = 'right';
                for (const ln of item.lines) {
                  ctx.fillText(ln, W - pad - boxPadX, cy + fB.px);
                  cy += lh;
                }
              } else {
                ctx.direction = 'rtl';
                ctx.textAlign = 'right';
                for (const ln of item.lines) {
                  ctx.fillText(ln, W - pad - boxPadX, cy + fB.px);
                  cy += lh;
                }
              }
            }
          }
        });
        y += totalH + 8;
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
      } else if (b.k === 'kitem') {
        const fTitle = font('m', true);
        const fPrice = font('m', true);
        const fQty = font('s', true);
        const fSub = font('s', true);
        mctx.font = fPrice.css;
        const priceW = b.price ? mctx.measureText(b.price).width + 14 : 0;
        mctx.font = fQty.css;
        const qtyW = mctx.measureText(b.qty).width + 16;
        mctx.font = fTitle.css;
        const titleLines = wrap(b.title, Math.max(120, inner - priceW - qtyW - 18));
        const lhT = Math.round(fTitle.px * 1.3);
        const qtyH = fQty.px + 8;
        const lhS = Math.round(fSub.px * 1.3);
        const extraLines: { txt: string; bold: boolean; box?: boolean }[] = [];
        if (b.prep) extraLines.push({ txt: `▶ ${b.prep}`, bold: true });
        for (const m of b.mods || []) extraLines.push({ txt: `+ ${m}`, bold: false });
        if (b.note) extraLines.push({ txt: `★ ملاحظة: ${b.note}`, bold: true, box: true });
        const rowH = 8 + Math.max(lhT * titleLines.length, qtyH) + (extraLines.length ? 4 + extraLines.length * (lhS + 3) : 0) + 10;
        const top = y;
        draws.push({
          y: top, h: rowH, fn: (ctx, at) => {
            const qx = W - pad - qtyW;
            const qy = at + 7;
            ctx.fillStyle = '#000';
            ctx.fillRect(qx, qy, qtyW, qtyH);
            ctx.fillStyle = '#fff'; ctx.font = fQty.css;
            ctx.direction = 'rtl'; ctx.textAlign = 'center';
            ctx.fillText(b.qty, qx + qtyW / 2, qy + fQty.px + 1);
            ctx.fillStyle = '#000'; ctx.font = fTitle.css; ctx.direction = 'rtl'; ctx.textAlign = 'right';
            titleLines.forEach((ln, idx) => ctx.fillText(ln, qx - 10, at + 8 + fTitle.px + idx * lhT));
            if (b.price) {
              ctx.font = fPrice.css; ctx.direction = 'ltr'; ctx.textAlign = 'left';
              ctx.fillText(b.price, pad, at + 8 + fPrice.px);
            }
            if (extraLines.length) {
              let cy = at + 8 + Math.max(lhT * titleLines.length, qtyH) + 5;
              ctx.fillStyle = '#000'; ctx.direction = 'rtl'; ctx.textAlign = 'right';
              for (const ex of extraLines) {
                ctx.font = font('s', ex.bold).css;
                if (ex.box) {
                  ctx.setLineDash([4, 3]); ctx.strokeRect(pad, cy, inner - qtyW - 10, lhS); ctx.setLineDash([]);
                }
                ctx.fillText(ex.txt, qx - 10, cy + fSub.px - 2);
                cy += lhS + 3;
              }
            }
            ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
            ctx.beginPath(); ctx.moveTo(pad, snap(at + rowH - 2)); ctx.lineTo(W - pad, snap(at + rowH - 2)); ctx.stroke();
            ctx.setLineDash([]);
          }
        });
        y += rowH;
      } else if (b.k === 'tbl') {
        const size = (w58: number, w80: number, big58: number, big80: number) => b.big ? (is58 ? big58 : big80) : is58 ? w58 : w80;
        const fH = pxFont(size(15, 21, 17, 25), true);
        const fItem = pxFont(size(17, 23, 21, 32), true);
        const fSplit = pxFont(size(19, 25, 22, 32), true);
        const fSub = pxFont(size(14, 20, 18, 26), false);
        const fQty = pxFont(size(16, 22, 19, 28), true);
        const fUnit = pxFont(size(12, 16, 15, 21), false);
        const fPrice = pxFont(b.wide ? (is58 ? 19 : 27) : size(15, 21, 18, 27), false);
        const fTotal = pxFont(b.wide ? (is58 ? 19 : 27) : size(16, 22, 19, 28), true);

        const cellPadX = is58 ? 4 : 7;
        const cellPadY = is58 ? 7 : 10;
        const lhItem = Math.round(fItem.px * 1.32);
        const lhSplit = Math.round(fSplit.px * 1.32);
        const lhSub = Math.round(fSub.px * 1.32);
        const lhQty = Math.round(fQty.px * 1.2);
        const lhUnit = Math.round(fUnit.px * 1.2);
        const splitGap = is58 ? 6 : 8;

        const cols = tableCols(b);
        const wItem = Math.round(inner * cols[0] / 100);
        const wQty = Math.round(inner * cols[1] / 100);
        const wPrice = Math.round(inner * cols[2] / 100);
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
        const headerH = is58 ? 30 : b.big ? 44 : 38;

        const prepared = b.rows.map(r => {
          const isSplit = !!r.itemLines?.length;
          let splitGroups: string[][] = [];
          let itemLines: string[] = [];
          let mainTextH = 0;

          if (isSplit) {
            mctx.font = fSplit.css;
            splitGroups = r.itemLines!.map(txt => wrap(txt, wItem - cellPadX * 2));
            mainTextH = splitGroups.reduce((sum, g) => sum + g.length * lhSplit, 0) + Math.max(0, splitGroups.length - 1) * splitGap;
          } else {
            mctx.font = fItem.css;
            itemLines = wrap(r.item, wItem - cellPadX * 2);
            mainTextH = itemLines.length * lhItem;
          }

          mctx.font = fSub.css;
          const subLines: string[] = [];
          for (const s of r.sub || []) {
            for (const sl of wrap(s, wItem - cellPadX * 2)) subLines.push(sl);
          }
          const textH = mainTextH + (subLines.length ? 3 + subLines.length * lhSub : 0);
          const qtyH = lhQty + (r.qtyUnit ? lhUnit : 0);
          const rowH = cellPadY * 2 + Math.max(textH, qtyH);
          return { r, isSplit, splitGroups, itemLines, subLines, textH, rowH };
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

              if (p.isSplit) {
                ctx.font = fSplit.css;
                p.splitGroups.forEach((grp, gIdx) => {
                  for (const ln of grp) {
                    ctx.fillText(ln, x4 - cellPadX, ty + fSplit.px - 2);
                    ty += lhSplit;
                  }
                  if (gIdx < p.splitGroups.length - 1) {
                    const divY = ty + Math.round(splitGap / 2);
                    ctx.lineWidth = 1;
                    ctx.setLineDash([2, 3]);
                    ctx.beginPath();
                    ctx.moveTo(x3 + cellPadX, snap(divY));
                    ctx.lineTo(x4 - cellPadX, snap(divY));
                    ctx.stroke();
                    ctx.setLineDash([]);
                    ty += splitGap;
                  }
                });
              } else {
                ctx.font = fItem.css;
                for (const ln of p.itemLines) {
                  ctx.fillText(ln, x4 - cellPadX, ty + fItem.px - 2);
                  ty += lhItem;
                }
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
              if (r.qtyUnit) {
                ctx.direction = 'ltr';
                ctx.font = fitCss(ctx, r.qty, fQty, true, wQty);
                ctx.fillText(r.qty, (x2 + x3) / 2, midY - Math.round(lhUnit * 0.42));
                ctx.direction = 'rtl';
                ctx.font = fUnit.css;
                ctx.fillText(r.qtyUnit, (x2 + x3) / 2, midY + Math.round(lhQty * 0.42));
              } else {
                ctx.direction = 'ltr';
                ctx.font = fitCss(ctx, r.qty, fQty, true, wQty);
                ctx.fillText(r.qty, (x2 + x3) / 2, midY);
              }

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
        const label = b.label || 'فاتورة إلكترونية متوافقة مع الزكاة والضريبة';
        const f = font('s', false);
        const lh = Math.round(f.px * 1.4);
        const totalH = lh + 12;
        draws.push({
          y, h: totalH, fn: (ctx, at) => {
            ctx.font = f.css;
            ctx.direction = 'rtl';
            ctx.textAlign = 'center';
            ctx.fillStyle = '#000';
            ctx.fillText(label, W / 2, at + f.px + 4);
          }
        });
        y += totalH;
      } else if (b.k === 't') {
        const f = font(b.size, b.bold);
        mctx.font = f.css;
        const lines = wrap(b.text, inner);
        const lh = Math.round(f.px * 1.35);
        const align = b.align ?? 'r';
        const invert = !!b.invert;
        const totalH = lh * lines.length + (invert ? 12 : 0);
        draws.push({
          y, h: totalH, fn: (ctx, at) => {
            if (invert) {
              ctx.fillStyle = '#000';
              ctx.fillRect(pad, at, inner, totalH);
              ctx.fillStyle = '#fff';
            }
            ctx.font = f.css;
            ctx.direction = 'rtl';
            ctx.textAlign = align === 'c' ? 'center' : align === 'l' ? 'left' : 'right';
            const x = align === 'c' ? W / 2 : align === 'l' ? pad : W - pad;
            const yOff = invert ? 6 : 0;
            lines.forEach((ln, i) => ctx.fillText(ln, x, at + yOff + f.px + i * lh));
            if (invert) ctx.fillStyle = '#000';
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
