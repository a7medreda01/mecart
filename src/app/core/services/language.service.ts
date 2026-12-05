import { Injectable, signal, computed, effect, inject } from '@angular/core';
import { SettingsService } from './settings.service';

export type SupportedLanguage = 'ar' | 'en';

@Injectable({ providedIn: 'root' })
export class LanguageService {
  private readonly STORAGE_KEY = 'mecart_language';
  private settingsService = inject(SettingsService);

  private readonly preferredLanguage = signal<SupportedLanguage>(this.getInitialLanguage());
  readonly currentLang = computed<SupportedLanguage>(() => {
    const mode = this.settingsService.settings().languageMode;
    if (mode === 'en_only') return 'en';
    if (mode === 'ar_only') return 'ar';
    return this.preferredLanguage();
  });

  isRtl = computed(() => this.currentLang() === 'ar');

  canSwitchLanguage = computed(() => {
    const s = this.settingsService.settings();
    const mode = s.languageMode || 'both';
    return mode === 'both';
  });

  constructor() {
    this.applyDomLanguage(this.currentLang());
    effect(() => {
      const lang = this.currentLang();
      this.applyDomLanguage(lang);
      if (this.canSwitchLanguage() && typeof localStorage !== 'undefined') {
        localStorage.setItem(this.STORAGE_KEY, lang);
      }
    });
  }

  applyDomLanguage(lang: SupportedLanguage): void {
    if (typeof document === 'undefined') return;
    const dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
    document.documentElement.setAttribute('dir', dir);
    if (document.body) {
      document.body.dir = dir;
      document.body.setAttribute('dir', dir);
      if (lang === 'en') {
        document.documentElement.classList.add('lang-en');
        document.documentElement.classList.remove('lang-ar');
        document.body.classList.add('lang-en');
        document.body.classList.remove('lang-ar');
      } else {
        document.documentElement.classList.add('lang-ar');
        document.documentElement.classList.remove('lang-en');
        document.body.classList.add('lang-ar');
        document.body.classList.remove('lang-en');
      }
    }
    this.settingsService.applyLanguageFont(lang);
  }

  toggleLanguage(): void {
    const nextLang: SupportedLanguage = this.currentLang() === 'ar' ? 'en' : 'ar';
    this.preferredLanguage.set(nextLang);
    this.applyDomLanguage(nextLang);
  }

  setLanguage(lang: SupportedLanguage): void {
    this.preferredLanguage.set(lang);
    this.applyDomLanguage(lang);
  }

  text(ar: string | null | undefined, en?: string | null): string {
    return (this.currentLang() === 'en' ? en?.trim() : '') || ar || '';
  }

  getLocalizedName(item: { nameAr: string; nameEn?: string | null }): string {
    if (this.currentLang() === 'en' && item.nameEn && item.nameEn.trim()) {
      return item.nameEn.trim();
    }
    return item.nameAr || '';
  }

  getLocalizedDesc(item: { description?: string | null; descriptionEn?: string | null }): string {
    if (this.currentLang() === 'en' && item.descriptionEn && item.descriptionEn.trim()) {
      return item.descriptionEn.trim();
    }
    return item.description || '';
  }

  get currencySymbol(): string {
    return this.getCurrencySymbol();
  }

  getCurrencySymbol(): string {
    const s = this.settingsService.settings();
    if (this.currentLang() === 'en') {
      const en = s.currencySymbolEn || s.storeLayout?.currencySymbolEn;
      if (en && en.trim()) return en.trim();
      if (s.currencyCode && s.currencyCode.trim()) return s.currencyCode.trim();
      const sym = s.currencySymbol || 'ج.م';
      if (sym === 'ج.م' || sym === 'جنيه') return 'EGP';
      if (sym === 'ر.س' || sym === 'ريال') return 'SAR';
      if (sym === 'د.إ' || sym === 'درهم') return 'AED';
      if (sym === 'د.ك' || sym === 'دينار') return 'KWD';
      return sym;
    }
    return s.currencySymbol || 'ج.م';
  }

  getStoreName(): string {
    const s = this.settingsService.settings();
    const en = s.restaurantNameEn || s.storeLayout?.restaurantNameEn;
    return this.text(s.restaurantName, en);
  }

  getStoreTagline(): string {
    const s = this.settingsService.settings();
    const en = s.taglineEn || s.storeLayout?.taglineEn;
    return this.text(s.tagline, en);
  }

  getStoreDesc(): string {
    const s = this.settingsService.settings();
    const en = s.descriptionEn || s.storeLayout?.descriptionEn;
    return this.text(s.description, en);
  }

  getStoreAddress(): string {
    const s = this.settingsService.settings();
    const en = s.addressEn || s.storeLayout?.addressEn;
    return this.text(s.address, en);
  }

  getStoreCity(): string {
    const s = this.settingsService.settings();
    const en = s.cityEn || s.storeLayout?.cityEn;
    return this.text(s.city, en);
  }

