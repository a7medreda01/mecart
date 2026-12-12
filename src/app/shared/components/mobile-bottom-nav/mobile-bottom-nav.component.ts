import { Component, inject, signal, HostListener, OnInit, OnDestroy, NgZone } from '@angular/core';
import { RouterModule } from '@angular/router';
import { CartService } from '../../../core/services/cart.service';
import { SettingsService } from '../../../core/services/settings.service';
import { LanguageService } from '../../../core/services/language.service';

@Component({
  selector: 'app-mobile-bottom-nav', standalone: true, imports: [RouterModule],
  template: `
    @if (settings.settings().showMobileBottomNav !== false && settings.settings().storeLayout?.showMobileBottomNav !== false) {
      <nav class="store-bottom-nav" [class.compact]="compact()" [class.on-dark]="isOverDark()" [style.grid-template-columns]="'repeat(' + (2 + (settings.settings().storeLayout?.onlineOrdering !== false ? 1 : 0) + (settings.settings().storeLayout?.showOrdersPage !== false && settings.settings().storeLayout?.onlineOrdering !== false ? 1 : 0)) + ',minmax(0,1fr))'" [attr.aria-label]="language.text('التنقل في المتجر', 'Store Navigation')">
        <a routerLink="/" routerLinkActive="active" ariaCurrentWhenActive="page" [routerLinkActiveOptions]="{exact: true}"><i class="bi bi-house-door" aria-hidden="true"></i><span>{{ language.text('الرئيسية', 'Home') }}</span></a>
        <a routerLink="/menu" routerLinkActive="active" ariaCurrentWhenActive="page"><i class="bi bi-grid" aria-hidden="true"></i><span>{{ language.text(settings.settings().labelProducts || 'المنتجات', 'Products') }}</span></a>
        @if(settings.settings().storeLayout?.onlineOrdering !== false){<button type="button" [class.cart-bump]="cart.cartBumped()" (click)="cart.toggleDrawer()" [attr.aria-label]="language.text('السلة، ' + cart.totalItemsCount() + ' منتج', 'Cart, ' + cart.totalItemsCount() + ' items')"><span class="cart-icon"><i class="bi bi-bag" aria-hidden="true"></i>@if(cart.totalItemsCount() && settings.settings().showCartBadge !== false) { <b>{{cart.totalItemsCount()}}</b> }</span><span>{{ language.text(settings.settings().labelCart || 'السلة', 'Cart') }}</span></button>}
        @if(settings.settings().storeLayout?.showOrdersPage !== false && settings.settings().storeLayout?.onlineOrdering !== false){<a routerLink="/account" routerLinkActive="active" ariaCurrentWhenActive="page"><i class="bi bi-person" aria-hidden="true"></i><span>{{ language.text(settings.settings().labelOrders || 'حسابي', 'Account') }}</span></a>}
      </nav>
    }
  `,
  styles: [`
    :host { display: none; }
    @media(max-width: 767px) {
      :host { display: block; }
      .store-bottom-nav {
        position: fixed;
        z-index: 1040;
        inset-inline: 12px;
        margin-inline: auto;
        width: calc(100% - 24px);
        max-width: 460px;
        bottom: max(12px, env(safe-area-inset-bottom));
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        min-height: 56px;
        padding: 4px 6px;
        overflow: hidden;
        isolation: isolate;
        border: 1px solid rgba(255, 255, 255, 0.54);
        border-radius: 999px;
        background: linear-gradient(
          180deg,
          color-mix(in srgb, var(--navbar-bg, #ffffff) 52%, transparent) 0%,
          color-mix(in srgb, var(--navbar-bg, #ffffff) 34%, transparent) 100%
        );
        backdrop-filter: blur(24px) saturate(210%) contrast(1.04);
        -webkit-backdrop-filter: blur(24px) saturate(210%) contrast(1.04);
        color: var(--navbar-text, #0f172a);
        box-shadow:
          0 12px 32px rgba(15, 23, 42, 0.14),
          0 2px 8px rgba(15, 23, 42, 0.06),
          inset 0 1.5px 0 rgba(255, 255, 255, 0.78),
          inset 0 -1px 0 rgba(255, 255, 255, 0.30),
          inset 0 0 18px rgba(255, 255, 255, 0.18);
        will-change: max-width, padding, min-height;
        transition: max-width .38s cubic-bezier(0.22, 1, 0.36, 1), padding .32s cubic-bezier(0.22, 1, 0.36, 1), min-height .32s cubic-bezier(0.22, 1, 0.36, 1), background .28s ease;
      }
      .store-bottom-nav::before {
        content: '';
        position: absolute;
        inset: 0;
        border-radius: inherit;
        background: linear-gradient(180deg, rgba(255, 255, 255, 0.34) 0%, rgba(255, 255, 255, 0) 55%);
        pointer-events: none;
        z-index: 0;
      }
      a, button {
        position: relative;
        z-index: 1;
        display: flex;
        flex-direction: column;
        justify-content: center;
        align-items: center;
        gap: 3px;
        min-height: 46px;
        min-width: 0;
        padding: 4px 2px;
        border: 0;
        background: none;
        border-radius: 999px;
        color: #0f172a;
        text-decoration: none;
        font-size: .73rem;
        font-weight: 700;
        line-height: 1.25;
        transition: min-height .32s cubic-bezier(0.22, 1, 0.36, 1), gap .28s ease, padding .28s ease, background-color .22s ease, box-shadow .22s ease, color .2s ease;
      }
      .store-bottom-nav.on-dark a,
      .store-bottom-nav.on-dark button {
        color: rgba(255, 255, 255, 0.92);
      }
      .store-bottom-nav.on-dark a.active {
        background: rgba(255, 255, 255, 0.22);
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.45);
        color: #ffffff;
      }
      a > span:not(.cart-icon),
      button > span:not(.cart-icon) {
        display: block;
        max-height: 18px;
        opacity: 1;
        transform: translateY(0) scale(1);
        overflow: hidden;
        white-space: nowrap;
        transition: max-height .3s cubic-bezier(0.22, 1, 0.36, 1), opacity .22s ease, transform .28s cubic-bezier(0.22, 1, 0.36, 1);
      }
      .store-bottom-nav.compact {
        max-width: 260px;
        min-height: 46px;
        padding: 3px 6px;
        background: linear-gradient(
          180deg,
          color-mix(in srgb, var(--navbar-bg, #ffffff) 48%, transparent) 0%,
          color-mix(in srgb, var(--navbar-bg, #ffffff) 30%, transparent) 100%
        );
      }
      .store-bottom-nav.compact a,
      .store-bottom-nav.compact button {
        min-height: 38px;
        padding: 2px;
        gap: 0;
      }
      .store-bottom-nav.compact a > span:not(.cart-icon),
      .store-bottom-nav.compact button > span:not(.cart-icon) {
        max-height: 0;
        opacity: 0;
        transform: translateY(4px) scale(0.82);
        pointer-events: none;
      }
      .store-bottom-nav.compact i {
        font-size: 20px;
      }
      @media(prefers-reduced-motion:reduce) {
        .store-bottom-nav, a, button, a > span:not(.cart-icon), button > span:not(.cart-icon), i { transition: none; }
      }
      a.active {
        background: color-mix(in srgb, var(--primary-color, #0a3d62) 14%, rgba(255, 255, 255, 0.44));
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.72), 0 2px 8px rgba(15, 23, 42, 0.06);
        color: var(--primary-color, #0a3d62);
        font-weight: 800;
      }
      i { font-size: 19px; line-height: 1; transition: font-size .28s cubic-bezier(0.22, 1, 0.36, 1); }
      .cart-icon { position: relative; display: inline-flex; align-items: center; justify-content: center; transition: transform .28s cubic-bezier(0.22, 1, 0.36, 1); }
      button.cart-bump .cart-icon { animation: bottomCartBump 0.55s cubic-bezier(0.22, 1, 0.36, 1); }
      b { position: absolute; top: -7px; inset-inline-end: -11px; min-width: 17px; height: 17px; padding-inline: 4px; border-radius: 999px; background: #dc2626; color: #fff; font-size: 10px; line-height: 15px; text-align: center; border: 1.5px solid #fff; transition: transform 0.25s cubic-bezier(0.22, 1, 0.36, 1); }
      b.cart-badge-pop { animation: bottomBadgePop 0.45s cubic-bezier(0.22, 1, 0.36, 1); }
      @keyframes bottomCartBump {
        0% { transform: scale(1); }
        35% { transform: scale(1.24) translateY(-2px); }
        65% { transform: scale(0.94); }
        100% { transform: scale(1); }
      }
      @keyframes bottomBadgePop {
        0% { transform: scale(0.75); }
        50% { transform: scale(1.38); }
        100% { transform: scale(1); }
      }
    }
  `]
})
export class MobileBottomNavComponent implements OnInit, OnDestroy {
  readonly compact = signal(false);
  readonly isOverDark = signal(false);
  private lastScrollY = 0;
  private rafId: number | null = null;
  private readonly ngZone = inject(NgZone);

