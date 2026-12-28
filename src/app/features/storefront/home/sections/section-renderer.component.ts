import { Component, EventEmitter, Input, Output, ViewEncapsulation } from '@angular/core';
import { HomeSection } from '../../../../core/models/store-layout';
import { Product, StorefrontSettings } from '../../../../core/models/models';
import { SectionBannerComponent } from './section-banner.component';
import { SectionBrandsComponent } from './section-brands.component';
import { SectionCategoriesGridComponent } from './section-categories-grid.component';
import { SectionCategoriesComponent } from './section-categories.component';
import { SectionClassicHeroComponent } from './section-classic-hero.component';
import { SectionCountdownComponent } from './section-countdown.component';
import { SectionCtaFullComponent } from './section-cta-full.component';
import { SectionFeaturesComponent } from './section-features.component';
import { SectionHeroSliderComponent } from './section-hero-slider.component';
import { SectionHeroComponent } from './section-hero.component';
import { SectionMarkdownComponent } from './section-markdown.component';
import { SectionNewsletterComponent } from './section-newsletter.component';
import { SectionProductCarouselComponent } from './section-product-carousel.component';
import { SectionProductsComponent } from './section-products.component';
import { SectionStatsComponent } from './section-stats.component';
import { SectionTestimonialsComponent } from './section-testimonials.component';
import { SectionVideoCarouselComponent } from './section-video-carousel.component';
import { SectionVideoComponent } from './section-video.component';

/**
 * The only place that maps a section kind to its component. Every theme renders through it.
 * The host uses `display: contents` so theme grids keep laying out the section elements directly.
 */
@Component({
  selector: 'app-section-renderer',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  imports: [
    SectionBannerComponent, SectionBrandsComponent, SectionCategoriesGridComponent, SectionCategoriesComponent,
    SectionClassicHeroComponent, SectionCountdownComponent, SectionCtaFullComponent, SectionFeaturesComponent,
    SectionHeroSliderComponent, SectionHeroComponent, SectionMarkdownComponent, SectionNewsletterComponent,
    SectionProductCarouselComponent, SectionProductsComponent, SectionStatsComponent, SectionTestimonialsComponent,
    SectionVideoCarouselComponent, SectionVideoComponent,
  ],
  styles: ['app-section-renderer { display: contents; }'],
  template: `
    @switch (s.kind) {
      @case ('classic_hero') { <app-section-classic-hero [s]="s" [settings]="settings" /> }
      @case ('hero') { <app-section-hero [s]="s" [settings]="settings" /> }
      @case ('hero_slider') { <app-section-hero-slider [s]="s" [settings]="settings" /> }
      @case ('products') { <app-section-products [s]="s" [settings]="settings" [products]="products" [isFirst]="isFirst" (selectProduct)="selectProduct.emit($event)" /> }
      @case ('product_carousel') { <app-section-product-carousel [s]="s" [settings]="settings" [products]="products" (selectProduct)="selectProduct.emit($event)" /> }
      @case ('banner') { <app-section-banner [s]="s" [settings]="settings" [products]="products" (selectProduct)="selectProduct.emit($event)" /> }
      @case ('features') { <app-section-features [s]="s" [settings]="settings" /> }
      @case ('brands') { <app-section-brands [s]="s" [settings]="settings" /> }
      @case ('categories') { <app-section-categories [s]="s" [settings]="settings" /> }
      @case ('categories_grid') { <app-section-categories-grid [s]="s" [settings]="settings" /> }
      @case ('testimonials') { <app-section-testimonials [s]="s" [settings]="settings" /> }
      @case ('countdown') { <app-section-countdown [s]="s" [settings]="settings" /> }
      @case ('newsletter') { <app-section-newsletter [s]="s" [settings]="settings" /> }
      @case ('stats') { <app-section-stats [s]="s" [settings]="settings" /> }
      @case ('cta_full') { <app-section-cta-full [s]="s" [settings]="settings" /> }
      @case ('video') { <app-section-video [s]="s" [settings]="settings" /> }
      @case ('video_carousel') { <app-section-video-carousel [s]="s" [settings]="settings" /> }
      @case ('markdown') { <app-section-markdown [s]="s" [settings]="settings" /> }
    }
  `,
})
export class SectionRendererComponent {
  @Input({ required: true }) s!: HomeSection;
  @Input({ required: true }) settings!: StorefrontSettings;
  @Input() products: Product[] = [];
  @Input() isFirst = false;
  @Output() readonly selectProduct = new EventEmitter<Product>();
}
