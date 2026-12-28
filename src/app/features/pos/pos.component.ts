import { ChangeDetectionStrategy, Component, DestroyRef, HostListener, OnInit, computed, effect, inject, signal } from '@angular/core';
import { CommonModule, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { PosApiService } from './pos-api.service';
import { SheetDirective } from '../../shared/directives/sheet.directive';
import { PosDateInputComponent } from '../../shared/components/pos-date-input/pos-date-input.component';
import { dayLabel, getActiveStoreTimeZone, parseUtcDate, shiftLabel } from '../../shared/utils/date-utils';
import { PosRealtimeService } from './pos-realtime.service';
import { PosOfflineService, QueuedOrder } from './pos-offline.service';
import { AgentStatus, PosPrintService, PrinterSettings, ReceiptBlock } from './pos-print.service';
import {
  CHANNEL_LABELS, PosBootstrap, PosBusinessDay, PosCartLine, PosCartMod, PosChannel, PosCustomerSuggestion, PosDriverRow, PosOpenBranchShift, PosOrder, PosOrderLine,
  PosOrderRequest, PosPayment, PosProduct, PosShift, PosShiftSummary, PosStaff, PosTable, PosVariant, STATUS_LABELS, PosPrepGroup
} from './pos.models';

type View = 'loading' | 'setup' | 'login' | 'shift' | 'sell';
type Panel = null | 'orders' | 'orders-search' | 'drivers' | 'statement' | 'confirm-settle' | 'driver-logs' | 'order-view' | 'close' | 'day-close' | 'printer' | 'item' | 'cancel' | 'pay' | 'assign' | 'closed';
type OrdersTab = 'delivery' | 'takeaway' | 'dinein';
type DeliverySubTab = 'new' | 'preparing' | 'ontheway';
type OrdersScope = 'shift' | 'active' | 'tables' | 'online';

function uid(): string {
  try { if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID().replace(/-/g, ''); } catch { /* http */ }
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 12) + Math.random().toString(36).slice(2, 8);
}

