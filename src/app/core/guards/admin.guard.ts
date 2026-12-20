import { isPlatformContext } from '../services/store-context';
import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { NotificationService } from '../services/notification.service';
export const adminGuard: CanActivateFn = (route, state) => {
  const auth = inject(AuthService), router = inject(Router);
  const login = () => router.createUrlTree(['/admin/login'], { queryParams: { ...router.parseUrl(state.url).queryParams, returnUrl: state.url }, queryParamsHandling: 'replace' });
  if (!auth.currentAdmin()?.token) return login();
  return auth.validateAdminSession().pipe(map(() => true), catchError(error => { if (error.status === 401 || error.status === 403) auth.logoutAdmin(); return of(login()); }));
};
export const platformGuard: CanActivateFn = (route, state) => {
  const auth = inject(AuthService), router = inject(Router);
  if (isPlatformContext()) {
    if (auth.currentAdmin()?.isPlatformAdmin === true) {
      return true;
    }
    const admin = auth.currentAdmin();
    if (admin?.tenantSlug) {
      const host = typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : '';
      if (host === 'mecart.app' || host === 'www.mecart.app' || host.endsWith('.vercel.app')) {
        auth.createCrossDomainTicket(admin.tenantSlug).subscribe({
          next: res => {
            const ticket = (res as any)?.data?.ticket || (res as any)?.ticket;
            window.location.href = `https://${admin.tenantSlug}.mecart.app/admin/orders?xdt=${ticket}`;
          },
          error: () => {
            window.location.href = `https://${admin.tenantSlug}.mecart.app/admin/login`;
          }
        });
        return false;
      }
      return router.createUrlTree(['/admin/orders'], { queryParams: { tenant: admin.tenantSlug } });
    }
    auth.logoutAdmin();
    return router.createUrlTree(['/admin/login'], { queryParams: { returnUrl: state.url } });
  }
  // On a store subdomain (e.g. super.mecart.app), redirect to store orders
  return router.createUrlTree(['/admin/orders'], { queryParamsHandling: 'preserve' });
};

export const storeGuard: CanActivateFn = () => {
  const auth = inject(AuthService), router = inject(Router);
  if (auth.currentAdmin()?.role === 'KitchenStaff') {
    return router.createUrlTree(['/'], { queryParamsHandling: 'preserve' });
  }
  // الكاشير والويتر مالهمش دخول على لوحة التحكم، شغلهم على شاشة البيع (/pos)
  const role = auth.currentAdmin()?.role;
  if (role === 'Cashier' || role === 'Waiter') {
    auth.logoutAdmin();
    inject(NotificationService).error('لوحة التحكم مخصصة للإدارة فقط. يرجى استخدام شاشة البيع (POS).');
    return router.createUrlTree(['/admin/login']);
  }
  // On apex platform domain (mecart.app) without a tenant parameter
  if (isPlatformContext()) {
    const admin = auth.currentAdmin();
    if (admin && !admin.isPlatformAdmin && admin.tenantSlug) {
      const host = typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : '';
      if (host === 'mecart.app' || host === 'www.mecart.app' || host.endsWith('.vercel.app')) {
        auth.createCrossDomainTicket(admin.tenantSlug).subscribe({
          next: res => {
            const ticket = (res as any)?.data?.ticket || (res as any)?.ticket;
            window.location.href = `https://${admin.tenantSlug}.mecart.app/admin/orders?xdt=${ticket}`;
          },
          error: () => {
            window.location.href = `https://${admin.tenantSlug}.mecart.app/admin/login`;
          }
        });
        return false;
      }
      return router.createUrlTree(['/admin/orders'], { queryParams: { tenant: admin.tenantSlug } });
    }
    return router.createUrlTree(['/admin/stores']);
  }
  return true;
};
export const managerGuard: CanActivateFn = () => {
  const auth = inject(AuthService), router = inject(Router);
  const can = auth.currentAdmin()?.canManageUsers === true || auth.hasPermission('users.manage');
  return can || router.createUrlTree(['/admin/orders'], { queryParamsHandling: 'preserve' });
};

export function permissionGuard(...anyOf: string[]): CanActivateFn {
  return () => {
    const auth = inject(AuthService), router = inject(Router);
    if (auth.hasPermission(...anyOf)) return true;
    const fallback = auth.hasPermission('orders.view', 'orders.manage') ? '/admin/orders'
      : auth.hasPermission('catalog.categories', 'catalog.products') ? '/admin/catalog'
      : auth.hasPermission('branches.manage', 'drivers.manage', 'shifts.view') ? '/admin/restaurant'
      : auth.hasPermission('delivery.zones') ? '/admin/delivery-zones'
      : auth.hasPermission('analytics.view') ? '/admin/analytics'
      : auth.hasPermission('notifications.manage') ? '/admin/notifications'
      : auth.hasPermission('settings.store', 'settings.payments') ? '/admin/settings'
      : auth.hasPermission('users.manage') ? '/admin/users'
      : '/admin/login';
    return router.createUrlTree([fallback], { queryParamsHandling: 'preserve' });
  };
}

export const posModuleGuard: CanActivateFn = () => {
  const auth = inject(AuthService), router = inject(Router);
  const mods = auth.currentAdmin()?.modules;
  if (!mods) return true;
  const hasPos = mods.includes('Takeaway') || mods.includes('Delivery') || mods.includes('DineIn');
  return hasPos || router.createUrlTree(['/admin/orders'], { queryParamsHandling: 'preserve' });
};
