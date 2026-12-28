import { MarketingPixelsService } from '../../core/services/marketing-pixels.service';
import { Component, inject, signal, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterOutlet, RouterModule, Router, NavigationEnd } from '@angular/router';
import { Subscription, filter } from 'rxjs';
import { HeaderComponent } from '../../shared/components/header/header.component';
import { FooterComponent } from '../../shared/components/footer/footer.component';
import { CartDrawerComponent } from '../../shared/components/cart-drawer/cart-drawer.component';
import { MobileNavDrawerComponent } from '../../shared/components/mobile-nav-drawer/mobile-nav-drawer.component';
import { MobileBottomNavComponent } from '../../shared/components/mobile-bottom-nav/mobile-bottom-nav.component';
import { WhatsAppFabComponent } from '../../shared/components/whatsapp-fab/whatsapp-fab.component';
import { SettingsService } from '../../core/services/settings.service';
import { endThemePreview } from '../../core/models/store-theme';

@Component({
  selector: 'app-storefront-layout',
  standalone: true,
  imports: [CommonModule, RouterOutlet, RouterModule, HeaderComponent, FooterComponent, CartDrawerComponent, MobileNavDrawerComponent, MobileBottomNavComponent, WhatsAppFabComponent],
  template: `
    @if (settingsService.previewTheme(); as preview) {
      <div class="theme-preview-bar" dir="rtl" role="status">
        <span>معاينة ثيم «{{ preview.nameAr }}» — مش محفوظ، والزوار مش شايفينه.</span>
        <button type="button" (click)="endPreview()">إنهاء المعاينة</button>
      </div>
    }
    @if (settingsService.isStoreUnavailable()) {
      <div class="store-unavailable-container" dir="rtl">
        <div class="store-unavailable-card">
          <div class="status-icon-wrap" [class.suspended]="settingsService.storeUnavailableReason() === 'suspended'">
            @if (settingsService.storeUnavailableReason() === 'suspended') {
              <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="10"></circle>
                <line x1="10" y1="15" x2="10" y2="9"></line>
                <line x1="14" y1="15" x2="14" y2="9"></line>
              </svg>
            } @else {
              <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="10"></circle>
                <line x1="12" y1="8" x2="12" y2="12"></line>
                <line x1="12" y1="16" x2="12.01" y2="16"></line>
              </svg>
            }
          </div>

          <div class="badge-pill" [class.suspended]="settingsService.storeUnavailableReason() === 'suspended'">
            {{ settingsService.storeUnavailableReason() === 'suspended' ? 'متجر موقوف مؤقتاً' : 'متجر غير متوفر' }}
          </div>

          <h1 class="unavailable-title">
            {{ settingsService.storeUnavailableReason() === 'suspended' ? 'المتجر غير متاح حالياً' : 'تعذر العثور على هذا المتجر' }}
          </h1>

          @if (settingsService.storeUnavailableName()) {
            <p class="store-identity">متجر: <strong>{{ settingsService.storeUnavailableName() }}</strong></p>
          }

          <p class="unavailable-desc">
            {{ settingsService.storeUnavailableMessage() || 'هذا المتجر غير متاح للزيارة حالياً.' }}
          </p>

          <div class="unavailable-notice">
            @if (settingsService.storeUnavailableReason() === 'suspended') {
              <p>تم إيقاف هذا المتجر مؤقتاً من قِبل إدارة منصة مي كارت. إذا كنت صاحب هذا المتجر، يرجى تسجيل الدخول للوحة التحكم أو التواصل مع إدارة المنصة للمساعدة.</p>
            } @else {
              <p>عذراً، هذا المتجر غير موجود أو قد تم حذفه نهائياً أو تغيير رابطه. يرجى التأكد من صحة الرابط والانتقال لمنصة مي كارت.</p>
            }
          </div>

          <div class="actions-group">
            <a href="https://mecart.app" class="btn-main">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>
                <polyline points="9 22 9 12 15 12 15 22"></polyline>
              </svg>
              الانتقال إلى منصة مي كارت
            </a>
            @if (settingsService.storeUnavailableReason() === 'suspended') {
              <a href="https://mecart.app/admin/login" class="btn-secondary">
                تسجيل دخول صاحب المتجر
              </a>
            }
          </div>

          <div class="support-footer">
            <span>تحتاج إلى مساعدة؟</span>
            <a href="https://wa.me/201148472670" target="_blank" rel="noopener">تواصل مع الدعم الفني عبر واتساب</a>
          </div>
        </div>
      </div>
    } @else {
      <div class="storefront-wrapper" [class.is-showcase-mode]="isShowcaseProductView" [style.background]="hideStoreChrome ? 'var(--surface-color, #ffffff)' : (settingsService.settings().footerBgColor || 'var(--footer-bg, #081827)')">
        @if (!hideStoreChrome) {
          <a class="store-skip-link" [href]="skipLinkHref">تخطي إلى المحتوى</a>
          <app-header></app-header>
        }
        <main class="main-content" id="store-main" tabindex="-1">
          <router-outlet></router-outlet>
        </main>
        <app-cart-drawer></app-cart-drawer>
        <app-mobile-nav-drawer></app-mobile-nav-drawer>
        @if (!hideStoreChrome) {
          <app-footer></app-footer>
          <app-whatsapp-fab></app-whatsapp-fab>
          @if (settingsService.settings().showMobileBottomNav !== false && settingsService.settings().storeLayout?.showMobileBottomNav !== false) {
            <app-mobile-bottom-nav></app-mobile-bottom-nav>
          }
        }
      </div>
    }
  `,
  styles: [`
    .theme-preview-bar { position: fixed; inset-inline: 12px; bottom: 84px; z-index: 2000; display: flex; gap: 12px; align-items: center; justify-content: center; flex-wrap: wrap; margin-inline: auto; width: fit-content; max-width: calc(100% - 24px); background: #0f172a; color: #fff; padding: 10px 16px; border-radius: 14px; box-shadow: 0 8px 24px rgba(0,0,0,.25); font-size: .9rem; }
    .theme-preview-bar button { border: 0; border-radius: 8px; padding: 5px 12px; background: #fff; color: #0f172a; font-weight: 700; }
    .store-unavailable-container {
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      min-height: 100dvh;
      padding: 24px 16px;
      background: #f8fafc;
      font-family: inherit;
      color: #1e293b;
    }
    .store-unavailable-card {
      width: 100%;
      max-width: 520px;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 24px;
      padding: 40px 32px;
      text-align: center;
      box-shadow: 0 20px 45px -15px rgba(15, 23, 42, 0.08);
    }
    .status-icon-wrap {
      width: 72px;
      height: 72px;
      margin: 0 auto 20px;
      border-radius: 20px;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #fef2f2;
      color: #ef4444;
      border: 1px solid #fee2e2;
    }
    .status-icon-wrap.suspended {
      background: #fffbeb;
      color: #d97706;
      border-color: #fef3c7;
    }
    .badge-pill {
      display: inline-block;
      font-size: 13px;
      font-weight: 700;
      padding: 4px 14px;
      border-radius: 999px;
      background: #fee2e2;
      color: #b91c1c;
      margin-bottom: 14px;
    }
    .badge-pill.suspended {
      background: #fef3c7;
      color: #b45309;
    }
    .unavailable-title {
      font-size: 24px;
      font-weight: 800;
      color: #0f172a;
      margin: 0 0 10px;
      line-height: 1.3;
    }
    .store-identity {
      font-size: 15px;
      color: #475569;
      margin: 0 0 12px;
    }
    .unavailable-desc {
      font-size: 16px;
      font-weight: 600;
      color: #334155;
      margin: 0 0 16px;
      line-height: 1.6;
    }
    .unavailable-notice {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 14px;
      padding: 14px 18px;
      font-size: 14px;
      color: #64748b;
      line-height: 1.7;
      margin-bottom: 24px;
      text-align: right;
    }
    .unavailable-notice p {
      margin: 0;
    }
    .actions-group {
      display: flex;
      flex-direction: column;
      gap: 10px;
      margin-bottom: 24px;
    }
    .btn-main {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      min-height: 48px;
      padding: 12px 24px;
      background: #0a3d62;
      color: #ffffff;
      border-radius: 12px;
      font-weight: 700;
      font-size: 15px;
      text-decoration: none;
      transition: background 0.2s, transform 0.1s;
    }
    .btn-main:hover {
      background: #072a44;
    }
    .btn-secondary {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 46px;
      padding: 10px 20px;
      background: #f1f5f9;
      color: #1e293b;
      border: 1px solid #cbd5e1;
      border-radius: 12px;
      font-weight: 600;
      font-size: 14px;
      text-decoration: none;
      transition: background 0.2s;
    }
    .btn-secondary:hover {
      background: #e2e8f0;
    }
    .support-footer {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      font-size: 13px;
      color: #64748b;
      border-top: 1px solid #f1f5f9;
      padding-top: 16px;
    }
    .support-footer a {
      color: #0284c7;
      text-decoration: none;
      font-weight: 600;
    }
    .support-footer a:hover {
      text-decoration: underline;
    }
    @media (max-width: 480px) {
      .store-unavailable-card {
        padding: 28px 20px;
        border-radius: 20px;
      }
      .unavailable-title {
        font-size: 20px;
      }
    }
    .storefront-wrapper {
      display: flex;
      flex-direction: column;
      min-height: 100vh;
      min-height: 100dvh;
      width: 100%;
      max-width: 100%;
      overflow-x: clip;
      background: var(--footer-bg, #081827);
    }
    .main-content {
      flex: 1 0 auto;
      display: flex;
      flex-direction: column;
      width: 100%;
      max-width: 100%;
      overflow-x: clip;
      background: var(--surface-color, #ffffff);
    }
  `]
})
export class StorefrontLayoutComponent implements OnDestroy {
  readonly pixels=inject(MarketingPixelsService);
  readonly settingsService = inject(SettingsService);
  private readonly router = inject(Router);
  private readonly currentUrl = signal<string>(this.router.url || '');
  private readonly navSub: Subscription;

  constructor() {
    this.navSub = this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe(e => this.currentUrl.set(e.urlAfterRedirects || e.url));
  }

  ngOnDestroy(): void {
    this.navSub.unsubscribe();
  }

  readonly endPreview = endThemePreview;

  get skipLinkHref() { return this.currentUrl().split('#')[0] + '#store-main'; }
  get isEmbeddedPaymentReturn(): boolean {
    return typeof window !== 'undefined' && window.self !== window.top && window.location.search.includes('paymentSession=');
  }
  get isShowcaseProductView(): boolean {
    const cleanUrl = (this.currentUrl() || '').split('?')[0].split('#')[0];
    return cleanUrl.startsWith('/product/') && this.settingsService.settings()?.productDetailViewMode === 'showcase';
  }
  get hideStoreChrome(): boolean {
    return this.isEmbeddedPaymentReturn || this.isShowcaseProductView;
  }
}
