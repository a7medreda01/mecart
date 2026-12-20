import { Injectable } from '@angular/core';
import { CHANNEL_LABELS, PosBootstrap, PosOrder, PosOrderLine, PosShiftSummary } from './pos.models';
import { posStorageKey } from './pos-api.service';
import { parseUtcDate, getActiveStoreTimeZone } from '../../shared/utils/date-utils';
import { buildZatcaTlvBase64, calculateVatAmount, zatcaQrImageUrl } from '../../shared/utils/zatca-qr';

/** سطر في الإيصال. نفس الشكل بيترسم HTML (طباعة المتصفح) أو صورة (برنامج الطباعة). */
export type ReceiptBlock =
  | { k: 't'; text: string; size?: 's' | 'm' | 'l' | 'xl'; bold?: boolean; align?: 'c' | 'r' | 'l'; invert?: boolean }
  | { k: 'row'; r: string; l: string; bold?: boolean; size?: 's' | 'm' | 'l' }
  | { k: 'kitem'; title: string; qty: string; price?: string; prep?: string | null; mods?: string[]; note?: string | null }
  | { k: 'tbl'; headers?: [string, string, string, string]; rows: { item: string; qty: string; price: string; total: string; sub?: string[] }[] }
  | { k: 'qr'; data: string; label?: string }
  | { k: 'hr' }
  | { k: 'gap' };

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
    return `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${currency}`;
  }

  private time(iso: string, tz?: string): string {
    try {
      return parseUtcDate(iso).toLocaleString('en-GB', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', hour12: true, timeZone: tz || getActiveStoreTimeZone() });
    } catch { return ''; }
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

  private lineBlocks(lines: PosOrderLine[], withPrices: boolean, currency: string, big: boolean): ReceiptBlock[] {
    const out: ReceiptBlock[] = [];
    if (withPrices) {
      out.push({
        k: 'tbl',
        headers: ['الصنف', 'الكمية', 'السعر', 'الإجمالي'],
        rows: lines.map(l => {
          const qty = l.w ? `${l.q > 1 ? l.q + '× ' : ''}${(l.w / 1000).toLocaleString('en-US')} كجم` : `${l.q}`;
          const sub: string[] = [];
          if (l.prep) sub.push(`• ${l.prep}`);
          for (const m of l.mods || []) sub.push(`+ ${m}`);
          if (l.note) sub.push(`ملاحظة: ${l.note}`);
          return {
            item: l.n,
            qty,
            price: l.p ? l.p.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '-',
            total: l.t.toLocaleString('en-US', { maximumFractionDigits: 2 }),
            sub
          };
        })
      });
      return out;
    }
    const currLabel = currency || '';
    for (const l of lines) {
      const qty = l.w != null
        ? `${l.q > 1 ? l.q + ' عدد · ' : ''}${l.w.toLocaleString('en-US')} جم`
        : `${l.q}×`;
      out.push({
        k: 'kitem',
        title: l.n,
        qty,
        price: `${l.t.toLocaleString('en-US', { maximumFractionDigits: 2 })}${currLabel ? ' ' + currLabel : ''}`,
        prep: l.prep,
        mods: l.mods || [],
        note: l.note
      });
    }
    return out;
  }

  /** إيصال التجهيز للمطبخ بتصميم واضح وسريع القراءة. */
  kitchenTicket(o: PosOrder, lines?: PosOrderLine[], title?: string, modified = false, currency = ''): ReceiptBlock[] {
    const itemsList = lines ?? o.lines ?? [];
    const totalQty = itemsList.reduce((sum, l) => sum + (l.q || 1), 0);
    const blocks: ReceiptBlock[] = [
      { k: 't', text: modified ? '★ طلب معدّل ★' : (title ?? 'بون تجهيز للمطبخ'), size: 'm', bold: true, align: 'c', invert: true },
      { k: 't', text: `${this.header(o)}  ${this.orderNo(o)}`, size: 'l', bold: true, align: 'c' },
      { k: 'row', r: o.cashier ? `الكاشير: ${o.cashier}` : '', l: this.time(o.at), size: 's' }
    ];
    if (o.scheduledFor) {
      blocks.push({ k: 't', text: `⏰ مجدول: ${this.time(o.scheduledFor)}`, size: 'm', bold: true, align: 'c', invert: true });
    }
    blocks.push(
      { k: 'hr' },
      ...this.lineBlocks(itemsList, false, currency, true)
    );
    if (o.total > 0) {
      blocks.push(
        { k: 'hr' },
        { k: 'row', r: `عدد الأصناف: ${totalQty}`, l: '', size: 's' },
        { k: 'row', r: 'الإجمالي', l: this.money(o.total, currency), bold: true, size: 'm' }
      );
    }
    if (o.notes) blocks.push({ k: 'gap' }, { k: 't', text: `★ ملاحظات الطلب: ${o.notes}`, size: 'm', bold: true, align: 'r', invert: true });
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
      { k: 't', text: `${isVat ? 'فاتورة ضريبية مبسطة' : title} ${this.orderNo(o)}`, size: 'l', bold: true, align: 'c' },
      { k: 't', text: this.header(o), size: 's', bold: true, align: 'c' },
      { k: 'row', r: this.time(o.at, tz), l: o.cashier ? `الكاشير: ${o.cashier}` : '', size: 's' }
    );
    if (o.ch === 'delivery') {
      blocks.push({ k: 'hr' }, { k: 't', text: `العميل: ${o.cust}`, size: 'm', bold: true, align: 'r' });
      if (o.phone) blocks.push({ k: 't', text: `الجوال: ${o.phone}`, size: 'm', bold: true, align: 'r' });
      if (o.zone) blocks.push({ k: 't', text: `المنطقة: ${o.zone}`, size: 's', align: 'r' });
      if (o.addr) blocks.push({ k: 't', text: `العنوان: ${o.addr}`, size: 'm', align: 'r' });
      if (o.driver) blocks.push({ k: 't', text: `مندوب التوصيل: ${o.driver}`, size: 's', align: 'r' });
    }
    blocks.push({ k: 'hr' }, ...this.lineBlocks(o.lines ?? [], true, c, false), { k: 'hr' });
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
      { k: 'row', r: 'الإجمالي المطلوب', l: this.money(o.total, c), bold: true, size: 'l' }
    );
    // الدفع المقسّم
    if (o.paid && (o.cashPaid ?? 0) > 0 && (o.cardPaid ?? 0) > 0) {
      blocks.push({ k: 'row', r: 'نقداً', l: this.money(o.cashPaid, c), size: 's' });
      blocks.push({ k: 'row', r: 'بطاقة', l: this.money(o.cardPaid, c), size: 's' });
    } else {
      blocks.push({ k: 't', text: o.pay === 'online' ? 'مدفوع إلكترونياً' : o.paid ? (o.pay === 'card' ? 'الدفع: بطاقة' : 'الدفع: نقداً') : o.ch === 'dinein' ? 'لم يتم السداد بعد' : o.pay === 'card' ? 'بطاقة عند الاستلام' : 'نقداً عند الاستلام', size: 's', align: 'c' });
    }
    if (o.notes) blocks.push({ k: 't', text: `ملاحظات: ${o.notes}`, size: 's', align: 'r' });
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
    return blocks;
  }

  shiftReport(s: PosShiftSummary, boot: PosBootstrap, extra: { openedAt: string; closedAt?: string; openedBy: string; counted?: number; diff?: number }): ReceiptBlock[] {
    const c = boot.store.currency || 'ر.س';
    const tz = boot.store.timeZone;
    const b: ReceiptBlock[] = [
      { k: 't', text: boot.store.name, size: 'l', bold: true, align: 'c' },
      { k: 't', text: `تقرير إغلاق الوردية - ${boot.branch.name}`, size: 'm', bold: true, align: 'c' },
      { k: 't', text: `${boot.device.name} - ${extra.openedBy}`, size: 's', align: 'c' },
      { k: 'row', r: 'من', l: this.time(extra.openedAt, tz), size: 's' }
    ];
    if (extra.closedAt) b.push({ k: 'row', r: 'إلى', l: this.time(extra.closedAt, tz), size: 's' });
    b.push(
      { k: 'hr' },
      { k: 'row', r: 'عدد الطلبات', l: String(s.ordersCount) },
      { k: 'row', r: 'استلام', l: this.money(s.takeawaySales, c) },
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
    return b;
  }

  settlementSlip(st: { driverName: string; ordersCount: number; cashCollected: number; commission: number; netToDrawer: number; settledAt: string; settledByName: string }, boot: PosBootstrap): ReceiptBlock[] {
    const c = boot.store.currency || 'ر.س';
    return [
      { k: 't', text: 'تسوية مندوب توصيل', size: 'l', bold: true, align: 'c' },
      { k: 't', text: st.driverName, size: 'l', bold: true, align: 'c' },
      { k: 't', text: this.time(st.settledAt, boot.store.timeZone), size: 's', align: 'c' },
      { k: 'hr' },
      { k: 'row', r: 'عدد الطلبات', l: String(st.ordersCount) },
      { k: 'row', r: 'المبلغ المحصّل', l: this.money(st.cashCollected, c) },
      { k: 'row', r: 'العمولة', l: this.money(st.commission, c) },
      { k: 'row', r: 'الصافي المسلّم للدرج', l: this.money(st.netToDrawer, c), bold: true, size: 'l' },
      { k: 'gap' },
      { k: 't', text: `الكاشير: ${st.settledByName}`, size: 's', align: 'c' },
      { k: 't', text: 'توقيع المندوب: ................', size: 's', align: 'c' }
    ];
  }

  /** بون طولي لسجل طلبات الطيارين. */
  driverLogSlip(
    meta: { title: string; subtitle?: string },
    orders: { no: string; seq?: number | null; cust: string; addr?: string | null; zone?: string | null; total: number; commission: number; driver?: string | null }[],
    boot: PosBootstrap
  ): ReceiptBlock[] {
    const c = boot.store.currency || 'ج.م';
    const totalSales = orders.reduce((s, o) => s + (o.total || 0), 0);
    const totalComm = orders.reduce((s, o) => s + (o.commission || 0), 0);
    const blocks: ReceiptBlock[] = [
      { k: 't', text: boot.store.name, size: 'l', bold: true, align: 'c' },
      { k: 't', text: meta.title || 'سجل طلبات الطيارين', size: 'm', bold: true, align: 'c' }
    ];
    if (meta.subtitle) blocks.push({ k: 't', text: meta.subtitle, size: 's', align: 'c' });
    blocks.push({ k: 't', text: this.time(new Date().toISOString()), size: 's', align: 'c' }, { k: 'hr' });

    for (const o of orders) {
      const label = o.seq ? `D-${o.seq}` : o.no;
      blocks.push({ k: 'row', r: `${label} · ${o.cust}`, l: this.money(o.total, c), bold: true });
      const addrText = [o.zone, o.addr].filter(Boolean).join(' - ');
      if (addrText) blocks.push({ k: 't', text: addrText, size: 's', align: 'r' });
      const metaLine = [o.driver ? `الطيار: ${o.driver}` : '', `العمولة: ${this.money(o.commission, c)}`].filter(Boolean).join(' | ');
      blocks.push({ k: 't', text: metaLine, size: 's', align: 'r' });
      blocks.push({ k: 'hr' });
    }

    blocks.push(
      { k: 'row', r: 'عدد الأوردرات', l: String(orders.length), bold: true },
      { k: 'row', r: 'إجمالي الأوردرات', l: this.money(totalSales, c), bold: true },
      { k: 'row', r: 'إجمالي عمولة المندوب', l: this.money(totalComm, c), bold: true },
      { k: 'row', r: 'الصافي', l: this.money(totalSales - totalComm, c), bold: true, size: 'l' }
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
    if (typeof document === 'undefined') return;
    const html = this.toHtml(pages, width);
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0;left:-9999px;top:0';
    frame.setAttribute('aria-hidden', 'true');
    document.body.appendChild(frame);
    const doc = frame.contentDocument!;
    doc.open();
    doc.write(html);
    doc.close();
    const go = () => {
      try {
        frame.contentWindow?.focus();
        frame.contentWindow?.print();
      } finally {
        setTimeout(() => frame.remove(), 60_000);
      }
    };
    // نستنى الخط يتحمل
    setTimeout(go, 150);
  }

  private esc(t: string): string {
    return t.replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]!));
  }

  toHtml(pages: ReceiptBlock[][], width: 80 | 58): string {
    const paper = width === 58 ? 48 : 72;
    const body = pages.map((blocks, i) => `<section class="rc${i < pages.length - 1 ? ' br' : ''}">${blocks.map(b => {
      switch (b.k) {
        case 'hr': return '<hr>';
        case 'gap': return '<div class="gap"></div>';
        case 'qr': return `<div style="text-align:center;margin:6px 0"><img src="${zatcaQrImageUrl(b.data, 130)}" alt="ZATCA QR" style="width:120px;height:120px;display:inline-block" />${b.label ? `<div style="font-size:10px;margin-top:2px">${this.esc(b.label)}</div>` : ''}</div>`;
        case 'row': return `<div class="row z-${b.size ?? 'm'}${b.bold ? ' b' : ''}"><span>${this.esc(b.r)}</span><span class="amt">${this.esc(b.l)}</span></div>`;
        case 'kitem': {
          const priceHtml = b.price ? `<span class="ki-price">${this.esc(b.price)}</span>` : '';
          const prepHtml = b.prep ? `<div class="ki-prep">▶ ${this.esc(b.prep)}</div>` : '';
          const modsHtml = (b.mods || []).map(m => `<div class="ki-mod">+ ${this.esc(m)}</div>`).join('');
          const noteHtml = b.note ? `<div class="ki-note">★ ملاحظة: ${this.esc(b.note)}</div>` : '';
          return `<div class="ki"><div class="ki-top"><span class="ki-main"><span class="ki-qty">${this.esc(b.qty)}</span><span class="ki-name">${this.esc(b.title)}</span></span>${priceHtml}</div>${prepHtml}${modsHtml}${noteHtml}</div>`;
        }
        case 'tbl': {
          const h = b.headers ?? ['الصنف', 'الكمية', 'السعر', 'الإجمالي'];
          const rowsHtml = b.rows.map(r =>
            `<tr><td class="c-it"><strong>${this.esc(r.item)}</strong>${(r.sub || []).map(s => `<div class="sub">${this.esc(s)}</div>`).join('')}</td><td class="c-n">${this.esc(r.qty)}</td><td class="c-n">${this.esc(r.price)}</td><td class="c-n b">${this.esc(r.total)}</td></tr>`
          ).join('');
          return `<table class="rc-tbl"><thead><tr><th class="c-it">${this.esc(h[0])}</th><th class="c-n">${this.esc(h[1])}</th><th class="c-n">${this.esc(h[2])}</th><th class="c-n">${this.esc(h[3])}</th></tr></thead><tbody>${rowsHtml}</tbody></table>`;
        }
        default: return `<div class="t z-${b.size ?? 'm'} a-${b.align ?? 'r'}${b.bold ? ' b' : ''}${b.invert ? ' inv' : ''}">${this.esc(b.text)}</div>`;
      }
    }).join('')}</section>`).join('');
    return `<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>إيصال</title><style>
@page{size:${width}mm auto;margin:0}
*{box-sizing:border-box;-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}
body{margin:0;font-family:Tahoma,Arial,sans-serif;color:#000;background:#fff;-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}
.rc{width:${paper}mm;margin:0 auto;padding:2.5mm 0 6mm}
.br{break-after:page;page-break-after:always}
.t{line-height:1.35;overflow-wrap:anywhere}
.inv{background:#000;color:#fff;border:1.5px solid #000;padding:4px 8px;border-radius:4px;letter-spacing:0.3px}
.a-c{text-align:center}.a-r{text-align:right}.a-l{text-align:left}
.z-s{font-size:11px}.z-m{font-size:13px}.z-l{font-size:17px}.z-xl{font-size:28px}
.row.z-m{font-size:12.5px}.row.z-l{font-size:16px}
.b{font-weight:700}
.row{display:flex;justify-content:space-between;gap:6px;line-height:1.45}
.amt{white-space:nowrap;direction:ltr}
.rc-tbl{width:100%;border-collapse:collapse;font-size:11.5px;margin:2px 0}
.rc-tbl th{border-bottom:1.5px solid #000;padding:3px 2px;font-weight:700;font-size:11px}
.rc-tbl td{border-bottom:1px dotted #999;padding:4px 2px;vertical-align:top}
.rc-tbl .c-it{text-align:right;width:44%}
.rc-tbl .c-n{text-align:center;white-space:nowrap;direction:ltr}
.rc-tbl .sub{font-size:10px;color:#333;margin-top:1px}
.ki{border-bottom:1px dotted #666;padding:6px 2px;margin:0;page-break-inside:avoid}
.ki-top{display:flex;justify-content:space-between;align-items:baseline;gap:8px}
.ki-main{display:flex;align-items:baseline;gap:7px;min-width:0}
.ki-name{font-size:15px;font-weight:700;line-height:1.3}
.ki-price{font-size:13.5px;font-weight:700;white-space:nowrap;direction:ltr}
.ki-qty{background:#000;color:#fff;font-size:12px;font-weight:700;padding:1px 6px;border-radius:3px;white-space:nowrap;direction:ltr;flex-shrink:0}
.ki-prep{font-size:12.5px;font-weight:700;margin-top:3px;margin-right:34px;border-right:2.5px solid #000;padding-right:5px}
.ki-mod{font-size:12px;margin-top:2px;margin-right:34px;padding-right:6px}
.ki-note{font-size:12px;font-weight:700;margin-top:3px;margin-right:34px;padding:2px 5px;border:1px dashed #000}
hr{border:0;border-top:1px dashed #000;margin:5px 0}
.gap{height:8px}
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
    const W = width === 58 ? 384 : 576;
    const pad = 8;
    const inner = W - pad * 2;
    const font = (size: string | undefined, bold?: boolean) => {
      const px = size === 'xl' ? 56 : size === 'l' ? 32 : size === 's' ? 20 : 25;
      return { css: `${bold ? 'bold ' : ''}${px}px Tahoma, Arial, sans-serif`, px };
    };

    const measureCanvas = document.createElement('canvas');
    const mctx = measureCanvas.getContext('2d')!;
    type Draw = { y: number; h: number; fn: (ctx: CanvasRenderingContext2D, y: number) => void };
    const draws: Draw[] = [];
    let y = pad;

    const wrap = (text: string, maxW: number): string[] => {
      const words = text.split(/\s+/);
      const out: string[] = [];
      let cur = '';
      for (const w of words) {
        const next = cur ? cur + ' ' + w : w;
        if (mctx.measureText(next).width <= maxW || !cur) cur = next;
        else { out.push(cur); cur = w; }
      }
      if (cur) out.push(cur);
      return out;
    };

    for (const b of blocks) {
      if (b.k === 'hr') {
        const yy = y + 6;
        draws.push({ y: yy, h: 2, fn: (ctx, at) => { ctx.setLineDash([6, 4]); ctx.beginPath(); ctx.moveTo(pad, at); ctx.lineTo(W - pad, at); ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]); } });
        y += 14;
      } else if (b.k === 'gap') {
        y += 14;
      } else if (b.k === 'row') {
        const f = font(b.size, b.bold);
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
            // qty badge inline on right
            const qx = W - pad - qtyW;
            const qy = at + 7;
            ctx.fillStyle = '#000';
            ctx.fillRect(qx, qy, qtyW, qtyH);
            ctx.fillStyle = '#fff'; ctx.font = fQty.css;
            ctx.direction = 'ltr'; ctx.textAlign = 'center';
            ctx.fillText(b.qty, qx + qtyW / 2, qy + fQty.px + 1);
            // title beside qty badge
            ctx.fillStyle = '#000'; ctx.font = fTitle.css; ctx.direction = 'rtl'; ctx.textAlign = 'right';
            titleLines.forEach((ln, idx) => ctx.fillText(ln, qx - 10, at + 8 + fTitle.px + idx * lhT));
            // price on left
            if (b.price) {
              ctx.font = fPrice.css; ctx.direction = 'ltr'; ctx.textAlign = 'left';
              ctx.fillText(b.price, pad, at + 8 + fPrice.px);
            }
            // extras indented under title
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
            // clean dotted separator
            ctx.strokeStyle = '#666'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 4]);
            ctx.beginPath(); ctx.moveTo(pad, at + rowH - 2); ctx.lineTo(W - pad, at + rowH - 2); ctx.stroke();
            ctx.setLineDash([]);
          }
        });
        y += rowH;
      } else if (b.k === 'tbl') {
        const fH = font('s', true);
        const fR = font('s', false);
        const lh = Math.round(fR.px * 1.4);
        const h = b.headers ?? ['الصنف', 'الكمية', 'السعر', 'الإجمالي'];
        const top = y;
        const xItem = W - pad;
        const xQty = Math.round(W * 0.48);
        const xPrice = Math.round(W * 0.28);
        const xTotal = pad;
        draws.push({
          y: top, h: lh + 6, fn: (ctx, at) => {
            ctx.font = fH.css;
            ctx.direction = 'rtl'; ctx.textAlign = 'right'; ctx.fillText(h[0], xItem, at + fH.px);
            ctx.textAlign = 'center'; ctx.fillText(h[1], xQty, at + fH.px);
            ctx.fillText(h[2], xPrice, at + fH.px);
            ctx.textAlign = 'left'; ctx.fillText(h[3], xTotal, at + fH.px);
            ctx.beginPath(); ctx.moveTo(pad, at + lh + 2); ctx.lineTo(W - pad, at + lh + 2); ctx.lineWidth = 2; ctx.stroke();
          }
        });
        y += lh + 8;
        for (const r of b.rows) {
          mctx.font = fH.css;
          const itemLines = wrap(r.item, Math.round(W * 0.42));
          const subLines = r.sub || [];
          const rowH = Math.max(1, itemLines.length) * lh + subLines.length * (lh - 4) + 4;
          const ry = y;
          draws.push({
            y: ry, h: rowH, fn: (ctx, at) => {
              ctx.font = fH.css;
              ctx.direction = 'rtl'; ctx.textAlign = 'right';
              itemLines.forEach((ln, idx) => ctx.fillText(ln, xItem, at + fR.px + idx * lh));
              ctx.font = fR.css;
              ctx.direction = 'ltr'; ctx.textAlign = 'center';
              ctx.fillText(r.qty, xQty, at + fR.px);
              ctx.fillText(r.price, xPrice, at + fR.px);
              ctx.font = fH.css;
              ctx.textAlign = 'left';
              ctx.fillText(r.total, xTotal, at + fR.px);
              if (subLines.length) {
                ctx.font = fR.css; ctx.direction = 'rtl'; ctx.textAlign = 'right';
                subLines.forEach((sl, sIdx) => ctx.fillText(sl, xItem, at + fR.px + itemLines.length * lh + sIdx * (lh - 4)));
              }
            }
          });
          y += rowH;
        }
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
    const H = Math.ceil(y + pad + 40);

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
