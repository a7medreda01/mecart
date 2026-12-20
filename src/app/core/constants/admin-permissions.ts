import { AuthResponse } from '../models/models';

export interface PermissionItemDef {
  key: string;
  label: string;
  posOnly?: boolean;
}

export interface PermissionGroupDef {
  id: string;
  title: string;
  icon: string;
  items: PermissionItemDef[];
}

export interface PermissionPresetDef {
  id: string;
  label: string;
  permissions: string[];
  posOnly?: boolean;
}

export const ADMIN_PERMISSION_GROUPS: PermissionGroupDef[] = [
  {
    id: 'orders',
    title: 'الطلبات والمبيعات',
    icon: 'bi-receipt',
    items: [
      { key: 'orders.view', label: 'عرض الطلبات' },
      { key: 'orders.manage', label: 'إدارة وتعديل حالة الطلبات' },
      { key: 'orders.cancel', label: 'إلغاء الطلبات' }
    ]
  },
  {
    id: 'catalog',
    title: 'الأقسام والأصناف',
    icon: 'bi-grid',
    items: [
      { key: 'catalog.categories', label: 'إدارة الأقسام' },
      { key: 'catalog.products', label: 'إدارة الأصناف والمنتجات' }
    ]
  },
  {
    id: 'operations',
    title: 'الفروع والتشغيل والتوصيل',
    icon: 'bi-shop',
    items: [
      { key: 'pos.sell', label: 'البيع من شاشة الكاشير (POS)', posOnly: true },
      { key: 'branches.manage', label: 'إدارة الفرع والطاولات والأجهزة', posOnly: true },
      { key: 'drivers.manage', label: 'إدارة مندوبي التوصيل والتسويات', posOnly: true },
      { key: 'shifts.view', label: 'عرض الورديات والمبيعات اليومية', posOnly: true },
      { key: 'delivery.zones', label: 'إدارة مناطق التوصيل' }
    ]
  },
  {
    id: 'reports',
    title: 'التقارير والإشعارات',
    icon: 'bi-bar-chart-line',
    items: [
      { key: 'analytics.view', label: 'عرض التقارير والتحليلات' },
      { key: 'notifications.manage', label: 'إدارة الإشعارات وواتساب' }
    ]
  },
  {
    id: 'settings',
    title: 'الإعدادات والصلاحيات',
    icon: 'bi-sliders',
    items: [
      { key: 'settings.store', label: 'إعدادات المتجر والمظهر' },
      { key: 'settings.payments', label: 'بوابات الدفع والنطاق المخصص' },
      { key: 'users.manage', label: 'إدارة المستخدمين والصلاحيات' }
    ]
  }
];

export const ADMIN_PERMISSION_PRESETS: PermissionPresetDef[] = [
  {
    id: 'orders-catalog',
    label: 'موظف طلبات وأصناف',
    permissions: ['orders.view', 'orders.manage', 'catalog.categories', 'catalog.products']
  },
  {
    id: 'branch-manager',
    label: 'مدير فرع',
    permissions: [
      'orders.view', 'orders.manage', 'orders.cancel',
      'catalog.categories', 'catalog.products',
      'pos.sell', 'branches.manage', 'drivers.manage', 'shifts.view', 'delivery.zones',
      'analytics.view'
    ],
    posOnly: true
  },
  {
    id: 'pos-cashier',
    label: 'كاشير (POS فقط)',
    permissions: ['pos.sell'],
    posOnly: true
  },
  {
    id: 'delivery-supervisor',
    label: 'مشرف توصيل',
    permissions: ['orders.view', 'orders.manage', 'drivers.manage', 'delivery.zones'],
    posOnly: true
  }
];

export const DEFAULT_STAFF_PERMISSIONS: string[] = [
  'orders.view',
  'orders.manage',
  'catalog.categories',
  'catalog.products'
];

export function hasAdminPermission(
  admin: AuthResponse | null | undefined,
  ...anyOf: string[]
): boolean {
  if (!admin) return false;
  if (admin.role === 'SuperAdmin' || admin.role === 'Manager' || admin.role === 'Admin') {
    return true;
  }
  if (!anyOf.length) return true;
  const perms = admin.permissions;
  if (!perms) {
    // Fallback for old cached sessions prior to refresh
    return anyOf.some(p => DEFAULT_STAFF_PERMISSIONS.includes(p));
  }
  const set = new Set(perms.map(p => p.toLowerCase()));
  return anyOf.some(p => set.has(p.toLowerCase()));
}

export function isPosOnlyPermissions(perms: string[] | null | undefined): boolean {
  if (!perms) return false;
  const unique = Array.from(new Set(perms.map(p => p.trim().toLowerCase()).filter(Boolean)));
  return unique.length === 1 && unique[0] === 'pos.sell';
}
