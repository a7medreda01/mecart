/** موديولات المتجر — لازم تطابق AppDAL.Entities.StoreModules في الباك. */
export type StoreModuleKey =
  | 'Online' | 'Takeaway' | 'Delivery' | 'DineIn'
  | 'Drivers' | 'Printing' | 'Offline' | 'Branches';

export interface StoreModuleInfo {
  key: StoreModuleKey;
  label: string;
  hint: string;
  icon: string;
  /** لازم واحد منهم على الأقل يكون مفعّل */
  requiresAny?: StoreModuleKey[];
}

export const POS_MODULES: StoreModuleKey[] = ['Takeaway', 'Delivery', 'DineIn'];

export const STORE_MODULES: StoreModuleInfo[] = [
  { key: 'Online', label: 'الطلب أونلاين', hint: 'السلة والطلب من الموقع', icon: 'bi-globe2' },
  { key: 'Takeaway', label: 'تيكاواي', hint: 'بيع من الكاشير واستلام من المطعم', icon: 'bi-bag' },
  { key: 'Delivery', label: 'دليفري', hint: 'طلبات توصيل من الكاشير والموقع', icon: 'bi-scooter' },
  { key: 'DineIn', label: 'صالة', hint: 'طاولات وقيمة خدمة وويتر', icon: 'bi-cup-hot' },
  { key: 'Drivers', label: 'الطيارين', hint: 'عمولات وكشف حساب يومي', icon: 'bi-person-badge', requiresAny: ['Delivery'] },
  { key: 'Printing', label: 'الطباعة', hint: 'تيكت المطبخ والفواتير', icon: 'bi-printer', requiresAny: POS_MODULES },
  { key: 'Offline', label: 'العمل بدون نت', hint: 'شاشة البيع تكمل لو النت فصل', icon: 'bi-wifi-off', requiresAny: POS_MODULES },
  { key: 'Branches', label: 'أكثر من فرع', hint: 'فروع ومناطق لكل فرع', icon: 'bi-diagram-3' }
];

export interface ModulePreset { key: string; label: string; hint: string; modules: StoreModuleKey[] }

export const MODULE_PRESETS: ModulePreset[] = [
  { key: 'online-store', label: 'متجر أونلاين', hint: 'زي MeCart دلوقتي', modules: ['Online'] },
  { key: 'takeaway-delivery', label: 'تيكاواي ودليفري', hint: 'مطعم من غير صالة', modules: ['Online', 'Takeaway', 'Delivery', 'Drivers', 'Printing', 'Offline'] },
  { key: 'full-restaurant', label: 'مطعم كامل', hint: 'كل الموديولات', modules: ['Online', 'Takeaway', 'Delivery', 'DineIn', 'Drivers', 'Printing', 'Offline', 'Branches'] },
  { key: 'cafe', label: 'كافيه / صالة', hint: 'صالة وتيكاواي', modules: ['DineIn', 'Takeaway', 'Printing', 'Offline'] }
];

/** بيطبّق الاعتماديات: يشيل أي موديول متطلباته مش موجودة. */
export function normalizeModules(selected: Iterable<StoreModuleKey>): StoreModuleKey[] {
  const set = new Set(selected);
  for (const m of STORE_MODULES) {
    if (m.requiresAny && set.has(m.key) && !m.requiresAny.some(r => set.has(r))) set.delete(m.key);
  }
  return STORE_MODULES.map(m => m.key).filter(k => set.has(k));
}

export function hasPosModule(modules: readonly string[] | undefined | null): boolean {
  return !!modules && POS_MODULES.some(m => modules.includes(m));
}