  getQualityDisclaimer(): string {
    const s = this.settingsService.settings();
    const en = s.estimatedWeightDisclaimerEn || s.storeLayout?.estimatedWeightDisclaimerEn;
    return this.text(s.estimatedWeightDisclaimer, en);
  }

  getPromotionBanner(): string {
    const s = this.settingsService.settings();
    const en = s.activePromotionBannerEn || s.storeLayout?.activePromotionBannerEn;
    return this.text(s.activePromotionBanner, en);
  }

  getPickupWorkingHours(): string {
    const raw = this.settingsService.settings().pickupWorkingHours || '';
    if (this.currentLang() === 'en') {
      if (!raw.trim()) return 'Daily from 8:00 AM to 11:00 PM';
      return raw
        .replace(/يومياً|يوميا/g, 'Daily')
        .replace(/(^|\s)من(?=\s)/g, '$1From')
        .replace(/(^|\s)(حتى|إلى|الي)(?=\s)/g, '$1to')
        .replace(/(\d)\s*(صباحاً|صباحا|ص)(?=\s|$)/g, '$1 AM')
        .replace(/(\d)\s*(مساءً|مساء|م)(?=\s|$)/g, '$1 PM')
        .replace(/\s+/g, ' ')
        .trim();
    }
    return raw || 'يومياً من 8:00 ص حتى 11:00 م';
  }

  getPickupInstructions(): string {
    const raw = this.settingsService.settings().pickupInstructions || '';
    if (this.currentLang() === 'en') {
      if (!raw.trim() || raw.trim() === 'يرجى إحضار رقم الطلب عند الاستلام') {
        return 'Please bring your order number at pickup';
      }
      return raw;
    }
    return raw || 'يرجى إحضار رقم الطلب عند الاستلام';
  }

  getWeightUnit(grams?: number): string {
    if (this.currentLang() === 'en') {
      return (grams && grams < 1000) ? 'g' : 'kg';
    }
    return (grams && grams < 1000) ? 'جم' : 'كجم';
  }

  formatWeight(grams: number): string {
    if (this.currentLang() === 'en') {
      return grams >= 1000 ? `${grams / 1000} kg` : `${grams} g`;
    }
    return grams >= 1000 ? `${grams / 1000} كجم` : `${grams} جم`;
  }

  getAllergyNotice(p?: { allergyNotice?: string; specificationsJson?: string } | null): string {
    if (!p) return '';
    if (this.currentLang() === 'en' && p.specificationsJson) {
      try {
        const specs = JSON.parse(p.specificationsJson);
        if (specs?.allergyNoticeEn?.trim()) {
          return String(specs.allergyNoticeEn).trim();
        }
      } catch {
        // ignore invalid JSON
      }
    }
    return (p.allergyNotice || '').trim();
  }

  getVariantColor(v?: { color?: string; colorEn?: string } | null): string {
    if (!v) return '';
    return this.currentLang() === 'en' && v.colorEn?.trim() ? v.colorEn.trim() : (v.color || '').trim();
  }

  getVariantSize(v?: { size?: string; sizeEn?: string } | null): string {
    if (!v) return '';
    return this.currentLang() === 'en' && v.sizeEn?.trim() ? v.sizeEn.trim() : (v.size || '').trim();
  }

