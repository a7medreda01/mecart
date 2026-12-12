import { CommonModule } from '@angular/common';
import { Component, Input, ViewEncapsulation, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HomeSection } from '../../../../core/models/store-layout';
import { StorefrontSettings } from '../../../../core/models/models';
import { LanguageService } from '../../../../core/services/language.service';
import { ImageRevealDirective } from '../../../../shared/directives/image-reveal.directive';
import { ScrollAnimateDirective } from '../../../../shared/directives/scroll-animate.directive';
import { ImageUrlPipe } from '../../../../shared/pipes/image-url.pipe';

@Component({
  selector: 'app-section-classic-hero',
  encapsulation: ViewEncapsulation.None,
  standalone: true,
  imports: [CommonModule, RouterLink, ImageUrlPipe, ImageRevealDirective, ScrollAnimateDirective],
  template: `
<section class="classic-hero-banner-section">
  @let hasHeroMedia = !!(s.imageUrl || s.mobileImageUrl);
  <div class="luxury-hero-card" [class.is-hero-loading]="hasHeroMedia && !heroImgLoaded()" appScrollAnimate [style.--hero-text-color]="settings.heroTextColor || '#FFFFFF'">
    @if (hasHeroMedia && !heroImgLoaded()) {
      <div class="hero-shimmer-placeholder" aria-hidden="true">
        <div class="hero-shimmer-lines">
          <span class="shimmer-title"></span>
          <span class="shimmer-sub"></span>
          <span class="shimmer-btn"></span>
        </div>
      </div>
    }
    @if (hasHeroMedia) {
      <picture>
        @if (s.mobileImageUrl) { <source media="(max-width: 767px)" [srcset]="s.mobileImageUrl | imageUrl:'banner'"> }
        <img appImageReveal
          [src]="(s.imageUrl || s.mobileImageUrl) | imageUrl:'banner'"
          [alt]="titleText() || settings.restaurantName || 'متجر إلكتروني'"
          class="hero-bg-img"
          (load)="heroImgLoaded.set(true)"
          (error)="heroImgLoaded.set(true)"
          fetchpriority="high" />
      </picture>
    }
    <div class="hero-content-overlay">
      <div class="hero-texts" [class.is-english]="!lang.isRtl()">
        @if (titleText()) {
          <h2 class="hero-title">
            <span class="gold-text">{{ titleText() }}</span>
          </h2>
        }
        @if (subtitleText()) {
          <p class="hero-subtitle">{{ subtitleText() }}</p>
        }
        @if (btnText()) {
          <a [routerLink]="path()" [queryParams]="queryParams()" queryParamsHandling="merge" class="btn-hero-cta">
            <span>{{ btnText() }}</span>
            <i class="bi" [class.bi-arrow-left]="lang.isRtl()" [class.bi-arrow-right]="!lang.isRtl()"></i>
          </a>
        }
      </div>
    </div>
  </div>
</section>`,
  styles: [`
.classic-hero-banner-section {
  width: 100%;
  margin: 0;
  padding: 0;
  touch-action: pan-y;
}
@media (min-width: 768px) {
  .classic-hero-banner-section {
    width: calc(100% - 32px);
    max-width: 1280px;
    margin: 16px auto 0;
  }
}
.classic-hero-banner-section .luxury-hero-card {
  position: relative;
  width: 100%;
  height: 205px;
  border-radius: 0 0 var(--radius-card, 22px) var(--radius-card, 22px);
  overflow: hidden;
  box-shadow: 0 6px 20px rgba(13, 43, 69, 0.08);
  background: var(--surface, #f1f5f9);
  touch-action: pan-y;
}
@media (min-width: 768px) {
  .classic-hero-banner-section .luxury-hero-card {
    border-radius: var(--radius-card, 22px);
    height: 330px;
  }
}
@media (min-width: 1200px) {
  .classic-hero-banner-section .luxury-hero-card {
    height: 360px;
  }
}
.classic-hero-banner-section .luxury-hero-card.is-hero-loading .hero-content-overlay {
  opacity: 0;
  pointer-events: none;
}
.classic-hero-banner-section .hero-content-overlay {
  transition: opacity 0.28s ease;
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  padding: 16px 20px;
  direction: rtl;
  touch-action: pan-y;
  background: linear-gradient(270deg, rgba(13, 43, 69, 0.85) 0%, rgba(13, 43, 69, 0.4) 50%, transparent 100%);
}
@media (min-width: 769px) {
  .classic-hero-banner-section .hero-content-overlay {
    padding: 30px 45px;
    background: linear-gradient(270deg, rgba(13, 43, 69, 0.88) 0%, rgba(13, 43, 69, 0.45) 45%, transparent 80%);
  }
}
.classic-hero-banner-section .hero-shimmer-placeholder {
  position: absolute;
  inset: 0;
  z-index: 3;
  display: flex;
  align-items: center;
  padding: 20px 24px;
  background: linear-gradient(
    90deg,
    color-mix(in srgb, var(--primary-color, #94a3b8) 6%, var(--card-bg, #ffffff)) 25%,
    color-mix(in srgb, var(--primary-color, #94a3b8) 14%, var(--card-bg, #ffffff)) 50%,
    color-mix(in srgb, var(--primary-color, #94a3b8) 6%, var(--card-bg, #ffffff)) 75%
  );
  background-size: 200% 100%;
  animation: classicHeroBannerShimmer 1.4s infinite linear;
}
.classic-hero-banner-section .hero-shimmer-lines {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: min(320px, 65%);
}
.classic-hero-banner-section .hero-shimmer-lines span {
  display: block;
  border-radius: 999px;
  background: color-mix(in srgb, var(--primary-color, #64748b) 14%, transparent);
}
.classic-hero-banner-section .hero-shimmer-lines .shimmer-title { height: 22px; width: 78%; }
.classic-hero-banner-section .hero-shimmer-lines .shimmer-sub { height: 14px; width: 100%; }
.classic-hero-banner-section .hero-shimmer-lines .shimmer-btn { height: 34px; width: 120px; margin-top: 4px; }
.classic-hero-banner-section .hero-bg-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center left;
  pointer-events: none;
  user-select: none;
  -webkit-user-drag: none;
}
.classic-hero-banner-section .hero-texts {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 5px;
  max-width: 62%;
  z-index: 2;
}
.classic-hero-banner-section .hero-texts.is-english {
  direction: ltr;
  align-items: flex-end;
  text-align: right;
}
.classic-hero-banner-section .hero-texts.is-english .hero-title,
.classic-hero-banner-section .hero-texts.is-english .hero-subtitle {
  text-align: right;
}
@media (max-width: 380px) {
  .classic-hero-banner-section .hero-texts { max-width: 70%; }
}
@media (min-width: 769px) {
  .classic-hero-banner-section .hero-texts { max-width: 480px; gap: 10px; }
}
.classic-hero-banner-section .hero-title {
  display: flex;
  flex-direction: column;
  font-size: 1.35rem;
  font-weight: 900;
  line-height: 1.25;
  margin: 0;
}
@media (min-width: 576px) {
  .classic-hero-banner-section .hero-title { font-size: 1.65rem; }
}
@media (min-width: 769px) {
  .classic-hero-banner-section .hero-title { font-size: 2.25rem; line-height: 1.2; }
}
.classic-hero-banner-section .hero-title .gold-text {
  color: #f7b731;
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.5);
}
.classic-hero-banner-section .hero-subtitle {
  font-size: 0.82rem;
  font-weight: 600;
  color: #e2e8f0;
  margin: 0;
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.6);
}
@media (min-width: 769px) {
  .classic-hero-banner-section .hero-subtitle { font-size: 1.05rem; font-weight: 700; }
}
.classic-hero-banner-section .btn-hero-cta {
  background: var(--btn-primary-bg, var(--primary-color, #0a3d62));
  color: var(--btn-primary-text, #ffffff);
  font-size: 0.82rem;
  font-weight: 800;
  padding: 0.42rem 1.15rem;
  border-radius: var(--radius-control, 12px);
  text-decoration: none;
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  box-shadow: 0 4px 14px color-mix(in srgb, var(--btn-primary-bg, var(--primary-color, #0a3d62)) 32%, transparent);
  margin-top: 4px;
  transition: transform 0.2s ease, box-shadow 0.2s ease, filter 0.2s ease;
}
@media (min-width: 769px) {
  .classic-hero-banner-section .btn-hero-cta {
    font-size: 0.95rem;
    padding: 0.6rem 1.6rem;
    margin-top: 8px;
  }
}
.classic-hero-banner-section .btn-hero-cta:hover {
  transform: scale(1.04);
  filter: brightness(0.95);
  box-shadow: 0 6px 18px color-mix(in srgb, var(--btn-primary-bg, var(--primary-color, #0a3d62)) 42%, transparent);
}
@keyframes classicHeroBannerShimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}
`]
})
export class SectionClassicHeroComponent {
  @Input() s!: HomeSection;
  @Input() settings!: StorefrontSettings;
  readonly lang = inject(LanguageService);
  heroImgLoaded = signal(false);

