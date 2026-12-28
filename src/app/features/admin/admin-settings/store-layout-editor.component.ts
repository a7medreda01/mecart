import { Component, EventEmitter, Input, Output, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HomeSection, HomeSectionItem, StoreLayout, defaultStoreLayout, newHomeSection } from '../../../core/models/store-layout';
import { CatalogService } from '../../../core/services/catalog.service';
import { AdminService } from '../../../core/services/admin.service';
import { NotificationService } from '../../../core/services/notification.service';
import { SettingsService } from '../../../core/services/settings.service';
import { ImageUrlPipe } from '../../../shared/pipes/image-url.pipe';
import { compressImage } from '../../../core/utils/image-compressor.util';

@Component({
  selector: 'app-store-layout-editor',
  standalone: true,
  imports: [CommonModule, FormsModule, ImageUrlPipe],
  templateUrl: './store-layout-editor.component.html',
  styleUrl: './store-layout-editor.component.scss'
})
export class StoreLayoutEditorComponent {
  readonly iconChoices = [
    { id: 'bi-star-fill', label: 'تقييم / نجمة' },
    { id: 'bi-people-fill', label: 'عملاء / أشخاص' },
    { id: 'bi-geo-alt-fill', label: 'خريطة / محافظات' },
    { id: 'bi-lamp-fill', label: 'مصباح / إضاءة' },
    { id: 'bi-trophy-fill', label: 'إنجازات وجوائز' },
    { id: 'bi-award-fill', label: 'شهادة وثقة' },
    { id: 'bi-truck', label: 'شحن وتوصيل' },
    { id: 'bi-shield-check', label: 'ضمان وجودة' },
    { id: 'bi-headset', label: 'دعم عملاء' },
    { id: 'bi-credit-card', label: 'دفع إلكتروني' },
    { id: 'bi-arrow-repeat', label: 'استبدال واسترجاع' },
    { id: 'bi-check-circle', label: 'علامة تأكيد' },
    { id: 'bi-shop', label: 'متجر وفروع' },
    { id: 'bi-box-seam', label: 'طلبات وشحنات' },
    { id: 'bi-grid', label: 'منتجات' }
  ];
  @Input() mode: 'home' | 'cards' | 'all' = 'all';
  private value = defaultStoreLayout();
  @Input()
  set layout(v: StoreLayout | undefined) { this.value = v || defaultStoreLayout(); }
  get layout(): StoreLayout { return this.value; }
  @Output()
  layoutChange = new EventEmitter<StoreLayout>();

  readonly catalog = inject(CatalogService);
  private admin = inject(AdminService);
  private toast = inject(NotificationService);
  readonly settings = inject(SettingsService);

  expanded = signal('');
  busy = signal(false);
  previewImage = signal('');
  products = signal<any[]>([]);
  search = '';
  kind: HomeSection['kind'] = 'classic_hero';
  kinds: {
    id: HomeSection['kind'];
    name: string;
  }[] = [
    { id: 'classic_hero', name: 'بانر أساسي (الشكل العادي + البحث)' },
    { id: 'hero', name: 'بانر رئيسي' },
    { id: 'products', name: 'مجموعة منتجات' },
    { id: 'banner', name: 'بانر ترويجي' },
    { id: 'features', name: 'مميزات وخدمات' },
    { id: 'brands', name: 'علامات تجارية' },
    { id: 'categories', name: 'أقسام المتجر' },
    { id: 'product_carousel', name: 'سلايدر منتجات متحرك (Carousel)' },
    { id: 'testimonials', name: 'آراء وتقييمات العملاء' },
    { id: 'hero_slider', name: 'سلايدر بانر كامل الشاشة' },
    { id: 'categories_grid', name: 'شبكة تشكيلات وأقسام عريضة' },
    { id: 'countdown', name: 'عداد تنازلي لعرض مؤقت' },
    { id: 'newsletter', name: 'اشتراك النشرة البريدية' },
    { id: 'stats', name: 'أرقام وإحصائيات المتجر' },
    { id: 'cta_full', name: 'بانر دعوة للتواصل / اتخاذ إجراء' },
    { id: 'video', name: 'فيديو تعريفي' },
    { id: 'video_carousel', name: 'كاروسيل فيديوهات (تشغيل تلقائي)' },
    { id: 'markdown', name: 'محتوى / قصة مخصصة' }
  ];

  ngOnInit() {
    this.catalog.loadCategories().subscribe();
    this.findProducts();
  }

  radiusMode(mode: string) {
    this.layout.cardImageRadius = mode === 'inherit' ? -1 : Math.min(100, parseInt(this.settings.settings().productCardBorderRadius || '18px', 10) || 18);
    this.changed();
  }

  changed() {
    if (this.layout.showHomeSearch !== undefined && this.settings.settings()) {
      this.settings.settings().showSearchBar = this.layout.showHomeSearch !== false;
    }
    this.layoutChange.emit(this.layout);
  }

