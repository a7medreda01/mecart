import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Order } from '../../../core/models/models';
import { OrderService } from '../../../core/services/order.service';
import { AuthService } from '../../../core/services/auth.service';
import { SettingsService } from '../../../core/services/settings.service';
import { LanguageService } from '../../../core/services/language.service';

@Component({
  selector: 'app-order-success',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <section class="order-success-page container">
      <div class="success-card animate-pop-in">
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
            : languageService.text(successMessage(), 'Order Received Successfully!') }}
        </h1>

        <p class="success-subtitle">
          {{ isPaidOnline()
            ? languageService.text('شكراً لثقتك بنا. تم تأكيد الدفع الإلكتروني وجاري تجهيز طلبك الآن.', 'Thank you! Your online payment succeeded and your order is now confirmed.')
            : languageService.text('شكراً لطلبك. سنبدأ في مراجعة وتجهيز طلبك في أسرع وقت.', 'Thank you for your order. We will review and prepare it shortly.') }}
        </p>

        @if (displayOrderNumber() || order() || isPaidOnline()) {
          <dl class="order-meta">
            @if (displayOrderNumber()) {
              <div>
                <dt>{{ languageService.text('رقم الطلب', 'Order Number') }}</dt>
                <dd><bdi dir="ltr">#{{ displayOrderNumber() }}</bdi></dd>
              </div>
            }
            @if (order() || isPaidOnline()) {
              <div>
                <dt>{{ languageService.text('الدفع', 'Payment') }}</dt>
                @if (isPaidOnline()) {
                  <dd class="paid">{{ languageService.text('مدفوع أونلاين', 'Paid Online') }}</dd>
                } @else {
                  <dd>{{ paymentLabel() }}</dd>
                }
              </div>
            }
            @if (displayTotal() !== null) {
              <div class="total">
                <dt>{{ languageService.text('الإجمالي', 'Total') }}</dt>
                <dd><bdi>{{ displayTotal() | number:'1.0-2' }}</bdi> {{ currencySymbol }}</dd>
              </div>
            }
          </dl>
        }

        <div class="success-actions">
          <button type="button" class="btn-open-order" (click)="openOrder()">{{ languageService.text('فتح الطلب ومتابعته', 'Open & Track Order') }}</button>
          <a routerLink="/" class="btn-back-store">{{ languageService.text('العودة إلى المتجر', 'Back to Store') }}</a>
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
      padding: 1.25rem 1rem 3rem;
    }

    .success-card {
      width: 100%;
      max-width: 500px;
      background: var(--card-bg, #ffffff);
      border: 1px solid var(--border-color, #e2e8f0);
      border-radius: var(--radius-card, 22px);
      padding: 2rem 1.5rem 1.25rem;
      text-align: center;
      box-shadow: 0 18px 42px -16px color-mix(in srgb, var(--primary-color, #0a3d62) 18%, transparent);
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

    .order-meta {
      margin: 0 0 1.5rem;
      border-block: 1px solid var(--border-color, #e2e8f0);

      > div {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 1rem;
        padding: 0.8rem 0.15rem;
      }

      > div + div {
        border-top: 1px solid color-mix(in srgb, var(--border-color, #e2e8f0) 60%, transparent);
      }

      dt {
        font-size: 0.88rem;
        font-weight: 500;
        color: var(--text-muted, #64748b);
      }

      dd {
        margin: 0;
        font-size: 0.95rem;
        font-weight: 700;
        color: var(--text-main, #0f172a);
        text-align: end;
        overflow-wrap: anywhere;
      }

      .paid { color: var(--success-color, #15803d); }
      .total dd { font-size: 1.15rem; font-weight: 800; }
    }

    .success-actions {
      display: flex;
      flex-direction: column;
      gap: 0.35rem;
    }

    .btn-open-order {
      width: 100%;
      min-height: 48px;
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
      display: grid;
      place-items: center;
      min-height: 46px;
      border-radius: var(--button-border-radius, 12px);
      color: var(--primary-color, #0a3d62);
      font-size: 0.92rem;
      font-weight: 700;
      text-decoration: none;
      transition: background 0.15s ease;

      &:hover {
        background: color-mix(in srgb, var(--primary-color, #0a3d62) 6%, transparent);
      }
    }

    .animate-pop-in {
      animation: popIn 0.28s cubic-bezier(0.22, 1, 0.36, 1) both;
    }

    @keyframes popIn {
      from { opacity: 0; transform: translateY(10px) scale(0.97); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }

    .check-halo { animation: haloIn 0.5s 0.1s cubic-bezier(0.22, 1, 0.36, 1) both; }
    .check-circle polyline {
      stroke-dasharray: 24;
      animation: drawCheck 0.4s 0.35s ease-out both;
    }

    @keyframes haloIn { from { opacity: 0; transform: scale(0.7); } }
    @keyframes drawCheck { from { stroke-dashoffset: 24; } }

    @media (prefers-reduced-motion: reduce) {
      .animate-pop-in, .check-halo, .check-circle polyline { animation: none; }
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

  /** رسالة المتجر ممكن يكون فيها علامة صح جاهزة، والدايرة الخضرا فوقها كفاية */
  readonly successMessage = computed(() =>
    (this.settings().checkoutSuccessMessage || '').replace(/\s*[✅☑✔✓]\uFE0F?/gu, '').trim() || 'تم استلام طلبك بنجاح!');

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