  parseProductSpecs(p?: { brand?: string; specificationsJson?: string; description?: string; descriptionEn?: string } | null): { label: string; value: string; icon?: string }[] {
    if (!p) return [];
    const isEn = this.currentLang() === 'en';
    const items: { label: string; value: string; icon?: string }[] = [];

    if (p.brand?.trim()) {
      items.push({ label: this.text('الماركة / العلامة التجارية', 'Brand'), value: p.brand.trim(), icon: 'bi-award-fill' });
    }

    if (p.specificationsJson) {
      try {
        const specs = JSON.parse(p.specificationsJson);
        const specMap: { [k: string]: { ar: string; en: string; enValKey?: string; icon: string } } = {
          unitSize: { ar: 'المقاس / الأبعاد / السعة', en: 'Dimensions / Size / Capacity', enValKey: 'unitSizeEn', icon: 'bi-aspect-ratio' },
          originCountry: { ar: 'بلد المنشأ والتصنيع', en: 'Country of Origin', enValKey: 'originCountryEn', icon: 'bi-geo-alt-fill' },
          origin: { ar: 'بلد المنشأ والتصنيع', en: 'Country of Origin', enValKey: 'originCountryEn', icon: 'bi-geo-alt-fill' },
          origin_ar: { ar: 'بلد المنشأ والتصنيع', en: 'Country of Origin', enValKey: 'originCountryEn', icon: 'bi-geo-alt-fill' },
          warrantyYears: { ar: 'فترة الضمان المعتمد', en: 'Warranty', enValKey: 'warrantyYearsEn', icon: 'bi-shield-check' },
          powerVoltage: { ar: 'القدرة الكهربائية / الجهد', en: 'Power / Voltage', icon: 'bi-lightning-charge-fill' },
          storageType: { ar: 'طريقة الحفظ والتخزين', en: 'Storage', icon: 'bi-thermometer-half' },
          storage: { ar: 'طريقة الحفظ والتخزين', en: 'Storage', icon: 'bi-thermometer-half' },
          weight: { ar: 'الوزن التقريبي', en: 'Approx. Weight', icon: 'bi-speedometer' },
          weight_ar: { ar: 'الوزن التقريبي', en: 'Approx. Weight', icon: 'bi-speedometer' },
          size: { ar: 'الحجم / الأبعاد', en: 'Size / Dimensions', icon: 'bi-box' },
          size_ar: { ar: 'الحجم / الأبعاد', en: 'Size / Dimensions', icon: 'bi-box' },
          activeIngredient: { ar: 'المادة الفعالة', en: 'Active Ingredient', icon: 'bi-capsule' },
          dosageForm: { ar: 'الشكل الدوائي', en: 'Dosage Form', icon: 'bi-prescription2' },
          requiresPrescription: { ar: 'الوصفة الطبية', en: 'Prescription', icon: 'bi-file-earmark-medical' },
          partCondition: { ar: 'حالة القطعة', en: 'Condition', icon: 'bi-patch-check' },
          oemNumber: { ar: 'رقم القطعة الأصلي (OEM)', en: 'OEM Part Number', icon: 'bi-upc' },
          compatibleVehicles: { ar: 'الموديلات المتوافقة', en: 'Compatible Models', icon: 'bi-truck' },
          calories: { ar: 'السعرات الحرارية', en: 'Calories', icon: 'bi-fire' },
          caloriesper100g: { ar: 'السعرات لكل 100 جرام', en: 'Calories per 100g', icon: 'bi-fire' },
          ingredients: { ar: 'المكونات', en: 'Ingredients', icon: 'bi-list-ul' },
          ingredients_ar: { ar: 'المكونات', en: 'Ingredients', icon: 'bi-list-ul' },
          flavor: { ar: 'النكهة', en: 'Flavor', icon: 'bi-stars' },
          flavor_ar: { ar: 'النكهة', en: 'Flavor', icon: 'bi-stars' }
        };
        const skippedKeys = new Set(['unitSizeEn', 'originCountryEn', 'warrantyYearsEn', 'allergyNoticeEn', '__customEn', 'category']);
        const customEn = (specs['__customEn'] && typeof specs['__customEn'] === 'object') ? specs['__customEn'] : {};
        const commonCustomLabelsEn: Record<string, string> = {
          'المقاس': 'Size / Dimensions',
          'الأبعاد': 'Dimensions',
          'الأبعاد (العرض × الارتفاع × العمق)': 'Dimensions (W × H × D)',
          'اللون': 'Color',
          'الخامة': 'Material',
          'نوع الخشب والخامة': 'Wood & Material',
          'خامة القماش': 'Fabric Material',
          'خامة الحشو': 'Filling Material',
          'نوع الدهان': 'Paint / Finish',
          'الوزن التقريبي': 'Approx. Weight',
          'بلد الصنع': 'Country of Origin',
          'فترة الضمان': 'Warranty',
          'الاستخدام (داخلي/خارجي)': 'Usage (Indoor/Outdoor)'
        };

        const addedLabels = new Set(items.map(i => i.label));

        for (const [k, meta] of Object.entries(specMap)) {
          const val = specs[k];
          const label = isEn ? meta.en : meta.ar;
          if (val !== undefined && val !== null && String(val).trim() && !addedLabels.has(label)) {
            let valStr = String(val).trim();
            if (isEn) {
              if (meta.enValKey && specs[meta.enValKey]?.trim()) {
                valStr = String(specs[meta.enValKey]).trim();
              } else if (k === 'partCondition' && valStr === 'جديد أصلي') {
                valStr = 'Brand New';
              } else if (k === 'requiresPrescription' && valStr.includes('نعم')) {
                valStr = 'Yes - Prescription Required';
              }
            }
            items.push({ label, value: valStr, icon: meta.icon });
            addedLabels.add(label);
          }
        }

        for (const [k, v] of Object.entries(specs)) {
          if (!specMap[k] && !skippedKeys.has(k) && v !== undefined && v !== null && String(v).trim()) {
            const enInfo = customEn[k];
            const label = isEn ? (enInfo?.keyEn?.trim() || commonCustomLabelsEn[k] || k) : k;
            const valStr = isEn && enInfo?.valueEn?.trim() ? enInfo.valueEn.trim() : String(v).trim();
            if (!addedLabels.has(label)) {
              items.push({ label, value: valStr, icon: 'bi-info-circle-fill' });
              addedLabels.add(label);
            }
          }
        }
      } catch {}
    }

    return items;
  }

  private getInitialLanguage(): SupportedLanguage {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(this.STORAGE_KEY) as SupportedLanguage | null;
      if (saved === 'ar' || saved === 'en') return saved;
    }
    return 'ar';
  }
}

