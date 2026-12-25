import { Component, HostListener, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import {
  ModifierGroup,
  ModifierOption,
  PreparationOption,
  Product,
  ProductVariant
} from '../../../core/models/models';
import { CatalogService } from '../../../core/services/catalog.service';
import { CartService } from '../../../core/services/cart.service';
import { SettingsService } from '../../../core/services/settings.service';
import { LanguageService } from '../../../core/services/language.service';
import { WishlistService } from '../../../core/services/wishlist.service';
import { NotificationService } from '../../../core/services/notification.service';
import { MarketingPixelsService } from '../../../core/services/marketing-pixels.service';
import { ImageUrlPipe } from '../../../shared/pipes/image-url.pipe';
import { VariantPickerComponent } from '../../../shared/components/variant-picker/variant-picker.component';
import { ProductCommerceComponent } from '../../../shared/components/product-commerce/product-commerce.component';
import { ProductImageLightboxComponent } from '../../../shared/components/product-image-lightbox/product-image-lightbox.component';

export interface ShowcaseSpecItem {
  label: string;
  value?: string;
  icon: string;
}

export interface ShowcaseHighlightItem {
  icon: string;
  value: string;
  label: string;
}

@Component({
  selector: 'app-product-showcase',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    ImageUrlPipe,
    VariantPickerComponent,
    ProductCommerceComponent,
    ProductImageLightboxComponent
  ],
  templateUrl: './product-showcase.component.html',
  styleUrl: './product-showcase.component.scss'
})
export class ProductShowcaseComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly catalogService = inject(CatalogService);
  private readonly cartService = inject(CartService);
  private readonly toast = inject(NotificationService);
  private readonly pixels = inject(MarketingPixelsService);
  readonly settingsService = inject(SettingsService);
  readonly languageService = inject(LanguageService);
  readonly wishlistService = inject(WishlistService);

  private routeSub?: Subscription;
  private productSub?: Subscription;

  readonly product = signal<Product | null>(null);
  readonly isLoading = signal<boolean>(true);
  readonly isClosing = signal<boolean>(false);
  readonly isClosingViewer = signal<boolean>(false);
  readonly isPullingDown = signal<boolean>(false);
  readonly pullOffsetY = signal<number>(0);
  readonly isSuccess = signal<boolean>(false);
  readonly isAddingCart = signal<boolean>(false);
  readonly isAddingBuyNow = signal<boolean>(false);
  readonly isCopied = signal<boolean>(false);
  readonly showImageViewer = signal<boolean>(false);
  readonly activeImageIndex = signal<number>(0);
  readonly showFullDescription = signal<boolean>(false);
  readonly qtyBump = signal<boolean>(false);
  readonly scrollY = signal<number>(0);
  readonly badgeScrollOpacity = computed<number>(() => Math.max(0, 1 - this.scrollY() / 80));
  readonly badgeScrollTransform = computed<string>(() => `translateY(${Math.min(18, this.scrollY() * 0.22)}px)`);
  readonly heroBrightness = computed<string | null>(() => this.scrollY() > 10 ? `brightness(${Math.max(0.68, 1 - this.scrollY() / 900)})` : null);
  readonly isHeaderOverSheet = computed<boolean>(() => this.scrollY() > 250);

  @HostListener('window:scroll')
  onWindowScroll(): void {
    if (typeof window !== 'undefined') {
      this.scrollY.set(Math.max(0, window.scrollY));
    }
  }

  // Interactive selection state
  selectedVariant: ProductVariant | null = null;
  variantImages: string[] = [];
  private readonly variantSyncTick = signal<number>(0);
  booking: any = null;
  orderMode: 'pieces' | 'weight' = 'pieces';
  piecesCount = 1;
  customWeightGrams = 500;
  selectedPrepOption: PreparationOption | null = null;
  selectedModifiersByGroup: Record<number, ModifierOption | null> = {};
  multiSelectedModifiers: ModifierOption[] = [];
  modifierQuantities: Record<number, number> = {};
  specialInstructions = '';

  private touchStartX = 0;
  private touchCurrentX = 0;
  private touchStartY = 0;
  private pullEligible = false;

  readonly galleryImages = computed<string[]>(() => {
    this.variantSyncTick();
    const p = this.product();
    if (!p) return [];
    if (this.variantImages.length) {
      return [...this.variantImages];
    }
    if (this.selectedVariant?.images?.length) {
      return [...this.selectedVariant.images];
    }
    const urls: string[] = [];
    if (p.imageUrl && !urls.includes(p.imageUrl)) urls.push(p.imageUrl);
    if (p.secondaryImageUrl && !urls.includes(p.secondaryImageUrl)) urls.push(p.secondaryImageUrl);
    for (const img of p.images || []) {
      if (img.imageUrl && !urls.includes(img.imageUrl)) urls.push(img.imageUrl);
    }
    return urls;
  });

  readonly activeImageUrl = computed<string>(() => {
    const imgs = this.galleryImages();
    const idx = this.activeImageIndex();
    return imgs[idx] || imgs[0] || '/assets/images/branding/product-placeholder.svg';
  });

  readonly specItems = computed<ShowcaseSpecItem[]>(() => {
    const p = this.product();
    if (!p?.specificationsJson?.trim()) return [];

    const parsed = this.languageService.parseProductSpecs({
      specificationsJson: p.specificationsJson
    });

    const isAutoParts = p.domain === 'AutoParts';
    const conditionLabel = this.languageService.text('حالة القطعة', 'Condition');

    if (parsed.length > 0) {
      return parsed
        .filter(item => isAutoParts || item.label !== conditionLabel)
        .map(item => ({
          label: item.label,
          value: item.value,
          icon: (!item.icon || item.icon === 'bi-info-circle' || item.icon === 'bi-tag')
            ? this.resolveSpecIcon(item.label, item.value)
            : item.icon
        }));
    }

    // Fallback for plain text / comma-separated ingredient lists
    const raw = p.specificationsJson.trim();
    if (!raw.startsWith('{') && !raw.startsWith('[')) {
      return raw
        .split(/[\n,،]+/)
        .map(s => s.trim())
        .filter(Boolean)
        .map(label => ({ label, icon: this.resolveSpecIcon(label) }));
    }

    return [];
  });

  private resolveSpecIcon(label: string, value?: string): string {
    const text = `${label} ${value || ''}`.toLowerCase();
    if (/حرار|سبايسي|شط|spic|temp|heat/.test(text)) return 'bi-thermometer-half';
    if (/يكفي|يُكفي|أفراد|فرد|شخص|أشخاص|serv|person|people|individual/.test(text)) return 'bi-people-fill';
    if (/سعر|كالور|calor|kcal/.test(text)) return 'bi-fire';
    if (/وزن|جرام|كجم|كيلو|weight|gram|kg/.test(text)) return 'bi-speedometer2';
    if (/وقت|مدة|تحضير|دقيق|time|prep|min/.test(text)) return 'bi-clock-fill';
    if (/نكه|طعم|flavor|taste/.test(text)) return 'bi-stars';
    if (/مكون|حشو|خام|ingred|material/.test(text)) return 'bi-list-check';
    if (/حجم|مقاس|أبعاد|سعة|size|dim/.test(text)) return 'bi-rulers';
    if (/بلد|منشأ|صنع|origin|country/.test(text)) return 'bi-geo-alt-fill';
    if (/ضمان|warrant/.test(text)) return 'bi-shield-check';
    return 'bi-patch-check-fill';
  }

  readonly infoHighlights = computed<ShowcaseHighlightItem[]>(() => {
    const p = this.product();
    if (!p) return [];
    const items: ShowcaseHighlightItem[] = [];

    // 1. Preparation time (explicit user requirement)
    const prepMins = Number(p.preparationTimeMinutes) || 0;
    items.push({
      icon: 'bi-clock',
      value: prepMins > 0
        ? this.languageService.text(`${prepMins} دقيقة`, `${prepMins} mins`)
        : this.languageService.text('تجهيز فوري', 'Ready now'),
      label: this.languageService.text('مدة التحضير', 'Prep Time')
    });

    // 2. Availability / Stock
    const stockText = !p.isAvailable
      ? this.languageService.text('غير متوفر', 'Unavailable')
      : p.stockQuantity != null && p.stockQuantity > 0 && p.stockQuantity <= 10
        ? this.languageService.text(`متبقي ${p.stockQuantity}`, `${p.stockQuantity} left`)
        : this.languageService.text('متوفر الآن', 'In Stock');
    items.push({
      icon: p.isAvailable ? 'bi-check2-circle' : 'bi-x-circle',
      value: stockText,
      label: this.languageService.text('التوفر', 'Availability')
    });

    // 3. Brand or Category / Delivery Fee
    const s = this.settingsService.settings();
    if (p.brand?.trim()) {
      items.push({
        icon: 'bi-award',
        value: p.brand.trim(),
        label: this.languageService.text('العلامة', 'Brand')
      });
    } else if (s.isFreeDeliveryEnabled) {
      items.push({
        icon: 'bi-truck',
        value: this.languageService.text('توصيل مجاني', 'Free Delivery'),
        label: s.freeDeliveryMinOrderAmount
          ? this.languageService.text(`فوق ${s.freeDeliveryMinOrderAmount} ${this.currencySymbol}`, `Over ${s.freeDeliveryMinOrderAmount} ${this.currencySymbol}`)
          : this.languageService.text('التوصيل', 'Delivery')
      });
    } else if (p.categoryNameAr?.trim()) {
      items.push({
        icon: 'bi-grid',
        value: p.categoryNameAr.trim(),
        label: this.languageService.text('القسم', 'Category')
      });
    }

    return items;
  });

  ngOnInit(): void {
    this.routeSub = this.route.paramMap.subscribe(params => {
      const id = Number(params.get('id'));
      if (id && !isNaN(id)) {
        this.loadProduct(id);
      } else {
        this.isLoading.set(false);
        this.product.set(null);
      }
    });
  }

  ngOnDestroy(): void {
    this.routeSub?.unsubscribe();
    this.productSub?.unsubscribe();
  }

  get currencySymbol(): string {
    return this.languageService.currencySymbol;
  }

  get isWeighedProduct(): boolean {
    const p = this.product();
    if (!p) return false;
    return p.pricingType === 'ByWeight' || (p.pricingType as any) === 1 || (p.pricingType as any) === 'WeightedByKilo';
  }

  get productTitle(): string {
    const p = this.product();
    if (!p) return '';
    return this.languageService.text(p.nameAr, p.nameEn || p.nameAr);
  }

  get productDescription(): string {
    const p = this.product();
    if (!p) return '';
    return this.languageService.text(p.description || '', p.descriptionEn || p.description || '');
  }

  get storeLocationText(): string {
    const s = this.settingsService.settings();
    const parts = [
      this.languageService.text(s.address || '', s.addressEn || s.address || ''),
      this.languageService.text(s.city || '', s.cityEn || s.city || '')
    ].filter(Boolean);
    return parts.join(' - ');
  }

  get variantPrice(): number {
    const p = this.product();
    if (!p) return 0;
    return (this.selectedVariant?.price ?? null) ?? p.pricePerUnit ?? p.variantStartingPrice ?? 0;
  }

  get effectiveUnitPrice(): number {
    const p = this.product();
    if (!p) return 0;
    return this.isWeighedProduct ? (p.pricePerKg || p.pricePerUnit || 0) : this.variantPrice;
  }

  get discountPercent(): number {
    const orig = this.product()?.originalPrice || 0;
    const curr = this.effectiveUnitPrice;
    if (orig <= curr || orig <= 0) return 0;
    return Math.round(((orig - curr) / orig) * 100);
  }

  get calculatedEstimatedWeightGrams(): number {
    const p = this.product();
    if (!p || !this.isWeighedProduct) return 0;
    if (this.orderMode === 'weight') return this.customWeightGrams;
    return this.piecesCount * (p.averageUnitWeightGrams || 500);
  }

  get calculatedEstimatedTotal(): number {
    const p = this.product();
    if (!p) return 0;

    let total = 0;
    if (this.isWeighedProduct) {
      const pricePerKg = p.pricePerKg || p.pricePerUnit || 0;
      const weightGrams = this.orderMode === 'weight'
        ? this.customWeightGrams
        : this.piecesCount * (p.averageUnitWeightGrams || 500);
      total = (weightGrams / 1000) * pricePerKg;
    } else {
      total = this.piecesCount * this.variantPrice * (this.booking?.blocks || 1);
    }

    const units = this.isWeighedProduct && this.orderMode === 'weight'
      ? Math.max(1, Math.round(this.customWeightGrams / (p.averageUnitWeightGrams || 500)))
      : this.piecesCount;

    if (this.selectedPrepOption) {
      total = this.selectedPrepOption.pricingType === 'FinalPrice'
        ? this.selectedPrepOption.price * units
        : total + this.selectedPrepOption.price * units;
    }

    for (const key of Object.keys(this.selectedModifiersByGroup)) {
      const opt = this.selectedModifiersByGroup[Number(key)];
      if (opt?.price) total += opt.price * this.getModifierQty(opt) * units;
    }

    for (const opt of this.multiSelectedModifiers) {
      if (opt.price) total += opt.price * this.getModifierQty(opt) * units;
    }

    return Math.round(total * 100) / 100;
  }

  private loadProduct(id: number): void {
    this.isLoading.set(true);
    this.activeImageIndex.set(0);
    this.selectedVariant = null;
    this.variantImages = [];
    this.variantSyncTick.update(v => v + 1);
    this.booking = null;
    this.piecesCount = 1;
    this.selectedPrepOption = null;
    this.selectedModifiersByGroup = {};
    this.multiSelectedModifiers = [];
    this.modifierQuantities = {};
    this.specialInstructions = '';
    this.showFullDescription.set(false);

    this.productSub?.unsubscribe();

    this.productSub = this.catalogService.getProductById(id).subscribe({
      next: p => {
        this.product.set(p);
        this.isLoading.set(false);
        if (p) {
          this.initProductState(p);
          this.pixels.track('ViewContent', { ids: [String(p.id)], value: this.variantPrice });
        }
      },
      error: () => {
        this.product.set(null);
        this.isLoading.set(false);
        this.toast.error(this.languageService.text('لم نتمكن من العثور على الصنف المطلوب', 'Product not found'));
      }
    });
  }

  private initProductState(p: Product): void {
    if (this.isWeighedProduct) {
      this.orderMode = !p.allowOrderByPieces && p.allowOrderByWeight ? 'weight' : 'pieces';
      this.customWeightGrams = p.averageUnitWeightGrams || 500;
    }

    if (p.preparationGroups?.length && p.preparationGroups[0].options?.length) {
      this.selectedPrepOption = p.preparationGroups[0].options[0];
    }

    for (const grp of p.modifierGroups || []) {
      for (const opt of grp.options || []) {
        if (opt.allowQuantity) {
          this.modifierQuantities[opt.id] = this.getModifierDefaultQty(opt);
        }
      }
    }

    if (this.cartService.pendingOptionProductId() === p.id) {
      this.cartService.pendingOptionProductId.set(null);
      this.toast.info(this.languageService.text('برجاء اختيار الخيارات المطلوبة ثم الإضافة للسلة', 'Please choose the product options before adding to cart'));
    }
  }

  onVariantSelected(v: ProductVariant | null): void {
    this.selectedVariant = v;
    if (v?.images?.length) {
      this.activeImageIndex.set(0);
    }
    this.variantSyncTick.update(n => n + 1);
  }

  onColorImagesChanged(imgs: string[]): void {
    this.variantImages = imgs || [];
    this.activeImageIndex.set(0);
    this.variantSyncTick.update(n => n + 1);
  }

  setImageIndex(idx: number): void {
    if (idx >= 0 && idx < this.galleryImages().length) {
      this.activeImageIndex.set(idx);
    }
  }

  nextImage(): void {
    const len = this.galleryImages().length;
    if (len > 1) this.activeImageIndex.set((this.activeImageIndex() + 1) % len);
  }

  prevImage(): void {
    const len = this.galleryImages().length;
    if (len > 1) this.activeImageIndex.set((this.activeImageIndex() - 1 + len) % len);
  }

  onTouchStart(e: TouchEvent): void {
    if (e.touches.length === 1 && !this.isClosing()) {
      this.touchStartX = e.touches[0].clientX;
      this.touchCurrentX = this.touchStartX;
      this.touchStartY = e.touches[0].clientY;
      this.pullEligible = true;
    }
  }

  onTouchMove(e: TouchEvent): void {
    if (e.touches.length !== 1 || this.isClosing()) return;
    const x = e.touches[0].clientX;
    const y = e.touches[0].clientY;
    this.touchCurrentX = x;

    const dx = Math.abs(x - this.touchStartX);
    const dy = y - this.touchStartY;

    if (this.pullEligible && dy > 6 && dy > dx * 1.1) {
      if (e.cancelable) e.preventDefault();
      this.isPullingDown.set(true);
      this.pullOffsetY.set(Math.min(220, Math.round(dy * 0.85)));
    } else if (this.isPullingDown() && dy <= 0) {
      this.pullOffsetY.set(0);
    }
  }

  onTouchEnd(): void {
    if (this.isPullingDown()) {
      const pulled = this.pullOffsetY();
      if (pulled >= 48) {
        this.isPullingDown.set(false);
        this.goBack();
        return;
      }
      this.isPullingDown.set(false);
      this.pullOffsetY.set(0);
      return;
    }

    const delta = this.touchCurrentX - this.touchStartX;
    if (Math.abs(delta) > 35 && this.galleryImages().length > 1) {
      if (delta < -35) this.nextImage();
      else this.prevImage();
    }
  }

  changePieces(delta: number): void {
    const c = this.product()?.commerce;
    if (delta > 0 && (c?.mode === 'Subscription' || (c?.mode === 'Digital' && c.digitalDelivery !== 'Code'))) return;
    const next = this.piecesCount + delta;
    if (next >= 1) {
      this.piecesCount = next;
      this.qtyBump.set(true);
      setTimeout(() => this.qtyBump.set(false), 180);
    }
  }

  changeWeight(delta: number): void {
    const next = this.customWeightGrams + delta;
    if (next >= 250) this.customWeightGrams = next;
  }

  selectPrep(opt: PreparationOption): void {
    this.selectedPrepOption = opt;
  }

  hasLongPrepOptions(group: { options?: PreparationOption[] }): boolean {
    return (group.options || []).some(opt => {
      const label = this.languageService.text(opt.nameAr, opt.nameEn || opt.nameAr) || '';
      return label.trim().length > 20;
    });
  }

  hasLongModifierOptions(group: ModifierGroup): boolean {
    return (group.options || []).some(opt => {
      const label = this.languageService.text(opt.nameAr, opt.nameEn || opt.nameAr) || '';
      return opt.allowQuantity || label.trim().length > 18;
    });
  }

  getModifierUnitLabel(opt: ModifierOption): string {
    return (this.languageService.text(opt.unitLabelAr || '', opt.unitLabelEn || opt.unitLabelAr || '') || '').trim();
  }

  modifierSelected(group: ModifierGroup, opt: ModifierOption): boolean {
    return this.selectedModifiersByGroup[group.id]?.id === opt.id
      || this.multiSelectedModifiers.some(m => m.id === opt.id);
  }

  toggleModifier(group: ModifierGroup, opt: ModifierOption): void {
    if (!opt.isAvailable) return;
    if (group.maxSelection === 1) {
      if (this.selectedModifiersByGroup[group.id]?.id === opt.id) {
        this.selectedModifiersByGroup[group.id] = null;
      } else {
        if (opt.allowQuantity && this.modifierQuantities[opt.id] === undefined) {
          this.modifierQuantities[opt.id] = this.getModifierDefaultQty(opt);
        }
        this.selectedModifiersByGroup[group.id] = opt;
      }
      return;
    }

    const idx = this.multiSelectedModifiers.findIndex(m => m.id === opt.id);
    if (idx >= 0) {
      this.multiSelectedModifiers.splice(idx, 1);
      return;
    }
    const count = this.multiSelectedModifiers.filter(m => group.options.some(o => o.id === m.id)).length;
    if (count >= group.maxSelection) {
      this.toast.info(this.languageService.text(`الحد الأقصى لهذه المجموعة ${group.maxSelection}`, `Maximum ${group.maxSelection} selections`));
      return;
    }
    if (opt.allowQuantity && this.modifierQuantities[opt.id] === undefined) {
      this.modifierQuantities[opt.id] = this.getModifierDefaultQty(opt);
    }
    this.multiSelectedModifiers.push(opt);
  }

  getModifierDefaultQty(opt: ModifierOption): number {
    const min = Math.max(1, Number(opt.minQuantity) || 1);
    const max = Math.max(min, Number(opt.maxQuantity) || 100);
    const def = Number(opt.defaultQuantity) || min;
    return Math.min(max, Math.max(min, Math.round(def)));
  }

  getModifierQty(opt: ModifierOption): number {
    if (!opt?.allowQuantity) return 1;
    const min = Math.max(1, Number(opt.minQuantity) || 1);
    const max = Math.max(min, Number(opt.maxQuantity) || 100);
    const current = this.modifierQuantities[opt.id] ?? this.getModifierDefaultQty(opt);
    return Math.min(max, Math.max(min, Math.round(current)));
  }

  changeModifierQty(opt: ModifierOption, delta: number, event?: Event): void {
    event?.stopPropagation();
    const min = Math.max(1, Number(opt.minQuantity) || 1);
    const max = Math.max(min, Number(opt.maxQuantity) || 100);
    this.modifierQuantities[opt.id] = Math.min(max, Math.max(min, this.getModifierQty(opt) + delta));
  }

  toggleWishlist(): void {
    const p = this.product();
    if (!p) return;
    const res = this.wishlistService.toggle(p.id);
    if (res === 'added') {
      this.toast.success(this.languageService.text('تمت إضافة الصنف للمفضلة ❤️', 'Added to wishlist ❤️'));
    } else {
      this.toast.info(this.languageService.text('تمت إزالة الصنف من المفضلة', 'Removed from wishlist'));
    }
  }

  onShareProduct(): void {
    const p = this.product();
    if (!p) return;
    const url = window.location.href;
    if (navigator.share) {
      navigator.share({ title: this.productTitle, url }).catch(() => {});
    } else {
      navigator.clipboard.writeText(url).then(() => {
        this.isCopied.set(true);
        this.toast.success(this.languageService.text('تم نسخ رابط الصنف', 'Link copied'));
        setTimeout(() => this.isCopied.set(false), 2000);
      });
    }
  }

  async onAddToCart(buyNow = false): Promise<void> {
    const p = this.product();
    if (!p?.isAvailable) return;
    if (buyNow) {
      if (this.isAddingBuyNow() || !this.settingsService.settings().enableBuyNow) return;
    } else {
      if (this.isAddingCart() || this.isSuccess()) return;
    }
    if (!this.settingsService.isOnlineOrderingEnabled()) return;

    if (p.commerce?.mode === 'Vehicle') {
      this.toast.info(this.languageService.text('استخدم نموذج طلب المعاينة أو العرض.', 'Use the inquiry form.'));
      return;
    }
    if (p.commerce?.mode === 'Booking' && !this.booking) {
      this.toast.error(this.languageService.text('اختر موعدًا متاحًا أولاً.', 'Please select a slot first.'));
      return;
    }
    if (p.variants?.length && !this.selectedVariant) {
      const hasColors = p.variants.some(v => !!v.color?.trim());
      const hasSizes = p.variants.some(v => !!v.size?.trim());
      this.toast.error(
        hasColors && hasSizes
          ? this.languageService.text('اختر اللون والخيار المطلوب أولاً.', 'Select color & option first.')
          : hasSizes
            ? this.languageService.text('اختر الخيار المطلوب أولاً.', 'Select an option first.')
            : this.languageService.text('اختر اللون أولاً.', 'Select color first.')
      );
      return;
    }

    for (const group of p.modifierGroups || []) {
      const count = group.options.filter(o => this.modifierSelected(group, o)).length;
      const min = group.isRequired ? Math.max(1, group.minSelection) : group.minSelection;
      if (count < min || count > group.maxSelection) {
        this.toast.error(this.languageService.text(`راجع اختيارات ${group.nameAr}`, `Check ${group.nameEn || group.nameAr} options`));
        return;
      }
    }

    if (p.preparationGroups?.some(g => g.isRequired) && !p.preparationGroups.some(g => g.options.some(o => o.id === this.selectedPrepOption?.id))) {
      this.toast.error(this.languageService.text('اختر طريقة التجهيز المطلوبة', 'Select required option'));
      return;
    }

    const rawMods: ModifierOption[] = [...this.multiSelectedModifiers];
    for (const key of Object.keys(this.selectedModifiersByGroup)) {
      const opt = this.selectedModifiersByGroup[Number(key)];
      if (opt && !rawMods.some(m => m.id === opt.id)) rawMods.push(opt);
    }
    const mods: ModifierOption[] = rawMods.map(opt => ({
      ...opt,
      selectedQuantity: this.getModifierQty(opt)
    }));

    const qty = this.isWeighedProduct && this.orderMode === 'weight'
      ? Math.max(1, Math.round(this.customWeightGrams / (p.averageUnitWeightGrams || 500)))
      : this.piecesCount;
    const customGrams = this.isWeighedProduct ? this.calculatedEstimatedWeightGrams : undefined;

    if (buyNow) {
      this.isAddingBuyNow.set(true);
    } else {
      this.isAddingCart.set(true);
    }
    let added = false;
    try {
      const args = [
        p,
        qty,
        this.selectedPrepOption ?? undefined,
        mods,
        customGrams,
        this.specialInstructions,
        this.isWeighedProduct ? this.orderMode : 'pieces',
        undefined,
        this.selectedVariant ?? undefined,
        this.booking ?? undefined
      ] as const;

      added = buyNow
        ? await this.cartService.setBuyNowItem(...args)
        : await this.cartService.addItem(...args);
    } catch {
      this.toast.error(this.languageService.text('تعذر إضافة المنتج. حاول مرة أخرى.', 'Could not add product.'));
      return;
    } finally {
      if (buyNow) {
        this.isAddingBuyNow.set(false);
      } else {
        this.isAddingCart.set(false);
      }
    }

    if (!added) return;

    if (buyNow) {
      await this.router.navigate(['/checkout'], { queryParams: { mode: 'buyNow' }, queryParamsHandling: 'merge' });
      return;
    }

    this.isSuccess.set(true);
    this.toast.success(this.languageService.text(`تمت إضافة "${p.nameAr}" إلى السلة 🛒`, `Added "${p.nameEn || p.nameAr}" to cart 🛒`));
    setTimeout(() => {
      this.goBack();
    }, 480);
  }

  closeImageViewer(): void {
    if (this.isClosingViewer()) return;
    this.isClosingViewer.set(true);
    setTimeout(() => {
      this.showImageViewer.set(false);
      this.isClosingViewer.set(false);
    }, 180);
  }

  goBack(): void {
    if (this.isClosing()) return;
    const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      this.performNavigateBack();
      return;
    }
    this.isClosing.set(true);
    setTimeout(() => {
      this.performNavigateBack();
    }, 240);
  }

  private performNavigateBack(): void {
    if (window.history.length > 1) {
      window.history.back();
    } else {
      this.router.navigate(['/menu']);
    }
  }

  onImageError(event: Event): void {
    const img = event.target as HTMLImageElement;
    if (!img.src.endsWith('/assets/images/branding/product-placeholder.svg')) {
      img.src = '/assets/images/branding/product-placeholder.svg';
    }
  }
}
