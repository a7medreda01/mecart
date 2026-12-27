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

/** صلاحيات شاشة البيع التفصيلية. لازم تفضل مطابقة لـ AdminPermissions.cs في الباك إند. */
export const POS_PERMISSION_GROUPS: PermissionGroupDef[] = [
  {
    id: 'pos-orders',
    title: 'البيع والأوردرات',
    icon: 'bi-receipt',
    items: [
      { key: 'pos.channel.takeaway', label: 'بيع تيك أواي' },
      { key: 'pos.channel.delivery', label: 'بيع دليفري' },
      { key: 'pos.channel.dinein', label: 'طلبات الصالة وطلب الحساب' },
      { key: 'pos.order.accept', label: 'إرسال الأوردر للمطبخ (أونلاين / معلّق)' },
      { key: 'pos.order.complete', label: 'إنهاء وتسليم الأوردر' },
      { key: 'pos.order.edit', label: 'تعديل الأوردر' },
      { key: 'pos.order.pay', label: 'تحصيل الحساب' },
      { key: 'pos.order.cancel', label: 'إلغاء الأوردر' }
    ]
  },
  {
    id: 'pos-tables',
    title: 'الترابيزات',
    icon: 'bi-grid-3x3-gap',
    items: [
      { key: 'pos.table.move', label: 'نقل ترابيزة' },
      { key: 'pos.table.merge', label: 'دمج ترابيزات' }
    ]
  },
  {
    id: 'pos-drivers',
    title: 'الطيارين',
    icon: 'bi-truck',
    items: [
      { key: 'pos.driver.assign', label: 'خروج أوردر مع طيار' },
      { key: 'pos.driver.change', label: 'تغيير الطيار' },
      { key: 'pos.driver.return', label: 'تسجيل عودة الطيار' },
      { key: 'pos.driver.settle', label: 'تسوية الطيار' },
      { key: 'pos.driver.logs', label: 'سجلات الطيارين' }
    ]
  },
  {
    id: 'pos-shifts',
    title: 'الورديات واليوم',
    icon: 'bi-safe2',
    items: [
      { key: 'pos.shift.open', label: 'فتح وردية ويوم العمل' },
      { key: 'pos.shift.close', label: 'غلق الوردية' },
      { key: 'pos.day.close', label: 'غلق اليوم (Z-Report)' }
    ]
  }
];

const ALL_POS_ACTIONS = POS_PERMISSION_GROUPS.flatMap(g => g.items.map(i => i.key));

export const POS_CASHIER_DEFAULTS: string[] = ALL_POS_ACTIONS.filter(
  k => !['pos.order.cancel', 'pos.driver.change', 'pos.driver.settle', 'pos.shift.close', 'pos.day.close'].includes(k)
);

export const POS_PERMISSION_PRESETS: PermissionPresetDef[] = [
  { id: 'cashier', label: 'كاشير', permissions: POS_CASHIER_DEFAULTS },
  {
    id: 'waiter',
    label: 'ويتر',
    permissions: ['pos.channel.dinein', 'pos.order.accept', 'pos.order.complete', 'pos.order.edit', 'pos.table.move', 'pos.table.merge']
  },
  { id: 'supervisor', label: 'مشرف (كل الصلاحيات)', permissions: ALL_POS_ACTIONS }
];

/** علامة إن صلاحيات الـ POS متحددة بالتفصيل (مش صلاحية بتظهر للمستخدم). */
export const POS_CUSTOM_MARKER = 'pos.custom';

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
  return unique.includes('pos.sell') && unique.every(p => p.startsWith('pos.'));
}