  name(kind: string) {
    return this.kinds.find(k => k.id === kind)?.name || kind;
  }

  add() {
    if (this.kind === 'products' && this.layout.sections.filter(s => s.kind === 'products').length >= 6) {
      this.toast.error('الحد الأقصى 6 مجموعات منتجات؛ عدّل مجموعة موجودة أو احذفها أولًا');
      return;
    }
    if (this.layout.sections.length >= 16) {
      this.toast.error('الحد الأقصى 16 سكشن');
      return;
    }
    const s = newHomeSection(this.kind);
    if (this.kind === 'products') s.buttonText = 'عرض الكل';
    if (this.kind === 'classic_hero') {
      const cfg = this.settings.settings();
      const tb = cfg.storeLayout?.themeBanners?.['classic'];
      s.imageUrl = tb?.desktopUrl || cfg.heroBannerDesktopUrl || '';
      s.mobileImageUrl = tb?.mobileUrl || cfg.heroBannerMobileUrl || '';
      s.title = tb?.title || cfg.restaurantName || '';
      s.titleEn = tb?.titleEn || cfg.storeLayout?.homeTitleEn || '';
      s.subtitle = tb?.subtitle || cfg.description || '';
      s.subtitleEn = tb?.subtitleEn || cfg.storeLayout?.homeSubtitleEn || '';
      s.buttonText = tb?.buttonText || 'تسوق الآن';
      s.buttonTextEn = tb?.buttonTextEn || cfg.storeLayout?.homeButtonTextEn || 'Shop now';
      s.link = tb?.buttonLink || '/menu';
    }
    this.layout.sections.push(s);
    this.expanded.set(s.id);
    this.changed();
  }

  move(i: number, delta: number) {
    const j = i + delta;
    if (j < 0 || j >= this.layout.sections.length) return;
    [this.layout.sections[i], this.layout.sections[j]] = [this.layout.sections[j], this.layout.sections[i]];
    this.changed();
  }

  private cleanupMediaUrls(urls: (string | null | undefined)[]) {
    const unique = Array.from(new Set(
      urls.filter((u): u is string => typeof u === 'string' && u.startsWith('/uploads/tenants/'))
    ));
    for (const url of unique) {
      this.admin.deleteImageIfUnused(url).subscribe({ error: () => {} });
    }
  }

  remove(i: number) {
    const removed = this.layout.sections.splice(i, 1)[0];
    if (removed) {
      this.cleanupMediaUrls([
        removed.imageUrl,
        removed.mobileImageUrl,
        removed.videoUrl,
        ...(removed.items || []).map(item => item.imageUrl),
        ...(removed.slides || []).flatMap(sl => [sl.imageUrl, sl.mobileImageUrl]),
        ...(removed.videos || []).flatMap(v => [v.url, v.mobileUrl, v.posterUrl]),
        ...(removed.testimonials || []).map(t => t.avatarUrl)
      ]);
    }
    this.changed();
  }

  addItem(s: HomeSection) {
    if (s.items.length >= 12) return;
    s.items.push({ title: '', text: '', icon: 'bi-check-circle', imageUrl: '', link: '/menu' });
    this.changed();
  }

  removeItem(s: HomeSection, i: number) {
    const removed = s.items?.splice(i, 1)[0];
    if (removed?.imageUrl) this.cleanupMediaUrls([removed.imageUrl]);
    this.changed();
  }

  addSlide(s: HomeSection) {
    s.slides = s.slides || [];
    if (s.slides.length >= 8) {
      this.toast.info('الحد الأقصى 8 شرائح');
      return;
    }
    s.slides.push({
      title: '',
      subtitle: '',
      buttonText: 'تسوق الآن',
      link: '/menu',
      imageUrl: '',
      mobileImageUrl: '',
      overlayOpacity: 30
    });
    this.changed();
  }

  removeSlide(s: HomeSection, i: number) {
    if (!s.slides) return;
    const removed = s.slides.splice(i, 1)[0];
    if (removed) this.cleanupMediaUrls([removed.imageUrl, removed.mobileImageUrl]);
    this.changed();
  }

  addVideo(s: HomeSection) {
    s.videos = s.videos || [];
    if (s.videos.length >= 8) {
      this.toast.info('الحد الأقصى 8 فيديوهات');
      return;
    }
    s.videos.push({ url: '', mobileUrl: '', posterUrl: '', title: '', link: '' });
    this.changed();
  }

  removeVideo(s: HomeSection, i: number) {
    const removed = s.videos?.splice(i, 1)[0];
    if (removed) this.cleanupMediaUrls([removed.url, removed.mobileUrl, removed.posterUrl]);
    this.changed();
  }

  moveVideo(s: HomeSection, i: number, dir: number) {
    const list = s.videos || [];
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    this.changed();
  }

