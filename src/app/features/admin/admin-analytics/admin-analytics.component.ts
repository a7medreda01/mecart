import { ChangeDetectionStrategy, Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../../core/services/api.service';
import { AdminService } from '../../../core/services/admin.service';
import { AuthService } from '../../../core/services/auth.service';
import { SettingsService } from '../../../core/services/settings.service';
import { NotificationService } from '../../../core/services/notification.service';
import { VisitAnalytics, PeriodTraffic, SalesReport } from '../../../core/models/models';
import { LoadingStateComponent } from '../../../shared/components/loading-state/loading-state.component';
import { CustomSelectComponent, CustomSelectOption } from '../../../shared/components/custom-select/custom-select.component';
import { ConfirmService } from '../../../core/services/confirm.service';

interface OpenDay { branchId: number; branch: string; date: string; openedAt: string; openedByName: string }

@Component({
  selector: 'app-admin-analytics',
  standalone: true,
  imports: [CommonModule, FormsModule, LoadingStateComponent, CustomSelectComponent],
  templateUrl: './admin-analytics.component.html',
  styleUrl: './admin-analytics.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AdminAnalyticsComponent implements OnInit {
  private readonly confirm = inject(ConfirmService);
  private readonly api = inject(ApiService);
  private readonly adminService = inject(AdminService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(NotificationService);
  readonly settingsService = inject(SettingsService);

  get currencySymbol(): string {
    return this.settingsService.settings().currencySymbol || 'ج.م';
  }

  readonly modules = computed(() => this.auth.currentAdmin()?.modules ?? []);
  readonly hasPos = computed(() => {
    const m = this.modules();
    return ['Takeaway', 'Delivery', 'DineIn'].some(x => m.includes(x));
  });
  readonly hasOnline = computed(() => {
    const m = this.modules();
    return m.length === 0 || m.includes('Online');
  });

  isLoading = signal<boolean>(false);
  activeTab = signal<'overview' | 'sales' | 'traffic'>('overview');
  activePeriod = signal<'today' | 'week' | 'month'>('today');
  analytics = signal<VisitAnalytics | null>(null);
  salesReport = signal<SalesReport | null>(null);
  posDash = signal<any>(null);
  branches = signal<{ id: number; name: string }[]>([]);
  selectedBranch = signal<number | null>(null);
  posUrl = signal<string>('/pos');

  readonly branchOptions = computed<CustomSelectOption[]>(() => [
    { value: null, label: 'كل الفروع' },
    ...this.branches().map(b => ({ value: b.id, label: b.name }))
  ]);

  /** أيام العمل المفتوحة اللي «اليوم» محسوب عليها. فاضية = اليوم العادي من 12 بالليل */
  readonly openDays = computed<OpenDay[]>(() => (this.activePeriod() === 'today' ? this.posDash()?.openDays ?? [] : []));

  readonly channelRows = computed(() => {
    const raw: any[] = this.posDash()?.byChannel ?? [];
    const total = Math.max(1, raw.reduce((s, r) => s + Number(r.total || 0), 0));
    const meta: Record<string, { label: string; icon: string; color: string }> = {
      online: { label: 'أونلاين', icon: 'bi-globe', color: 'var(--al-brand)' },
      delivery: { label: 'توصيل (دليفري)', icon: 'bi-truck', color: 'var(--al-a2)' },
      takeaway: { label: 'استلام (تيكاواي)', icon: 'bi-bag', color: 'var(--al-a3)' },
      dinein: { label: 'صالة', icon: 'bi-cup-hot', color: 'var(--al-a4)' }
    };
    return raw.map(r => {
      const m = meta[r.channel] || { label: r.channel, icon: 'bi-circle', color: 'var(--al-subtle)' };
      const val = Number(r.total || 0);
      return { ...r, ...m, total: val, pct: Math.round((val / total) * 100) };
    }).sort((a, b) => b.total - a.total);
  });

  readonly channelTotal = computed(() =>
    this.channelRows().reduce((s, r) => s + Number(r.total || 0), 0)
  );

  readonly channelTotalCount = computed(() =>
    this.channelRows().reduce((s, r) => s + Number(r.count || 0), 0)
  );

  readonly websiteOrdersCount = computed<number>(() => {
    const rows: any[] = this.posDash()?.byChannel ?? [];
    return Number(rows.find(r => r.channel === 'online')?.count || 0);
  });

  readonly callCenterOrdersCount = computed<number>(() =>
    Math.max(0, Number(this.posDash()?.orders || 0) - this.websiteOrdersCount())
  );

  readonly nonPosAvgTicket = computed<number>(() => {
    const sr = this.salesReport();
    if (!sr) return 0;
    const ok = Math.max(0, (sr.totalOrders || 0) - (sr.cancelledOrdersCount || 0));
    return ok > 0 ? Math.round((sr.totalFinalRevenue || 0) / ok) : 0;
  });

  /** قطاعات دائرة القنوات كمسارات SVG بفاصل بسيط بينها */
  readonly channelArcs = computed(() => {
    const rows = this.channelRows().filter(r => r.total > 0);
    const total = rows.reduce((s, r) => s + r.total, 0);
    const outer = 92, inner = 64, gap = rows.length > 1 ? 4 : 0;
    const at = (radius: number, deg: number) => {
      const rad = ((deg - 90) * Math.PI) / 180;
      return `${(100 + radius * Math.cos(rad)).toFixed(2)} ${(100 + radius * Math.sin(rad)).toFixed(2)}`;
    };
    let from = 0;
    return rows.map(r => {
      const sweep = (r.total / total) * 360;
      const start = from + gap;
      const end = Math.max(start + 1, from + Math.min(sweep, 359.9) - gap);
      from += sweep;
      const large = end - start > 180 ? 1 : 0;
      return {
        channel: r.channel,
        color: r.color,
        d: `M ${at(outer, start)} A ${outer} ${outer} 0 ${large} 1 ${at(outer, end)} L ${at(inner, end)} A ${inner} ${inner} 0 ${large} 0 ${at(inner, start)} Z`
      };
    });
  });

  readonly peakHour = computed(() => {
    const hours = this.analytics()?.hourlyDistribution ?? [];
    const top = hours.reduce<(typeof hours)[number] | null>((best, h) => (!best || h.visits > best.visits ? h : best), null);
    return top && top.visits > 0 ? top : null;
  });

  readonly maxTopItemTotal = computed(() => {
    const list: any[] = this.posDash()?.topItems ?? [];
    return Math.max(1, ...list.map(x => Number(x.total || 0)));
  });

  readonly soldItems = computed<{ name: string; qty: number; total: number }[]>(() =>
    this.hasPos()
      ? this.posDash()?.topItems ?? []
      : (this.salesReport()?.topSellingProducts ?? []).map(p => ({ name: p.productNameAr, qty: p.quantitySold, total: Number(p.totalRevenue || 0) }))
  );
  readonly maxSoldTotal = computed(() => Math.max(1, ...this.soldItems().map(i => Number(i.total || 0))));

  readonly periodLabel = computed(() => ({ today: 'اليوم', week: 'آخر 7 أيام', month: 'آخر 30 يوم' })[this.activePeriod()]);

  currentPeriodData = computed<PeriodTraffic | null>(() => {
    const data = this.analytics();
    if (!data) return null;
    switch (this.activePeriod()) {
      case 'today': return data.today;
      case 'week': return data.thisWeek;
      case 'month': return data.thisMonth;
      default: return data.thisWeek;
    }
  });

  maxDailyVisits = computed<number>(() => {
    const data = this.analytics();
    if (!data || !data.dailyTrend || data.dailyTrend.length === 0) return 100;
    const max = Math.max(...data.dailyTrend.map(d => d.visits));
    return max > 0 ? max : 100;
  });

  maxHourlyVisits = computed<number>(() => {
    const data = this.analytics();
    if (!data || !data.hourlyDistribution || data.hourlyDistribution.length === 0) return 20;
    const max = Math.max(...data.hourlyDistribution.map(h => h.visits));
    return max > 0 ? max : 20;
  });

  ngOnInit(): void {
    void this.loadBranchesAndPosUrl();
    this.loadAnalytics();
  }

  private async loadBranchesAndPosUrl(): Promise<void> {
    if (this.hasPos()) {
      try {
        const res = await firstValueFrom(this.api.get<{ items: { id: number; name: string }[] }>('admin/restaurant/branches'));
        this.branches.set((res?.items || []).map(b => ({ id: b.id, name: b.name })));
      } catch { /* silent */ }
      try {
        const res = await firstValueFrom(this.api.get<{ server?: { subdomain?: string | null; customDomain?: string | null } }>('admin/workspace-status'));
        const cd = (res?.server?.customDomain || '').trim();
        const sub = (res?.server?.subdomain || '').trim();
        if (cd) {
          this.posUrl.set(`https://${cd.replace(/^https?:\/\//i, '').replace(/\/+$/, '')}/pos`);
        } else if (sub) {
          const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
          this.posUrl.set(isLocal ? `/pos?tenant=${encodeURIComponent(sub)}` : `https://${sub}.mecart.app/pos`);
        }
      } catch { /* silent */ }
    }
  }

  onBranchChange(branchId: number | null): void {
    this.selectedBranch.set(branchId);
    this.loadPosDashboard();
  }

  /** بداية الفترة ونهايتها بتوقيت الجهاز */
  private periodRange(): { from: string; to: string } {
    const start = new Date();
    const p = this.activePeriod();
    start.setDate(start.getDate() - (p === 'week' ? 6 : p === 'month' ? 29 : 0));
    start.setHours(0, 0, 0, 0);
    const end = new Date();
    end.setHours(23, 59, 59, 999);
    return { from: start.toISOString(), to: end.toISOString() };
  }

  // تغيير الفترة بسرعة: آخر طلب بس هو اللي يتعرض
  private posLoad = 0;
  private pageLoad = 0;

  private loadPosDashboard(): void {
    if (!this.hasPos()) return;
    const params: Record<string, any> = { period: this.activePeriod(), ...this.periodRange() };
    if (this.selectedBranch()) params['branchId'] = this.selectedBranch();
    const load = ++this.posLoad;
    this.api.get<any>('admin/restaurant/dashboard', params).subscribe({
      next: d => {
        if (load !== this.posLoad) return;
        this.posDash.set(d);
        if (!this.hasOnline()) this.isLoading.set(false);
      },
      error: () => {
        if (load !== this.posLoad) return;
        if (!this.hasOnline()) this.isLoading.set(false);
        this.toast.error('تعذر جلب إحصائيات المبيعات.');
      }
    });
  }

  loadAnalytics(): void {
    this.isLoading.set(true);
    this.loadPosDashboard();
    const load = ++this.pageLoad;
    // متجر فيه POS أرقامه كلها من لوحة المبيعات، عشان الفترة والفرع يبقوا واحد
    if (!this.hasPos()) {
      const { from, to } = this.periodRange();
      this.adminService.getSalesReport(from, to).subscribe({
        next: (s) => { if (load === this.pageLoad) this.salesReport.set(s); },
        error: () => {}
      });
    }
    if (this.hasOnline()) {
      this.adminService.getVisitAnalytics(this.activePeriod()).subscribe({
        next: (data) => {
          if (load !== this.pageLoad) return;
          this.analytics.set(data);
          this.isLoading.set(false);
        },
        error: () => {
          if (load !== this.pageLoad) return;
          this.isLoading.set(false);
          this.toast.error('تعذر جلب إحصائيات الزيارات.');
        }
      });
    } else if (!this.hasPos()) {
      this.isLoading.set(false);
    }
  }

  isClearing = signal<boolean>(false);

  setPeriod(period: 'today' | 'week' | 'month'): void {
    if (this.activePeriod() === period) return;
    this.activePeriod.set(period);
    this.loadAnalytics();
  }

  async clearSimulatedData(): Promise<void> {
    if (!(await this.confirm.ask({ title: 'مسح الزيارات التجريبية؟', message: 'هتتحذف، والإحصائيات هتبدأ من الزيارات الحقيقية بس.', confirmText: 'امسحها', danger: true }))) {
      return;
    }
    this.isClearing.set(true);
    this.adminService.clearSimulatedVisits().subscribe({
      next: () => {
        this.isClearing.set(false);
        this.toast.success('تم حذف البيانات التجريبية، وستظهر الزيارات الحقيقية لحظة بلحظة.');
        this.loadAnalytics();
      },
      error: () => {
        this.isClearing.set(false);
        this.toast.error('حدث خطأ أثناء حذف البيانات.');
      }
    });
  }

  getBarHeightPercent(value: number, max: number): number {
    if (max <= 0) return 5;
    const percent = Math.round((value / max) * 100);
    return Math.max(6, Math.min(100, percent));
  }
}
