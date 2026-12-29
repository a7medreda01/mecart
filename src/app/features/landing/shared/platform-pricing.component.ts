import { AfterViewInit, Component, ElementRef, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { ApiService } from '../../../core/services/api.service';
import { LanguageService } from '../../../core/services/language.service';
import { buildWhatsAppUrl } from './platform-content';

interface PlanPackage { key: string; monthlyEgp: number; yearlyEgp: number; }
interface PlanCatalog { trialDays: number; packages: PlanPackage[]; }
type Feature = [icon: string, ar: string, en: string];

/** نفس أسعار PlanPricing في الباك — بتظهر لحد ما الـ API يرد. */
const FALLBACK: PlanCatalog = {
  trialDays: 14,
  packages: [
    { key: 'store', monthlyEgp: 1000, yearlyEgp: 10000 },
    { key: 'store-pos', monthlyEgp: 2500, yearlyEgp: 18000 }
  ]
};

const STORE_FEATURES: Feature[] = [
  ['bi-globe2', 'دومين فرعي فوري أو دومينك الخاص مع SSL', 'Instant subdomain or your own domain with SSL'],
  ['bi-palette', 'ثيمات جاهزة وتحكم كامل في الألوان والرئيسية', 'Ready themes with full color and home control'],
  ['bi-translate', 'متجر عربي وإنجليزي مناسب للموبايل', 'Arabic and English, mobile first'],
  ['bi-box-seam', 'أقسام ومنتجات: أحجام وإضافات وبيع بالوزن أو القطعة', 'Catalog with sizes, add-ons, weight or piece pricing'],
  ['bi-cart-check', 'سلة وطلب سريع ومواعيد مجدولة وتتبع الطلب', 'Cart, checkout, scheduled orders and tracking'],
  ['bi-geo-alt', 'مناطق توصيل ورسوم ومدة لكل منطقة', 'Delivery zones with fees and timing'],
  ['bi-credit-card', 'دفع عند الاستلام ودفع إلكتروني', 'Cash on delivery and online payment'],
  ['bi-whatsapp', 'إشعارات واتساب للطلبات', 'WhatsApp order notifications'],
  ['bi-person-heart', 'حسابات عملاء ومفضلة', 'Customer accounts and wishlist'],
  ['bi-graph-up-arrow', 'لوحة تحكم وتقارير مبيعات', 'Dashboard and sales reports'],
  ['bi-shield-lock', 'مستخدمين وصلاحيات لفريقك', 'Team users and permissions']
];

const POS_FEATURES: Feature[] = [
  ['bi-arrow-left-right', 'ربط كامل: منيو وطلبات ومخزن واحد للموقع والكاشير', 'One catalog and order flow for website and POS'],
  ['bi-display', 'شاشات بيع وكاشير: تيكاواي ودليفري وصالة', 'POS screens: takeaway, delivery and dine-in'],
  ['bi-grid-3x3-gap', 'طاولات وقيمة خدمة وحسابات ويتر', 'Tables, service charge and waiter accounts'],
  ['bi-clock-history', 'ورديات وجرد الدرج لكل فرع', 'Shifts and cash drawer per branch'],
  ['bi-scooter', 'إدارة الطيارين والعمولات وكشف الحساب', 'Drivers, commissions and statements'],
  ['bi-printer', 'طباعة تيكت المطبخ والفواتير', 'Kitchen tickets and receipts'],
  ['bi-wifi-off', 'البيع يكمل لو النت فصل', 'Keeps selling when the internet drops'],
  ['bi-diagram-3', 'أكثر من فرع ومناطق لكل فرع', 'Multiple branches with their own zones']
];

@Component({
  selector: 'app-platform-pricing',
  standalone: true,
  templateUrl: './platform-pricing.component.html',
  styleUrl: './platform-pricing.component.scss'
})
export class PlatformPricingComponent implements OnInit, AfterViewInit, OnDestroy {
  readonly language = inject(LanguageService);
  private readonly api = inject(ApiService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private observer?: IntersectionObserver;

  readonly yearly = signal(false);
  private readonly catalog = signal<PlanCatalog>(FALLBACK);
  readonly trialDays = computed(() => this.catalog().trialDays);

  readonly plans = computed(() => this.catalog().packages.map(p => {
    const pos = p.key === 'store-pos';
    const titleAr = pos ? 'المتجر + الكاشير وشاشات البيع' : 'المتجر الإلكتروني';
    const titleEn = pos ? 'Store + POS screens' : 'Online store';
    const yearly = this.yearly();
    const lang = this.language.currentLang();
    return {
      key: p.key,
      pos,
      title: this.language.text(titleAr, titleEn),
      desc: pos
        ? this.language.text('موقعك وفرعك على نظام واحد متكامل.', 'Your website and branch on one system.')
        : this.language.text('موقع متكامل لاستقبال الطلبات أونلاين.', 'Everything to take orders online.'),
      price: (yearly ? p.yearlyEgp : p.monthlyEgp).toLocaleString('en-US'),
      saving: yearly ? p.monthlyEgp * 12 - p.yearlyEgp : 0,
      features: pos ? POS_FEATURES : STORE_FEATURES,
      url: buildWhatsAppUrl(lang,
        `مرحباً فريق MeCart، أرغب في باقة «${titleAr}» (${yearly ? 'سنوي' : 'شهري'})`,
        `Hello MeCart team, I would like the "${titleEn}" plan (${yearly ? 'yearly' : 'monthly'})`)
    };
  }));

  readonly trialUrl = computed(() => buildWhatsAppUrl(this.language.currentLang(),
    'مرحباً فريق MeCart، أرغب في بدء التجربة المجانية', 'Hello MeCart team, I would like to start the free trial'));

  ngOnInit(): void {
    this.api.get<PlanCatalog>('storefront/plans').subscribe({
      next: c => { if (c?.packages?.length) this.catalog.set(c); },
      error: () => {}
    });
  }

  ngAfterViewInit(): void {
    const items = this.host.nativeElement.querySelectorAll<HTMLElement>('.reveal');
    if (typeof IntersectionObserver === 'undefined') return;
    this.observer = new IntersectionObserver(entries => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.classList.add('in-view');
        this.observer?.unobserve(e.target);
      }
    }, { threshold: 0.08 });
    // Hidden only once an observer exists to show them again.
    items.forEach(el => { el.classList.add('pending'); this.observer!.observe(el); });
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
  }
}
