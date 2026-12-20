import { Routes, CanMatchFn } from '@angular/router';
import { inject } from '@angular/core';
import { map } from 'rxjs';
import { StorefrontLayoutComponent } from './layout/storefront-layout/storefront-layout.component';
import { AdminLayoutComponent } from './layout/admin-layout/admin-layout.component';
import { SettingsLayoutComponent } from './layout/settings-layout/settings-layout.component';
import { adminGuard, managerGuard, permissionGuard, posModuleGuard, storeGuard } from './core/guards/admin.guard';
import { isTenantSubdomain, isPlatformContext } from './core/services/store-context';
import { SettingsService } from './core/services/settings.service';
import { platformAdminRoutes, platformRoutes } from './platform.routes';

const isShowcaseProductMode: CanMatchFn = () => {
  return inject(SettingsService).ensureLoaded().pipe(
    map(s => s?.productDetailViewMode === 'showcase')
  );
};

export const routes: Routes = [
  ...platformRoutes,
  {
    path: '',
    component: StorefrontLayoutComponent,
    children: [
      {
        path: '',
        pathMatch: 'full',
        canMatch: [isTenantSubdomain],
        loadComponent: () => import('./features/storefront/home/home.component').then(m => m.HomeComponent)
      },
      {
        path: 'menu',
        loadComponent: () => import('./features/storefront/catalog/catalog.component').then(m => m.CatalogComponent)
      },
      {
        path: 'checkout',
        loadComponent: () => import('./features/checkout/checkout.component').then(m => m.CheckoutComponent)
      },
      {
        path: 'order-success',
        loadComponent: () => import('./features/checkout/order-success/order-success.component').then(m => m.OrderSuccessComponent)
      },
      {
        path: 'wishlist',
        loadComponent: () => import('./features/storefront/wishlist/wishlist.component').then(m => m.WishlistComponent)
      },
      {
        path: 'product/:id',
        canMatch: [isShowcaseProductMode],
        loadComponent: () => import('./features/storefront/product-showcase/product-showcase.component').then(m => m.ProductShowcaseComponent)
      },
      {
        path: 'product/:id',
        loadComponent: () => import('./features/storefront/product-page/product-page.component').then(m => m.ProductPageComponent)
      },
      {
        path: 'track',
        redirectTo: 'account',
        pathMatch: 'full'
      },
      {
        path: 'track/:token',
        loadComponent: () => import('./features/account/account.component').then(m => m.AccountComponent)
      },
      {
        path: 'account',
        loadComponent: () => import('./features/account/account.component').then(m => m.AccountComponent)
      }
    ]
  },
  {
    // شاشة البيع: صفحة مستقلة على دومين المتجر، من غير هيدر الموقع ولا لوحة التحكم
    path: 'pos',
    canMatch: [() => !isPlatformContext()],
    loadComponent: () => import('./features/pos/pos.component').then(m => m.PosComponent)
  },
  {
    path: 'admin/login',
    loadComponent: () => import('./features/admin/admin-login/admin-login.component').then(m => m.AdminLoginComponent)
  },
  {
    path: 'admin/reset-password',
    loadComponent: () => import('./features/admin/admin-reset-password/admin-reset-password.component').then(m => m.AdminResetPasswordComponent)
  },
  {
    path: 'admin/setup-account',
    loadComponent: () => import('./features/admin/admin-reset-password/admin-reset-password.component').then(m => m.AdminResetPasswordComponent)
  },
  {
    path: 'admin/settings',
    component: SettingsLayoutComponent,
    canActivate: [adminGuard, storeGuard, permissionGuard('settings.store', 'settings.payments')],
    children: [
      { path: '', loadComponent: () => import('./features/admin/admin-settings/admin-settings.component').then(m => m.AdminSettingsComponent) }
    ]
  },
  {
    path: 'admin',
    component: AdminLayoutComponent,
    canActivate: [adminGuard],
    canActivateChild: [adminGuard],
    children: [
      { path: 'commerce', canActivate: [storeGuard], loadComponent: () => import('./features/admin/admin-commerce/admin-commerce.component').then(m => m.AdminCommerceComponent) },
      { path: 'orders', canActivate: [storeGuard, permissionGuard('orders.view', 'orders.manage')], loadComponent: () => import('./features/admin/admin-orders/admin-orders.component').then(m => m.AdminOrdersComponent) },
      { path: 'restaurant', canActivate: [storeGuard, posModuleGuard, permissionGuard('branches.manage', 'drivers.manage', 'shifts.view', 'analytics.view')], loadComponent: () => import('./features/admin/admin-restaurant/admin-restaurant.component').then(m => m.AdminRestaurantComponent) },
      { path: 'catalog', canActivate: [storeGuard, permissionGuard('catalog.categories', 'catalog.products')], loadComponent: () => import('./features/admin/admin-catalog/admin-catalog.component').then(m => m.AdminCatalogComponent) },
      { path: 'delivery-zones', canActivate: [storeGuard, permissionGuard('delivery.zones')], loadComponent: () => import('./features/admin/admin-delivery-zones/admin-delivery-zones.component').then(m => m.AdminDeliveryZonesComponent) },
      { path: 'reports', redirectTo: 'analytics', pathMatch: 'full' },
      { path: 'analytics', canActivate: [storeGuard, permissionGuard('analytics.view')], loadComponent: () => import('./features/admin/admin-analytics/admin-analytics.component').then(m => m.AdminAnalyticsComponent) },
      { path: 'notifications', canActivate: [storeGuard, permissionGuard('notifications.manage')], loadComponent: () => import('./features/admin/admin-whatsapp/admin-whatsapp.component').then(m => m.AdminWhatsAppComponent) },
      { path: 'whatsapp', redirectTo: 'notifications', pathMatch: 'full' },
      { path: 'users', canActivate: [managerGuard], loadComponent: () => import('./features/admin/admin-users/admin-users.component').then(m => m.AdminUsersComponent) },
      { path: '', pathMatch: 'full', redirectTo: isPlatformContext() ? 'stores' : 'analytics' },
      ...platformAdminRoutes
    ]
  },
  { path: '**', redirectTo: '' }
];
