import type { HomeSection } from '../../app/core/models/store-layout';

/** Public contract of a MeCart theme. Anything outside these types is not part of the API. */
export interface LocalizedText {
  ar: string;
  en: string;
}

/** Store identity values a theme suggests. Applied only when the merchant asks for them. */
export interface ThemePreset {
  primaryColor?: string;
  secondaryColor?: string;
  accentColor?: string;
  surfaceColor?: string;
  cardBgColor?: string;
  borderColor?: string;
  textColor?: string;
  navbarBgColor?: string;
  navbarTextColor?: string;
  footerBgColor?: string;
  footerTextColor?: string;
  btnPrimaryBg?: string;
  btnPrimaryText?: string;
  fontFamily?: string;
  borderRadius?: string;
  buttonBorderRadius?: string;
  productCardBorderRadius?: string;
  searchBorderRadius?: string;
  cardShadowStyle?: 'none' | 'soft' | 'medium' | 'strong';
}

/** theme.json */
export interface ThemeManifest {
  id: string;
  version: string;
  engine: string;
  name: LocalizedText;
  description: LocalizedText;
  author: { name: string; url?: string };
  categories: string[];
  /** Bootstrap Icons class shown in the theme picker. */
  icon: string;
  preset: ThemePreset;
}

/** One entry of templates/home.json. Store specific ids (products, categories) are not allowed. */
export type ThemeSectionTemplate = Partial<Omit<HomeSection, 'id' | 'productIds' | 'categoryId'>> &
  Pick<HomeSection, 'kind'>;

/** Lazily loaded part of a theme, generated from its folder. */
export interface ThemeAssets {
  css: string;
  home: ThemeSectionTemplate[];
}

export interface ThemeEntry {
  manifest: ThemeManifest;
  load: () => Promise<ThemeAssets>;
}
