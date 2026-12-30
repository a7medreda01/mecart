import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Order } from '../../../core/models/models';
import { OrderService } from '../../../core/services/order.service';
import { AuthService } from '../../../core/services/auth.service';
import { SettingsService } from '../../../core/services/settings.service';
import { LanguageService } from '../../../core/services/language.service';
import { ImageUrlPipe } from '../../../shared/pipes/image-url.pipe';

@Component({
  selector: 'app-order-success',
  standalone: true,
  imports: [CommonModule, RouterLink, ImageUrlPipe],
  template: `
    <section class="order-success-page container">
      <div class="success-card animate-pop-in">
        @if (settings().logoUrl) {
          <div class="store-brand-chip">
            <img [src]="settings().logoUrl | imageUrl" [alt]="settings().restaurantName" class="brand-logo" />
            <span>{{ settings().restaurantName }}</span>
          </div>
        }

        <div class="check-halo" aria-hidden="true">
          <div class="check-circle">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
          </div>
        </div>

        <h1 class="success-title">
          {{ isPaidOnline()
            ? languageService.text('تم الدفع وتأكيد طلبك بنجاح!', 'Payment Confirmed & Order Placed!')
            : languageService.text(settings().checkoutSuccessMessage || 'تم استلام طلبك بنجاح!', 'Order Received Successfully!') }}
        </h1>

        <p class="success-subtitle">
          {{ isPaidOnline()
            ? languageService.text('شكراً لثقتك بنا. تم تأكيد الدفع الإلكتروني وجاري تجهيز طلبك الآن.', 'Thank you! Your online payment succeeded and your order is now confirmed.')
            : languageService.text('شكراً لطلبك. سنبدأ في مراجعة وتجهيز طلبك في أسرع وقت.', 'Thank you for your order. We will review and prepare it shortly.') }}
        </p>

        @if (displayOrderNumber() || displayTotal() !== null || isPaidOnline()) {
          <div class="order-meta-grid">
            @if (displayOrderNumber()) {
              <div class="meta-cell">
                <span class="meta-lbl">{{ languageService.text('رقم الطلب', 'Order Number') }}</span>
                <strong class="meta-val" dir="ltr">#{{ displayOrderNumber() }}</strong>
              </div>
            }

            @if (displayTotal() !== null) {
              <div class="meta-cell">
                <span class="meta-lbl">{{ languageService.text('الإجمالي', 'Total') }}</span>
                <strong class="meta-val">{{ displayTotal() | number:'1.0-2' }} {{ currencySymbol }}</strong>
              </div>
            }

            <div class="meta-cell">
              <span class="meta-lbl">{{ languageService.text('حالة الدفع', 'Payment') }}</span>
              @if (isPaidOnline()) {
                <span class="pay-badge paid">
                  <i class="bi bi-patch-check-fill"></i>
                  {{ languageService.text('مدفوع أونلاين', 'Paid Online') }}
                </span>
              } @else {
                <span class="pay-badge standard">{{ paymentLabel() }}</span>
              }
            </div>
          </div>
        }

        <div class="success-actions">
          <button type="button" class="btn-open-order" (click)="openOrder()">
            <i class="bi bi-receipt-cutoff"></i>
            <span>{{ languageService.text('فتح الطلب ومتابعته', 'Open & Track Order') }}</span>
          </button>

          <a routerLink="/" class="btn-back-store">
            <i class="bi bi-shop"></i>
            <span>{{ languageService.text('العودة إلى المتجر', 'Back to Store') }}</span>
          </a>
        </div>
      </div>
    </section>
  `,
  styles: [`
    .order-success-page {
      min-height: 68vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 2rem 1rem 3rem;
    }

    .success-card {
      width: 100%;
      max-width: 500px;
      background: var(--card-bg, #ffffff);
      border: 1px solid var(--border-color, #e2e8f0);
      border-radius: var(--radius-card, 22px);
      padding: 2.25rem 1.75rem;
      text-align: center;
      box-shadow: 0 18px 42px -16px color-mix(in srgb, var(--primary-color, #0a3d62) 18%, transparent);
    }

    .store-brand-chip {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.35rem 0.85rem;
      border-radius: 999px;
      background: color-mix(in srgb, var(--primary-color, #0a3d62) 7%, var(--card-bg, #ffffff));
      border: 1px solid color-mix(in srgb, var(--primary-color, #0a3d62) 16%, transparent);
      color: var(--primary-color, #0a3d62);
      font-weight: 700;
      font-size: 0.85rem;
      margin-bottom: 1.25rem;
    }

    .brand-logo {
      width: 24px;
      height: 24px;
      object-fit: contain;
      border-radius: 50%;
    }

    .check-halo {
      width: 96px;
      height: 96px;
      margin: 0 auto 1.25rem;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      background: color-mix(in srgb, var(--success-color, #16a34a) 13%, transparent);
      box-shadow: 0 0 0 10px color-mix(in srgb, var(--success-color, #16a34a) 6%, transparent);
    }

    .check-circle {
      width: 68px;
      height: 68px;
      border-radius: 50%;
      background: linear-gradient(135deg, var(--success-color, #16a34a), color-mix(in srgb, var(--success-color, #16a34a) 78%, #065f46));
      color: #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 10px 24px color-mix(in srgb, var(--success-color, #16a34a) 35%, transparent);

      svg {
        width: 34px;
        height: 34px;
      }
    }

    .success-title {
      font-size: 1.45rem;
      font-weight: 800;
      color: var(--primary-color, #0f172a);
      margin: 0 0 0.5rem;
      line-height: 1.35;
    }

    .success-subtitle {
      font-size: 0.92rem;
      color: var(--text-muted, #64748b);
      margin: 0 0 1.4rem;
      line-height: 1.6;
    }

    .order-meta-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
      gap: 0.65rem;
      background: color-mix(in srgb, var(--primary-color, #0a3d62) 4%, var(--surface-color, #f8fafc));
      border: 1px solid var(--border-color, #e2e8f0);
      border-radius: 14px;
      padding: 0.85rem;
      margin-bottom: 1.5rem;
    }

    .meta-cell {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.25rem;
    }

    .meta-lbl {
      font-size: 0.74rem;
      color: var(--text-muted, #64748b);
      font-weight: 600;
    }

    .meta-val {
      font-size: 0.98rem;
      font-weight: 800;
      color: var(--text-main, #0f172a);
    }

    .pay-badge {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      padding: 0.2rem 0.6rem;
      border-radius: 999px;
      font-size: 0.76rem;
      font-weight: 700;

      &.paid {
        background: var(--dark-tint-ok, #dcfce7);
        color: var(--dark-ok, #15803d);
        border: 1px solid var(--dark-line, #86efac);
      }

      &.standard {
        background: var(--dark-soft, #f1f5f9);
        color: var(--dark-ink, #475569);
        border: 1px solid var(--dark-line, #cbd5e1);
      }
    }

    .success-actions {
      display: flex;
      flex-direction: column;
      gap: 0.7rem;
    }

    .btn-open-order {
      width: 100%;
      min-height: 46px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.5rem;
      border: 0;
      border-radius: var(--button-border-radius, 12px);
      background: var(--btn-primary-bg, var(--primary-color, #0a3d62));
      color: var(--btn-primary-text, #ffffff);
      font-size: 0.96rem;
      font-weight: 700;
      cursor: pointer;
      transition: transform 0.15s ease, opacity 0.15s ease;

      &:hover {
        opacity: 0.93;
        transform: translateY(-1px);
      }
    }

    .btn-back-store {
      width: 100%;
      min-height: 44px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.5rem;
      border-radius: var(--button-border-radius, 12px);
      background: transparent;
      border: 1px solid var(--border-color, #cbd5e1);
      color: var(--primary-color, #0a3d62);
      font-size: 0.92rem;
      font-weight: 700;
      text-decoration: none;
      transition: background 0.15s ease, border-color 0.15s ease;

      &:hover {
        background: color-mix(in srgb, var(--primary-color, #0a3d62) 6%, transparent);
        border-color: var(--primary-color, #0a3d62);
      }
    }

    .animate-pop-in {
      animation: popIn 0.28s cubic-bezier(0.22, 1, 0.36, 1) both;
    }

    @keyframes popIn {
      from { opacity: 0; transform: translateY(10px) scale(0.97); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
  `]
})
export class OrderSuccessComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly orderService = inject(OrderService);
  private readonly authService = inject(AuthService);
  readonly settingsService = inject(SettingsService);
  readonly languageService = inject(LanguageService);

  readonly settings = this.settingsService.settings;
  readonly order = signal<Order | null>(null);
  private queryOrderNumber = signal<string | null>(null);
  private queryTrack = signal<string | null>(null);
  private queryPaid = signal<boolean>(false);

  readonly displayOrderNumber = computed(() => this.order()?.orderNumber || this.queryOrderNumber());
  readonly displayTotal = computed(() => {
    const o = this.order();
    return o ? (o.finalTotal ?? o.estimatedTotal) : null;
  });
  readonly isPaidOnline = computed(() => {
    const o = this.order();
    if (o) return o.paymentMethod === 'OnlinePayment' && o.paymentStatus === 'Paid';
    return this.queryPaid();
  });
  readonly currencySymbol = this.languageService.currencySymbol;

  readonly paymentLabel = computed(() => {
    const m = this.order()?.paymentMethod;
    if (m === 'WalletTransfer') return this.languageService.text('تحويل إلكتروني', 'Wallet Transfer');
    if (m === 'CardOnDelivery') return this.languageService.text('بطاقة عند الاستلام', 'Card on Delivery');
    return this.languageService.text('دفع عند الاستلام', 'Cash on Delivery');
  });

  ngOnInit() {
    const navOrder = (typeof history !== 'undefined' ? history.state?.order : null) as Order | null;
    if (navOrder?.id) {
      this.order.set(navOrder);
    }

    const q = this.route.snapshot.queryParamMap;
    const track = q.get('track');
    const orderNumber = q.get('orderNumber');
    const paid = q.get('paid') === '1';

    if (track) this.queryTrack.set(track);
    if (orderNumber) this.queryOrderNumber.set(orderNumber);
    if (paid) this.queryPaid.set(true);

    if (!this.order() && track) {
      this.orderService.getOrderByTrackingToken(track).subscribe({
        next: (fetched) => {
          if (fetched) this.order.set(fetched);
        },
        error: () => {}
      });
    }
  }

  openOrder() {
    const ord = this.order();
    const track = ord?.publicTrackingToken || this.queryTrack();
    if (this.authService.currentCustomer()) {
      this.router.navigate(['/account'], {
        queryParams: ord?.id ? { order: ord.id } : (ord?.orderNumber ? { orderNumber: ord.orderNumber } : {})
      });
    } else {
      this.router.navigate(['/account'], {
        queryParams: track ? { track } : {}
      });
    }
  }
}