  uploadVideoFile(event: Event, target: any, field: string) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const maxMb = 25;
    if (file.size > maxMb * 1024 * 1024) {
      this.toast.error(`الحجم الأقصى للفيديو هو ${maxMb}MB.`);
      input.value = '';
      return;
    }
    const previous = (target[field] as string) || '';
    this.busy.set(true);
    this.admin.uploadVideo(file, previous || undefined).subscribe({
      next: url => {
        target[field] = url;
        input.value = '';
        if (previous && previous !== url) {
          this.cleanupMediaUrls([previous]);
        }
        this.changed();
        this.busy.set(false);
        this.toast.success('تم رفع الفيديو بنجاح؛ احفظ الإعدادات لتأكيده');
      },
      error: (err) => {
        input.value = '';
        this.toast.error(err?.error?.message || 'تعذر رفع الفيديو.');
        this.busy.set(false);
      }
    });
  }

  addTestimonial(s: HomeSection) {
    s.testimonials = s.testimonials || [];
    if (s.testimonials.length >= 15) {
      this.toast.info('الحد الأقصى 15 رأي');
      return;
    }
    s.testimonials.push({
      name: '',
      role: 'عميل موثق',
      text: '',
      rating: 5,
      avatarUrl: ''
    });
    this.changed();
  }

  removeTestimonial(s: HomeSection, i: number) {
    if (!s.testimonials) return;
    const removed = s.testimonials.splice(i, 1)[0];
    if (removed?.avatarUrl) this.cleanupMediaUrls([removed.avatarUrl]);
    this.changed();
  }

  starter() {
    if (this.layout.sections.length) {
      this.toast.info('أضف السكشنات من القائمة للحفاظ على المحتوى الحالي.');
      return;
    }
    const settings = this.settings.settings();
    const hero = newHomeSection('hero');
    hero.title = settings.restaurantName;
    hero.subtitle = settings.description || '';
    hero.imageUrl = settings.heroBannerDesktopUrl || '';
    hero.mobileImageUrl = settings.heroBannerMobileUrl || '';

    const features = newHomeSection('features');
    features.title = 'تسوق بسهولة';
    features.items = [
      { title: 'تصفح المنتجات', text: 'كل اختيارات المتجر في مكان واحد', icon: 'bi-grid', imageUrl: '', link: '/menu' },
      { title: 'متابعة الطلب', text: 'تابع تفاصيل طلباتك وحالتها', icon: 'bi-box-seam', imageUrl: '', link: '/account' }
    ];

    const latest = newHomeSection('products');
    latest.title = 'وصل حديثًا';
    latest.source = 'latest';
    latest.buttonText = 'عرض الكل';

    const offers = newHomeSection('products');
    offers.title = 'عروض وخصومات';
    offers.source = 'offers';
    offers.buttonText = 'كل العروض';

    const best = newHomeSection('products');
    best.title = 'الأكثر مبيعًا';
    best.source = 'bestsellers';
    best.buttonText = 'عرض الكل';

    this.layout.sections = [hero, features, latest, offers, best];
    this.layout.useCustomHome = true;
    this.changed();
  }

  findProducts() {
    this.catalog.getProducts({ search: this.search, page: 1, pageSize: 50 }).subscribe({
      next: r => this.products.set(r.items || []),
      error: () => this.toast.error('تعذر تحميل المنتجات')
    });
  }

  toggleProduct(s: HomeSection, id: number, checked: boolean) {
    s.productIds = checked ? [...s.productIds.filter(n => n !== id), id] : s.productIds.filter(n => n !== id);
    this.changed();
  }

  async upload(event: Event, target: any, field: string = 'imageUrl') {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const previous = (target[field] as string) || '';
    this.busy.set(true);
    try {
      const enabled = this.layout?.enableImageCompression !== false;
      const maxKb = this.layout?.maxImageCompressionKb || 150;
      const compressed = await compressImage(file, {
        maxWidth: field === 'mobileImageUrl' ? 900 : 1600,
        quality: 0.86,
        enabled,
        maxBytes: maxKb * 1024
      });
      this.admin.uploadImage(compressed, 'branding', previous || undefined).subscribe({
        next: url => {
          target[field] = url;
          input.value = '';
          if (previous && previous !== url) {
            this.cleanupMediaUrls([previous]);
          }
          this.busy.set(false);
          this.changed();
          this.toast.success('تم رفع الصورة؛ احفظ الإعدادات لتطبيقها');
        },
        error: () => {
          input.value = '';
          this.busy.set(false);
          this.toast.error('تعذر رفع الصورة');
        }
      });
    } catch {
      input.value = '';
      this.busy.set(false);
      this.toast.error('تعذر تجهيز الصورة؛ استخدم PNG أو JPEG أو WebP');
    }
  }
}
