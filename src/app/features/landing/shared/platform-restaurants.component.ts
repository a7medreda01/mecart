import { AfterViewInit, Component, ElementRef, OnDestroy, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LanguageService } from '../../../core/services/language.service';
import { buildWhatsAppUrl } from './platform-content';

@Component({
  selector: 'app-platform-restaurants',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './platform-restaurants.component.html',
  styleUrl: './platform-restaurants.component.scss'
})
export class PlatformRestaurantsComponent implements AfterViewInit, OnDestroy {
  readonly language = inject(LanguageService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private observer?: IntersectionObserver;

  readonly whatsappUrl = computed(() => buildWhatsAppUrl(this.language.currentLang(),
    'مرحباً فريق MeCart، أرغب في نظام المطاعم', 'Hello MeCart team, I would like the restaurant system'));

  /** رحلة الطلب من العميل للتسليم. */
  readonly flow = [
    { icon: 'bi-phone', ar: 'طلب من الموقع أو الكاشير', en: 'Order online or at the counter' },
    { icon: 'bi-printer', ar: 'تيكت للمطبخ', en: 'Kitchen ticket' },
    { icon: 'bi-scooter', ar: 'صالة أو استلام أو دليفري', en: 'Table, pickup or delivery' },
    { icon: 'bi-graph-up-arrow', ar: 'تقارير ووردية', en: 'Shift and reports' }
  ];

  readonly systems = [
    { icon: 'bi-phone', titleAr: 'منيو أونلاين', titleEn: 'Online menu', ar: 'أحجام وإضافات وطرق تحضير، وطلب مباشر من موقعك.', en: 'Sizes, add-ons and preparation choices, ordered from your own site.' },
    { icon: 'bi-display', titleAr: 'شاشة الكاشير', titleEn: 'POS screen', ar: 'تيكاواي ودليفري وصالة من شاشة واحدة سريعة.', en: 'Takeaway, delivery and dine-in from one fast screen.' },
    { icon: 'bi-grid-3x3-gap', titleAr: 'الصالة والطاولات', titleEn: 'Tables', ar: 'طاولات وقيمة خدمة وحسابات للويتر.', en: 'Tables, service charge and waiter accounts.' },
    { icon: 'bi-scooter', titleAr: 'الطيارين', titleEn: 'Drivers', ar: 'توزيع الطلبات والعمولات وكشف حساب يومي.', en: 'Assignments, commissions and daily statements.' },
    { icon: 'bi-clock-history', titleAr: 'الورديات', titleEn: 'Shifts', ar: 'فتح وقفل وردية وجرد الدرج لكل فرع.', en: 'Open, close and count the drawer per branch.' },
    { icon: 'bi-wifi-off', titleAr: 'شغال من غير نت', titleEn: 'Works offline', ar: 'البيع يكمل لو النت فصل.', en: 'Keep selling when the internet drops.' }
  ];

  ngAfterViewInit(): void {
    if (typeof IntersectionObserver === 'undefined') return;
    this.observer = new IntersectionObserver(entries => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.classList.add('in-view');
        this.observer?.unobserve(e.target);
      }
    }, { threshold: 0.12 });
    this.host.nativeElement.querySelectorAll<HTMLElement>('.reveal').forEach(el => {
      el.classList.add('pending');
      this.observer!.observe(el);
    });
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
  }
}
