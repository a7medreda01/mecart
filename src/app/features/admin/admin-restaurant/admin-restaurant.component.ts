import { ChangeDetectionStrategy, Component, OnInit, WritableSignal, computed, inject, signal } from '@angular/core';
import { CommonModule, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../../core/services/api.service';
import { AuthService } from '../../../core/services/auth.service';
import { NotificationService } from '../../../core/services/notification.service';
import { CustomSelectComponent, CustomSelectOption } from '../../../shared/components/custom-select/custom-select.component';
import { shiftLabel } from '../../../shared/utils/date-utils';
import { SheetDirective } from '../../../shared/directives/sheet.directive';
import { TapOpenDirective } from '../../../shared/directives/tap-open.directive';
import { ConfirmService } from '../../../core/services/confirm.service';

type Tab = 'dashboard' | 'branches' | 'tables' | 'drivers' | 'devices' | 'shifts' | 'settings';

interface Branch { id: number; name: string; phone?: string; address?: string; isActive: boolean; latitude?: number | null; longitude?: number | null; kitchenPrinterMode: string; kitchenPrinterAddress?: string | null; displayOrder: number; zones: number; tables: number; devices: number; }
interface Driver { id: number; name: string; phone: string; branchId?: number | null; commissionType: number; commissionValue: number; isActive: boolean; openOrders: number; }
interface Table { id: number; branchId: number; label: string; seats: number; sortOrder: number; }
interface Device { id: number; name: string; branchId: number; isActive: boolean; createdAt: string; lastSeenAt?: string | null; }

@Component({
  selector: 'app-admin-restaurant',
  standalone: true,
  imports: [CommonModule, FormsModule, DecimalPipe, CustomSelectComponent, SheetDirective, TapOpenDirective],
  templateUrl: './admin-restaurant.component.html',
  styleUrls: ['./admin-restaurant.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AdminRestaurantComponent implements OnInit {
  private readonly confirm = inject(ConfirmService);
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(NotificationService);

  readonly tab = signal<Tab>('branches');
  readonly busy = signal(false);
  readonly posUrl = signal<string>('/pos');
  readonly modules = computed(() => this.auth.currentAdmin()?.modules ?? []);
  readonly branchFilterOptions = computed<CustomSelectOption[]>(() => [
    { value: null, label: 'كل الفروع' },
    ...this.branches().map(b => ({ value: b.id, label: b.name }))
  ]);
  has(m: string): boolean { return this.modules().includes(m); }

  readonly tabs = computed(() => {
    const t: { key: Tab; label: string; icon: string }[] = [];
    const can = (...p: string[]) => this.auth.hasPermission(...p);
    if (can('branches.manage')) t.push({ key: 'branches', label: 'الفروع', icon: 'bi-shop' });
    if (this.has('Drivers') && can('drivers.manage')) t.push({ key: 'drivers', label: 'إعدادات المندوبين', icon: 'bi-truck' });
    if (this.has('DineIn') && can('branches.manage')) t.push({ key: 'tables', label: 'الطاولات', icon: 'bi-grid-3x3-gap' });
    if (can('branches.manage')) t.push({ key: 'devices', label: 'أجهزة البيع', icon: 'bi-tablet' });
    if (can('shifts.view')) t.push({ key: 'shifts', label: 'الورديات', icon: 'bi-clock-history' });
    if (can('settings.store', 'branches.manage')) t.push({ key: 'settings', label: 'إعدادات التشغيل', icon: 'bi-sliders' });
    return t;
  });

  // ===== dashboard =====
  readonly dash = signal<any>(null);
  readonly range = signal<'today' | 'week' | 'month'>('today');
  readonly dashBranch = signal<number | null>(null);

  // ===== data =====
  readonly branches = signal<Branch[]>([]);
  readonly maxBranches = signal(1);
  readonly drivers = signal<Driver[]>([]);
  readonly tables = signal<Table[]>([]);
  readonly tablesBranch = signal<number | null>(null);
  readonly devices = signal<Device[]>([]);
  readonly maxDevices = signal(2);
  readonly shifts = signal<any[]>([]);
  readonly settings = signal<any>(null);

  // ===== modals =====
  readonly modal = signal<null | 'branch' | 'driver' | 'table' | 'tablesBulk' | 'device' | 'shift' | 'settlements'>(null);
  readonly editBranch = signal<Partial<Branch>>({});
  readonly editDriver = signal<Partial<Driver>>({});
  readonly editTable = signal<Partial<Table>>({});
  readonly bulkTables = signal<{ branchId: number | null; count: number; seats: number; prefix: string }>({ branchId: null, count: 5, seats: 4, prefix: '' });
  readonly editDevice = signal<Partial<Device>>({});
  readonly shiftDetail = signal<any>(null);
  readonly shiftLabel = shiftLabel;
  readonly settlements = signal<any[]>([]);
  readonly modalError = signal('');

  ngOnInit(): void {
    const first = this.tabs()[0]?.key ?? 'branches';
    void this.setTab(first);
    void this.loadPosUrl();
  }

  private async loadPosUrl(): Promise<void> {
    try {
      const res = await firstValueFrom(
        this.api.get<{ server?: { subdomain?: string | null; customDomain?: string | null } }>('admin/workspace-status')
      );
      const customDomain = (res?.server?.customDomain || '').trim();
      const subdomain = (res?.server?.subdomain || '').trim();
      if (customDomain) {
        const clean = customDomain.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
        this.posUrl.set(`https://${clean}/pos`);
      } else if (subdomain) {
        const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
        this.posUrl.set(isLocal ? `/pos?tenant=${encodeURIComponent(subdomain)}` : `https://${subdomain}.mecart.app/pos`);
      }
    } catch {
      // Keep default '/pos' fallback silently
    }
  }

  async setTab(t: Tab): Promise<void> {
    this.tab.set(t);
    if (t === 'dashboard') await this.loadDashboard();
    if (t === 'branches') await this.loadBranches();
    if (t === 'tables') await this.loadTables();
    if (t === 'drivers') await this.loadDrivers();
    if (t === 'devices') await this.loadDevices();
    if (t === 'shifts') await this.loadShifts();
    if (t === 'settings') await this.loadSettings();
  }

  private err(e: unknown): string { return (e as any)?.error?.message || 'حصلت مشكلة. جرّب تاني.'; }

  // ===================== dashboard =====================
  async loadDashboard(): Promise<void> {
    this.busy.set(true);
    const now = new Date();
    let from: Date;
    if (this.range() === 'today') { from = new Date(now); from.setHours(0, 0, 0, 0); }
    else if (this.range() === 'week') { from = new Date(now.getTime() - 6 * 864e5); from.setHours(0, 0, 0, 0); }
    else { from = new Date(now.getFullYear(), now.getMonth(), 1); }
    try {
      const params: Record<string, any> = this.range() === 'today' ? {} : { from: from.toISOString() };
      if (this.dashBranch()) params['branchId'] = this.dashBranch();
      this.dash.set(await firstValueFrom(this.api.get<any>('admin/restaurant/dashboard', params)));
    } catch (e) { this.toast.error(this.err(e)); } finally { this.busy.set(false); }
  }

  setRange(r: 'today' | 'week' | 'month'): void { this.range.set(r); void this.loadDashboard(); }

  readonly channelMeta: Record<string, { label: string; icon: string; color: string }> = {
    takeaway: { label: 'تيكاواي', icon: 'bi-bag', color: 'var(--al-note)' },
    delivery: { label: 'دليفري', icon: 'bi-truck', color: 'var(--al-info)' },
    dinein: { label: 'صالة', icon: 'bi-cup-hot', color: '#c79a2b' },
    online: { label: 'أونلاين', icon: 'bi-globe2', color: 'var(--al-brand)' }
  };
  maxChannel(): number { return Math.max(1, ...((this.dash()?.byChannel ?? []).map((c: any) => c.total))); }
  maxDay(): number { return Math.max(1, ...((this.dash()?.byDay ?? []).map((d: any) => d.total))); }

  // ===================== branches =====================
  async loadBranches(): Promise<void> {
    try {
      const res = await firstValueFrom(this.api.get<{ maxBranches: number; items: Branch[] }>('admin/restaurant/branches'));
      this.branches.set(res.items); this.maxBranches.set(res.maxBranches);
      if (!this.dashBranch() && res.items.length) this.tablesBranch.set(this.tablesBranch() ?? res.items[0].id);
    } catch (e) { this.toast.error(this.err(e)); }
  }
  openBranch(b?: Branch): void {
    this.editBranch.set(b ? { ...b } : { name: '', isActive: true, kitchenPrinterMode: 'device', displayOrder: this.branches().length });
    this.modalError.set(''); this.modal.set('branch');
  }
  async saveBranch(): Promise<void> {
    const b = this.editBranch();
    if (!b.name?.trim()) { this.modalError.set('اكتب اسم الفرع.'); return; }
    this.busy.set(true);
    try {
      if (b.id) await firstValueFrom(this.api.put(`admin/restaurant/branches/${b.id}`, b));
      else await firstValueFrom(this.api.post('admin/restaurant/branches', b));
      this.modal.set(null); await this.loadBranches(); this.toast.success('اتحفظ الفرع.');
    } catch (e) { this.modalError.set(this.err(e)); } finally { this.busy.set(false); }
  }

  // ===================== tables =====================
  async loadTables(): Promise<void> {
    if (!this.branches().length) await this.loadBranches();
    if (!this.tablesBranch() && this.branches().length) this.tablesBranch.set(this.branches()[0].id);
    try { this.tables.set(await firstValueFrom(this.api.get<Table[]>('admin/restaurant/tables', { branchId: this.tablesBranch() }))); }
    catch (e) { this.toast.error(this.err(e)); }
  }
  setTablesBranch(id: number): void { this.tablesBranch.set(id); void this.loadTables(); }
  openBulkTables(): void { this.bulkTables.set({ branchId: this.tablesBranch(), count: 5, seats: 4, prefix: '' }); this.modalError.set(''); this.modal.set('tablesBulk'); }
  async saveBulkTables(): Promise<void> {
    this.busy.set(true);
    try { await firstValueFrom(this.api.post('admin/restaurant/tables', this.bulkTables())); this.modal.set(null); await this.loadTables(); this.toast.success('اتضافت الترابيزات.'); }
    catch (e) { this.modalError.set(this.err(e)); } finally { this.busy.set(false); }
  }
  openTable(t: Table): void { this.editTable.set({ ...t }); this.modalError.set(''); this.modal.set('table'); }
  async saveTable(): Promise<void> {
    const t = this.editTable();
    this.busy.set(true);
    try { await firstValueFrom(this.api.put(`admin/restaurant/tables/${t.id}`, t)); this.modal.set(null); await this.loadTables(); }
    catch (e) { this.modalError.set(this.err(e)); } finally { this.busy.set(false); }
  }
  async deleteTable(t: Table): Promise<void> {
    if (!(await this.confirm.ask({ title: `تشيل ترابيزة ${t.label}؟`, confirmText: 'شيلها', danger: true }))) return;
    try { await firstValueFrom(this.api.delete(`admin/restaurant/tables/${t.id}`)); await this.loadTables(); }
    catch (e) { this.toast.error(this.err(e)); }
  }

  // ===================== drivers =====================
  async loadDrivers(): Promise<void> {
    try { this.drivers.set(await firstValueFrom(this.api.get<Driver[]>('admin/restaurant/drivers'))); }
    catch (e) { this.toast.error(this.err(e)); }
  }
  isShiftOpen(s: any): boolean { return s?.status === 1 || s?.status === 'Open'; }
  isPercentCommission(v: any): boolean { return v === 2 || v === 'PercentOfDeliveryFee'; }

  openDriver(d?: Driver): void {
    const defaultBranchId = this.branches()[0]?.id ?? null;
    this.editDriver.set(d
      ? { ...d, branchId: d.branchId ?? defaultBranchId, commissionType: this.isPercentCommission(d.commissionType) ? 2 : 1 }
      : { name: '', phone: '', commissionType: 1, commissionValue: 0, isActive: true, branchId: defaultBranchId });
    this.modalError.set(''); this.modal.set('driver');
  }
  async saveDriver(): Promise<void> {
    const d = this.editDriver();
    if (!d.name?.trim() || !d.phone?.trim()) { this.modalError.set('اكتب الاسم والموبايل.'); return; }
    if (!d.branchId && this.branches().length > 0) { this.modalError.set('اختار الفرع التابع له الطيار.'); return; }
    this.busy.set(true);
    try {
      if (d.id) await firstValueFrom(this.api.put(`admin/restaurant/drivers/${d.id}`, d));
      else await firstValueFrom(this.api.post('admin/restaurant/drivers', d));
      this.modal.set(null); await this.loadDrivers(); this.toast.success('اتحفظ الطيار.');
    } catch (e) { this.modalError.set(this.err(e)); } finally { this.busy.set(false); }
  }
  async openSettlements(d: Driver): Promise<void> {
    try { const res = await firstValueFrom(this.api.get<{ items: any[] }>('admin/restaurant/settlements', { driverId: d.id })); this.settlements.set(res.items); this.modal.set('settlements'); }
    catch (e) { this.toast.error(this.err(e)); }
  }

  // ===================== devices =====================
  async loadDevices(): Promise<void> {
    try { const res = await firstValueFrom(this.api.get<{ maxDevices: number; items: Device[] }>('admin/restaurant/devices')); this.devices.set(res.items); this.maxDevices.set(res.maxDevices); }
    catch (e) { this.toast.error(this.err(e)); }
  }
  openDevice(d: Device): void { this.editDevice.set({ ...d }); this.modalError.set(''); this.modal.set('device'); }
  async saveDevice(): Promise<void> {
    const d = this.editDevice();
    this.busy.set(true);
    try { await firstValueFrom(this.api.put(`admin/restaurant/devices/${d.id}`, d)); this.modal.set(null); await this.loadDevices(); this.toast.success('اتحفظ الجهاز.'); }
    catch (e) { this.modalError.set(this.err(e)); } finally { this.busy.set(false); }
  }
  branchName(id?: number | null): string { return this.branches().find(b => b.id === id)?.name ?? (id ? 'فرع #' + id : 'كل الفروع'); }
  async deleteDevice(): Promise<void> {
    const d = this.editDevice();
    if (!(await this.confirm.ask({ title: `حذف جهاز «${d.name}»؟`, message: 'لو حد بيستخدمه هيحتاج يتسجل من جديد.', confirmText: 'احذف الجهاز', danger: true }))) return;
    this.busy.set(true);
    this.modalError.set('');
    try { await firstValueFrom(this.api.delete(`admin/restaurant/devices/${d.id}`)); this.modal.set(null); await this.loadDevices(); this.toast.success('اتحذف الجهاز.'); }
    catch (e) { this.modalError.set(this.err(e)); }
    finally { this.busy.set(false); }
  }

  online(d: Device): boolean { return !!d.lastSeenAt && Date.now() - new Date(d.lastSeenAt).getTime() < 3 * 60000; }

  // ===================== shifts =====================
  async loadShifts(): Promise<void> {
    try { const res = await firstValueFrom(this.api.get<{ items: any[] }>('admin/restaurant/shifts')); this.shifts.set(res.items); }
    catch (e) { this.toast.error(this.err(e)); }
  }
  async openShift(id: number): Promise<void> {
    try { this.shiftDetail.set(await firstValueFrom(this.api.get<any>(`admin/restaurant/shifts/${id}`))); this.modal.set('shift'); }
    catch (e) { this.toast.error(this.err(e)); }
  }

  // ===================== settings =====================
  async loadSettings(): Promise<void> {
    try { this.settings.set(await firstValueFrom(this.api.get<any>('admin/restaurant/settings'))); }
    catch (e) { this.toast.error(this.err(e)); }
  }
  async saveSettings(): Promise<void> {
    this.busy.set(true);
    try { await firstValueFrom(this.api.put('admin/restaurant/settings', this.settings())); this.toast.success('اتحفظت الإعدادات.'); }
    catch (e) { this.toast.error(this.err(e)); } finally { this.busy.set(false); }
  }

  patch<T extends object>(sig: WritableSignal<T>, key: string, value: unknown): void { sig.set({ ...sig(), [key]: value } as T); }

  num(v: any): number | null { const n = Number(v); return Number.isFinite(n) ? n : null; }
  trackId(_: number, x: { id: number }) { return x.id; }
}