  ngOnInit() {
    if (typeof window !== 'undefined') {
      setTimeout(() => this.scheduleBackgroundCheck(), 120);
    }
  }

  ngOnDestroy() {
    if (this.rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.rafId);
    }
  }

  @HostListener('window:resize')
  onResize() {
    this.scheduleBackgroundCheck();
  }

  @HostListener('window:scroll') onScroll() {
    const y = Math.max(0, window.scrollY);
    if (y < 28) {
      this.compact.set(false);
      this.lastScrollY = y;
      this.scheduleBackgroundCheck();
      return;
    }
    const delta = y - this.lastScrollY;
    if (delta > 14) {
      this.compact.set(true);
      this.lastScrollY = y;
    } else if (delta < -14) {
      this.compact.set(false);
      this.lastScrollY = y;
    }
    this.scheduleBackgroundCheck();
  }

  private scheduleBackgroundCheck() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (this.rafId !== null) return;
    this.ngZone.runOutsideAngular(() => {
      this.rafId = requestAnimationFrame(() => {
        this.rafId = null;
        const dark = this.detectDarkBackdrop();
        if (dark !== this.isOverDark()) {
          this.ngZone.run(() => this.isOverDark.set(dark));
        }
      });
    });
  }

  private detectDarkBackdrop(): boolean {
    const nav = document.querySelector('.store-bottom-nav') as HTMLElement | null;
    if (!nav) return false;
    const rect = nav.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return false;
    const y = Math.min(window.innerHeight - 2, Math.max(2, rect.top + rect.height / 2));
    const x = Math.min(window.innerWidth - 2, Math.max(2, rect.left + rect.width / 2));
    const stack = document.elementsFromPoint(x, y);
    for (const el of stack) {
      if (el === nav || nav.contains(el)) continue;
      if (el.tagName === 'HTML') break;
      const style = window.getComputedStyle(el);
      const bgColor = this.parseRgb(style.backgroundColor);
      if (bgColor && bgColor.a > 0.25) {
        const lum = (0.299 * bgColor.r + 0.587 * bgColor.g + 0.114 * bgColor.b) / 255;
        return lum < 0.48;
      }
      if (style.backgroundImage && style.backgroundImage !== 'none') {
        const gradMatch = style.backgroundImage.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
        if (gradMatch) {
          const lum = (0.299 * +gradMatch[1] + 0.587 * +gradMatch[2] + 0.114 * +gradMatch[3]) / 255;
          return lum < 0.48;
        }
      }
    }
    return false;
  }

  private parseRgb(color: string): { r: number; g: number; b: number; a: number } | null {
    const match = color?.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i);
    if (!match) return null;
    return {
      r: Number(match[1]),
      g: Number(match[2]),
      b: Number(match[3]),
      a: match[4] !== undefined ? Number(match[4]) : 1
    };
  }
  readonly cart = inject(CartService);
  readonly settings = inject(SettingsService);
  readonly language = inject(LanguageService);
}
