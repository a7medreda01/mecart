import { StoreLayout } from './store-layout';
import { StorefrontSettings } from './models';

/** Appearance-only settings of a theme (no store content). */
export type ThemeLook = Partial<Pick<StorefrontSettings,
  'primaryColor' | 'secondaryColor' | 'accentColor' | 'surfaceColor' | 'cardBgColor' | 'borderColor' |
  'navbarBgColor' | 'navbarTextColor' | 'footerBgColor' | 'footerTextColor' | 'btnPrimaryBg' | 'btnPrimaryText' |
  'fontFamily' | 'borderRadius' | 'buttonBorderRadius' | 'navbarBorderRadius' | 'productCardBorderRadius' |
  'searchBorderRadius' | 'cardShadowStyle'>> & { layout: Partial<StoreLayout> };

export interface StoreTheme {
  id: number;
  slug: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  category: string;
  coverUrl?: string | null;
  isPublished: boolean;
  sortOrder: number;
  look: ThemeLook;
}

/** Settings as they would look with the theme applied (empty values keep the store's own). */
export function mergeThemeLook(settings: StorefrontSettings, look: ThemeLook): StorefrontSettings {
  const { layout, ...colors } = look;
  const overrides = Object.fromEntries(Object.entries(colors).filter(([, value]) => value != null));
  return {
    ...settings,
    ...overrides,
    showHeroBanner: settings.showHeroBanner || !!layout.sections?.some(s => s.kind === 'hero'),
    storeLayout: { ...settings.storeLayout!, ...layout, themeBanners: {} }
  };
}

const PREVIEW_KEY = 'mecart.previewTheme';

/** Slug of the theme being previewed in this tab, from ?previewTheme= (kept while browsing). */
export function previewThemeSlug(): string {
  if (typeof window === 'undefined') return '';
  const fromUrl = new URLSearchParams(window.location.search).get('previewTheme');
  if (fromUrl && /^[a-z0-9-]{1,60}$/.test(fromUrl)) sessionStorage.setItem(PREVIEW_KEY, fromUrl);
  return window.location.pathname.startsWith('/admin') ? '' : sessionStorage.getItem(PREVIEW_KEY) || '';
}

export function endThemePreview() {
  sessionStorage.removeItem(PREVIEW_KEY);
  const url = new URL(window.location.href);
  url.searchParams.delete('previewTheme');
  window.location.replace(url.toString());
}
