import { Injectable, signal } from '@angular/core';

export type SettingsTabId =
  | 'foundation'
  | 'layout'
  | 'menu'
  | 'cart'
  | 'checkout'
  | 'branding'
  | 'info'
  | 'domain'
  | 'seo'
  | 'discounts'
  | 'integrations'
  | 'packages';

export interface SettingsNavItem {
  id: SettingsTabId;
  group: string;
  label: string;
  description: string;
  icon: string;
  platformOnly?: boolean;
}

export const SETTINGS_NAV_ITEMS: SettingsNavItem[] = [
  {
    id: 'foundation',
    group: 'الأساسيات',
    label: 'الأساسيات (Level 1)',
    description: 'الدولة، العملة، المجال واللغات',
    icon: 'bi-shield-lock-fill',
    platformOnly: true
  },
  {
    id: 'layout',
    group: 'الواجهة والمظهر',
    label: 'الرئيسية والأقسام',
    description: 'قالب الصفحة الرئيسية وترتيب الأقسام',
    icon: 'bi-house-door'
  },
  {
    id: 'branding',
    group: 'الواجهة والمظهر',
    label: 'الهوية والتصميم',
    description: 'الشعار، الألوان، الخطوط والبانرات',
    icon: 'bi-palette'
  },
  {
    id: 'menu',
    group: 'الواجهة والمظهر',
    label: 'المنيو والمنتجات',
    description: 'عرض الأصناف والأقسام والبحث',
    icon: 'bi-grid'
  },
  {
    id: 'cart',
    group: 'الواجهة والمظهر',
    label: 'سلة المشتريات',
    description: 'إعدادات السلة والطلبات السريعة',
    icon: 'bi-bag'
  },
  {
    id: 'checkout',
    group: 'الطلبات والدفع والتوصيل',
    label: 'الطلبات والدفع والسياسات',
    description: 'بوابات الدفع، التحويل اليدوي والسياسات',
    icon: 'bi-credit-card'
  },
  {
    id: 'discounts',
    group: 'الطلبات والدفع والتوصيل',
    label: 'العروض والتوصيل',
    description: 'الكوبونات، الشحن المجاني والحد الأدنى',
    icon: 'bi-tags'
  },
  {
    id: 'info',
    group: 'معلومات المتجر والظهور',
    label: 'بيانات المتجر والتواصل',
    description: 'الاسم، الوصف، الهواتف والسوشيال',
    icon: 'bi-shop'
  },
  {
    id: 'domain',
    group: 'معلومات المتجر والظهور',
    label: 'الدومين والربط',
    description: 'الدومين المخصص وشهادة الأمان',
    icon: 'bi-globe2'
  },
  {
    id: 'seo',
    group: 'معلومات المتجر والظهور',
    label: 'السيو والأرشفة',
    description: 'الظهور في محركات البحث والميتا',
    icon: 'bi-search'
  },
  {
    id: 'integrations',
    group: 'متقدم',
    label: 'التكاملات والقياس',
    description: 'بيكسل الإعلانات وأدوات التتبع',
    icon: 'bi-graph-up'
  },
  {
    id: 'packages',
    group: 'متقدم',
    label: 'النسخ والاستيراد',
    description: 'تصدير واستيراد حزم المتجر',
    icon: 'bi-box-seam'
  }
];

@Injectable({ providedIn: 'root' })
export class SettingsStudioService {
  readonly activeTab = signal<SettingsTabId>('layout');
  readonly searchQuery = signal<string>('');
  readonly isSaving = signal<boolean>(false);
  readonly canToolbarSave = signal<boolean>(false);
  private saveCallback: (() => void) | null = null;
  private tabChangeCallback: ((tab: SettingsTabId) => void) | null = null;

  getActiveMeta(): SettingsNavItem {
    return SETTINGS_NAV_ITEMS.find(i => i.id === this.activeTab()) || SETTINGS_NAV_ITEMS[1];
  }

  selectTab(tab: SettingsTabId) {
    this.activeTab.set(tab);
    this.tabChangeCallback?.(tab);
  }

  registerHandlers(opts: {
    onSave: () => void;
    onTabChange?: (tab: SettingsTabId) => void;
  }) {
    this.saveCallback = opts.onSave;
    this.tabChangeCallback = opts.onTabChange ?? null;
    this.canToolbarSave.set(true);
  }

  clearHandlers() {
    this.saveCallback = null;
    this.tabChangeCallback = null;
    this.canToolbarSave.set(false);
    this.isSaving.set(false);
  }

  triggerSave() {
    this.saveCallback?.();
  }
}
