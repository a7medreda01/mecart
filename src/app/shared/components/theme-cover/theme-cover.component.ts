import { Component, Input } from '@angular/core';
import { StoreTheme } from '../../../core/models/store-theme';

/**
 * Cover of a theme. Uses the uploaded image when there is one, otherwise draws a small
 * storefront from the theme's own settings (colors, radii, font, card and category style).
 */
@Component({
  selector: 'app-theme-cover',
  standalone: true,
  template: `
    @if (theme.coverUrl) {
      <img [src]="theme.coverUrl" [alt]="theme.nameAr" loading="lazy">
    } @else {
      @let l = theme.look;
      <div class="shop" aria-hidden="true" [style.background]="l.surfaceColor" [style.font-family]="l.fontFamily">
        <div class="nav" [style.background]="l.navbarBgColor" [style.color]="l.navbarTextColor" [style.border-color]="l.borderColor">
          <b>{{ theme.nameAr }}</b>
          <span class="search" [style.border-radius]="l.searchBorderRadius"></span>
          <i class="bi bi-bag"></i>
        </div>
        <div class="hero" [style.background]="l.primaryColor" [style.border-radius]="l.borderRadius">
          <span class="line wide"></span><span class="line"></span>
          <span class="cta" [style.background]="l.accentColor" [style.border-radius]="l.buttonBorderRadius"></span>
        </div>
        <div [class]="'cats ' + (l.layout.categoryStyle || 'default')">
          @for (i of [1, 2, 3, 4]; track i) {
            <span [style.background]="l.cardBgColor" [style.border-color]="l.borderColor"></span>
          }
        </div>
        <div [class]="'cards ' + (l.layout.cardLayout || 'vertical')">
          @for (i of cards(); track i) {
            <div class="card" [class.outlined]="l.layout.productCardStyle === 'bordered'" [class.bare]="l.layout.productCardStyle === 'minimal'"
              [style.background]="l.cardBgColor" [style.border-color]="l.borderColor" [style.border-radius]="l.productCardBorderRadius">
              <span [class]="'img ' + (l.layout.cardImageAspect || 'square')" [style.background]="l.secondaryColor"></span>
              <span class="info">
                <span class="line dark" [style.background]="l.primaryColor"></span>
                <span class="btn" [style.background]="l.btnPrimaryBg" [style.border-radius]="l.buttonBorderRadius"></span>
              </span>
            </div>
          }
        </div>
      </div>
    }
  `,
  styles: [`
    :host { display: block; aspect-ratio: 4 / 3; overflow: hidden; }
    img { width: 100%; height: 100%; object-fit: cover; }
    .shop { height: 100%; display: flex; flex-direction: column; gap: 7px; padding-bottom: 8px; overflow: hidden; }
    .nav { display: flex; align-items: center; gap: 8px; padding: 6px 10px; border-bottom: 1px solid; font-size: 0.72rem; }
    .search { flex: 1; height: 10px; background: currentColor; opacity: 0.14; }
    .hero { margin-inline: 10px; padding: 10px; display: flex; flex-direction: column; gap: 5px; flex-shrink: 0; }
    .line { display: block; height: 4px; width: 38%; border-radius: 4px; background: #fff; opacity: 0.6; }
    .line.wide { width: 62%; height: 6px; opacity: 0.95; }
    .line.dark { width: 80%; opacity: 0.7; }
    .cta { width: 44px; height: 11px; margin-top: 2px; }
    .cats { display: flex; justify-content: center; gap: 7px; flex-shrink: 0; }
    .cats span { width: 36px; height: 22px; border: 1px solid; border-radius: 5px; }
    .cats.circles span { width: 26px; height: 26px; border-radius: 50%; }
    .cats.chips span { width: 40px; height: 13px; border-radius: 20px; }
    .cats.tiles span { width: 44px; height: 30px; }
    .cards { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 6px; padding-inline: 10px; }
    .card { display: flex; flex-direction: column; gap: 4px; padding: 4px; box-shadow: 0 2px 6px rgba(0,0,0,.08); overflow: hidden; }
    .card.outlined { border: 1px solid; box-shadow: none; }
    .card.bare { background: transparent !important; box-shadow: none; padding: 0; }
    .img { display: block; aspect-ratio: 1; opacity: 0.35; border-radius: inherit; }
    .img.portrait { aspect-ratio: 3 / 4; }
    .img.landscape { aspect-ratio: 4 / 3; }
    .info { display: flex; flex-direction: column; gap: 4px; }
    .btn { display: block; height: 9px; width: 45%; align-self: flex-end; }
    .cards.horizontal { grid-auto-flow: row; grid-template-columns: repeat(2, 1fr); }
    .horizontal .card { flex-direction: row; align-items: center; }
    .horizontal .img { width: 34px; flex-shrink: 0; }
    .horizontal .info { flex: 1; }
    .centered .info { align-items: center; }
    .centered .btn { width: 100%; align-self: stretch; }
  `]
})
export class ThemeCoverComponent {
  @Input({ required: true }) theme!: StoreTheme;

  cards(): number[] {
    const layout = this.theme.look.layout;
    const count = layout.cardLayout !== 'horizontal' && layout.desktopColumns === 3 ? 3 : 4;
    return Array.from({ length: count }, (_, i) => i);
  }
}
