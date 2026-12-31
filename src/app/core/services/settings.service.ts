import { isPlatformContext } from './store-context';
import { Injectable, inject, signal } from '@angular/core';
import { setActiveStoreTimeZone } from '../../shared/utils/date-utils';
import { brandTones } from '../../shared/utils/brand-tones';
import { ApiService } from './api.service';
import { StorefrontSettings } from '../models/models';
import { StoreTheme, mergeThemeLook, previewThemeSlug } from '../models/store-theme';
import { tap, catchError, of, map, Observable, shareReplay, finalize, timeout, switchMap } from 'rxjs';

/** بتتعرّف في المتجر الغامق بس (applyDarkSurfaceText)، ولوحة الإدارة بتلغيها في _admin-look.scss */
const DARK_STORE_TOKENS = [
  '--dark-ink', '--dark-muted', '--dark-ok', '--dark-info', '--dark-warn', '--dark-bad',
  '--dark-card', '--dark-page', '--dark-soft', '--dark-line',
  '--dark-tint-ok', '--dark-tint-info', '--dark-tint-warn', '--dark-tint-bad'
] as const;

@Injectable({
  providedIn: 'root'
})
export class SettingsService {
  private readonly api = inject(ApiService);

  private readonly defaultSettings: StorefrontSettings = {
    defaultDomain: 'Supermarket',
    isMultiDomain: true,
    businessDomainLabel: 'المتجر',
    restaurantName: 'المتجر',
    tagline: 'تسوق منتجات المتجر بسهولة',
    description: 'تسوق منتجات المتجر وتابع طلباتك بسهولة.',
    logoUrl: '',
    heroBannerDesktopUrl: '',
    heroBannerMobileUrl: '',
    faviconUrl: '/assets/images/branding/store-mark.svg',
    primaryColor: '#0a3d62',
    secondaryColor: '#00a8cc',
    accentColor: '#e76f51',
    surfaceColor: '#f8fafd',
    fontFamily: 'Cairo',
    countryCode: 'EG',
    phoneCountryCode: '+20',
    cashierWhatsAppNumber: '',
    phone: '',
    whatsapp: '',
    address: 'القاهرة - جمهورية مصر العربية',
    city: 'القاهرة',
    currencyCode: 'EGP',
    currencySymbol: 'ج.م',
    timeZone: 'Africa/Cairo',
    locale: 'ar-EG',
    isOrdersOpen: true,
    minimumOrderAmount: 100,
    defaultDeliveryFee: 25,
    isFreeDeliveryEnabled: true,
    freeDeliveryMinOrderAmount: 500,
    isTieredDiscountEnabled: false,
    tieredDiscountThresholdAmount: 1000,
    tieredDiscountPercentage: 5,
    isFlatDiscountEnabled: false,
    flatDiscountPercentage: 0,
    activePromotionBanner: '',
    estimatedWeightDisclaimer: 'الأسعار شاملة ضريبة القيمة المضافة، والمنتجات بالوزن تخضع للوزن الفعلي عند التعبئة.',
    branches: []
  };

  settings = signal<StorefrontSettings>(this.defaultSettings);
  /** Theme shown on top of the saved settings without saving it. */
  readonly previewTheme = signal<StoreTheme | null>(null);
  isLoading = signal<boolean>(false);
  isLoaded = signal<boolean>(false);
  private inFlightSettings$: Observable<StorefrontSettings> | null = null;
  isStoreUnavailable = signal<boolean>(false);
  storeUnavailableReason = signal<'suspended' | 'not_found' | null>(null);
  storeUnavailableMessage = signal<string>('');
  storeUnavailableName = signal<string>('');

  ensureLoaded(): Observable<StorefrontSettings> {
    if (this.isLoaded()) {
      return of(this.settings());
    }
    if (!this.inFlightSettings$) {
      this.inFlightSettings$ = this.loadSettings().pipe(
        map(() => this.settings()),
        finalize(() => { this.inFlightSettings$ = null; }),
        shareReplay(1)
      );
    }
    return this.inFlightSettings$;
  }

  isPageProductMode(): boolean {
    const mode = this.settings()?.productDetailViewMode;
    return mode === 'page' || mode === 'showcase';
  }

  isOnlineOrderingEnabled(): boolean {
    return this.settings()?.isOrdersOpen !== false;
  }