  titleText(): string {
    const ar = (this.s.title || '').trim();
    const en = (this.s.titleEn || '').trim();
    if (!ar && !en) {
      return this.lang.text(this.settings?.restaurantName || '', this.settings?.storeLayout?.homeTitleEn || this.settings?.restaurantName || '');
    }
    return this.lang.text(ar, en || ar);
  }

  subtitleText(): string {
    const ar = (this.s.subtitle || '').trim();
    const en = (this.s.subtitleEn || '').trim();
    return this.lang.text(ar, en || ar);
  }

  btnText(): string {
    const ar = (this.s.buttonText || '').trim();
    const en = (this.s.buttonTextEn || '').trim();
    return this.lang.text(ar, en || ar);
  }

  path(): string {
    return (this.s.link || '/menu').split('?')[0] || '/menu';
  }

  queryParams(): Record<string, any> {
    const queryStr = (this.s.link || '').split('?')[1] || '';
    const q: Record<string, any> = {
      page: null,
      search: null,
      product: null,
      category: null,
      sort: null,
      ...Object.fromEntries(new URLSearchParams(queryStr))
    };
    if (this.path() === '/menu') {
      if (this.s.source === 'category' && this.s.categoryId) q['category'] = this.s.categoryId;
      if (['latest', 'offers', 'bestsellers'].includes(this.s.source || '') && !q['sort']) {
        q['sort'] = this.s.source;
      }
    }
    return q;
  }
}
