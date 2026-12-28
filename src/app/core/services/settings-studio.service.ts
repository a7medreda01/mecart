import { Injectable, signal } from '@angular/core';

export type SettingsTabId =
  | 'foundation'
  | 'orders'
  | 'navigation'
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
  /** كلمات للبحث عن حاجة جوه القسم ومش ظاهرة في اسمه */
  keywords: string;
  platformOnly?: boolean;
}

export const SETTINGS_NAV_ITEMS: SettingsNavItem[] = [
  {
    id: 'foundation',
    group: 'الأساسيات',
    label: 'الأساسيات (Level 1)',
    description: 'الدولة، العملة، المجال واللغات',
    icon: 'bi-shield-lock-fill',
    keywords: 'دولة عملة لغة نشاط توقيت',
    platformOnly: true
  },
  {
    id: 'info',
    group: 'المتجر والطلبات',
    label: 'بيانات المتجر',
    description: 'الاسم، الهواتف، العنوان والسوشيال',
    icon: 'bi-shop',
    keywords: 'وصف تليفون واتساب مدينة فيسبوك انستجرام تيك توك خرائط'
  },
  {
    id: 'orders',
    group: 'المتجر والطلبات',
    label: 'استقبال الطلبات',
    description: 'حالة المتجر، الحد الأدنى، الضريبة والترقيم',
    icon: 'bi-receipt',
    keywords: 'فتح قفل إغلاق ضيف كود otp واتساب حسابي طلباتي vat zatca زكاة سياسة رسوم فاتورة'
  },
  {
    id: 'checkout',
    group: 'المتجر والطلبات',
    label: 'التوصيل والدفع',
    description: 'طرق التسليم، بوابات الدفع والتحويل',
    icon: 'bi-credit-card',
    keywords: 'استلام فرع خريطة موقع جدولة كاش cod فودافون انستاباي paymob fawry tap neoleap إتمام الطلب checkout'
  },
  {
    id: 'discounts',
    group: 'المتجر والطلبات',
    label: 'العروض والخصومات',
    description: 'الكوبونات، التوصيل المجاني وشريط الإعلان',
    icon: 'bi-tags',
    keywords: 'كوبون خصم شرائح بانر ترويجي promo'
  },
  {
    id: 'branding',
    group: 'شكل المتجر',
    label: 'الهوية والألوان',
    description: 'الشعار، الألوان، الخطوط والزوايا',
    icon: 'bi-palette',
    keywords: 'لوجو logo أيقونة favicon خط ظلال حواف تصميم'
  },
  {
    id: 'navigation',
    group: 'شكل المتجر',
    label: 'الهيدر والفوتر',
    description: 'شريط التنقل، الفوتر والأزرار العائمة',
    icon: 'bi-window-dock',
    keywords: 'navbar footer بحث واتساب اتصال شراء الآن خدمة العملاء مواعيد ساعات العمل'
  },
  {
    id: 'layout',
    group: 'شكل المتجر',
    label: 'الصفحة الرئيسية',
    description: 'الثيم، البانر وترتيب السكشنات',
    icon: 'bi-house-door',
    keywords: 'قالب theme أقسام سكشن واجهة صور'
  },
  {
    id: 'menu',
    group: 'شكل المتجر',
    label: 'المنتجات والأقسام',
    description: 'كارت المنتج، صفحة التفاصيل والمسميات',
    icon: 'bi-grid',
    keywords: 'منيو صور ضغط أعمدة مقاسات حركات أنيميشن شارة قالب ملابس سوبر ماركت'
  },
  {
    id: 'cart',
    group: 'شكل المتجر',
    label: 'السلة والمفضلة',
    description: 'المسميات والرسائل الفارغة',
    icon: 'bi-bag',
    keywords: 'wishlist cart عداد'
  },
  {
    id: 'domain',
    group: 'الظهور والتسويق',
    label: 'الدومين والربط',
    description: 'الدومين المخصص وسجلات DNS',
    icon: 'bi-globe2',
    keywords: 'رابط نطاق ssl hostinger'
  },
  {
    id: 'seo',
    group: 'الظهور والتسويق',
    label: 'الظهور في جوجل',
    description: 'العنوان والوصف وخريطة الموقع',
    icon: 'bi-search',
    keywords: 'سيو seo أرشفة كلمات search console sitemap'
  },
  {
    id: 'integrations',
    group: 'الظهور والتسويق',
    label: 'أدوات القياس',
    description: 'بيكسل الإعلانات وGoogle Analytics',
    icon: 'bi-graph-up',
    keywords: 'pixel meta facebook tiktok snapchat تتبع تكاملات ga4'
  },
  {
    id: 'packages',
    group: 'متقدم',
    label: 'النسخ والاستيراد',
    description: 'تصدير واستيراد حزم المتجر',
    icon: 'bi-box-seam',
    keywords: 'نسخة احتياطية backup zip حزمة'
  }
];

@Injectable({ providedIn: 'root' })
export class SettingsStudioService {
  readonly activeTab = signal<SettingsTabId>('info');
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