  getPauseMessage(lang: 'ar' | 'en' = 'ar'): string {
    const s = this.settings();
    if (lang === 'en') {
      return (s?.pauseMessageEn || s?.storeLayout?.pauseMessageEn || s?.pauseMessage || '').trim()
        || 'Online ordering is temporarily paused. You can browse products and prices.';
    }
    return (s?.pauseMessage || '').trim()
      || 'الطلب أونلاين متوقف مؤقتاً حالياً، يمكنك تصفح المنتجات والأسعار بكل سهولة.';
  }

  setStoreUnavailable(reason: 'suspended' | 'not_found', message?: string, storeName?: string) {
    this.isStoreUnavailable.set(true);
    this.storeUnavailableReason.set(reason);
    if (message) this.storeUnavailableMessage.set(message);
    if (storeName) this.storeUnavailableName.set(storeName);
  }

  loadSettings() {
    this.isLoading.set(true);
    return this.api.get<StorefrontSettings>('storefront/settings').pipe(
      timeout(12000),
      map(data => {
        if (!data || isPlatformContext()) return data;
        const clean = { ...data };
        if ((data as any).whatsApp && !clean.whatsapp) {
          clean.whatsapp = (data as any).whatsApp;
        }
        const showMobileBottomNav = clean.showMobileBottomNav !== false && clean.storeLayout?.showMobileBottomNav !== false;
        const showHomeSearch = clean.showSearchBar !== false && clean.storeLayout?.showHomeSearch !== false;
        const showNavbarSearch = clean.showNavbarSearch === true || clean.storeLayout?.showNavbarSearch === true;
        clean.showMobileBottomNav = showMobileBottomNav;
        clean.showSearchBar = showHomeSearch;
        clean.showNavbarSearch = showNavbarSearch;
        if (clean.storeLayout) {
          clean.storeLayout = {
            ...clean.storeLayout,
            showMobileBottomNav,
            showHomeSearch,
            showNavbarSearch
          };
        }
        for (const key of ['logoUrl', 'heroBannerDesktopUrl', 'heroBannerMobileUrl', 'faviconUrl'] as const) {
          if (/mecart|mecard|runx/i.test(clean[key] || '')) clean[key] = '';
        }
        for (const key of ['facebookUrl', 'instagramUrl'] as const) {
          if (/^https?:\/\/(www\.)?facebook\.com\/runxtech\/?$/i.test(clean[key] || '')) clean[key] = '';
        }
        const colorKeys = [
          'primaryColor', 'secondaryColor', 'accentColor', 'surfaceColor',
          'navbarBgColor', 'navbarTextColor', 'footerBgColor', 'footerTextColor',
          'cardBgColor', 'borderColor', 'btnPrimaryBg', 'btnPrimaryText',
          'btnAccentBg', 'btnAccentText', 'successColor', 'errorColor', 'warningColor'
        ] as const;
        for (const k of colorKeys) {
          if ((clean as any)[k]) {
            (clean as any)[k] = this.sanitizeHexColor((clean as any)[k], (clean as any)[k]);
          }
        }
        return clean;
      }),
      switchMap(data => {
        const slug = previewThemeSlug();
        if (!data || !slug || isPlatformContext()) return of(data);
        return this.api.get<StoreTheme>('storefront/themes/' + slug).pipe(
          map(theme => { this.previewTheme.set(theme); return mergeThemeLook(data, theme.look); }),
          catchError(() => of(data))
        );
      }),
      tap(data => {
        if (data) {
          this.isStoreUnavailable.set(false);
          this.storeUnavailableReason.set(null);
          this.settings.set(data);
          setActiveStoreTimeZone(data.timeZone);
          this.applyTheme(data);
        }
        this.isLoaded.set(true);
        this.isLoading.set(false);
      }),
      catchError(err => {
        this.isLoaded.set(true);
        this.isLoading.set(false);
        const isPlatform = isPlatformContext();
        if (!isPlatform && (err?.status === 403 || err?.status === 404)) {
          const isSusp = err.status === 403 || err.error?.isSuspended;
          this.setStoreUnavailable(
            isSusp ? 'suspended' : 'not_found',
            err.error?.message || (isSusp ? 'هذا المتجر موقوف حالياً من قِبل إدارة المنصة.' : 'عذراً، هذا المتجر غير متاح أو تم حذفه.'),
            err.error?.storeName || ''
          );
        } else {
          console.warn('Could not load remote storefront settings, using default branding.', err);
          this.applyCssThemeVariables(this.defaultSettings);
        }
        return of(this.defaultSettings);
      })
    );
  }

