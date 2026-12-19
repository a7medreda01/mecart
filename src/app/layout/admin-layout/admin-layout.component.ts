import { Component, HostListener, inject, computed, signal, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { SettingsService } from '../../core/services/settings.service';
import { AdminOrderAlertService } from '../../core/services/admin-order-alert.service';
import { isPlatformContext } from '../../core/services/store-context';

@Component({
  selector: 'app-admin-layout',
  standalone: true,
  imports: [CommonModule, RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './admin-layout.component.html',
  styleUrl: './admin-layout.component.scss'
})
export class AdminLayoutComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly authService = inject(AuthService);
  readonly settingsService = inject(SettingsService);
  readonly orderAlert = inject(AdminOrderAlertService);
  private readonly router = inject(Router);
  readonly workspaceStatus = signal<any>(null);

  isNotificationMenuOpen = false;

  toggleNotificationMenu(): void {
    this.isNotificationMenuOpen = !this.isNotificationMenuOpen;
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.isNotificationMenuOpen) return;
    const target = event.target as HTMLElement | null;
    if (!target?.closest('.notification-pill-wrapper')) {
      this.isNotificationMenuOpen = false;
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    this.isNotificationMenuOpen = false;
  }
  readonly isPlatform = computed(() => {
    this.currentUrl();
    return isPlatformContext() && this.authService.currentAdmin()?.isPlatformAdmin === true;
  });

  private readonly currentUrl = signal(this.router.url);

  constructor() {
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      takeUntilDestroyed()
    ).subscribe(e => this.currentUrl.set(e.urlAfterRedirects));
  }

  ngOnInit(): void {
    if (!this.isPlatform() && this.authService.currentAdmin()) {
      this.api.get<any>('admin/workspace-status').subscribe({
        next: res => this.workspaceStatus.set(res),
        error: () => {}
      });
    }
  }
  readonly canManageUsers = computed(() => {
    const admin = this.authService.currentAdmin();
    if (!admin) return false;
    if (admin.canManageUsers === true) return true;
    return admin.role === 'SuperAdmin' || admin.role === 'Manager' || admin.role === 'Admin' || !admin.role;
  });
  readonly storeName = computed(() => this.settingsService.settings().restaurantName || 'المتجر');
  readonly storeLogo = computed(() => this.settingsService.settings().logoUrl || '');
  readonly storeLinks = computed(() => {
    const modules = this.authService.currentAdmin()?.modules ?? [];
    const hasPos = ['Takeaway', 'Delivery', 'DineIn'].some(m => modules.includes(m));
    return [
      { path: 'orders', icon: 'receipt', label: 'الطلبات' },
      ...(hasPos ? [{ path: 'restaurant', icon: 'shop', label: 'المطعم وشاشة البيع' }] : []),
      { path: 'catalog', icon: 'grid', label: 'المنتجات والأقسام' },
      { path: 'delivery-zones', icon: 'geo-alt', label: 'مناطق التوصيل' },
      { path: 'reports', icon: 'bar-chart', label: 'التقارير' },
      { path: 'analytics', icon: 'graph-up', label: 'الزيارات والتحليلات' },
      { path: 'notifications', icon: 'bell', label: 'الإشعارات وواتساب' },
      { path: 'settings', icon: 'sliders', label: 'إعدادات المتجر' },
      { path: 'users', icon: 'hdd-stack', label: 'السيرفر والمستخدمين' }
    ];
  });

  get pageTitle(): string {
    const path = this.router.url.split('?')[0].split('/').pop();
    return ({ stores: 'المتاجر', dashboard: 'نظرة عامة', packages: 'القوالب والبيانات', users: this.isPlatform() ? 'المستخدمين والصلاحيات' : 'السيرفر والمستخدمين' } as Record<string, string>)[path || '']
      || this.storeLinks().find(link => link.path === path)?.label || 'لوحة الإدارة';
  }

  todayDate = new Date();
  isSidebarOpen = false;

  toggleSidebar() {
    this.isSidebarOpen = !this.isSidebarOpen;
  }

  closeSidebar() {
    this.isSidebarOpen = false;
  }

  formatSupportSessionExpiry(dateVal: any): string {
    if (!dateVal) return '';
    let d: Date;
    if (typeof dateVal === 'string') {
      const s = dateVal.trim();
      const hasTz = s.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(s);
      d = new Date(hasTz ? s : s + 'Z');
    } else {
      d = new Date(dateVal);
    }
    if (isNaN(d.getTime())) return '';

    const storeTz = this.settingsService.settings()?.timeZone || 'Africa/Cairo';
    try {
      return new Intl.DateTimeFormat('ar-EG', {
        timeZone: storeTz,
        hour: 'numeric',
        minute: '2-digit',
        hour12: true
      }).format(d);
    } catch {
      try {
        return d.toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit', hour12: true });
      } catch {
        return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true });
      }
    }
  }

  logout() {
    this.authService.revokeAdminSession().subscribe({
      next: () => { this.authService.logoutAdmin(); this.router.navigate(['/admin/login']); },
      error: () => { this.authService.logoutAdmin(); this.router.navigate(['/admin/login']); }
    });
  }
}