@Component({
  selector: 'app-pos',
  standalone: true,
  imports: [CommonModule, FormsModule, DecimalPipe, PosDateInputComponent, SheetDirective],
  templateUrl: './pos.component.html',
  styleUrls: ['./pos.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PosComponent implements OnInit {
  private readonly api = inject(PosApiService);
  private readonly realtime = inject(PosRealtimeService);
  private readonly store = inject(PosOfflineService);
  readonly printer = inject(PosPrintService);
  private readonly destroyRef = inject(DestroyRef);

  readonly Math = Math;
  readonly channelLabels = CHANNEL_LABELS;
  readonly channelIcons: Record<PosChannel, string> = { takeaway: 'bi-bag', delivery: 'bi-truck', dinein: 'bi-cup-hot' };
  /** ألوان ثابتة للأقسام عشان المنيو يبقى منظّم بصريًا */
  private readonly catPalette = ['#5b78ee', '#f29a4e', '#a55fd8', '#35b3c9', '#e0699b', '#4fae72', '#d9a520', '#ef6f5e', '#6f7bd9', '#8a9a3b'];
  catColor(id: number | null): string { return id == null ? 'var(--al-brand)' : this.catPalette[Math.abs(id) % this.catPalette.length]; }

  readonly statusLabels = STATUS_LABELS;

  // ===== الحالة العامة =====
  readonly view = signal<View>('loading');
  readonly panel = signal<Panel>(null);
  readonly boot = signal<PosBootstrap | null>(null);
  readonly online = signal(true);
  readonly queue = signal<QueuedOrder[]>([]);
  readonly busy = signal(false);
  readonly toast = signal<{ text: string; kind: 'ok' | 'err' | 'warn' } | null>(null);
  readonly onlineCount = signal(0);
  readonly onlineAlert = signal<{ count: number } | null>(null);
  private onlineCountLoaded = false;
  readonly showCart = signal(false);
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  // ===== تسجيل الجهاز =====
  readonly setupUser = signal('');
  readonly setupPass = signal('');
  readonly setupToken = signal<string | null>(null);
  readonly setupBranches = signal<{ id: number; name: string }[]>([]);
  readonly setupBranchId = signal<number | null>(null);
  readonly setupName = signal('');
  readonly setupError = signal('');

  // ===== الدخول =====
  readonly staff = signal<PosStaff[]>([]);
  readonly deviceInfo = signal<{ name: string; branch?: string } | null>(null);
  readonly pickedStaff = signal<PosStaff | null>(null);
  readonly pin = signal('');
  readonly loginError = signal('');

  // ===== الوردية =====
  readonly openingCash = signal<number | null>(null);
  readonly isDesktopApp = typeof window !== 'undefined' && !!(window as any).__MECART_DESKTOP__;
  readonly desktopDownloadUrl = (() => {
    if (typeof window === 'undefined') return '/downloads/PosDesktop.zip';
    const host = window.location.hostname;
    if (!host || host === 'localhost' || host === '127.0.0.1') return '/downloads/PosDesktop.zip';
    const apiBase = (this.api as any)?.base ? String((this.api as any).base).replace(/\/pos\/?$/, '') : '';
    return apiBase ? `${apiBase}/public/pos-desktop-download?host=${encodeURIComponent(host)}` : '/downloads/PosDesktop.zip';
  })();

  // ===== البيع =====
  readonly channel = signal<PosChannel>('takeaway');
  readonly category = signal<number | null>(null);
  readonly search = signal('');
  readonly page = signal(1);
  readonly cart = signal<PosCartLine[]>([]);
  readonly custName = signal('');
  readonly custPhone = signal('');
  readonly address = signal('');
  readonly zoneId = signal<number | null>(null);
  readonly manualFee = signal<number | null>(null);
  readonly tableId = signal<number | null>(null);
  readonly notes = signal('');
  readonly payment = signal<PosPayment>('cash');
  // الدفع: الكاش المستلم من العميل (يتعبى تلقائياً بالمبلغ كامل)، والدفع المقسّم
  readonly tender = signal<number | null>(null);
  readonly splitMode = signal(false);
  readonly splitCard = signal<number | null>(null);
  /** طلب صالة مفتوح بنزوّد عليه */
  readonly tabOrder = signal<PosOrder | null>(null);
  /** طلب قائم جاري تعديله */
  readonly editingOrder = signal<PosOrder | null>(null);
  /** جدولة طلب الدليفري */
  readonly showSchedule = signal(false);
  readonly scheduledFor = signal<string>('');
  /** اقتراحات العملاء في الدليفري */
  readonly customerSuggestions = signal<PosCustomerSuggestion[]>([]);
  readonly showCustDropdown = signal(false);
  private phoneSearchTimer: ReturnType<typeof setTimeout> | null = null;

  // ===== اختيارات الصنف =====
  readonly itemProduct = signal<PosProduct | null>(null);
  readonly itemQty = signal(1);
  readonly itemGrams = signal<number | null>(null);
  readonly itemPrice = signal<number | null>(null);
  readonly itemVariant = signal<string | null>(null);
  readonly itemPrep = signal<number | null>(null);
  readonly itemMods = signal<Record<number, boolean>>({});
  readonly itemNote = signal('');
  readonly itemError = signal('');
  readonly prepSplitMode = signal(false);
  readonly itemPrepSplits = signal<Record<number, number>>({});
  readonly prepSplitAllocated = computed(() => Object.values(this.itemPrepSplits()).reduce((s, n) => s + (n || 0), 0));

  // ===== الطلبات =====
  readonly ordersScope = signal<OrdersScope>('shift');
  readonly ordersTab = signal<OrdersTab>('delivery');
  readonly deliverySubTab = signal<DeliverySubTab>('new');
  readonly deliveryCounts = signal<{ new: number; preparing: number; ontheway: number; completed?: number }>({ new: 0, preparing: 0, ontheway: 0 });
  readonly ordersFrom = signal<string>('');
  readonly ordersTo = signal<string>('');
  readonly orders = signal<PosOrder[]>([]);
  readonly ordersTotal = signal(0);
  readonly ordersPage = signal(1);
  readonly ordersQuery = signal('');
  readonly ordersLoading = signal(false);
  readonly selectedOrder = signal<PosOrder | null>(null);
  // ===== بحث شامل في الطلبات (كل الحالات) =====
  readonly searchOrders = signal<PosOrder[]>([]);
  readonly searchOrdersTotal = signal(0);
  readonly searchOrdersPage = signal(1);
  readonly searchOrdersLoading = signal(false);
  readonly searchQuery = signal('');
  readonly searchFrom = signal('');
  readonly searchTo = signal('');
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private searchRun = 0;

  // ===== الطيارين =====
  readonly drivers = signal<PosDriverRow[]>([]);
  readonly sortedDrivers = computed(() => {
    const list = [...this.drivers()];
    return list.sort((a, b) => {
      const outDiff = (b.outNow > 0 ? 1 : 0) - (a.outNow > 0 ? 1 : 0);
      if (outDiff !== 0) return outDiff;
      if (a.outNow > 0 && b.outNow > 0) {
        const at = a.outSince ? parseUtcDate(a.outSince).getTime() : Number.MAX_SAFE_INTEGER;
        const bt = b.outSince ? parseUtcDate(b.outSince).getTime() : Number.MAX_SAFE_INTEGER;
        if (at !== bt) return at - bt;
      }
      return a.n.localeCompare(b.n, 'ar');
    });
  });
  readonly statement = signal<any | null>(null);
  readonly statementOutCount = computed(() => (this.statement()?.orders ?? []).filter((r: any) => r.status === 6).length);
  readonly showDriverMenu = signal(false);
  readonly assignManager = signal<number | null>(null);
  readonly assignPin = signal('');
  readonly assignError = signal('');
  readonly assignDrivers = signal<PosDriverRow[]>([]);
  readonly assignLoading = signal(false);
  readonly selectedOrderIds = signal<number[]>([]);
  readonly isBatchAssign = signal(false);
  /** تغيير طيار متسجّل على الطلب محتاج موافقة المدير؛ أول خروج مش محتاج. */
  readonly assignNeedsManager = computed(() => {
    if (this.can('pos.driver.change')) return false;
    if (!this.isBatchAssign()) return !!this.selectedOrder()?.driverId;
    return this.orders().some(o => !!o.driverId && this.selectedOrderIds().includes(o.id));
  });
  readonly settleManager = signal<number | null>(null);
  readonly settlePin = signal('');
  readonly settleError = signal('');
  readonly driverLogs = signal<any[]>([]);
  readonly driverLogOrders = signal<any[]>([]);
  readonly driverLogShifts = signal<{ id: number; displayNo?: number; dayDate?: string; openedAt: string; openedByName: string; status: string }[]>([]);
  readonly driverLogDrivers = signal<{ id: number; name: string }[]>([]);
  readonly driverLogShiftId = signal<number | null>(null);
  readonly driverLogDriverId = signal<number | null>(null);
  readonly driverLogFrom = signal<string>('');
  readonly driverLogTo = signal<string>('');
  readonly driverLogSearched = signal(false);
  readonly driverLogsLoading = signal(false);
  readonly viewingOrder = signal<PosOrder | null>(null);
  readonly viewReturnPanel = signal<Panel>('driver-logs');
  readonly driverLogTotal = computed(() => this.round(this.driverLogOrders().reduce((s, o) => s + (o.total || 0), 0)));
  readonly driverLogCommission = computed(() => this.round(this.driverLogOrders().reduce((s, o) => s + (o.commission || 0), 0)));

  // ===== الإلغاء =====
  readonly cancelReason = signal('');
  readonly cancelManager = signal<number | null>(null);
  readonly cancelPin = signal('');
  readonly cancelError = signal('');
  readonly cancelReturnPanel = signal<Panel>('orders');

  // ===== تقفيل الوردية =====
  readonly summary = signal<PosShiftSummary | null>(null);
  readonly countedCash = signal<number | null>(null);
  readonly denoms = [200, 100, 50, 20, 10, 5, 1, 0.5, 0.25];

  // ===== يوم العمل (فتح / غلق اليوم) =====
  readonly businessDay = signal<PosBusinessDay | null>(null);
  readonly dayLabel = dayLabel;
  readonly shiftLabel = shiftLabel;
  readonly openBranchShifts = signal<PosOpenBranchShift[]>([]);
  readonly daySummary = signal<any | null>(null);
  readonly dayCloseNote = signal('');
  readonly dayCloseWarn = signal('');
  /** اللي لازم يخلص قبل إغلاق اليوم؛ طول ما فيها حاجة اليوم مابيتقفلش. */
  readonly dayAlerts = signal<string[]>([]);

  /** حساب موعد خروج الطيار ومدة خروجه بشكل حي */
  driverOutInfo(d: PosDriverRow): { time: string; elapsed: string; level: 'ok' | 'warn' | 'late' } | null {
    if (!d.outNow || !d.outSince) return null;
    const outDate = parseUtcDate(d.outSince);
    const outMs = outDate.getTime();
    if (!Number.isFinite(outMs)) return null;
    const tz = this.boot()?.store?.timeZone || getActiveStoreTimeZone();
    let time = '';
    try {
      time = outDate.toLocaleTimeString('ar-EG-u-nu-latn', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
        timeZone: tz
      });
    } catch {
      time = outDate.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
    }
    const mins = Math.max(0, Math.floor((this.clockMs() - outMs) / 60_000));
    const level: 'ok' | 'warn' | 'late' = mins >= 45 ? 'late' : mins >= 30 ? 'warn' : 'ok';
    let elapsed: string;
    if (mins < 1) elapsed = 'منذ أقل من دقيقة';
    else if (mins < 60) elapsed = `منذ ${mins} د`;
    else {
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      elapsed = m > 0 ? `منذ ${h} س ${m} د` : `منذ ${h} س`;
    }
    return { time, elapsed, level };
  }

  /** حساب مدة وجود الطلب في التجهيز بشكل حي */
  preparingElapsed(o: PosOrder): { label: string; level: 'ok' | 'warn' | 'late' } | null {
    if (o.isHold || (o.st !== 4 && o.st !== 5)) return null;
    const src = o.confirmedAt || o.at;
    if (!src) return null;
    const startMs = parseUtcDate(src).getTime();
    if (!Number.isFinite(startMs)) return null;
    const mins = Math.max(0, Math.floor((this.clockMs() - startMs) / 60_000));
    const level: 'ok' | 'warn' | 'late' = mins >= 35 ? 'late' : mins >= 20 ? 'warn' : 'ok';
    if (mins < 1) return { label: 'في التجهيز الآن', level };
    if (mins < 60) return { label: `تجهيز منذ ${mins} د`, level };
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return { label: m > 0 ? `تجهيز منذ ${h} س ${m} د` : `تجهيز منذ ${h} س`, level };
  }

  /** حساب مدة خروج طلب الدليفري مع المندوب بشكل حي */
  deliveryElapsed(o: PosOrder): { label: string; level: 'ok' | 'warn' | 'late' } | null {
    if (o.ch !== 'delivery' || o.st !== 6 || !o.outForDeliveryAt) return null;
    const raw = o.outForDeliveryAt.trim();
    const hasTz = raw.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(raw);
    const outMs = new Date(hasTz ? raw : raw + 'Z').getTime();
    if (!Number.isFinite(outMs)) return null;
    const mins = Math.max(0, Math.floor((this.clockMs() - outMs) / 60_000));
    const level: 'ok' | 'warn' | 'late' = mins >= 45 ? 'late' : mins >= 30 ? 'warn' : 'ok';
    if (mins < 1) return { label: 'خرج الآن', level };
    if (mins < 60) return { label: `خرج منذ ${mins} د`, level };
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return { label: m > 0 ? `خرج منذ ${h} س ${m} د` : `خرج منذ ${h} س`, level };
  }

  async openBusinessDay(): Promise<void> {
    this.busy.set(true);
    try {
      const res = await firstValueFrom(this.api.post<PosBusinessDay>('business-day/open', {}));
      this.businessDay.set(res);
      this.flash('تم فتح يوم العمل بنجاح.', 'ok');
      await this.printOpening(res);
    } catch (e) {
      this.flash(PosApiService.error(e).message || 'تعذر فتح يوم العمل.', 'err');
    } finally {
      this.busy.set(false);
    }
  }

  /** إيصال فتح اليوم و/أو الوردية، بس للي اتفتح دلوقتي فعلاً (مش اللي كان مفتوح قبل كده). */
  private async printOpening(day?: PosBusinessDay | null, shift?: (PosShift & { created?: boolean }) | null): Promise<void> {
    const b = this.boot();
    if (!b) return;
    const jobs: { blocks: ReceiptBlock[] }[] = [];
    if (day?.created) jobs.push({ blocks: this.printer.openDaySlip(day, b) });
    if (shift?.created) jobs.push({ blocks: this.printer.openShiftSlip(shift, b) });
    if (!jobs.length) return;
    const res = await this.printer.print(jobs);
    if (res.error) this.flash(res.error, 'warn');
  }

  async openDayClose(): Promise<void> {
    this.dayCloseWarn.set('');
    this.dayCloseNote.set('');
    this.dayAlerts.set([]);
    this.daySummary.set(null);
    this.panel.set('day-close');
    await this.syncQueue();
    try {
      const res = await firstValueFrom(this.api.get<{ day: { id: number; businessDate: string; openedAt: string; openedByName: string }; summary: any; alerts?: string[] } | null>('business-day'));
      if (!res?.day) {
        this.businessDay.set(null);
        this.dayCloseWarn.set('لا يوجد يوم عمل مفتوح حالياً.');
        return;
      }
      this.businessDay.set(res.day);
      this.daySummary.set(res.summary);
      this.dayAlerts.set(res.alerts ?? []);
    } catch (e) {
      this.dayCloseWarn.set(PosApiService.error(e).message || 'تعذر تحميل ملخص اليوم.');
    }
  }

  async closeBusinessDay(): Promise<void> {
    if (this.pendingCount() > 0) { this.dayCloseWarn.set('توجد طلبات لم تُرسل بعد. يرجى انتظار عودة الاتصال قبل إغلاق اليوم.'); return; }
    this.busy.set(true);
    this.dayCloseWarn.set('');
    try {
      const res = await firstValueFrom(this.api.post<any>('business-day/close', { note: this.dayCloseNote() || null }));
      const b = this.boot();
      if (b && res?.day && res?.summary) {
        const detailed = this.printDayDetailed() ? (res.orders ?? []) : undefined;
        await this.printer.print([{ blocks: this.printer.businessDayReport(res.day, res.summary, b, detailed) }]);
      }
      this.businessDay.set(null);
      this.daySummary.set(null);
      this.panel.set(null);
      this.flash('تم إغلاق يوم العمل وإصدار التقرير بنجاح.', 'ok');
    } catch (e) {
      const err = PosApiService.error(e);
      // حاجة اتفتحت بعد ما الشاشة حمّلت: نعرض التنبيهات الجديدة بدل الزرار
      if (err.code === 'day_pending') await this.openDayClose();
      else this.dayCloseWarn.set(err.message || 'تعذر إغلاق يوم العمل.');
    } finally {
      this.busy.set(false);
    }
  }
  readonly printShiftDetailed = signal(false);
  readonly printDayDetailed = signal(false);
  readonly printSettleDetailed = signal(false);
  readonly closeDayWithShift = signal(false);
  readonly branchOpenShiftsCount = signal(1);
  readonly canCloseDayWithShift = computed(() => this.can('pos.day.close') && !!this.businessDay() && this.branchOpenShiftsCount() <= 1 && !this.dayAlerts().length);
  readonly denomCounts = signal<Record<string, number | undefined>>({});
  readonly denomTotal = computed(() => this.denoms.reduce((s, d) => s + d * (this.denomCounts()[d] ?? 0), 0));
  readonly revealExpected = signal(false);
  readonly countMode = signal<'ask' | 'count' | 'skip'>('ask');
  skipCount(): void {
    this.countMode.set('skip');
    this.countedCash.set(this.summary()?.expectedCash ?? 0);
    this.revealExpected.set(true);
  }
  readonly closeNote = signal('');
  readonly closeWarning = signal('');
  readonly closeConfirmOpen = signal(false);
  readonly closeConfirmItems = signal<{ icon: string; text: string }[]>([]);
  readonly closedResult = signal<any | null>(null);

  // ===== الطابعة =====
  readonly printerSettings = signal<PrinterSettings>(this.printer.settings);
  readonly agent = signal<AgentStatus | null>(null);
  readonly agentChecking = signal(false);
  readonly cashierCustomMode = signal(false);
  readonly kitchenCustomMode = signal(false);
  readonly detectedPrinters = computed(() => {
    const raw = this.agent()?.printers ?? [];
    const printers = raw.filter(p => !/onenote|xps document writer|microsoft print to pdf|fax/i.test(p));
    const ports = this.agent()?.ports ?? [];
    return { printers, ports };
  });

  // ===================== محسوبات =====================

  readonly user = computed(() => this.boot()?.user ?? null);
  readonly currency = computed(() => this.boot()?.store.currency || 'ج.م');
  readonly shift = computed(() => this.boot()?.shift ?? null);
  readonly pageSize = computed(() => Math.max(8, this.boot()?.settings.posPageSize || 24));
  readonly cancelApprovers = computed(() => this.approvers('pos.order.cancel'));
  readonly assignApprovers = computed(() => this.approvers('pos.driver.change'));
  readonly settleApprovers = computed(() => this.approvers('pos.driver.settle'));
  readonly canDrivers = computed(() => ['pos.driver.assign', 'pos.driver.return', 'pos.driver.settle', 'pos.driver.logs'].some(p => this.can(p)));
  /** صلاحياته صالة بس: بيدخل على البيع على طول من غير وردية خاصة بيه. */
  readonly dineInOnly = computed(() => this.can('pos.channel.dinein') && !this.can('pos.channel.takeaway') && !this.can('pos.channel.delivery') && !this.can('pos.shift.open'));

  /** صلاحيات المستخدم الحالي. السيرفر بيتحقق تاني، ده لإظهار الأزرار بس. */
  can(permission: string): boolean {
    const u = this.user();
    if (!u) return false;
    if (u.isManager) return true;
    if (u.permissions) return u.permissions.includes(permission);
    // نسخة أوفلاين محفوظة من قبل الصلاحيات التفصيلية
    if (u.role === 'Waiter') return ['pos.channel.dinein', 'pos.order.accept', 'pos.order.complete', 'pos.order.edit', 'pos.table.move', 'pos.table.merge'].includes(permission);
    return !['pos.order.cancel', 'pos.driver.change', 'pos.driver.settle', 'pos.shift.close', 'pos.day.close'].includes(permission);
  }

  canChannel(channel: string): boolean { return this.can('pos.channel.' + channel); }

  private approvers(permission: string): PosStaff[] {
    return this.staff().filter(s => s.approve ? s.approve.includes(permission) : s.role === 'Manager' || s.role === 'SuperAdmin');
  }

  readonly filteredProducts = computed(() => {
    const b = this.boot();
    if (!b) return [];
    const cat = this.category();
    const q = this.search().trim();
    return b.menu.products.filter(p => (cat == null || p.c === cat) && (!q || p.n.includes(q) || (p.code && p.code.includes(q))));
  });
  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.filteredProducts().length / this.pageSize())));
  readonly pagedProducts = computed(() => {
    const size = this.pageSize();
    const page = Math.min(this.page(), this.pageCount());
    return this.filteredProducts().slice((page - 1) * size, page * size);
  });

  readonly zone = computed(() => this.boot()?.zones.find(z => z.id === this.zoneId()) ?? null);
  readonly cartCount = computed(() => this.cart().reduce((s, l) => s + l.qty, 0));
  readonly subtotal = computed(() => this.round(this.cart().reduce((s, l) => s + l.total, 0)));
  readonly deliveryFee = computed(() => {
    if (this.channel() !== 'delivery') return 0;
    if (this.manualFee() != null) return Math.max(0, this.manualFee()!);
    const z = this.zone();
    return z ? z.fee : 0;
  });
  readonly serviceCharge = computed(() => {
    if (this.channel() !== 'dinein') return 0;
    const pct = this.boot()?.settings.serviceChargePercent ?? 0;
    return this.round(this.subtotal() * pct / 100);
  });
  readonly total = computed(() => this.round(this.subtotal() + this.deliveryFee() + this.serviceCharge()));
  /** المطلوب كاش = الإجمالي ناقص جزء الفيزا (في الدفع المقسّم) */
  readonly cashDue = computed(() => this.round(this.total() - (this.splitMode() ? Math.min(this.splitCard() ?? 0, this.total()) : 0)));
  readonly change = computed(() => { const t = this.tender(); return t == null ? 0 : Math.max(0, this.round(t - this.cashDue())); });

  constructor() {
    // تعبئة المبلغ المستلم بالمبلغ الكامل تلقائياً عند تغيّر الإجمالي أو وضع الدفع
    effect(() => {
      const due = this.cashDue();
      const ch = this.channel();
      if (ch === 'takeaway' && due > 0) {
        this.tender.set(due);
      } else if (due === 0) {
        this.tender.set(null);
      }
    }, { allowSignalWrites: true });
  }

  readonly cardAllowed = computed(() => {
    const s = this.boot()?.settings;
    if (!s) return false;
    return this.channel() === 'takeaway' ? s.allowCardTakeaway : this.channel() === 'delivery' ? s.allowCardDelivery : s.allowCardDineIn;
  });
  readonly tables = computed(() => this.boot()?.tables ?? []);
  readonly clockMs = signal(Date.now());
  readonly halls = computed(() => {
    const s = new Set<string>();
    for (const t of this.tables()) s.add((t.hall ?? '').trim() || 'الصالة');
    return [...s];
  });
  readonly activeHall = signal<string | null>(null);
  readonly hallTables = computed(() => {
    const halls = this.halls();
    if (halls.length <= 1) return this.tables();
    const h = this.activeHall() ?? halls[0];
    return this.tables().filter(x => ((x.hall ?? '').trim() || 'الصالة') === h);
  });
  readonly freeTables = computed(() => this.tables().filter(x => !x.order && x.id !== this.tabOrder()?.tableId));
  readonly busyOtherTables = computed(() => this.tables().filter(x => x.order && x.order !== this.tabOrder()?.id));
  readonly tableAction = signal<'move' | 'merge' | null>(null);

  tableState(x: PosTable): 'empty' | 'busy' | 'bill' { return !x.order ? 'empty' : (x.bill ? 'bill' : 'busy'); }
  sittingMins(x: PosTable): number | null {
    if (!x.at) return null;
    const m = Math.floor((this.clockMs() - parseUtcDate(x.at).getTime()) / 60000);
    return m < 0 ? 0 : m;
  }
  sittingLabel(x: PosTable): string {
    const m = this.sittingMins(x);
    if (m == null) return '';
    return m < 60 ? m + 'د' : Math.floor(m / 60) + 'س ' + (m % 60) + 'د';
  }
  readonly pendingCount = computed(() => this.queue().filter(q => !q.rejected).length);
  readonly rejectedCount = computed(() => this.queue().filter(q => q.rejected).length);

  // ===================== التشغيل =====================

  ngOnInit(): void {
    if (typeof window === 'undefined') return;
    // تسجيل الـ Service Worker عشان شاشة البيع تفتح حتى من غير نت (نفس SW الإشعارات، scope '/').
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw-notifications.js', { scope: '/' }).catch(() => { /* مش متاح، عادي */ });
    }
    const onOnline = () => { this.online.set(true); void this.syncQueue(); void this.refreshOnlineCount(); };
    const onOffline = () => this.online.set(false);
    const onVisibility = () => {
      if (!document.hidden && this.view() === 'sell' && !this.realtime.connected()) {
        void this.refreshOnlineCount();
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibility);
    const timer = setInterval(() => this.tick(), 20_000);
    this.destroyRef.onDestroy(() => {
      this.stopPinTimer();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibility);
      clearInterval(timer);
      this.realtime.stop();
    });
    this.online.set(navigator.onLine);
    void this.start();
  }

  private async start(): Promise<void> {
    this.queue.set(await this.store.queue());
    if (!this.api.deviceKey) { this.view.set('setup'); return; }
    if (!this.api.token) { await this.loadStaff(); return; }
    await this.loadBootstrap();
  }

  /** تصدير الطلبات اللي لسه ماوصلتش السيرفر لملف، كخطة طوارئ ضد فقد البيانات. */
  exportUnsynced(): void {
    const q = this.queue();
    if (!q.length) { this.flash('مفيش طلبات غير متزامنة.', 'warn'); return; }
    const payload = {
      exportedAt: new Date().toISOString(),
      device: this.boot()?.device?.name ?? null,
      branch: this.boot()?.branch?.name ?? null,
      shiftId: this.shift()?.id ?? null,
      count: q.length,
      orders: q.map(x => ({
        clientRef: x.clientRef,
        seq: x.order.seq ?? x.request.seq ?? null,
        createdAt: x.createdAt,
        attempts: x.attempts,
        rejected: !!x.rejected,
        lastError: x.lastError ?? null,
        type: x.request.channel,
        tableId: x.request.tableId ?? null,
        payment: x.request.payment,
        total: x.order.total,
        customer: x.order.cust ?? null,
        items: (x.order.lines ?? []).map(l => ({ name: l.n, qty: l.q, total: l.t })),
      })),
    };
    try {
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
      a.href = url;
      a.download = `unsynced-orders-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.flash(`اتصدّر ${q.length} طلب غير متزامن.`, 'ok');
    } catch {
      this.flash('مقدرناش نصدّر الملف.', 'err');
    }
  }

  private realtimeAt = 0;
  /** وصلنا إشارة تغيير لحظية: نحدّث الترابيزات وقايمة الطلبات (مع خنق بسيط عشان الدفعات). */
  private onRealtime(): void {
    const now = Date.now();
    if (now - this.realtimeAt < 600) return;
    this.realtimeAt = now;
    void this.refreshTables();
    if (this.panel() === 'orders') void this.loadOrders();
    void this.refreshOnlineCount();
  }

  private lastOnlinePollAt = 0;

  private async tick(): Promise<void> {
    if (this.view() !== 'sell') return;
    this.clockMs.set(Date.now());
    await this.syncQueue();
    if (typeof document !== 'undefined' && document.hidden) return;
    const now = Date.now();
    // الاعتماد الأساسي على SignalR: لا نستعلم إلا عند الانقطاع أو كل 90 ثانية كاحتياط.
    if (!this.realtime.connected() || now - this.lastOnlinePollAt >= 90_000) {
      this.lastOnlinePollAt = now;
      await this.refreshOnlineCount();
    }
    if (!this.realtime.connected()) {
      await this.refreshTables();
    }
  }

  /** تحديث خفيف لحالة الترابيزات (مشغولة/طلبت الحساب/المدة) من غير ما نلمس السلة. */
  private async refreshTables(): Promise<void> {
    if (this.channel() !== 'dinein' || this.tabOrder() || this.panel()) return;
    try {
      const d = await firstValueFrom(this.api.get<PosBootstrap>('bootstrap'));
      const b = this.boot();
      if (b) this.boot.set({ ...b, tables: d.tables });
    } catch { /* الحالة القديمة تفضل ظاهرة */ }
  }

  private async loadBootstrap(): Promise<void> {
    try {
      const data = await firstValueFrom(this.api.get<PosBootstrap>('bootstrap'));
      this.online.set(true);
      this.boot.set(data);
      this.businessDay.set(data.businessDay ?? null);
      this.openBranchShifts.set(data.openBranchShifts ?? []);
      if (!data.shift && this.api.joinedShiftId) {
        this.api.joinedShiftId = null;
      }
      await this.store.saveBootstrap(data);
      this.afterBoot();
      this.realtime.start(() => this.onRealtime());
      void this.syncQueue();
      void this.refreshOnlineCount();
    } catch (e) {
      const err = PosApiService.error(e);
      if (err.status === 428) { this.api.deviceKey = null; this.api.token = null; this.view.set('setup'); return; }
      if (err.status === 401 || err.status === 403) { this.api.token = null; await this.loadStaff(); return; }
      if (err.offline) {
        this.online.set(false);
        const cached = await this.store.loadBootstrap();
        if (cached) { this.boot.set(cached); this.afterBoot(); this.flash('شغال أوفلاين من آخر نسخة محفوظة.', 'warn'); return; }
      }
      this.flash(err.message, 'err');
      this.view.set('login');
    }
  }

  private afterBoot(): void {
    const b = this.boot()!;
    this.printer.syncMenu(b.menu?.products ?? []);
    if (!b.channels.includes(this.channel())) this.channel.set(b.channels[0] ?? 'takeaway');
    if (!this.canChannel(this.channel())) this.channel.set(b.channels.find(c => this.canChannel(c)) ?? this.channel());
    this.view.set(b.shift || this.dineInOnly() ? 'sell' : 'shift');
  }

  isCountedWeighted(l: PosOrderLine): boolean {
    if (!(l.w != null && l.w > 0)) return false;
    if (l.q > 1 || l.bc === true) return true;
    return l.pid != null && !!this.boot()?.menu?.products?.find(p => p.id === l.pid)?.bc;
  }

  // ===================== تسجيل الجهاز =====================

  async setupLogin(): Promise<void> {
    this.setupError.set('');
    if (!this.setupUser().trim() || !this.setupPass()) { this.setupError.set('اكتب اسم المستخدم والباسورد.'); return; }
    this.busy.set(true);
    try {
      const token = await firstValueFrom(this.api.managerLogin(this.setupUser().trim(), this.setupPass()));
      const branches = await firstValueFrom(this.api.get<{ id: number; name: string }[]>('branches', undefined, token));
      this.setupToken.set(token);
      this.setupBranches.set(branches);
      this.setupBranchId.set(branches[0]?.id ?? null);
    } catch (e) {
      const err = PosApiService.error(e);
      this.setupError.set(err.status === 401 || err.status === 400 ? 'البيانات غلط أو الحساب مش حساب مدير.' : err.message);
      this.setupToken.set(null);
    } finally {
      this.busy.set(false);
    }
  }

  async registerDevice(): Promise<void> {
    this.setupError.set('');
    const token = this.setupToken();
    if (!token) return;
    this.busy.set(true);
    try {
      const res = await firstValueFrom(this.api.post<{ deviceKey: string }>('device/register', { name: this.setupName().trim() || null, branchId: this.setupBranchId() }, token));
      this.api.deviceKey = res.deviceKey;
      this.api.token = null;
      this.setupPass.set('');
      this.setupToken.set(null);
      this.flash('الجهاز اتسجل. دلوقتي كل موظف يدخل بالـ PIN بتاعه.', 'ok');
      await this.loadStaff();
    } catch (e) {
      this.setupError.set(PosApiService.error(e).message);
    } finally {
      this.busy.set(false);
    }
  }

  // ===================== الدخول بالـ PIN =====================

  private async loadStaff(): Promise<void> {
    this.view.set('login');
    try {
      const res = await firstValueFrom(this.api.get<{ device: { name: string; branch?: string }; staff: PosStaff[] }>('staff'));
      this.staff.set(res.staff);
      this.deviceInfo.set(res.device);
      await this.store.setMeta('staff', res);
      if (res.staff.length === 1) this.pickedStaff.set(res.staff[0]);
    } catch (e) {
      const err = PosApiService.error(e);
      if (err.status === 428) { this.api.deviceKey = null; this.view.set('setup'); return; }
      const cached = await this.store.getMeta<{ device: { name: string; branch?: string }; staff: PosStaff[] }>('staff');
      if (cached) { this.staff.set(cached.staff); this.deviceInfo.set(cached.device); }
      this.loginError.set(err.offline ? 'مفيش نت. الدخول محتاج اتصال.' : err.message);
    }
  }

  private pinTimer: ReturnType<typeof setTimeout> | null = null;

  private stopPinTimer(): void {
    if (this.pinTimer) clearTimeout(this.pinTimer);
    this.pinTimer = null;
  }

  pickStaff(s: PosStaff): void {
    this.stopPinTimer();
    this.pickedStaff.set(s);
    this.pin.set('');
    this.loginError.set('');
  }

  pressPin(d: string): void {
    this.stopPinTimer();
    this.loginError.set('');
    if (d === 'del') { this.pin.update(p => p.slice(0, -1)); return; }
    if (this.pin().length >= 6) return;
    this.pin.update(p => p + d);
    // السيرفر بيقفل بعد 5 محاولات غلط، فمنبعتش الـ PIN وهو لسه بيتكتب: نستنى ثانية بعد آخر رقم
    if (this.pin().length === 6) void this.tryLogin();
    else if (this.pin().length >= 4) this.pinTimer = setTimeout(() => void this.tryLogin(), 1000);
  }

  async tryLogin(): Promise<void> {
    this.stopPinTimer();
    const staff = this.pickedStaff();
    if (!staff) { this.loginError.set('اختار اسمك الأول.'); return; }
    if (this.pin().length < 4) { this.loginError.set('الـ PIN من 4 لـ 6 أرقام.'); return; }
    this.busy.set(true);
    try {
      const res = await firstValueFrom(this.api.post<{ token: string }>('login', { userId: staff.id, pin: this.pin() }));
      this.api.token = res.token;
      this.pin.set('');
      this.view.set('loading');
      await this.loadBootstrap();
    } catch (e) {
      this.loginError.set(PosApiService.error(e).message);
      this.pin.set('');
    } finally {
      this.busy.set(false);
    }
  }

  async switchUser(): Promise<void> {
    if (this.pendingCount() > 0 && !confirm(`فيه ${this.pendingCount()} طلب لسه ماتبعتش للسيرفر. هيتبعتوا لما المستخدم التاني يدخل. تكمل؟`)) return;
    this.realtime.stop();
    const currentShiftId = this.shift()?.id ?? this.api.joinedShiftId;
    try { await firstValueFrom(this.api.post('logout', {})); } catch { /* حتى لو مفيش نت */ }
    this.api.token = null;
    this.api.joinedShiftId = currentShiftId ?? null;
    this.boot.set(null);
    this.clearCart();
    this.panel.set(null);
    this.pickedStaff.set(null);
    await this.loadStaff();
  }

  async logout(): Promise<void> {
    if (this.pendingCount() > 0 && !confirm(`فيه ${this.pendingCount()} طلب لسه ماتبعتش للسيرفر. هيتبعتوا لما الكاشير التاني يدخل. تكمل؟`)) return;
    this.realtime.stop();
    try { await firstValueFrom(this.api.post('logout', {})); } catch { /* حتى لو مفيش نت */ }
    this.api.token = null;
    this.api.joinedShiftId = null;
    this.boot.set(null);
    this.clearCart();
    this.panel.set(null);
    this.pickedStaff.set(null);
    await this.loadStaff();
  }

  // ===================== الوردية =====================

  async openShift(): Promise<void> {
    const cash = this.openingCash() ?? 0;
    if (cash < 0) { this.flash('المبلغ مش مظبوط.', 'err'); return; }
    this.busy.set(true);
    try {
      this.api.joinedShiftId = null;
      const shift = await firstValueFrom(this.api.post<any>('shift/open', { openingCash: cash }));
      if (shift?.businessDay) this.businessDay.set(shift.businessDay);
      this.boot.update(b => b ? { ...b, shift, businessDay: shift?.businessDay ?? b.businessDay } : b);
      await this.store.saveBootstrap(this.boot()!);
      this.openingCash.set(null);
      this.view.set('sell');
      this.flash(`${shiftLabel(shift)} مفتوحة. ترقيم الأوردرات بيبدأ من 1.`, 'ok');
      await this.printOpening(shift?.businessDay, shift);
    } catch (e) {
      this.flash(PosApiService.error(e).message, 'err');
    } finally {
      this.busy.set(false);
    }
  }

  async joinShift(shiftId: number): Promise<void> {
    this.busy.set(true);
    try {
      const shift = await firstValueFrom(this.api.post<any>('shift/join', { shiftId }));
      this.api.joinedShiftId = shift.id;
      if (shift?.businessDay) this.businessDay.set(shift.businessDay);
      this.boot.update(b => b ? { ...b, shift, businessDay: shift?.businessDay ?? b.businessDay } : b);
      await this.store.saveBootstrap(this.boot()!);
      this.openingCash.set(null);
      this.view.set('sell');
      this.flash(`تم الدخول: ${shiftLabel(shift)}.`, 'ok');
    } catch (e) {
      this.flash(PosApiService.error(e).message, 'err');
    } finally {
      this.busy.set(false);
    }
  }

  async openClose(): Promise<void> {
    this.panel.set('close');
    this.summary.set(null);
    this.closeWarning.set('');
    this.closeConfirmOpen.set(false);
    this.closeConfirmItems.set([]);
    this.countedCash.set(null);
    this.closeNote.set('');
    this.closeDayWithShift.set(false);
    this.branchOpenShiftsCount.set(1);
    this.dayAlerts.set([]);
    await this.syncQueue();
    try {
      const res = await firstValueFrom(this.api.get<{ summary: PosShiftSummary; openShiftsCount?: number; dayAlerts?: string[] }>('shift'));
      this.summary.set(res?.summary ?? null);
      this.dayAlerts.set(res?.dayAlerts ?? []);
      this.branchOpenShiftsCount.set(res?.openShiftsCount ?? 1);
      if (res?.summary) this.countedCash.set(res.summary.expectedCash ?? 0);
    } catch (e) {
      this.closeWarning.set(PosApiService.error(e).message);
    }
  }

  async closeShift(force = false): Promise<void> {
    if (this.pendingCount() > 0) { this.closeWarning.set('توجد طلبات لم تُرسل بعد. يرجى انتظار عودة الاتصال لضمان دقة الحسابات.'); return; }
    const cashVal = this.countedCash() ?? this.summary()?.expectedCash ?? 0;
    if (cashVal < 0) { this.closeWarning.set('يرجى إدخال مبلغ الكاش المعدود في الدرج.'); return; }
    if (force) this.closeConfirmOpen.set(false);
    const shouldCloseDay = this.closeDayWithShift() && this.canCloseDayWithShift();
    this.busy.set(true);
    try {
      const res = await firstValueFrom(this.api.post<any>('shift/close', {
        countedCash: cashVal,
        note: this.closeNote(),
        force,
        closeBusinessDay: shouldCloseDay
      }));
      this.closedResult.set(res);
      const b = this.boot()!;
      const jobs: { blocks: ReceiptBlock[] }[] = [{
        blocks: this.printer.shiftReport(res.summary, b, {
          label: shiftLabel(res.shift),
          openedAt: res.shift.openedAt, closedAt: res.shift.closedAt, openedBy: res.shift.openedByName,
          counted: res.shift.countedCash, diff: res.shift.cashDifference
        }, this.printShiftDetailed() ? (res.orders ?? []) : undefined)
      }];
      if (res.businessDayClosed?.day && res.businessDayClosed?.summary) {
        jobs.push({
          blocks: this.printer.businessDayReport(
            res.businessDayClosed.day,
            res.businessDayClosed.summary,
            b,
            this.printShiftDetailed() ? (res.businessDayClosed.orders ?? []) : undefined
          )
        });
        this.businessDay.set(null);
        this.daySummary.set(null);
      }
      await this.printer.print(jobs);
      this.openBranchShifts.update(list => (res.openShiftsCount ?? 0) === 0 ? [] : list.filter(s => s.id !== res.shift?.id));
      this.api.joinedShiftId = null;
      this.boot.update(x => x ? { ...x, shift: null, businessDay: res.businessDayClosed ? null : x.businessDay } : x);
      await this.store.saveBootstrap(this.boot()!);
      this.closeDayWithShift.set(false);
      this.panel.set('closed');
    } catch (e) {
      const err = PosApiService.error(e);
      if (err.code === 'pending') {
        const s = this.summary();
        const items: { icon: string; text: string }[] = [];
        if (s?.unsettledDrivers) items.push({ icon: 'bi-scooter', text: `${s.unsettledDrivers} مندوب توصيل بدون تسوية` });
        if (s?.newOrders) items.push({ icon: 'bi-bell-fill', text: `${s.newOrders} طلب جديد بانتظار القبول` });
        if (s?.preparingOrders) items.push({ icon: 'bi-fire', text: `${s.preparingOrders} طلب قيد التجهيز` });
        if (s?.outForDeliveryOrders) items.push({ icon: 'bi-truck', text: `${s.outForDeliveryOrders} طلب في الطريق للتوصيل` });
        if (s?.openTabs) items.push({ icon: 'bi-cup-hot', text: `${s.openTabs} طاولة مفتوحة غير مدفوعة` });
        if (!items.length) items.push({ icon: 'bi-exclamation-triangle-fill', text: err.message });
        this.closeConfirmItems.set(items);
        this.closeWarning.set(err.message);
        this.closeConfirmOpen.set(true);
      } else if (err.code === 'day_pending') {
        await this.openClose();
        this.closeWarning.set(err.message);
      } else {
        this.closeWarning.set(err.message);
      }
    } finally {
      this.busy.set(false);
    }
  }

  async reprintClosedDay(detailed: boolean): Promise<void> {
    const r = this.closedResult();
    const b = this.boot();
    if (!r?.businessDayClosed || !b) return;
    const res = await this.printer.print([{
      blocks: this.printer.businessDayReport(
        r.businessDayClosed.day,
        r.businessDayClosed.summary,
        b,
        detailed ? (r.businessDayClosed.orders ?? []) : undefined
      )
    }]);
    if (res.error) this.flash(res.error, 'warn');
  }

  async reprintClosedShift(detailed: boolean): Promise<void> {
    const r = this.closedResult();
    const b = this.boot();
    if (!r || !b) return;
    const res = await this.printer.print([{
      blocks: this.printer.shiftReport(r.summary, b, {
        label: shiftLabel(r.shift),
        openedAt: r.shift.openedAt, closedAt: r.shift.closedAt, openedBy: r.shift.openedByName,
        counted: r.shift.countedCash, diff: r.shift.cashDifference
      }, detailed ? (r.orders ?? []) : undefined)
    }]);
    if (res.error) this.flash(res.error, 'warn');
  }

  afterClosed(): void {
    this.panel.set(null);
    this.closeConfirmOpen.set(false);
    this.closeConfirmItems.set([]);
    this.closedResult.set(null);
    this.view.set('shift');
  }

  // ===================== المنيو والسلة =====================

  setChannel(ch: PosChannel): void {
    if (this.tabOrder() && ch !== 'dinein') this.tabOrder.set(null);
    this.channel.set(ch);
    if (!this.cardAllowed()) this.payment.set('cash');
  }

  setCategory(id: number | null): void {
    this.category.set(id);
    this.page.set(1);
  }

  onSearch(v: string): void {
    this.search.set(v);
    this.page.set(1);
  }

  tapProduct(p: PosProduct): void {
    if (!p.a) { this.flash('الصنف ده مش متاح.', 'warn'); return; }
    if (p.w || p.op || p.v.length || p.pg.length || p.mg.length) { this.openItem(p); return; }
    this.addLine({ productId: p.id, name: p.n, qty: 1, unit: p.p, mods: [] });
  }

  private lineKey(l: Omit<PosCartLine, 'key' | 'total'>): string {
    const splitKey = l.prepSplits?.map(s => `${s.id}:${s.q}`).sort().join(',') ?? '';
    return [l.productId, l.variantId ?? '', l.prepId ?? '', splitKey, l.mods.map(m => m.id).sort().join('.'), l.grams ?? '', l.openPrice ? l.unit : '', l.note ?? ''].join('|');
  }

  private lineTotal(l: Omit<PosCartLine, 'key' | 'total'>): number {
    let base = l.grams != null ? (l.grams / 1000) * l.unit : l.unit * l.qty;
    if (l.prepSplits?.length) {
      const totalSplitQty = l.prepSplits.reduce((s, x) => s + x.q, 0) || l.qty || 1;
      if (l.prepSplits.some(x => x.f)) {
        base = l.prepSplits.reduce((s, x) => s + (x.f ? x.p * x.q : (base * (x.q / totalSplitQty)) + x.p * x.q), 0);
      } else {
        base += l.prepSplits.reduce((s, x) => s + x.p * x.q, 0);
      }
    } else if (l.prepId) {
      base = l.prepFinal ? (l.prepPrice ?? 0) * l.qty : base + (l.prepPrice ?? 0) * l.qty;
    }
    base += l.mods.reduce((s, m) => s + m.p, 0) * l.qty;
    return this.round(base);
  }

  private addLine(l: Omit<PosCartLine, 'key' | 'total'>): void {
    const key = this.lineKey(l);
    this.cart.update(lines => {
      const existing = lines.find(x => x.key === key);
      if (existing && l.grams == null) {
        return lines.map(x => x.key === key ? { ...x, qty: x.qty + l.qty, total: this.lineTotal({ ...x, qty: x.qty + l.qty }) } : x);
      }
      return [...lines, { ...l, key: key + (l.grams != null ? '|' + uid() : ''), total: this.lineTotal(l) }];
    });
  }

  changeQty(line: PosCartLine, delta: number): void {
    this.cart.update(lines => lines
      .map(x => x.key === line.key ? { ...x, qty: x.qty + delta, total: this.lineTotal({ ...x, qty: x.qty + delta }) } : x)
      .filter(x => x.qty > 0));
  }

  removeLine(line: PosCartLine): void {
    this.cart.update(lines => lines.filter(x => x.key !== line.key));
  }

  setTender(v: number | 'exact'): void { this.tender.set(v === 'exact' ? this.cashDue() : v); }
  toggleSplit(): void { this.splitMode.update(v => !v); if (!this.splitMode()) this.splitCard.set(null); else { this.payment.set('cash'); this.splitCard.set(null); } this.tender.set(null); }
  private resetPayment(): void { this.tender.set(null); this.splitMode.set(false); this.splitCard.set(null); this.payment.set('cash'); }

  clearCart(): void {
    this.cart.set([]);
    this.custName.set('');
    this.custPhone.set('');
    this.address.set('');
    this.zoneId.set(null);
    this.manualFee.set(null);
    this.tableId.set(null);
    this.notes.set('');
    this.payment.set('cash');
    this.tabOrder.set(null);
    this.editingOrder.set(null);
    this.showSchedule.set(false);
    this.scheduledFor.set('');
    this.customerSuggestions.set([]);
    this.showCustDropdown.set(false);
    this.tender.set(null);
    this.splitMode.set(false);
    this.splitCard.set(null);
  }

  // ===== نافذة اختيارات الصنف =====

  /** مجموعات تحضير الصنف بالطرق المتحددة له بس، من غير المجموعات اللي مفيهاش طرق متاحة. */
  prepGroupsOf(p: PosProduct): PosPrepGroup[] {
    return (this.boot()?.menu.prepGroups ?? [])
      .filter(g => p.pg.includes(g.id))
      .map(g => { const only = p.po?.[g.id]; return only ? { ...g, o: g.o.filter(o => only.includes(o.id)) } : g; })
      .filter(g => g.o.length > 0);
  }
  modGroupsOf(p: PosProduct) { return (this.boot()?.menu.modGroups ?? []).filter(g => p.mg.includes(g.id)); }

  openItem(p: PosProduct): void {
    this.itemProduct.set(p);
    this.itemQty.set(1);
    this.itemGrams.set(p.w ? 1000 : null);
    this.itemPrice.set(p.w ? this.round(p.p) : p.op ? (p.v[0]?.p || p.p || null) : null);
    this.itemVariant.set(p.v[0]?.id ?? null);
    const firstPrep = this.prepGroupsOf(p).find(g => g.req)?.o[0];
    this.itemPrep.set(firstPrep?.id ?? null);
    this.itemMods.set({});
    this.itemNote.set('');
    this.itemError.set('');
    this.prepSplitMode.set(false);
    this.itemPrepSplits.set({});
    this.panel.set('item');
    if (p.op) setTimeout(() => document.getElementById('openItemPrice')?.focus(), 0);
  }

  pickVariant(p: PosProduct, v: PosVariant): void {
    this.itemVariant.set(v.id);
    if (p.op && v.p) this.itemPrice.set(v.p);
  }

  onItemGramsChange(g: number | null): void {
    this.itemGrams.set(g);
    const p = this.itemProduct();
    if (!p || !p.w) return;
    if (g == null) { this.itemPrice.set(null); return; }
    if (g <= 0) { this.itemGrams.set(0); this.itemPrice.set(0); return; }
    const variant = p.v.find(v => v.id === this.itemVariant());
    const unit = variant?.p ?? p.p;
    this.itemPrice.set(this.round((g / 1000) * unit));
  }

  onItemPriceChange(price: number | null): void {
    this.itemPrice.set(price);
    const p = this.itemProduct();
    if (!p || !p.w) return;
    if (price == null) { this.itemGrams.set(null); return; }
    if (price <= 0) { this.itemPrice.set(0); this.itemGrams.set(0); return; }
    const variant = p.v.find(v => v.id === this.itemVariant());
    const unit = variant?.p ?? p.p;
    if (unit > 0) this.itemGrams.set(Math.max(0, Math.round((price / unit) * 1000)));
  }

  onItemQtyChange(val: number | null): void {
    const q = Math.max(1, Math.floor(val || 1));
    this.itemQty.set(q);
    if (q <= 1 && this.prepSplitMode()) {
      this.prepSplitMode.set(false);
      this.itemPrepSplits.set({});
    }
  }

  togglePrepSplit(): void {
    if (!this.prepSplitMode()) {
      this.itemPrepSplits.set({});
      this.prepSplitMode.set(true);
      this.itemError.set('');
    } else {
      this.prepSplitMode.set(false);
      this.itemPrepSplits.set({});
      this.itemError.set('');
    }
  }

  changePrepSplit(optId: number, delta: number): void {
    const cur = this.itemPrepSplits()[optId] ?? 0;
    const maxAllowed = this.itemQty() - (this.prepSplitAllocated() - cur);
    const next = Math.max(0, Math.min(maxAllowed, cur + delta));
    this.itemPrepSplits.update(m => ({ ...m, [optId]: next }));
    this.itemError.set('');
  }

  toggleMod(id: number): void {
    this.itemMods.update(m => ({ ...m, [id]: !m[id] }));
  }

  private buildSplitLine(p: PosProduct): Omit<PosCartLine, 'key' | 'total'> | null {
    const variant = p.v.find(v => v.id === this.itemVariant());
    const mods: PosCartMod[] = this.modGroupsOf(p).flatMap(g => g.o).filter(o => this.itemMods()[o.id]).map(o => ({ id: o.id, n: o.n, p: o.p }));
    const prepOpts = this.prepGroupsOf(p).flatMap(g => g.o);
    const splits = Object.entries(this.itemPrepSplits())
      .map(([id, cnt]) => {
        const opt = prepOpts.find(o => o.id === Number(id));
        const q = Number(cnt) || 0;
        return opt && q > 0 ? { id: opt.id, n: opt.n, p: opt.p, f: !!opt.f, q } : null;
      })
      .filter((x): x is { id: number; n: string; p: number; f: boolean; q: number } => x !== null);
    if (!splits.length) return null;

    const totalQty = splits.reduce((s, x) => s + x.q, 0);
    const grams = Math.max(0, this.itemGrams() ?? 0);

    if (splits.length === 1) {
      const only = splits[0];
      return {
        productId: p.id,
        name: p.n + (variant ? ` — ${variant.n}` : ''),
        qty: totalQty,
        unit: variant?.p ?? p.p,
        grams,
        allowPieces: true,
        variantId: variant?.id,
        variantName: variant?.n,
        prepId: only.id,
        prepName: only.n,
        prepPrice: only.p,
        prepFinal: only.f,
        mods,
        note: this.itemNote().trim() || undefined
      };
    }

    return {
      productId: p.id,
      name: p.n + (variant ? ` — ${variant.n}` : ''),
      qty: totalQty,
      unit: variant?.p ?? p.p,
      grams,
      allowPieces: true,
      variantId: variant?.id,
      variantName: variant?.n,
      prepId: undefined,
      prepName: splits.map(s => `${s.q} ${s.n}`).join(' + '),
      prepSplits: splits,
      mods,
      note: this.itemNote().trim() || undefined
    };
  }

  readonly itemPreview = computed(() => {
    const p = this.itemProduct();
    if (!p) return 0;
    if (p.w && p.bc !== false && this.prepSplitMode()) {
      const sl = this.buildSplitLine(p);
      if (sl) return this.lineTotal(sl);
      return this.lineTotal({ ...this.buildItemLine(p), prepId: undefined, prepName: undefined, prepPrice: undefined, prepFinal: undefined });
    }
    return this.lineTotal(this.buildItemLine(p));
  });

  selectAll(e: FocusEvent): void {
    const el = e.target as HTMLInputElement | null;
    if (el && typeof el.select === 'function') setTimeout(() => el.select(), 0);
  }

  private buildItemLine(p: PosProduct): Omit<PosCartLine, 'key' | 'total'> {
    const variant = p.v.find(v => v.id === this.itemVariant());
    const prep = this.prepGroupsOf(p).flatMap(g => g.o).find(o => o.id === this.itemPrep());
    const mods: PosCartMod[] = this.modGroupsOf(p).flatMap(g => g.o).filter(o => this.itemMods()[o.id]).map(o => ({ id: o.id, n: o.n, p: o.p }));
    const allowPieces = p.w ? p.bc !== false : false;
    return {
      productId: p.id,
      name: p.n + (variant ? ` — ${variant.n}` : ''),
      qty: p.w && !allowPieces ? 1 : Math.max(1, this.itemQty()),
      unit: p.op ? this.round(Math.max(0, this.itemPrice() ?? 0)) : variant?.p ?? p.p,
      openPrice: p.op || undefined,
      grams: p.w ? Math.max(0, this.itemGrams() ?? 0) : undefined,
      allowPieces,
      variantId: variant?.id,
      variantName: variant?.n,
      prepId: prep?.id,
      prepName: prep?.n,
      prepPrice: prep?.p,
      prepFinal: prep?.f,
      mods,
      note: this.itemNote().trim() || undefined
    };
  }

  confirmItem(): void {
    const p = this.itemProduct();
    if (!p) return;
    if (p.op) {
      const price = this.round(this.itemPrice() ?? 0);
      if (price <= 0) { this.itemError.set('اكتب سعر الوحدة.'); return; }
      if (price > 1_000_000) { this.itemError.set('السعر كبير أوي، راجعه.'); return; }
      if (this.itemQty() > 100) { this.itemError.set('أقصى عدد في السطر 100.'); return; }
    }
    for (const g of this.modGroupsOf(p)) {
      const count = g.o.filter(o => this.itemMods()[o.id]).length;
      if ((g.req || g.min > 0) && count < Math.max(1, g.min)) { this.itemError.set(`اختار من "${g.n}".`); return; }
      if (g.max > 0 && count > g.max) { this.itemError.set(`"${g.n}": بحد أقصى ${g.max}.`); return; }
    }
    if (p.w && p.bc !== false && this.prepSplitMode()) {
      const targetQty = Math.max(1, this.itemQty());
      const allocated = this.prepSplitAllocated();
      if (allocated !== targetQty) {
        this.itemError.set(`برجاء استكمال توزيع العدد (${allocated} / ${targetQty}).`);
        return;
      }
      const sl = this.buildSplitLine(p);
      if (sl) this.addLine(sl);
      this.panel.set(null);
      return;
    }
    // الصنف بياخد طريقة تحضير واحدة من كل مجموعاته (نفس قاعدة السيرفر)
    const prepGroups = this.prepGroupsOf(p);
    const requiredPrep = prepGroups.find(g => g.req);
    if (requiredPrep && !prepGroups.some(g => g.o.some(o => o.id === this.itemPrep()))) { this.itemError.set(`اختار ${requiredPrep.n}.`); return; }
    this.addLine(this.buildItemLine(p));
    this.panel.set(null);
  }

  // ===================== تسجيل الطلب =====================

  pickTable(t: PosTable): void {
    if (t.order) { void this.openTab(t.order); return; }
    this.tableId.set(this.tableId() === t.id ? null : t.id);
  }

  /** فتح طلب ترابيزة موجود عشان نزوّد عليه أو نقفل الحساب. */
  async openTab(orderId: number): Promise<void> {
    try {
      const o = await firstValueFrom(this.api.get<PosOrder>(`orders/${orderId}`));
      this.cart.set([]);
      this.tabOrder.set(o);
      this.channel.set('dinein');
      this.tableId.set(o.tableId ?? null);
      this.panel.set(null);
      this.showCart.set(true);
    } catch (e) {
      this.flash(PosApiService.error(e).message, 'err');
    }
  }

  async requestBill(): Promise<void> {
    const o = this.tabOrder();
    if (!o) return;
    try {
      await firstValueFrom(this.api.post(`orders/${o.id}/request-bill`, {}));
      this.tabOrder.set({ ...o, billRequested: true });
      this.flash('اتبعت طلب الحساب للكاشير.', 'ok');
    } catch (e) { this.flash(PosApiService.error(e).message, 'err'); }
  }

  async moveTable(targetId: number): Promise<void> {
    const o = this.tabOrder();
    if (!o) return;
    try {
      const r = await firstValueFrom(this.api.post<PosOrder>(`orders/${o.id}/move-table`, { targetTableId: targetId }));
      this.tabOrder.set(r);
      this.tableId.set(r.tableId ?? null);
      this.tableAction.set(null);
      this.flash('اتنقل الطلب للترابيزة الجديدة.', 'ok');
    } catch (e) { this.flash(PosApiService.error(e).message, 'err'); }
  }

  async mergeFrom(sourceOrderId: number): Promise<void> {
    const o = this.tabOrder();
    if (!o) return;
    try {
      const r = await firstValueFrom(this.api.post<PosOrder>(`orders/${o.id}/merge`, { sourceOrderId }));
      this.tabOrder.set(r);
      this.tableAction.set(null);
      this.flash('اتدمجت الترابيزتين في فاتورة واحدة.', 'ok');
    } catch (e) { this.flash(PosApiService.error(e).message, 'err'); }
  }

  setDenom(d: number, n: number): void {
    const c = { ...this.denomCounts() };
    c[d] = n < 0 ? 0 : Math.floor(n);
    this.denomCounts.set(c);
    this.countedCash.set(Math.round(this.denomTotal() * 100) / 100);
  }

  private buildRequest(isHold = false): PosOrderRequest {
    const ch = this.channel();
    const sched = ch === 'delivery' && this.scheduledFor() ? new Date(this.scheduledFor()).toISOString() : null;
    return {
      clientRef: uid(),
      channel: ch,
      shiftId: this.shift()?.id,
      payment: ch === 'takeaway' || this.payment() === 'card' ? this.payment() : 'cash',
      cardAmount: ch === 'takeaway' && this.splitMode() && (this.splitCard() ?? 0) > 0 ? Math.min(this.splitCard()!, this.total()) : undefined,
      isHold: isHold && ch === 'delivery',
      scheduledFor: sched,
      customerName: this.custName().trim() || undefined,
      customerPhone: this.custPhone().trim() || undefined,
      address: ch === 'delivery' ? this.address().trim() : undefined,
      zoneId: ch === 'delivery' ? this.zoneId() : null,
      deliveryFee: ch === 'delivery' ? this.deliveryFee() : null,
      tableId: ch === 'dinein' ? this.tableId() : null,
      notes: this.notes().trim() || undefined,
      clientTotal: this.total(),
      createdAtClient: new Date().toISOString(),
      items: this.cart().map(l => ({
        productId: l.productId,
        quantityUnits: l.qty,
        variantId: l.variantId,
        customWeightGrams: l.grams,
        unitPrice: l.openPrice ? l.unit : undefined,
        preparationOptionId: l.prepId,
        preparationSplits: l.prepSplits?.length ? l.prepSplits.map(s => ({ preparationOptionId: s.id, quantity: s.q })) : undefined,
        modifierSelections: l.mods.map(m => ({ modifierOptionId: m.id, quantity: 1 })),
        specialInstructions: l.note
      }))
    };
  }

  private localLines(): PosOrderLine[] {
    return this.cart().map(l => ({
      n: l.name, q: l.qty, w: l.grams ?? null, bc: l.allowPieces, p: l.unit, t: l.total, prep: l.prepName ?? null, mods: l.mods.map(m => m.n), note: l.note ?? null
    }));
  }

  /** رقم الطلب للعرض برمز قناته: T-5، D-2، P-1، والأونلاين يحتفظ برقمه مسبوقاً بـ D-. */
  seqLabel(o: { ch: PosChannel; src?: 'pos' | 'online'; seq?: number | null; no?: string }): string {
    if (o.src === 'online') {
      const n = o.no ?? (o.seq ? String(o.seq) : '');
      if (!n) return '';
      return n.toUpperCase().startsWith('D-') ? n : `D-${n}`;
    }
    return o.seq ? `${this.seqPrefix(o.ch)}-${o.seq}` : (o.no ?? '');
  }

  private seqPrefix(ch: PosChannel): string {
    return ch === 'delivery' ? 'D' : ch === 'dinein' ? 'P' : 'T';
  }

  /** الرقم الجاي للقناة دي في الوردية (تسلسل مستقل لكل قناة، شغّال أوفلاين). */
  private async nextSeq(ch: PosChannel): Promise<number> {
    const shift = this.shift();
    if (!shift) return 1;
    const base = ch === 'delivery' ? shift.lastSeqDelivery : ch === 'dinein' ? shift.lastSeqDineIn : shift.lastSeqTakeaway;
    const key = `seq:${shift.id}:${ch}`;
    const stored = (await this.store.getMeta<number>(key)) ?? 0;
    const next = Math.max(base ?? 0, stored) + 1;
    await this.store.setMeta(key, next);
    return next;
  }

  async submit(isHold = false): Promise<void> {
    if (this.busy()) return;
    if (this.editingOrder()) { await this.submitEdit(!isHold); return; }
    if (this.tabOrder()) { await this.addToTab(); return; }
    const ch = this.channel();
    const b = this.boot();
    if (!b) return;
    if (!this.cart().length) { this.flash('السلة فاضية.', 'warn'); return; }
    if (!this.canChannel(ch)) { this.flash('مش عندك صلاحية تسجيل النوع ده من الطلبات.', 'err'); return; }
    if (!this.shift() && !this.dineInOnly()) { this.view.set('shift'); return; }
    if (ch === 'delivery' && !isHold) {
      if (!this.custPhone().trim()) { this.flash('اكتب موبايل العميل.', 'err'); return; }
      if (!this.address().trim()) { this.flash('اكتب العنوان.', 'err'); return; }
      if (!this.zoneId() && this.manualFee() == null && b.zones.length) { this.flash('اختار المنطقة.', 'err'); return; }
    } else if (ch === 'delivery' && isHold) {
      if (!this.custPhone().trim()) { this.flash('اكتب موبايل العميل لحفظ المسودة.', 'err'); return; }
      if (!this.address().trim()) { this.flash('اكتب العنوان لحفظ المسودة.', 'err'); return; }
    }

    this.busy.set(true);
    const req = this.buildRequest(isHold);
    if (this.shift()) req.seq = await this.nextSeq(ch);
    const local: PosOrder = {
      id: 0, seq: req.seq, no: `${this.seqPrefix(ch)}${this.shift()?.id ?? ''}-${req.seq ?? ''}`, clientRef: req.clientRef, ch, src: 'pos', st: isHold ? 1 : (ch === 'takeaway' ? 7 : 4), isHold,
      scheduledFor: req.scheduledFor ?? null,
      pay: req.payment, paid: !isHold && ch === 'takeaway', sub: this.subtotal(), disc: 0, fee: this.deliveryFee(), svc: this.serviceCharge(),
      total: this.total(), cust: req.customerName || (ch === 'takeaway' ? 'تيكاواي' : ch === 'dinein' ? 'صالة' : 'عميل دليفري'),
      phone: req.customerPhone, addr: req.address, zone: this.zone()?.n ?? null,
      tableId: req.tableId ?? null, table: this.tables().find(t => t.id === req.tableId)?.n ?? null,
      cashier: b.user.fullName, notes: req.notes ?? null, at: req.createdAtClient!, lines: this.localLines(), pending: true
    };

    // الطلب بيتحفظ على الجهاز الأول. مفيش طلب بيضيع لو النت فصل في النص.
    const queued: QueuedOrder = { clientRef: req.clientRef, request: req, order: local, createdAt: req.createdAtClient!, attempts: 0 };
    try { await this.store.enqueue(queued); } catch { /* المتصفح مش بيدعم التخزين: بنكمل أونلاين بس */ }

    let saved: PosOrder | null = null;
    try {
      saved = await firstValueFrom(this.api.post<PosOrder>('orders', req));
      await this.store.remove(req.clientRef);
      this.online.set(true);
      if (saved.seq && this.shift()) await this.store.setMeta(`seq:${this.shift()!.id}:${ch}`, Math.max(saved.seq, req.seq ?? 0));
    } catch (e) {
      const err = PosApiService.error(e);
      if (err.offline) {
        this.online.set(false);
        req.offline = true;
        await this.store.enqueue({ ...queued, request: req });
        this.flash('النت فاصل: الطلب اتحفظ على الجهاز وهيتبعت لوحده أول ما يرجع.', 'warn');
      } else {
        await this.store.remove(req.clientRef);
        this.busy.set(false);
        this.queue.set(await this.store.queue());
        if (err.code?.startsWith('table:')) {
          const id = Number(err.code.slice(6));
          if (confirm(err.message + '\nتفتح الطلب المفتوح وتزوّد عليه؟')) {
            const lines = this.cart();
            await this.openTab(id);
            this.cart.set(lines);
          }
          return;
        }
        if (err.code === 'shift') { this.view.set('shift'); }
        this.flash(err.message, 'err');
        return;
      }
    }

    const order = saved ?? local;
    this.queue.set(await this.store.queue());
    this.clearCart();
    this.showCart.set(false);
    this.busy.set(false);
    this.flash(isHold ? `اتحفظت المسودة ${this.seqLabel(order)}.` : `طلب ${this.seqLabel(order)} اتسجل.`, 'ok');
    if (ch === 'dinein' && order.tableId) this.markTable(order.tableId, order.id || null);

    if (!isHold && b.settings.autoPrint) await this.printNew(order);
  }

  /** فتح طلب قائم (مسودة/أونلاين/في التجهيز/ترابيزة) في السلة للتعديل وإعادة الإرسال للمطبخ. */
  async startEditOrder(o: PosOrder): Promise<void> {
    if (!this.canEdit(o)) return;
    try {
      const full = await this.full(o);
      this.tabOrder.set(null);
      this.editingOrder.set(full);
      this.channel.set(full.ch);
      this.custName.set(full.cust && this.showCust(full) ? full.cust : '');
      this.custPhone.set(full.phone ?? '');
      this.address.set(full.addr ?? '');
      this.zoneId.set(full.zoneId ?? null);
      this.manualFee.set(full.fee ?? null);
      this.tableId.set(full.tableId ?? null);
      this.notes.set(full.notes ?? '');
      if (full.scheduledFor) {
        const dt = parseUtcDate(full.scheduledFor);
        const localIso = new Date(dt.getTime() - dt.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
        this.scheduledFor.set(localIso);
        this.showSchedule.set(true);
      } else {
        this.scheduledFor.set('');
        this.showSchedule.set(false);
      }
      const b = this.boot();
      const lines: PosCartLine[] = (full.lines ?? []).map(l => {
        const prod = b?.menu.products.find(p => p.id === l.pid);
        const mods: PosCartMod[] = (l.mods ?? []).map((modLabel, idx) => {
          const cleanName = modLabel.replace(/\s*×\d+$/, '').trim();
          const mid = l.modIds?.[idx];
          const mg = b?.menu.modGroups.flatMap(g => g.o).find(m => (mid != null && m.id === mid) || m.n === cleanName);
          return mg ? { id: mg.id, n: mg.n, p: mg.p } : null;
        }).filter((x): x is PosCartMod => x !== null);
        // طرق الصنف نفسه الأول، عشان نفس الاسم ممكن يتكرر في مجموعة تانية
        const allPrepOpts = [...(prod ? this.prepGroupsOf(prod).flatMap(g => g.o) : []), ...(b?.menu.prepGroups.flatMap(g => g.o) ?? [])];
        const prepObj = allPrepOpts.find(po => (l.prepId != null && po.id === l.prepId) || (!!l.prep && po.n === l.prep));
        let prepSplits: { id: number; n: string; p: number; f: boolean; q: number }[] | undefined;
        if (!prepObj && l.prep?.includes('+')) {
          const parsed = l.prep.split('+').map(part => {
            const m = part.trim().match(/^(\d+)\s+(.+)$/);
            if (!m) return null;
            const q = Number(m[1]);
            const name = m[2].trim();
            const opt = allPrepOpts.find(po => po.n === name);
            return opt && q > 0 ? { id: opt.id, n: opt.n, p: opt.p, f: !!opt.f, q } : null;
          }).filter((x): x is { id: number; n: string; p: number; f: boolean; q: number } => x !== null);
          if (parsed.length) prepSplits = parsed;
        }
        return {
          key: uid(),
          productId: l.pid ?? prod?.id ?? 0,
          name: l.n,
          qty: l.q || 1,
          unit: l.p,
          grams: l.w ?? undefined,
          allowPieces: l.w ? (prod ? prod.bc !== false : l.q > 1) : false,
          openPrice: prod?.op || undefined,
          variantId: l.vid ?? undefined,
          prepId: prepObj?.id,
          prepName: prepObj?.n ?? l.prep ?? undefined,
          prepPrice: prepObj?.p,
          prepFinal: prepObj?.f,
          prepSplits,
          mods,
          note: l.note ?? undefined,
          total: l.t
        };
      });
      this.cart.set(lines);
      this.panel.set(null);
      this.showCart.set(true);
    } catch (e) {
      this.flash(PosApiService.error(e).message, 'err');
    }
  }

  async submitEdit(sendToKitchen: boolean): Promise<void> {
    const o = this.editingOrder();
    if (!o) return;
    if (!this.cart().length) { this.flash('السلة فاضية.', 'warn'); return; }
    this.busy.set(true);
    try {
      const req = this.buildRequest(!sendToKitchen);
      const res = await firstValueFrom(this.api.put<{ order: PosOrder; modified: boolean }>(`orders/${o.id}`, {
        customerName: req.customerName,
        customerPhone: req.customerPhone,
        address: req.address,
        zoneId: req.zoneId,
        deliveryFee: req.deliveryFee,
        scheduledFor: req.scheduledFor,
        notes: req.notes,
        sendToKitchen,
        items: req.items
      }));
      this.clearCart();
      this.showCart.set(false);
      this.flash(res.modified ? 'تم تعديل الطلب وإرساله للمطبخ.' : (sendToKitchen ? 'تم تأكيد الطلب وإرساله للمطبخ.' : 'تم حفظ التعديلات.'), 'ok');
      if (sendToKitchen && this.boot()?.settings.autoPrint) {
        await this.printer.print([{ blocks: this.printer.kitchenTicket(res.order, undefined, undefined, res.modified), target: this.kitchenTarget() }]);
      }
      if (this.panel() === 'orders') await this.loadOrders();
    } catch (e) {
      this.flash(PosApiService.error(e).message, 'err');
    } finally {
      this.busy.set(false);
    }
  }

  /** الطباعة حسب نوع الطلب: تيكاواي = تجهيز + فاتورة، دليفري وصالة = تجهيز بس. */
  private async printNew(order: PosOrder): Promise<void> {
    const b = this.boot()!;
    const jobs: { blocks: ReceiptBlock[]; target?: string }[] = [{ blocks: this.printer.kitchenTicket(order), target: this.kitchenTarget() }];
    if (order.ch === 'takeaway') jobs.push({ blocks: this.printer.invoice(order, b) });
    const res = await this.printer.print(jobs);
    if (res.error) this.flash(res.error, 'warn');
  }

  /** هدف طابعة المطبخ: يتبع إعدادات الفرع (لو له طابعة منفصلة يسمح باختيارها من الجهاز). */
  private kitchenTarget(): string {
    const br = this.boot()?.branch;
    if (br?.kitchenPrinterMode !== 'agent') return 'device';
    const ps = this.printer.settings;
    if (ps.kitchenMode === 'agent' && ps.kitchenTarget?.trim()) return ps.kitchenTarget.trim();
    return br.kitchenPrinterAddress || 'device';
  }

  /** هدف طابعة المطبخ الحي داخل نافذة الإعدادات (للتجربة قبل الحفظ/الإغلاق). */
  resolvedKitchenTarget(): string | undefined {
    const br = this.boot()?.branch;
    if (br?.kitchenPrinterMode !== 'agent') return undefined;
    const ps = this.printerSettings();
    if (ps.kitchenMode === 'agent' && ps.kitchenTarget?.trim()) return ps.kitchenTarget.trim();
    return br.kitchenPrinterAddress || undefined;
  }

  private markTable(tableId: number, orderId: number | null): void {
    this.boot.update(b => b ? { ...b, tables: b.tables.map(t => t.id === tableId ? { ...t, order: orderId } : t) } : b);
  }

  private async addToTab(): Promise<void> {
    const tab = this.tabOrder()!;
    if (!this.cart().length) { this.flash('اختار الأصناف اللي هتتزوّد.', 'warn'); return; }
    this.busy.set(true);
    try {
      const res = await firstValueFrom(this.api.post<{ order: PosOrder; added: PosOrderLine[] }>(`orders/${tab.id}/items`, { items: this.buildRequest().items }));
      this.cart.set([]);
      this.tabOrder.set(res.order);
      this.flash('اتضافت على ترابيزة ' + (res.order.table ?? ''), 'ok');
      if (this.boot()!.settings.autoPrint)
        await this.printer.print([{ blocks: this.printer.kitchenTicket(res.order, res.added, 'زيادة على الطلب'), target: this.kitchenTarget() }]);
    } catch (e) {
      this.flash(PosApiService.error(e).message, 'err');
    } finally {
      this.busy.set(false);
    }
  }

  // ===================== المزامنة =====================

  private syncingQueue = false;

  async syncQueue(): Promise<void> {
    if (this.syncingQueue) return;
    this.syncingQueue = true;
    try {
      const pending = (await this.store.queue()).filter(q => !q.rejected);
      this.queue.set(await this.store.queue());
      if (!pending.length || !this.api.token) return;
      try {
        const results = await firstValueFrom(this.api.post<{ clientRef: string; ok: boolean; error?: string; retry?: boolean; order?: PosOrder }[]>(
          'orders/sync', pending.map(p => ({ ...p.request, offline: true }))));
        this.online.set(true);
        for (const r of results) {
          const item = pending.find(p => p.clientRef === r.clientRef);
          if (!item) continue;
          if (r.ok) await this.store.remove(r.clientRef);
          else if (!r.retry) await this.store.enqueue({ ...item, attempts: item.attempts + 1, lastError: r.error, rejected: true });
          else await this.store.enqueue({ ...item, attempts: item.attempts + 1, lastError: r.error });
        }
        const ok = results.filter(r => r.ok).length;
        if (ok) this.flash(`تم إرسال ${ok} طلبات كانت محفوظة على الجهاز.`, 'ok');
      } catch (e) {
        if (PosApiService.error(e).offline) this.online.set(false);
      }
      this.queue.set(await this.store.queue());
    } finally {
      this.syncingQueue = false;
    }
  }

  async discardRejected(item: QueuedOrder): Promise<void> {
    if (!confirm('رفض الخادم هذا الطلب: ' + (item.lastError ?? '') + '\nهل تريد إزالته من الجهاز؟')) return;
    await this.store.remove(item.clientRef);
    this.queue.set(await this.store.queue());
  }

  private async refreshOnlineCount(): Promise<void> {
    try {
      const res = await firstValueFrom(this.api.get<{ items: PosOrder[]; total: number; counts?: { new: number; preparing: number; ontheway: number } }>('orders', {
        channel: 'delivery',
        subTab: 'new',
        size: 1
      }));
      const fresh = res.counts?.new ?? res.total ?? 0;
      const prev = this.onlineCount();
      this.onlineCount.set(fresh);
      if (res.counts) this.deliveryCounts.set(res.counts);
      if (fresh === 0) {
        this.onlineAlert.set(null);
      } else if (this.onlineCountLoaded && fresh > prev) {
        this.beep();
        this.onlineAlert.set({ count: fresh });
      }
      this.onlineCountLoaded = true;
    } catch { /* مش مهم */ }
  }

  openOnlineAlert(): void {
    this.onlineAlert.set(null);
    void this.openOrders('delivery');
  }

  private beep(): void {
    try {
      const ctx = new AudioContext();
      const now = ctx.currentTime;
      const tone = (freq: number, start: number, dur: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.18, now + start);
        gain.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + start);
        osc.stop(now + start + dur);
      };
      tone(880, 0, 0.16);
      tone(1174, 0.17, 0.22);
      setTimeout(() => { void ctx.close(); }, 600);
    } catch { /* مفيش صوت */ }
  }

  // ===================== الطلبات =====================

  async openOrders(target?: OrdersScope | OrdersTab): Promise<void> {
    this.panel.set('orders');
    this.clearOrderSelection();
    if (target === 'delivery' || target === 'takeaway' || target === 'dinein') {
      const allowed = this.boot()?.channels ?? [];
      if (target === 'takeaway' && !allowed.includes('takeaway')) {
        this.ordersTab.set((allowed[0] ?? 'delivery') as OrdersTab);
      } else {
        this.ordersTab.set(target);
      }
      if (this.ordersTab() === 'delivery') this.deliverySubTab.set('new');
    } else if (target === 'online') {
      this.ordersTab.set('delivery');
      this.deliverySubTab.set('new');
    } else if (target === 'tables') {
      this.ordersTab.set('dinein');
    }
    this.ordersPage.set(1);
    await this.loadOrders();
  }

  async setOrdersTab(tab: OrdersTab): Promise<void> {
    this.ordersTab.set(tab);
    this.clearOrderSelection();
    this.ordersPage.set(1);
    await this.loadOrders();
  }

  async setDeliverySubTab(sub: DeliverySubTab): Promise<void> {
    this.deliverySubTab.set(sub);
    this.clearOrderSelection();
    this.ordersPage.set(1);
    await this.loadOrders();
  }

  isOrderSelected(id: number): boolean { return this.selectedOrderIds().includes(id); }
  toggleOrderSelect(id: number, e: Event): void {
    e.stopPropagation();
    this.selectedOrderIds.update(ids => ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]);
  }
  allPreparingSelected(): boolean {
    const list = this.orders();
    return list.length > 0 && list.every(o => this.selectedOrderIds().includes(o.id));
  }
  toggleSelectAllPreparing(): void {
    if (this.allPreparingSelected()) this.selectedOrderIds.set([]);
    else this.selectedOrderIds.set(this.orders().map(o => o.id));
  }
  clearOrderSelection(): void {
    this.selectedOrderIds.set([]);
    this.isBatchAssign.set(false);
  }

  async loadOrders(): Promise<void> {
    this.ordersLoading.set(true);
    try {
      const fromIso = this.ordersFrom() ? new Date(this.ordersFrom()).toISOString() : null;
      const toIso = this.ordersTo() ? new Date(this.ordersTo()).toISOString() : null;
      const res = await firstValueFrom(this.api.get<{ items: PosOrder[]; total: number; counts?: { new: number; preparing: number; ontheway: number; completed?: number } }>('orders', {
        channel: this.ordersTab(),
        subTab: this.ordersTab() === 'delivery' ? this.deliverySubTab() : null,
        from: fromIso,
        to: toIso,
        page: this.ordersPage(),
        size: 15,
        q: this.ordersQuery().trim() || null
      }));
      this.orders.set(res.items);
      this.ordersTotal.set(res.total);
      if (res.counts) {
        this.deliveryCounts.set(res.counts);
        this.onlineCount.set(res.counts.new);
      }
    } catch (e) {
      this.orders.set([]);
      this.flash(PosApiService.error(e).message, 'err');
    } finally {
      this.ordersLoading.set(false);
    }
  }

  ordersPages(): number { return Math.max(1, Math.ceil(this.ordersTotal() / 15)); }

  async goOrdersPage(delta: number): Promise<void> {
    const next = Math.min(this.ordersPages(), Math.max(1, this.ordersPage() + delta));
    if (next === this.ordersPage()) return;
    this.ordersPage.set(next);
    await this.loadOrders();
  }

  async openOrdersSearch(): Promise<void> {
    this.panel.set('orders-search');
    await this.searchNow();
  }

  /** بحث من أول صفحة فوراً. */
  async searchNow(): Promise<void> {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = null;
    this.searchOrdersPage.set(1);
    await this.runOrdersSearch();
  }

  /** البحث بيشتغل لوحده وهو بيكتب (بعد لحظة سكون). */
  onSearchInput(v: string): void {
    this.searchQuery.set(v);
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => void this.searchNow(), 400);
  }

  private dayRange(fromOffset: number, toOffset: number): { from: string; to: string } {
    const day = (offset: number) => {
      const d = new Date();
      d.setDate(d.getDate() + offset);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };
    return { from: `${day(fromOffset)}T00:00`, to: `${day(toOffset)}T23:59` };
  }

  isSearchRange(fromOffset: number, toOffset: number): boolean {
    const r = this.dayRange(fromOffset, toOffset);
    return this.searchFrom() === r.from && this.searchTo() === r.to;
  }

  /** فلتر سريع (اليوم/أمبارح/آخر 7 أيام)، والضغط عليه تاني بيشيله. */
  toggleSearchRange(fromOffset: number, toOffset: number): void {
    const on = this.isSearchRange(fromOffset, toOffset);
    const r = this.dayRange(fromOffset, toOffset);
    this.searchFrom.set(on ? '' : r.from);
    this.searchTo.set(on ? '' : r.to);
    void this.searchNow();
  }

  clearSearch(): void {
    this.searchQuery.set('');
    this.searchFrom.set('');
    this.searchTo.set('');
    void this.searchNow();
  }

  /** بداية/نهاية الفلتر بتوقيت الجهاز. النهاية شاملة الدقيقة (أو اليوم) المختارة كلها. */
  private rangeIso(v: string, end = false): string | null {
    if (!v) return null;
    const dateOnly = v.length === 10;
    const d = new Date(dateOnly ? `${v}T${end ? '23:59' : '00:00'}` : v);
    if (isNaN(d.getTime())) return null;
    if (end) d.setSeconds(59, 999);
    return d.toISOString();
  }

  async runOrdersSearch(): Promise<void> {
    const run = ++this.searchRun;
    this.searchOrdersLoading.set(true);
    try {
      const res = await firstValueFrom(this.api.get<{ items: PosOrder[]; total: number }>('orders', {
        channel: 'all',
        from: this.rangeIso(this.searchFrom()),
        to: this.rangeIso(this.searchTo(), true),
        page: this.searchOrdersPage(),
        size: 15,
        q: this.searchQuery().trim() || null
      }));
      if (run !== this.searchRun) return; // رد قديم وصل بعد بحث أحدث
      this.searchOrders.set(res.items ?? []);
      this.searchOrdersTotal.set(res.total ?? 0);
    } catch (e) {
      if (run !== this.searchRun) return;
      this.searchOrders.set([]);
      this.flash(PosApiService.error(e).message, 'err');
    } finally {
      if (run === this.searchRun) this.searchOrdersLoading.set(false);
    }
  }

  searchOrdersPages(): number { return Math.max(1, Math.ceil(this.searchOrdersTotal() / 15)); }

  async goSearchPage(delta: number): Promise<void> {
    const next = Math.min(this.searchOrdersPages(), Math.max(1, this.searchOrdersPage() + delta));
    if (next === this.searchOrdersPage()) return;
    this.searchOrdersPage.set(next);
    await this.runOrdersSearch();
  }

  private replaceOrder(o: PosOrder): void {
    this.orders.update(list => list.map(x => x.id === o.id ? { ...x, ...o } : x));
    this.searchOrders.update(list => list.map(x => x.id === o.id ? { ...x, ...o } : x));
  }

  private async full(o: PosOrder): Promise<PosOrder> {
    if (o.lines) return o;
    return firstValueFrom(this.api.get<PosOrder>(`orders/${o.id}`));
  }

  async reprint(o: PosOrder, kind: 'kitchen' | 'invoice'): Promise<void> {
    try {
      const full = o.pending ? o : await this.full(o);
      const blocks = kind === 'kitchen' ? this.printer.kitchenTicket(full, undefined, 'بون تجهيز (نسخة)') : this.printer.invoice(full, this.boot()!, 'فاتورة (نسخة)');
      const res = await this.printer.print([{ blocks, target: kind === 'kitchen' ? this.kitchenTarget() : undefined }]);
      if (res.error) this.flash(res.error, 'warn');
    } catch (e) {
      this.flash(PosApiService.error(e).message, 'err');
    }
  }

  async orderAction(o: PosOrder, action: 'accept' | 'ready' | 'complete'): Promise<void> {
    this.busy.set(true);
    try {
      const res = await firstValueFrom(this.api.post<PosOrder>(`orders/${o.id}/status`, { action }));
      this.replaceOrder(res);
      if (action === 'accept') {
        this.onlineCount.update(n => Math.max(0, n - 1));
        const full = await this.full(res);
        await this.printer.print([{ blocks: this.printer.kitchenTicket(full), target: this.kitchenTarget() }]);
      } else if (action === 'complete') {
        this.flash('تم تسليم الطلب بنجاح.', 'ok');
      }
    } catch (e) {
      this.flash(PosApiService.error(e).message, 'err');
    } finally {
      this.busy.set(false);
    }
  }

  // ===== خروج مع طيار =====

  async openBatchAssign(): Promise<void> {
    if (!this.selectedOrderIds().length) { this.flash('اختار طلب واحد على الأقل.', 'warn'); return; }
    this.isBatchAssign.set(true);
    this.selectedOrder.set(null);
    this.assignPin.set('');
    this.assignError.set('');
    this.assignManager.set(this.assignApprovers()[0]?.id ?? null);
    if (!this.staff().length) void this.loadStaffQuiet();
    this.panel.set('assign');
    this.assignLoading.set(true);
    try {
      const list = await firstValueFrom(this.api.get<PosDriverRow[]>('drivers'));
      this.drivers.set(list ?? []);
      this.assignDrivers.set((list ?? []).filter(d => !d.outNow));
    } catch (e) {
      this.assignDrivers.set([]);
      this.assignError.set(PosApiService.error(e).message);
    } finally {
      this.assignLoading.set(false);
    }
  }

  async openAssign(o: PosOrder): Promise<void> {
    this.isBatchAssign.set(false);
    this.selectedOrder.set(o);
    this.assignPin.set('');
    this.assignError.set('');
    this.assignManager.set(this.assignApprovers()[0]?.id ?? null);
    if (!this.staff().length) void this.loadStaffQuiet();
    this.panel.set('assign');
    this.assignLoading.set(true);
    try {
      const list = await firstValueFrom(this.api.get<PosDriverRow[]>('drivers'));
      this.drivers.set(list ?? []);
      this.assignDrivers.set((list ?? []).filter(d => !d.outNow));
    } catch (e) {
      this.assignDrivers.set([]);
      this.assignError.set(PosApiService.error(e).message);
    } finally {
      this.assignLoading.set(false);
    }
  }

  async assignDriver(driverId: number): Promise<void> {
    const needsManager = this.assignNeedsManager();
    if (needsManager && (!this.assignManager() || this.assignPin().length < 4)) {
      this.assignError.set('تغيير الطيار محتاج موافقة المدير. اكتب الـ PIN بتاعه الأول.');
      return;
    }
    const approval = needsManager ? { managerId: this.assignManager(), managerPin: this.assignPin() } : {};
    if (this.isBatchAssign()) {
      const ids = this.selectedOrderIds();
      if (!ids.length) return;
      this.busy.set(true);
      this.assignError.set('');
      try {
        const res = await firstValueFrom(this.api.post<PosOrder[]>('orders/assign-driver-batch', { orderIds: ids, driverId, ...approval }));
        const drvName = res?.[0]?.driver ?? '';
        this.flash(`خرج ${res.length} طلب مع ${drvName}.`, 'ok');
        const pr = await this.printer.print(res.map(ord => ({ blocks: this.printer.invoice(ord, this.boot()!) })));
        if (pr.error) this.flash(pr.error, 'warn');
        this.clearOrderSelection();
        this.panel.set('orders');
        await this.loadOrders();
      } catch (e) {
        this.assignError.set(PosApiService.error(e).message);
      } finally {
        this.busy.set(false);
      }
      return;
    }
    const o = this.selectedOrder();
    if (!o) return;
    const isReassign = !!o.driverId && o.driverId !== driverId;
    this.busy.set(true);
    this.assignError.set('');
    try {
      const res = await firstValueFrom(this.api.post<PosOrder>(`orders/${o.id}/driver`, { driverId, ...approval }));
      this.flash(isReassign ? 'اتغيّر الطيار إلى ' + (res.driver ?? '') : 'خرج مع ' + (res.driver ?? ''), 'ok');
      const pr = await this.printer.print([{ blocks: this.printer.invoice(res, this.boot()!) }]);
      if (pr.error) this.flash(pr.error, 'warn');
      this.panel.set('orders');
      this.replaceOrder(res);
      await this.loadOrders();
    } catch (e) {
      this.assignError.set(PosApiService.error(e).message);
    } finally {
      this.busy.set(false);
    }
  }

  // ===== حساب الترابيزة =====

  openPay(o: PosOrder): void {
    this.selectedOrder.set(o);
    this.resetPayment();
    this.panel.set('pay');
  }

  async paySplit(): Promise<void> {
    const o = this.selectedOrder();
    if (!o || this.busy()) return;
    const card = Math.min(this.splitCard() ?? 0, o.total);
    if (card <= 0) { this.pay('cash'); return; }
    this.busy.set(true);
    try {
      const res = await firstValueFrom(this.api.post<PosOrder>(`orders/${o.id}/pay`, { payment: 'cash', cardAmount: card }));
      if (res.tableId) this.markTable(res.tableId, null);
      if (this.tabOrder()?.id === res.id) this.clearCart();
      const pr = await this.printer.print([{ blocks: this.printer.invoice(res, this.boot()!) }]);
      if (pr.error) this.flash(pr.error, 'warn');
      this.flash('الحساب اتقفل (مقسّم).', 'ok');
      this.panel.set(null);
      this.resetPayment();
    } catch (e) {
      this.flash(PosApiService.error(e).message, 'err');
    } finally { this.busy.set(false); }
  }

  async pay(method: PosPayment): Promise<void> {
    const o = this.selectedOrder();
    if (!o) return;
    this.busy.set(true);
    try {
      const res = await firstValueFrom(this.api.post<PosOrder>(`orders/${o.id}/pay`, { payment: method }));
      if (res.tableId) this.markTable(res.tableId, null);
      if (this.tabOrder()?.id === res.id) this.clearCart();
      const pr = await this.printer.print([{ blocks: this.printer.invoice(res, this.boot()!) }]);
      if (pr.error) this.flash(pr.error, 'warn');
      this.flash('الحساب اتقفل.', 'ok');
      this.panel.set(null);
    } catch (e) {
      this.flash(PosApiService.error(e).message, 'err');
    } finally {
      this.busy.set(false);
    }
  }

  // ===== الإلغاء =====

  openCancel(o: PosOrder, returnTo: Panel = 'orders'): void {
    this.selectedOrder.set(o);
    this.cancelReturnPanel.set(returnTo);
    this.cancelReason.set('');
    this.cancelPin.set('');
    this.cancelError.set('');
    this.cancelManager.set(this.cancelApprovers()[0]?.id ?? null);
    if (!this.staff().length) void this.loadStaffQuiet();
    this.panel.set('cancel');
  }

  private async loadStaffQuiet(): Promise<void> {
    try {
      const res = await firstValueFrom(this.api.get<{ staff: PosStaff[] }>('staff'));
      this.staff.set(res.staff);
      if (!this.cancelManager()) this.cancelManager.set(this.cancelApprovers()[0]?.id ?? null);
      if (!this.assignManager()) this.assignManager.set(this.assignApprovers()[0]?.id ?? null);
      if (!this.settleManager()) this.settleManager.set(this.settleApprovers()[0]?.id ?? null);
    } catch { /* هيكتب PIN المدير */ }
  }

  async confirmCancel(): Promise<void> {
    const o = this.selectedOrder();
    if (!o) return;
    if (!this.cancelReason().trim()) { this.cancelError.set('اكتب السبب.'); return; }
    const isManager = this.can('pos.order.cancel');
    if (!isManager && (!this.cancelManager() || this.cancelPin().length < 4)) { this.cancelError.set('محتاج PIN المدير.'); return; }
    this.busy.set(true);
    try {
      const res = await firstValueFrom(this.api.post<PosOrder>(`orders/${o.id}/cancel`, {
        reason: this.cancelReason().trim(), managerId: isManager ? null : this.cancelManager(), managerPin: isManager ? null : this.cancelPin()
      }));
      this.replaceOrder(res);
      if (this.editingOrder()?.id === o.id) this.clearCart();
      if (o.tableId) this.markTable(o.tableId, null);
      this.flash('الطلب اتلغى.', 'ok');
      this.panel.set(this.cancelReturnPanel());
    } catch (e) {
      this.cancelError.set(PosApiService.error(e).message);
    } finally {
      this.busy.set(false);
    }
  }

  // ===================== الطيارين =====================

  async openDrivers(): Promise<void> {
    this.showDriverMenu.set(false);
    this.panel.set('drivers');
    try {
      this.drivers.set(await firstValueFrom(this.api.get<PosDriverRow[]>('drivers')));
    } catch (e) {
      this.flash(PosApiService.error(e).message, 'err');
    }
  }

  async driverReturn(d: PosDriverRow): Promise<void> {
    this.busy.set(true);
    try {
      const res = await firstValueFrom(this.api.post<{ count: number }>(`drivers/${d.id}/return`, {}));
      this.flash(`تم تسجيل عودة ${d.n} وتسليم ${res.count} أوردر.`, 'ok');
      await this.openDrivers();
    } catch (e) {
      this.flash(PosApiService.error(e).message, 'err');
    } finally {
      this.busy.set(false);
    }
  }

  async openStatement(d: PosDriverRow): Promise<void> {
    try {
      this.statement.set(await firstValueFrom(this.api.get<any>(`drivers/${d.id}/statement`)));
      this.panel.set('statement');
    } catch (e) {
      this.flash(PosApiService.error(e).message, 'err');
    }
  }

  openConfirmSettle(): void {
    if (this.statementOutCount() > 0) {
      this.flash('مينفعش تسوية الطيار قبل تسجيل عودته.', 'err');
      return;
    }
    this.settlePin.set('');
    this.settleError.set('');
    this.settleManager.set(this.settleApprovers()[0]?.id ?? null);
    if (!this.staff().length) void this.loadStaffQuiet();
    this.panel.set('confirm-settle');
  }

  async confirmSettle(): Promise<void> {
    const st = this.statement();
    if (!st) return;
    const isManager = this.can('pos.driver.settle');
    if (!isManager && (!this.settleManager() || this.settlePin().length < 4)) {
      this.settleError.set('التسوية محتاجة موافقة المدير (الـ PIN بتاعه).');
      return;
    }
    this.busy.set(true);
    this.settleError.set('');
    try {
      const res = await firstValueFrom(this.api.post<any>(`drivers/${st.driverId}/settle`, {
        managerId: isManager ? null : this.settleManager(),
        managerPin: isManager ? null : this.settlePin()
      }));
      await this.printer.print([{ blocks: this.printer.settlementSlip(res, this.boot()!, this.printSettleDetailed() ? (st.orders ?? []) : undefined) }]);
      this.flash('التسوية اتعملت. صفحة الطيار بقت فاضية.', 'ok');
      await this.openDrivers();
    } catch (e) {
      this.settleError.set(PosApiService.error(e).message);
    } finally {
      this.busy.set(false);
    }
  }

  async openDriverLogs(): Promise<void> {
    this.showDriverMenu.set(false);
    this.driverLogShiftId.set(null);
    this.driverLogDriverId.set(null);
    this.driverLogFrom.set('');
    this.driverLogTo.set('');
    this.driverLogSearched.set(false);
    this.driverLogs.set([]);
    this.driverLogOrders.set([]);
    this.panel.set('driver-logs');
    try {
      const res = await firstValueFrom(this.api.get<{ shifts: any[]; drivers: any[] }>('drivers/logs'));
      this.driverLogShifts.set(res.shifts ?? []);
      this.driverLogDrivers.set(res.drivers ?? []);
    } catch (e) {
      this.flash(PosApiService.error(e).message, 'err');
    }
  }

  async loadDriverLogs(): Promise<void> {
    const hasFilter = this.driverLogShiftId() != null || this.driverLogDriverId() != null || !!this.driverLogFrom() || !!this.driverLogTo();
    if (!hasFilter) {
      this.flash('اختار الوردية أو الطيار أو المدة الأول.', 'warn');
      return;
    }
    this.driverLogsLoading.set(true);
    this.driverLogSearched.set(true);
    try {
      const res = await firstValueFrom(this.api.get<{ items: any[]; orders: any[]; shifts: any[]; drivers: any[] }>('drivers/logs', {
        shiftId: this.driverLogShiftId(),
        driverId: this.driverLogDriverId(),
        from: this.rangeIso(this.driverLogFrom()),
        to: this.rangeIso(this.driverLogTo(), true)
      }));
      this.driverLogs.set(res.items ?? []);
      this.driverLogOrders.set(res.orders ?? []);
      if (res.shifts) this.driverLogShifts.set(res.shifts);
      if (res.drivers) this.driverLogDrivers.set(res.drivers);
    } catch (e) {
      this.flash(PosApiService.error(e).message, 'err');
    } finally {
      this.driverLogsLoading.set(false);
    }
  }

  /** الضغط على طلب في القايمة: تعديل لو لسه بيتعدّل، وإلا (خرج مع طيار أو خلص) تفاصيله. */
  openOrder(o: PosOrder): Promise<void> {
    return this.canEdit(o) ? this.startEditOrder(o) : this.openOrderView(o.id, 'orders');
  }

  async openOrderView(orderId: number, returnTo: Panel): Promise<void> {
    try {
      const o = await firstValueFrom(this.api.get<PosOrder>(`orders/${orderId}`));
      this.viewingOrder.set(o);
      this.viewReturnPanel.set(returnTo);
      this.panel.set('order-view');
    } catch (e) {
      this.flash(PosApiService.error(e).message, 'err');
    }
  }

  async printDriverLog(): Promise<void> {
    const orders = this.driverLogOrders();
    const b = this.boot();
    if (!orders.length || !b) { this.flash('مفيش طلبات للطباعة.', 'warn'); return; }
    const parts: string[] = [];
    const logShift = this.driverLogShifts().find(x => x.id === this.driverLogShiftId());
    if (logShift) parts.push(shiftLabel(logShift));
    if (this.driverLogDriverId()) {
      const d = this.driverLogDrivers().find(x => x.id === this.driverLogDriverId());
      if (d) parts.push(`الطيار: ${d.name}`);
    }
    if (this.driverLogFrom() || this.driverLogTo()) parts.push(`${this.driverLogFrom() || '…'} → ${this.driverLogTo() || '…'}`);
    const res = await this.printer.print([{
      blocks: this.printer.driverLogSlip({ title: 'سجل طلبات الطيارين', subtitle: parts.join(' | ') }, orders, b)
    }]);
    if (res.error) this.flash(res.error, 'warn');
  }

  // ===================== الطابعة =====================

  openPrinter(): void {
    const cur = this.printer.settings;
    this.printerSettings.set(this.isDesktopApp ? { ...cur, mode: 'agent' } : cur);
    this.agent.set(null);
    this.cashierCustomMode.set(false);
    this.kitchenCustomMode.set(false);
    this.panel.set('printer');
    if (this.printerSettings().mode === 'agent' || this.isDesktopApp) {
      void this.findAgent();
    }
  }

  onCashierPrinterSelect(val: string): void {
    if (val === '__custom__') {
      this.cashierCustomMode.set(true);
      return;
    }
    this.cashierCustomMode.set(false);
    this.updatePrinter({ target: val });
  }

  onKitchenPrinterSelect(val: string): void {
    if (val === '__inherit__') {
      this.kitchenCustomMode.set(false);
      this.updatePrinter({ kitchenMode: 'inherit', kitchenTarget: '' });
      return;
    }
    if (val === '__custom__') {
      this.kitchenCustomMode.set(true);
      this.updatePrinter({ kitchenMode: 'agent' });
      return;
    }
    this.kitchenCustomMode.set(false);
    this.updatePrinter({ kitchenMode: 'agent', kitchenTarget: val });
  }

  cashierSelectValue(): string {
    if (this.cashierCustomMode()) return '__custom__';
    return this.printerSettings().target ?? '';
  }

  kitchenSelectValue(): string {
    if (this.kitchenCustomMode()) return '__custom__';
    const ps = this.printerSettings();
    if (ps.kitchenMode === 'agent' && ps.kitchenTarget) return ps.kitchenTarget;
    return '__inherit__';
  }

  updatePrinter(patch: Partial<PrinterSettings>): void {
    this.printerSettings.update(s => ({ ...s, ...patch }));
  }

  savePrinter(): void {
    this.printer.saveSettings(this.printerSettings());
    this.flash('اتحفظت إعدادات الطابعة.', 'ok');
    this.panel.set(null);
  }

  async findAgent(): Promise<void> {
    this.agentChecking.set(true);
    const status = await this.printer.agentStatus(this.printerSettings().agentUrl);
    this.agent.set(status);
    this.agentChecking.set(false);
    const det = this.detectedPrinters();
    const known = new Set([...det.printers, ...det.ports]);
    const cTarget = this.printerSettings().target?.trim();
    if (cTarget && !known.has(cTarget)) this.cashierCustomMode.set(true);
    const kTarget = this.printerSettings().kitchenTarget?.trim();
    if (this.printerSettings().kitchenMode === 'agent' && kTarget && !known.has(kTarget)) this.kitchenCustomMode.set(true);
  }

  async testPrint(target?: string): Promise<void> {
    this.printer.saveSettings(this.printerSettings());
    const b = this.boot();
    const blocks: ReceiptBlock[] = [
      { k: 't', text: b?.store.name ?? 'MeCart', size: 'l', bold: true, align: 'c' },
      { k: 't', text: 'طباعة تجربة', size: 'm', align: 'c' },
      { k: 'hr' },
      { k: 'row', r: 'شاورما فراخ', l: '65.00' },
      { k: 't', text: target ? `على: ${target}` : 'على طابعة الجهاز', size: 's', align: 'c' }
    ];
    const res = await this.printer.print([{ blocks, target }]);
    this.flash(res.error ?? 'اتبعتت ورقة التجربة.', res.error ? 'warn' : 'ok');
  }

  // ===================== مساعدات =====================

  round(n: number): number { return Math.round(n * 100) / 100; }

  flash(text: string, kind: 'ok' | 'err' | 'warn' = 'ok'): void {
    this.toast.set({ text, kind });
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.set(null), kind === 'err' ? 6000 : 3500);
  }

  num(v: string | number | null): number | null {
    if (v === null || v === '') return null;
    const n = Number(String(v).replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))));
    return Number.isFinite(n) ? n : null;
  }

  onPhoneInput(val: string): void {
    this.custPhone.set(val);
    if (this.phoneSearchTimer) clearTimeout(this.phoneSearchTimer);
    const term = (val || '').trim();
    if (term.length < 2 || !this.online()) {
      this.customerSuggestions.set([]);
      this.showCustDropdown.set(false);
      return;
    }
    this.phoneSearchTimer = setTimeout(async () => {
      try {
        const list = await firstValueFrom(this.api.get<PosCustomerSuggestion[]>('customers/search', { q: term }));
        this.customerSuggestions.set(list ?? []);
        this.showCustDropdown.set((list ?? []).length > 0);
      } catch {
        this.customerSuggestions.set([]);
      }
    }, 250);
  }

  onZoneChange(id: number | null): void {
    this.zoneId.set(id);
    if (id == null) return;
    const z = this.boot()?.zones.find(x => x.id === id);
    if (z) this.manualFee.set(z.fee);
  }

  pickCustomer(c: PosCustomerSuggestion): void {
    this.custPhone.set(c.phone);
    if (c.name) this.custName.set(c.name);
    if (c.address) this.address.set(c.address);
    const matchedZone = c.zoneId ? this.boot()?.zones.find(z => z.id === c.zoneId) : undefined;
    if (matchedZone) {
      this.zoneId.set(matchedZone.id);
      this.manualFee.set(c.deliveryFee != null && c.deliveryFee > 0 ? c.deliveryFee : matchedZone.fee);
    } else if (c.deliveryFee != null && c.deliveryFee > 0) {
      this.manualFee.set(c.deliveryFee);
    }
    this.showCustDropdown.set(false);
  }

  private normalizeAr(text: string): string {
    return (text || '')
      .toLowerCase()
      .replace(/[أإآ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي')
      .replace(/[\u064B-\u0652]/g, '')
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  onAddressInput(val: string): void {
    this.address.set(val);
    const zones = this.boot()?.zones ?? [];
    if (!zones.length) return;
    const normAddr = this.normalizeAr(val);
    if (normAddr.length < 3) return;

    const stopwords = new Set(['شارع', 'ش', 'دور', 'الدور', 'عماره', 'عمارة', 'شقه', 'شقة', 'مقابل', 'بجوار', 'امام', 'قرب', 'منطقه', 'حي', 'فيصل', 'الهرم', 'اول', 'تاني', 'ثاني', 'تالت', 'ثالث', 'وسط', 'اخر', 'عند', 'جمب', 'جنب', 'فرع', 'محطه', 'مترو']);
    const addrWords = normAddr.split(' ').filter(w => w.length >= 3);
    if (!addrWords.length) return;

    let bestZone: typeof zones[number] | null = null;
    let bestScore = 0;

    for (const z of zones) {
      const nz = this.normalizeAr(z.n);
      if (!nz) continue;
      let score = 0;
      if (normAddr.includes(nz)) {
        score = 100 + nz.length;
      } else {
        const zWords = nz.split(' ').filter(w => w.length >= 3);
        let specificMatches = 0;
        let genericMatches = 0;
        for (const zw of zWords) {
          if (addrWords.includes(zw) || normAddr.includes(zw)) {
            if (stopwords.has(zw)) genericMatches++;
            else specificMatches++;
          }
        }
        // Prefer matches on distinctive area names (e.g., الطوابق، المساحة، المريوطية، كعابيش)
        if (specificMatches > 0) {
          score = specificMatches * 10 + genericMatches * 2;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestZone = z;
      }
    }

    if (bestZone && bestScore >= 10 && this.zoneId() !== bestZone.id) {
      this.zoneId.set(bestZone.id);
      this.manualFee.set(bestZone.fee);
    }
  }

  async lookupCustomer(): Promise<void> {
    setTimeout(() => this.showCustDropdown.set(false), 180);
    const phone = this.custPhone().trim();
    if (phone.length < 8 || !this.online()) return;
    try {
      const res = await firstValueFrom(this.api.get<{ name?: string; address?: string; zoneId?: number } | null>('customers/lookup', { phone }));
      if (!res) return;
      if (!this.custName() && res.name) this.custName.set(res.name);
      if (!this.address() && res.address) this.address.set(res.address);
      if (!this.zoneId() && res.zoneId && this.boot()?.zones.some(z => z.id === res.zoneId)) this.zoneId.set(res.zoneId);
    } catch { /* مش مهم */ }
  }

  statusClass(o: PosOrder): string {
    if (o.st === 8 || o.st === 9) return 'st-dead';
    if (o.st === 7) return 'st-done';
    if (o.st === 6) return 'st-out';
    if (o.st < 4) return 'st-new';
    return 'st-work';
  }

  /** الاسم الافتراضي (تيكاواي/صالة/ترابيزة) مالوش لازمة في القايمة */
  showCust(o: PosOrder): boolean {
    return !!o.cust && o.cust !== 'تيكاواي' && o.cust !== 'صالة' && !o.cust.startsWith('ترابيزة ');
  }

  @HostListener('document:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    if (this.view() === 'login') { this.onLoginKey(e); return; }
    if (this.view() !== 'sell' || this.panel()) return;
    const tag = (e.target as HTMLElement)?.tagName;
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    const b = this.boot();
    const ch = (c: PosChannel) => { if (b?.channels.includes(c) && this.canChannel(c)) { this.setChannel(c); e.preventDefault(); } };
    switch (e.key) {
      case 'F1': ch('takeaway'); break;
      case 'F2': ch('delivery'); break;
      case 'F3': ch('dinein'); break;
      case 'F9': if (this.channel() === 'takeaway' && this.cardAllowed()) { this.payment.update(p => p === 'cash' ? 'card' : 'cash'); e.preventDefault(); } break;
      case 'F12': if (this.cart().length) { this.submit(); e.preventDefault(); } break;
      default:
        // أرقام الكمية السريعة مش مطلوبة؛ بس لو مش بيكتب، نسيب الكيبورد عادي
        if (typing) return;
    }
  }

  /** كتابة الـ PIN من الكيبورد (الأرقام العادية والـ Numpad والأرقام العربي). */
  private onLoginKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.altKey || e.metaKey || this.busy()) return;
    const digit = /^[0-9]$/.test(e.key) ? e.key
      : /^[٠-٩]$/.test(e.key) ? String(e.key.charCodeAt(0) - 0x0660)
      : /^[۰-۹]$/.test(e.key) ? String(e.key.charCodeAt(0) - 0x06f0) : null;
    if (digit !== null) {
      e.preventDefault();
      if (!this.pickedStaff()) { this.loginError.set('اختار اسمك الأول.'); return; }
      this.pressPin(digit);
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      this.pressPin('del');
    } else if (e.key === 'Enter' && this.pin().length) {
      // من غير preventDefault الـ Enter هيضغط على اسم الموظف تاني ويمسح الـ PIN
      e.preventDefault();
      void this.tryLogin();
    }
  }

  /** إضافة صنف بالكود السريع من خانة البحث (Enter). */
  quickAddByCode(): void {
    const q = this.search().trim();
    if (!q) return;
    const b = this.boot();
    const exact = b?.menu.products.find(p => p.code && p.code === q);
    if (exact) { this.tapProduct(exact); this.search.set(''); this.page.set(1); return; }
    const matches = this.filteredProducts();
    if (matches.length === 1) { this.tapProduct(matches[0]); this.search.set(''); this.page.set(1); }
  }

  /** إغلاق النافذة اللي فوق بالسحب أو الخلفية أو Escape أو زر الرجوع (بتتنده من appSheet) */
  closePanel(): void {
    const p = this.panel();
    if (!p || p === 'closed') return;
    this.panel.set(p === 'cancel' ? this.cancelReturnPanel() : p === 'order-view' ? this.viewReturnPanel() : (p === 'assign' || p === 'pay' || p === 'orders-search') ? 'orders' : p === 'confirm-settle' ? 'statement' : (p === 'statement' || p === 'driver-logs') ? 'drivers' : null);
  }

  /** التعديل لحد ما الأوردر يخرج من المحل: جديد أو في التجهيز بس. */
  canEdit(o: PosOrder): boolean { return this.can('pos.order.edit') && !o.pending && o.st < 6 && !o.settled; }
  /** طلب توصيل لسه في التجهيز ومستني يخرج مع طيار. */
  isPreparingDelivery(o: PosOrder): boolean { return o.ch === 'delivery' && !o.isHold && (o.st === 4 || o.st === 5) && !!this.boot()?.modules?.drivers; }
  /** التيكاواي، والتوصيل في متجر من غير طيارين، بيتقفلوا من هنا (التوصيل مع طيار بيتقفل بالتسوية). */
  canComplete(o: PosOrder): boolean {
    if (o.isHold) return false;
    return o.ch === 'takeaway' ? o.st === 4 || o.st === 5 : o.ch === 'delivery' && !this.boot()?.modules?.drivers && !o.driverId && o.st >= 4 && o.st <= 6;
  }
  /** البون للي في المطبخ بس؛ الطلب الجديد بونه بيطلع مع "إرسال للمطبخ". */
  canPrintKitchen(o: PosOrder): boolean { return !o.isHold && (o.st === 4 || o.st === 5); }
  canCancel(o: PosOrder): boolean { return !o.pending && o.st !== 8 && o.st !== 9 && !o.settled; }

  /** السلة على الموبايل بتقفل بالسحب لتحت من فوقها */
  cartTouchY = 0;
  onCartSwipe(e: TouchEvent): void {
    if (e.changedTouches[0].clientY - this.cartTouchY > 60) this.showCart.set(false);
  }

  trackById(_: number, x: { id: number }) { return x.id; }
  trackKey(_: number, x: { key: string }) { return x.key; }
  trackRef(_: number, x: QueuedOrder) { return x.clientRef; }
}
