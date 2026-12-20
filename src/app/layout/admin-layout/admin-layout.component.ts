import { Component, HostListener, inject, computed, signal, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { SettingsService } from '../../core/services/settings.service';
import { NotificationService } from '../../core/services/notification.service';
import { AdminOrderAlertService } from '../../core/services/admin-order-alert.service';
import { isPlatformContext } from '../../core/services/store-context';

@Component({
  selector: 'app-admin-layout',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './admin-layout.component.html',
  styleUrl: './admin-layout.component.scss'
})
export class AdminLayoutComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly authService = inject(AuthService);
  readonly settingsService = inject(SettingsService);
  private readonly toast = inject(NotificationService);
  readonly orderAlert = inject(AdminOrderAlertService);
  private readonly router = inject(Router);
  readonly workspaceStatus = signal<any>(null);

  isNotificationMenuOpen = false;
  isAccountMenuOpen = false;
  readonly showPasswordModal = signal(false);
  readonly pwSaving = signal(false);
  readonly pwError = signal('');
  readonly showCurrentPw = signal(false);
  readonly showNewPw = signal(false);
  pwForm = { currentPassword: '', newPassword: '', confirmPassword: '' };

  toggleNotificationMenu(): void {
    this.isNotificationMenuOpen = !this.isNotificationMenuOpen;
    if (this.isNotificationMenuOpen) this.isAccountMenuOpen = false;
  }

  toggleAccountMenu(): void {
    this.isAccountMenuOpen = !this.isAccountMenuOpen;
    if (this.isAccountMenuOpen) this.isNotificationMenuOpen = false;
  }

  openPasswordModal(): void {
    this.isAccountMenuOpen = false;
    this.closeSidebar();
    this.pwForm = { currentPassword: '', newPassword: '', confirmPassword: '' };
    this.pwError.set('');
    this.showCurrentPw.set(false);
    this.showNewPw.set(false);
    this.showPasswordModal.set(true);
  }

  closePasswordModal(): void {
    if (this.pwSaving()) return;
    this.showPasswordModal.set(false);
    this.pwError.set('');
  }

  submitPasswordChange(): void {
    this.pwError.set('');
    const currentPassword = this.pwForm.currentPassword;
    const newPassword = this.pwForm.newPassword;
    const confirmPassword = this.pwForm.confirmPassword;

    if (!currentPassword) {
      this.pwError.set('يرجى إدخال كلمة المرور الحالية.');
      return;
    }
    if (!newPassword || newPassword.length < 6) {
      this.pwError.set('يجب ألا تقل كلمة المرور الجديدة عن 6 أحرف.');
      return;
    }
    if (newPassword !== confirmPassword) {
      this.pwError.set('كلمة المرور الجديدة وتأكيدها غير متطابقين.');
      return;
    }

    this.pwSaving.set(true);
    this.api.post<any>('auth/admin/change-password', { currentPassword, newPassword }).subscribe({
      next: () => {
        this.pwSaving.set(false);
        this.showPasswordModal.set(false);
        this.toast.success('تم تغيير كلمة المرور بنجاح.');
      },
      error: (err: any) => {
        this.pwSaving.set(false);
        this.pwError.set(err?.error?.message || 'تعذر تغيير كلمة المرور. تأكد من البيانات وحاول مرة أخرى.');
      }
    });
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    if (this.isNotificationMenuOpen && !target?.closest('.notification-pill-wrapper')) {
      this.isNotificationMenuOpen = false;
    }
    if (this.isAccountMenuOpen && !target?.closest('.account-menu-wrap')) {
      this.isAccountMenuOpen = false;
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    this.isNotificationMenuOpen = false;
    this.isAccountMenuOpen = false;
    if (this.showPasswordModal() && !this.pwSaving()) this.showPasswordModal.set(false);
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
    return admin.canManageUsers === true || this.authService.hasPermission('users.manage');
  });
  readonly storeName = computed(() => this.settingsService.settings().restaurantName || 'المتجر');
  readonly storeLogo = computed(() => this.settingsService.settings().logoUrl || '');
  readonly storeNavGroups = computed(() => {
    const modules = this.authService.currentAdmin()?.modules ?? [];
    const hasPos = ['Takeaway', 'Delivery', 'DineIn'].some(m => modules.includes(m));
    const can = (...p: string[]) => this.authService.hasPermission(...p);

    const groups: { title: string; links: { path: string; icon: string; label: string }[] }[] = [
      {
        title: 'الرئيسية والعمليات',
        links: [
          ...(can('analytics.view') ? [{ path: 'analytics', icon: 'speedometer2', label: 'الرئيسية والتقارير' }] : []),
          ...(can('orders.view', 'orders.manage') ? [{ path: 'orders', icon: 'receipt', label: 'الطلبات' }] : []),
          ...(can('catalog.categories', 'catalog.products') ? [{ path: 'catalog', icon: 'grid', label: 'المنتجات والأقسام' }] : [])
        ]
      },
      {
        title: 'الفروع والتوصيل',
        links: [
          ...(hasPos && can('branches.manage', 'drivers.manage', 'shifts.view', 'settings.store') ? [{ path: 'restaurant', icon: 'shop', label: 'الفروع والمندوبين والتشغيل' }] : []),
          ...(can('delivery.zones') ? [{ path: 'delivery-zones', icon: 'geo-alt', label: 'مناطق التوصيل' }] : [])
        ]
      },
      {
        title: 'التسويق',
        links: [
          ...(can('notifications.manage') ? [{ path: 'notifications', icon: 'megaphone', label: 'التسويق والإشعارات' }] : [])
        ]
      },
      {
        title: 'الإعدادات والنظام',
        links: [
          ...(can('settings.store', 'settings.payments') ? [{ path: 'settings', icon: 'sliders', label: 'إعدادات المتجر' }] : []),
          ...(this.canManageUsers() ? [{ path: 'users', icon: 'hdd-stack', label: 'السيرفر والمستخدمين' }] : [])
        ]
      }
    ];
    return groups.filter(g => g.links.length > 0);
  });

  readonly storeLinks = computed(() => this.storeNavGroups().flatMap(g => g.links));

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