  /**
   * Sanitizes any hex color string to valid #rrggbb format.
   * Gracefully fixes duplicated inputs like "#684C3A#684C3A", missing "#", etc.
   */
  sanitizeHexColor(color?: string | null, fallback = ''): string {
    if (!color) return fallback;
    const str = String(color).trim();
    if (!str) return fallback;
    // Check 6-char hex first (prefer the last valid 6-char match to fix typos like C3A#684C3A)
    const matches6 = [...str.matchAll(/#?([0-9a-fA-F]{6})\b/g)];
    if (matches6.length > 0) {
      return `#${matches6[matches6.length - 1][1].toLowerCase()}`;
    }
    const match3 = str.match(/#?([0-9a-fA-F]{3})\b/);
    if (match3) {
      const hex = match3[1];
      return `#${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}`.toLowerCase();
    }
    if (/^(rgb|hsl)/i.test(str)) return str;
    return fallback;
  }

  private hexToRgb(hex: string): string {
    const clean = this.sanitizeHexColor(hex, '#12263F').replace('#', '');
    if (clean.length === 6) {
      const r = parseInt(clean.substring(0, 2), 16);
      const g = parseInt(clean.substring(2, 4), 16);
      const b = parseInt(clean.substring(4, 6), 16);
      return `${r}, ${g}, ${b}`;
    }
    return '18, 38, 63';
  }

  applyCssThemeVariables(settings: StorefrontSettings) {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;

    // Clear optional overrides before applying a complete identity, including live previews.
    // Empty settings must restore defaults rather than retain an earlier store or preset.
    for (const key of [...DARK_STORE_TOKENS, '--text-2', '--text-muted', '--muted', '--divider', '--chip', '--page-bg', '--navbar-bg', '--navbar-text', '--footer-bg', '--footer-text', '--card-bg', '--surface-white', '--border-color', '--line', '--btn-primary-bg', '--btn-primary-text', '--btn-accent-bg', '--btn-accent-text', '--success-color', '--error-color', '--warning-color', '--radius-card', '--radius-box', '--radius-modal', '--radius-control', '--font-size-base', '--font-family-base']) root.style.removeProperty(key);
    document.body.style.removeProperty('font-family');
    root.style.removeProperty('font-size');

    const layout = settings.storeLayout;
    root.style.setProperty('--mobile-product-columns', String(layout?.mobileColumns || 2));
    root.style.setProperty('--product-image-fit', layout?.cardImageFit || 'cover');
    root.style.setProperty('--product-image-padding', String(layout?.cardImagePadding || 0) + 'px');
    root.style.setProperty('--product-image-radius', (layout?.cardImageRadius ?? -1) < 0 ? 'var(--radius-product-card)' : layout!.cardImageRadius + 'px');
    root.style.setProperty('--product-image-aspect', layout?.cardImageAspect === 'portrait' ? '3 / 4' : layout?.cardImageAspect === 'landscape' ? '4 / 3' : '1 / 1');
    root.style.setProperty('--product-card-style', layout?.productCardStyle || 'modern');
    root.dataset['cardLayout'] = layout?.cardLayout || 'vertical';
    root.dataset['categoryStyle'] = layout?.categoryStyle || 'default';
    root.dataset['headingAlign'] = layout?.headingAlign || 'default';
    if (layout?.desktopColumns) {
      root.dataset['desktopColumns'] = String(layout.desktopColumns);
      root.style.setProperty('--desktop-product-columns', String(layout.desktopColumns));
    } else {
      delete root.dataset['desktopColumns'];
      root.style.removeProperty('--desktop-product-columns');
    }
    root.style.setProperty('--header-position', layout?.stickyHeader === false ? 'relative' : 'sticky');
    root.classList.toggle('header-unpinned', layout?.stickyHeader === false);
    if (layout?.navbarLogoWidth) root.style.setProperty('--navbar-logo-width', layout.navbarLogoWidth + 'px');
    else root.style.removeProperty('--navbar-logo-width');
    if (layout?.navbarLogoHeight) root.style.setProperty('--navbar-logo-height', layout.navbarLogoHeight + 'px');
    else root.style.removeProperty('--navbar-logo-height');
    if (layout?.footerLogoWidth) root.style.setProperty('--footer-logo-width', layout.footerLogoWidth + 'px');
    else root.style.removeProperty('--footer-logo-width');
    if (layout?.footerLogoHeight) root.style.setProperty('--footer-logo-height', layout.footerLogoHeight + 'px');
    else root.style.removeProperty('--footer-logo-height');
    const modalImgH = layout?.modalImageHeight !== undefined ? Number(layout.modalImageHeight) : 250;
    if (modalImgH > 0) {
      root.style.setProperty('--modal-image-height', modalImgH + 'px');
    } else {
      root.style.removeProperty('--modal-image-height');
    }
    const pageImgH = layout?.productPageImageHeight !== undefined ? Number(layout.productPageImageHeight) : 400;
    if (pageImgH > 0) {
      root.style.setProperty('--product-page-image-height', pageImgH + 'px');
    } else {
      root.style.removeProperty('--product-page-image-height');
    }
    const detailAspect = layout?.detailImageAspect;
    root.style.setProperty('--modal-image-aspect', detailAspect === 'portrait' ? '3 / 4' : detailAspect === 'landscape' ? '4 / 3' : detailAspect === 'auto' ? 'auto' : '1 / 1');
    root.style.setProperty('--detail-image-fit', layout?.detailImageFit || 'cover');
    if (settings.primaryColor) {
      const primary = this.sanitizeHexColor(settings.primaryColor, '#0a3d62');
      root.style.setProperty('--primary-color', primary);
      root.style.setProperty('--color-primary', primary);
      root.style.setProperty('--bs-primary', primary);
      root.style.setProperty('--primary-rgb', this.hexToRgb(primary));
      const tones = brandTones(primary);
      root.style.setProperty('--al-brand', tones.fill);
      root.style.setProperty('--al-brand-l', tones.light);
      root.style.setProperty('--al-on-brand', tones.on);
      root.style.setProperty('--al-brand-t', tones.text);
    }
    // Main text color should remain a clean neutral dark unless explicitly customized
    const textColor = settings.textColor || '#0f172a';
    root.style.setProperty('--ink', textColor);
    root.style.setProperty('--text-main', textColor);
    if (settings.secondaryColor) {
      const secondary = this.sanitizeHexColor(settings.secondaryColor, '#A26F47');
      root.style.setProperty('--secondary-color', secondary);
      root.style.setProperty('--text-2', secondary);
    }
    if (settings.accentColor) {
      const accent = this.sanitizeHexColor(settings.accentColor, '#e67e22');
      root.style.setProperty('--accent-color', accent);
      root.style.setProperty('--color-accent', accent);
      root.style.setProperty('--brand-orange', accent);
      root.style.setProperty('--brand-orange-hover', accent);
      root.style.setProperty('--accent-rgb', this.hexToRgb(accent));
    }
    if (settings.surfaceColor) {
      const surface = this.sanitizeHexColor(settings.surfaceColor, '#f8fafd');
      root.style.setProperty('--surface-color', surface);
      root.style.setProperty('--surface', surface);
      root.style.setProperty('--page-bg', surface);
    }

    // Extended UI Colors
    if (settings.navbarBgColor) root.style.setProperty('--navbar-bg', this.sanitizeHexColor(settings.navbarBgColor, '#ffffff'));
    if (settings.navbarTextColor) root.style.setProperty('--navbar-text', this.sanitizeHexColor(settings.navbarTextColor, '#12263F'));
    if (settings.footerBgColor) root.style.setProperty('--footer-bg', this.sanitizeHexColor(settings.footerBgColor, '#fbf4e9'));
    if (settings.footerTextColor) root.style.setProperty('--footer-text', this.sanitizeHexColor(settings.footerTextColor, '#63412c'));
    if (settings.cardBgColor) {
      const card = this.sanitizeHexColor(settings.cardBgColor, '#ffffff');
      root.style.setProperty('--card-bg', card);
      root.style.setProperty('--surface-white', card);
    }
    if (settings.borderColor) {
      const border = this.sanitizeHexColor(settings.borderColor, '#E1E6EE');
      root.style.setProperty('--border-color', border);
      root.style.setProperty('--line', border);
    }
    this.applyDarkSurfaceText(root, settings);
    if (settings.btnPrimaryBg) root.style.setProperty('--btn-primary-bg', this.sanitizeHexColor(settings.btnPrimaryBg, '#12263F'));
    if (settings.btnPrimaryText) root.style.setProperty('--btn-primary-text', this.sanitizeHexColor(settings.btnPrimaryText, '#ffffff'));
    if (settings.btnAccentBg) root.style.setProperty('--btn-accent-bg', this.sanitizeHexColor(settings.btnAccentBg, '#F4A261'));
    if (settings.btnAccentText) root.style.setProperty('--btn-accent-text', this.sanitizeHexColor(settings.btnAccentText, '#ffffff'));
    if (settings.successColor) root.style.setProperty('--success-color', this.sanitizeHexColor(settings.successColor, '#00875A'));
    if (settings.errorColor) root.style.setProperty('--error-color', this.sanitizeHexColor(settings.errorColor, '#DC2626'));
    if (settings.warningColor) root.style.setProperty('--warning-color', this.sanitizeHexColor(settings.warningColor, '#D97706'));

    // Shapes & Border Radius
    const navRadius = settings.navbarBorderRadius || '0px';
    root.style.setProperty('--radius-navbar', navRadius);
    root.classList.toggle('navbar-rounded', (parseInt(navRadius, 10) || 0) > 0);
    root.style.setProperty('--radius-bottom-nav', settings.bottomNavBorderRadius || '28px');
    root.style.setProperty('--radius-product-card', settings.productCardBorderRadius || '18px');
    root.style.setProperty('--radius-search', settings.searchBorderRadius || '999px');
    if (settings.borderRadius) {
      root.style.setProperty('--radius-card', settings.borderRadius);
      root.style.setProperty('--radius-box', settings.borderRadius);
      root.style.setProperty('--radius-modal', settings.borderRadius);
    }
    if (settings.buttonBorderRadius) {
      root.style.setProperty('--radius-control', settings.buttonBorderRadius);
    }
    if (settings.fontSizeBase) {
      root.style.setProperty('--font-size-base', `${settings.fontSizeBase}px`);
      root.style.fontSize = `${settings.fontSizeBase}px`;
    }
    const shadows: Record<string, string> = { none: 'none', soft: '0 4px 16px #142d450a', medium: '0 6px 22px #142d4517', strong: '0 10px 30px #142d4526' };
    root.style.setProperty('--shadow-card', shadows[settings.cardShadowStyle || 'soft'] || shadows['soft']);

    this.applyLanguageFont(
      typeof document !== 'undefined' && document.documentElement.lang === 'en' ? 'en' : 'ar',
      settings
    );
  }

  /**
   * لو خلفية المتجر والكروت غامقين بنفتّح النص والخلفيات الجانبية.
   * في المتجر الفاتح المتغيرات دي مش بتتعرّف، فكل عنصر بيفضل على لونه الأصلي.
   */
  private applyDarkSurfaceText(root: HTMLElement, settings: StorefrontSettings) {
    const card = this.sanitizeHexColor(settings.cardBgColor, '#ffffff');
    const page = this.sanitizeHexColor(settings.surfaceColor, '#ffffff');
    if (!this.isDarkColor(card) || !this.isDarkColor(page)) return;
    const chosen = this.sanitizeHexColor(settings.textColor);
    const ink = chosen && !this.isDarkColor(chosen) ? chosen : '#f1f5f9';
    const mix = (percent: number, color: string) => `color-mix(in srgb, ${card} ${percent}%, ${color})`;
    const values: Record<(typeof DARK_STORE_TOKENS)[number], string> & Record<string, string> = {
      '--dark-ink': ink,
      '--dark-muted': '#b3bfcd',
      '--dark-ok': '#6ee7b7',
      '--dark-info': '#7dd3fc',
      '--dark-warn': '#fcd34d',
      '--dark-bad': '#fca5a5',
      '--dark-card': card,
      '--dark-page': page,
      '--dark-soft': mix(92, '#ffffff'),
      '--dark-line': mix(80, '#ffffff'),
      '--dark-tint-ok': mix(84, '#10b981'),
      '--dark-tint-info': mix(84, '#38bdf8'),
      '--dark-tint-warn': mix(84, '#f59e0b'),
      '--dark-tint-bad': mix(84, '#ef4444'),
      '--text-main': ink,
      '--text-2': '#d5dde7',
      '--text-muted': '#b3bfcd',
      '--muted': '#b3bfcd',
      '--divider': mix(86, '#ffffff'),
      '--chip': mix(88, '#ffffff')
    };
    for (const [name, value] of Object.entries(values)) root.style.setProperty(name, value);
  }

  private isDarkColor(hex: string): boolean {
    const [r, g, b] = this.hexToRgb(hex).split(',').map(part => {
      const channel = Number(part) / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.18;
  }

  applyLanguageFont(lang: 'ar' | 'en', settingsOverride?: StorefrontSettings) {
    if (typeof document === 'undefined') return;
    const settings = settingsOverride || this.settings();
    const root = document.documentElement;
    const enFont = settings.storeLayout?.fontFamilyEn?.trim();
    const arFont = settings.fontFamily?.trim();
    const chosen = lang === 'en' && enFont ? enFont : (arFont || enFont);
    if (chosen) {
      const fallbackStack = lang === 'en'
        ? '"Inter", "Cairo", system-ui, -apple-system, sans-serif'
        : '"Cairo", "Tajawal", "Almarai", system-ui, -apple-system, sans-serif';
      const fontVal = `"${chosen}", ${fallbackStack}`;
      root.style.setProperty('--font-family-base', fontVal);
      document.body.style.fontFamily = fontVal;
    }
  }

  applyTheme(settings: StorefrontSettings) {
    this.applyCssThemeVariables(settings);
    if (typeof document === 'undefined') return;
    const platform = isPlatformContext();
    const name = platform ? 'Mecart' : (settings.restaurantName || 'المتجر');
    const title = platform ? 'Mecart — إدارة المتاجر' : (window.location.pathname.startsWith('/admin') ? 'إدارة ' + name : (settings.seoTitle || name));
    const description = platform ? 'إدارة المتاجر والعملاء والبيانات من مساحة عمل واحدة.' : (settings.seoDescription || settings.description || 'تسوق منتجات ' + name);
    const keywords = settings.seoKeywords || name;
    document.title = title;
    for (const [key, content] of Object.entries({ title, description, author: name, keywords, 'twitter:title': title, 'twitter:description': description })) {
      document.querySelector('meta[name="' + key + '"]')?.setAttribute('content', content);
    }
    for (const [key, content] of Object.entries({ 'og:title': title, 'og:site_name': name, 'og:description': description })) {
      document.querySelector('meta[property="' + key + '"]')?.setAttribute('content', content);
    }
    const iconUrl = platform ? '/favicon.png' : (settings.faviconUrl || settings.logoUrl || '/assets/images/branding/store-mark.svg');
    for (const rel of ['icon', 'shortcut icon', 'apple-touch-icon']) {
      let link = document.querySelector(`link[rel="${rel}"]`) as HTMLLinkElement | null;
      if (!link) {
        link = document.createElement('link');
        link.rel = rel;
        document.head.appendChild(link);
      }
      link.href = iconUrl;
      link.removeAttribute('type');
    }

    if (settings.googleSiteVerification) {
      let gsv = document.querySelector('meta[name="google-site-verification"]');
      if (!gsv) {
        gsv = document.createElement('meta');
        gsv.setAttribute('name', 'google-site-verification');
        document.head.appendChild(gsv);
      }
      gsv.setAttribute('content', settings.googleSiteVerification);
    }

    if (settings.googleAnalyticsId && !document.getElementById('ga-script')) {
      const s = document.createElement('script');
      s.id = 'ga-script';
      s.async = true;
      s.src = `https://www.googletagmanager.com/gtag/js?id=${settings.googleAnalyticsId}`;
      document.head.appendChild(s);

      const inline = document.createElement('script');
      inline.id = 'ga-inline';
      inline.innerHTML = `window.dataLayer = window.dataLayer || []; function gtag(){dataLayer.push(arguments);} gtag('js', new Date()); gtag('config', '${settings.googleAnalyticsId}');`;
      document.head.appendChild(inline);
    }
  }
}
