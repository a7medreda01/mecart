import { ProductCommerceComponent } from '../product-commerce/product-commerce.component';
import { MarketingPixelsService } from '../../../core/services/marketing-pixels.service';
import { ProductVariant } from '../../../core/models/models';
import { VariantPickerComponent } from '../variant-picker/variant-picker.component';
import { AfterViewInit, ApplicationRef, ChangeDetectorRef, Component, ElementRef, EventEmitter, NgZone, ViewChild, Input, OnChanges, OnDestroy, OnInit, Output, SimpleChanges, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NavigationStart, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { ModifierGroup, ModifierOption, PreparationOption, Product } from '../../../core/models/models';
import { CartService } from '../../../core/services/cart.service';
import { NotificationService } from '../../../core/services/notification.service';
import { SettingsService } from '../../../core/services/settings.service';
import { WishlistService } from '../../../core/services/wishlist.service';
import { LanguageService } from '../../../core/services/language.service';
import { ImageUrlPipe } from '../../pipes/image-url.pipe';
import { StoreDialogDirective } from '../../directives/store-dialog.directive';
import { ProductImageLightboxComponent } from '../product-image-lightbox/product-image-lightbox.component';

@Component({
  selector: 'app-product-detail-modal',
  standalone: true,
  imports: [ProductCommerceComponent,VariantPickerComponent,CommonModule, FormsModule, ImageUrlPipe, StoreDialogDirective, ProductImageLightboxComponent],
  templateUrl: './product-detail-modal.component.html',
  styleUrl: './product-detail-modal.component.scss'
})
export class ProductDetailModalComponent implements OnInit, OnChanges, AfterViewInit, OnDestroy {
  @Input({ required: true }) product!: Product;
  @Output() closeModal = new EventEmitter<void>();

  isWaitingForDetails = false;
  /** The required choice the customer still has to make: 'variant' | 'booking' | 'prep' | 'mod-<id>'. */
  attentionKey: string | null = null;
  showImageViewer = false;
  private suppressImageClickUntil = 0;
  private detailsSkeletonTimer?: ReturnType<typeof setTimeout>;
  private optionsAttentionTimer?: ReturnType<typeof setTimeout>;
  private heroObserver?: ResizeObserver;
  private navigationSub?: Subscription;

  @ViewChild('galleryHero') private galleryHero?: ElementRef<HTMLElement>;
  @ViewChild('modalBodyScroll') private bodyScroll?: ElementRef<HTMLElement>;

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly zone = inject(NgZone);
  private readonly appRef = inject(ApplicationRef);

  private readonly router = inject(Router);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly cartService = inject(CartService);
  private readonly toast = inject(NotificationService);
  readonly settingsService = inject(SettingsService);
  readonly wishlistService = inject(WishlistService);
  readonly languageService = inject(LanguageService);

  openFullPage(): void {
    this.router.navigate(['/product', this.product.id]);
  }

  openImageViewer(event?: Event): void {
    event?.stopPropagation();
    if (Date.now() < this.suppressImageClickUntil) return;
    this.showImageViewer = true;
  }

  toggleWishlist(event: Event): void {
    event.stopPropagation();
    const res = this.wishlistService.toggle(this.product.id);
    if (res === 'added') {
      this.toast.success('تمت إضافة الصنف للمفضلة ❤️');
    } else {
      this.toast.info('تمت إزالة الصنف من المفضلة');
    }
  }

  get currencySymbol(): string {
    return this.languageService.currencySymbol;
  }

  // Order mode for weighed items: 'pieces' or 'weight'
  orderMode: 'pieces' | 'weight' = 'pieces';
  piecesCount: number = 1;
  customWeightGrams: number = 500;

  selectedPrepOption: PreparationOption | null = null;
  selectedModifiersByGroup: { [groupId: number]: ModifierOption | null } = {};
  multiSelectedModifiers: ModifierOption[] = [];
  modifierQuantities: Record<number, number> = {};
  specialInstructions: string = '';
  activeImageIndex: number = 0;
  showSpecsModal: boolean = false;
  collapsedGroups: Record<string, boolean> = {};

  isPrepGroupExpanded(grpId: number, index: number): boolean {
    if (this.collapsedGroups['prep-' + grpId] !== undefined) {
      return this.collapsedGroups['prep-' + grpId];
    }
    return index === 0;
  }

  togglePrepGroup(grpId: number, index: number): void {
    const current = this.isPrepGroupExpanded(grpId, index);
    this.collapsedGroups['prep-' + grpId] = !current;
  }

  isModGroupExpanded(modId: number, index: number): boolean {
    if (this.collapsedGroups['mod-' + modId] !== undefined) {
      return this.collapsedGroups['mod-' + modId];
    }
    const defaultOpen = (this.product?.preparationGroups?.length || 0) + index === 0;
    return defaultOpen;
  }

  toggleModGroup(modId: number, index: number): void {
    const current = this.isModGroupExpanded(modId, index);
    this.collapsedGroups['mod-' + modId] = !current;
  }

  isMultiModifierSelectedForGroup(group: ModifierGroup): number {
    return this.multiSelectedModifiers.filter(m => group.options?.some(o => o.id === m.id)).length;
  }

  get hasLongDescription(): boolean {
    const clean = (this.languageService.getLocalizedDesc(this.product) || this.product?.description || '')
      .replace(/&nbsp;/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return clean.length > 220;
  }

  get previewDescription(): string {
    const raw = this.languageService.getLocalizedDesc(this.product) || this.product?.description;
    if (!raw) return '';
    let text = raw
      .replace(/&nbsp;/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (text.length > 220) {
      const cut = text.substring(0, 220);
      const lastSpace = cut.lastIndexOf(' ');
      return (lastSpace > 160 ? cut.substring(0, lastSpace) : cut) + '...';
    }
    return text;
  }

  get parsedKeySpecs(): { label: string; value: string; fullValue?: string; icon?: string }[] {
    const items: { label: string; value: string; fullValue?: string; icon?: string }[] = this.languageService.parseProductSpecs(this.product);

    // 2. Fallback: parse from description text (rich text products)
    if (items.length === 0 && this.product.description) {
      const text = this.product.description.replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');

      const capM = text.match(/(?:[-–—•\s]|^)السعة\s*:\s*([^-\n•]+?)(?=\s*(?:[-–—•\s]*(?:النوع|الأبعاد|الوزن|الصناعة|تصنيف|الاسعار|الأسعار))|$)/i);
      if (capM && capM[1].trim()) items.push({ label: this.languageService.text('السعة والنوع', 'Capacity'), value: capM[1].trim(), icon: 'bi-droplet-half' });

      const dimM = text.match(/(?:[-–—•\s]|^)الأبعاد\s*:\s*([^•]+?)(?=\s*(?:[-–—•\s]*(?:الوزن|الصناعة|تصنيف|الاسعار|الأسعار|ما هو))|$)/i);
      if (dimM && dimM[1].trim()) {
        const cleanDim = dimM[1].replace(/^-+\s*|-+\s*$/g, '').trim();
        items.push({ label: this.languageService.text('الأبعاد والمقاسات', 'Dimensions'), value: cleanDim, icon: 'bi-aspect-ratio' });
      }

      const wM = text.match(/(?:[-–—•\s]|^)الوزن\s*:\s*([^-\n•]+?)(?=\s*(?:[-–—•\s]*(?:الصناعة|تصنيف|الاسعار|الأسعار|الأبعاد|ما هو))|$)/i);
      if (wM && wM[1].trim()) items.push({ label: this.languageService.text('الوزن التقريبي', 'Approx. Weight'), value: wM[1].trim(), icon: 'bi-speedometer' });

      const orgM = text.match(/(?:[-–—•\s]|^)الصناعة\s*:\s*([^-\n•]+?)(?=\s*(?:[-–—•\s]*(?:الاسعار|الأسعار|ما هو|الضمان))|$)/i);
      if (orgM && orgM[1].trim()) {
        const cleanOrg = orgM[1].trim();
        items.push({ label: this.languageService.text('بلد الصنع', 'Origin'), value: cleanOrg, icon: 'bi-patch-check-fill' });
      }
    }

    return items;
  }

  get truncatedOverviewText(): string {
    if (!this.product.description) return '';
    const text = this.product.description;
    if (text.length <= 135) return text;
    return text.substring(0, 130) + '...';
  }

  openSpecsModal(event?: Event) {
    if (event) event.stopPropagation();
    this.showSpecsModal = true;
  }

  closeSpecsModal(event?: Event) {
    if (event) event.stopPropagation();
    this.showSpecsModal = false;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['product']) return;
    if (changes['product'].firstChange) {
      if (!this.product?.description) {
        this.isWaitingForDetails = true;
        this.detailsSkeletonTimer = setTimeout(() => {
          this.isWaitingForDetails = false;
        }, 1400);
      }
    } else {
      this.isWaitingForDetails = false;
      if (this.detailsSkeletonTimer) {
        clearTimeout(this.detailsSkeletonTimer);
        this.detailsSkeletonTimer = undefined;
      }
      if (this.cartService.pendingOptionProductId() === this.product?.id) {
        const hasLoadedOptions = Boolean(this.product?.variants?.length || this.product?.modifierGroups?.length || this.product?.preparationGroups?.length);
        if (hasLoadedOptions) {
          this.cartService.pendingOptionProductId.set(null);
          this.promptPendingOptions();
        }
      }
    }
  }

  ngAfterViewInit(): void {
    const hero = this.galleryHero?.nativeElement;
    const body = this.bodyScroll?.nativeElement;
    if (!hero || !body || typeof ResizeObserver === 'undefined') return;
    // On phones the details sheet rests 24px over the photo and can rise until 96px from the top.
    let travel = 0;
    const onScroll = () => {
      body.style.setProperty('--sheet-clip', `${Math.max(0, travel - body.scrollTop)}px`);
      hero.style.setProperty('--sheet-progress', String(travel ? Math.min(1, body.scrollTop / travel) : 0));
    };
    this.zone.runOutsideAngular(() => {
      body.addEventListener('scroll', onScroll, { passive: true });
      this.heroObserver = new ResizeObserver(() => {
        const lift = Math.max(24, hero.offsetHeight - 96);
        travel = lift - 24;
        body.style.setProperty('--sheet-lift', `${lift}px`);
        body.style.setProperty('--sheet-spacer', `${travel}px`);
        onScroll();
      });
      this.heroObserver.observe(hero);
    });
  }

  ngOnDestroy(): void {
    this.navigationSub?.unsubscribe();
    this.heroObserver?.disconnect();
    if (this.detailsSkeletonTimer) {
      clearTimeout(this.detailsSkeletonTimer);
    }
    if (this.optionsAttentionTimer) {
      clearTimeout(this.optionsAttentionTimer);
    }
  }

  onVariantSelected(variant: ProductVariant | null): void {
    this.selectedVariant = variant;
    if (variant) {
      this.clearAttention('variant');
    }
  }

  onBookingChange(booking: typeof this.booking): void {
    this.booking = booking;
    if (booking) this.clearAttention('booking');
  }

  get isPrepRequired(): boolean {
    return Boolean(this.product.preparationGroups?.some(g => g.isRequired));
  }

  /** First required choice still missing, in the order it appears in the sheet. */
  private get firstMissingChoice(): string | null {
    if (this.product.commerce?.mode === 'Booking' && !this.booking) return 'booking';
    if (this.product.variants?.length && !this.selectedVariant) return 'variant';
    // Same rule as the cart: one preparation option, from any of the groups.
    if (this.isPrepRequired && !this.product.preparationGroups.some(g => g.options?.some(o => o.id === this.selectedPrepOption?.id))) return 'prep';
    const group = this.product.modifierGroups?.find(g => g.isRequired && this.isGroupVisible(g) && !this.selectedModifiersByGroup[g.id]);
    return group ? `mod-${group.id}` : null;
  }

  get variantHint(): string {
    const hasColors = this.product.variants?.some(v => !!v.color?.trim());
    const hasSizes = this.product.variants?.some(v => !!v.size?.trim());
    return hasColors && hasSizes
      ? this.languageService.text('اختر اللون والخيار المطلوب أولاً.', 'Please select color and option first.')
      : hasSizes
        ? this.languageService.text('اختر الخيار المطلوب أولاً.', 'Please select an option first.')
        : this.languageService.text('اختر اللون أولاً.', 'Please select color first.');
  }

  choiceHint(group: { nameAr: string; nameEn?: string }): string {
    const name = this.languageService.getLocalizedName(group);
    return this.languageService.text(`اختار ${name} الأول علشان نضيف طلبك`, `Choose ${name} first to add your order`);
  }

  private clearAttention(key: string): void {
    if (this.attentionKey === key) this.attentionKey = null;
  }

  /** Scrolls to the missing choice, then shakes it. */
  triggerOptionsAttention(key: string): void {
    this.attentionKey = key;
    this.cdr.detectChanges();
    const body = this.bodyScroll?.nativeElement;
    const card = this.host.nativeElement.querySelector<HTMLElement>(`[data-attention="${key}"]`);
    if (!body || !card) return;

    const box = card.getBoundingClientRect();
    const view = body.getBoundingClientRect();
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    body.scrollTo({
      top: body.scrollTop + box.top - view.top - Math.max(70, (view.height - box.height) / 2),
      behavior: reduceMotion ? 'auto' : 'smooth'
    });

    if (this.optionsAttentionTimer) clearTimeout(this.optionsAttentionTimer);
    this.optionsAttentionTimer = setTimeout(() => {
      card.classList.remove('shake');
      void card.offsetWidth; // restart the animation on a repeated tap
      card.classList.add('shake');
      if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(35);
    }, reduceMotion ? 0 : 420);
  }

  /** The customer came from a card's cart button: point at what is still missing. */
  private promptPendingOptions(): void {
    // Wait for the sheet to finish sliding in.
    this.optionsAttentionTimer = setTimeout(() => {
      const missing = this.firstMissingChoice;
      if (missing) this.triggerOptionsAttention(missing);
      else this.toast.info(this.languageService.text('برجاء الاختيار للمتابعة', 'Please choose an option to continue'));
    }, 320);
  }

  ngOnInit() {
    // Home, menu and wishlist stay cached when you leave them, so an open modal would
    // survive there, still holding the page scroll lock.
    this.navigationSub = this.router.events?.subscribe(event => {
      if (event instanceof NavigationStart && event.url.split(/[?#]/)[0] !== this.router.url.split(/[?#]/)[0]) {
        this.closeModal.emit();
        this.appRef.tick(); // destroy the modal now, before the page it sits in is set aside
      }
    });
    this.pixels.track('ViewContent',{ids:[String(this.product.id)],value:this.variantPrice});
    if (this.cartService.pendingOptionProductId() === this.product?.id) {
      const hasLoadedOptions = Boolean(this.product?.variants?.length || this.product?.modifierGroups?.length || this.product?.preparationGroups?.length);
      if (hasLoadedOptions) {
        this.cartService.pendingOptionProductId.set(null);
        this.promptPendingOptions();
      }
    }
    // Default preparation selection; a required one is left for the customer to choose.
    if (this.product.preparationGroups && this.product.preparationGroups.length > 0 && !this.isPrepRequired) {
      const firstGroup = this.product.preparationGroups[0];
      if (firstGroup.options && firstGroup.options.length > 0) {
        this.selectedPrepOption = firstGroup.options[0];
      }
    }

    // Initialize modifier groups
    if (this.product.modifierGroups && this.product.modifierGroups.length > 0) {
      for (const grp of this.product.modifierGroups) {
        if (grp.maxSelection === 1 || grp.isRequired) {
          this.selectedModifiersByGroup[grp.id] = null;
        }
        for (const opt of grp.options || []) {
          if (opt.allowQuantity) {
            this.modifierQuantities[opt.id] = this.getModifierDefaultQty(opt);
          }
        }
      }
    }

    if (this.isWeighedProduct) {
      if (this.product.allowOrderByPieces && !this.product.allowOrderByWeight) {
        this.orderMode = 'pieces';
      } else if (!this.product.allowOrderByPieces && this.product.allowOrderByWeight) {
        this.orderMode = 'weight';
      } else if (!this.product.allowOrderByPieces) {
        this.orderMode = 'weight';
      } else {
        // Both are allowed: default to pieces
        this.orderMode = 'pieces';
      }

      const avg = this.product.averageUnitWeightGrams || 500;
      this.customWeightGrams = avg;
    }
  }

  get isWeighedProduct(): boolean {
    return this.product.pricingType === 'ByWeight' || (this.product.pricingType as any) === 1 || (this.product.pricingType as any) === 'WeightedByKilo';
  }

  private readonly pixels=inject(MarketingPixelsService);
  booking:any=null;
  selectedVariant:ProductVariant|null=null;
  variantImages:string[]=[];
  get variantPrice(){return this.selectedVariant?.price ?? (this.product.variants?.length?Math.min(...this.product.variants.map(v=>v.price??this.product.pricePerUnit)):this.product.pricePerUnit) ?? 0;}
  get galleryImages(): string[] {
    if(this.variantImages.length)return this.variantImages;
    const list: string[] = [];
    if (this.product.images && this.product.images.length > 0) {
      const sorted = [...this.product.images].sort((a, b) => {
        if (a.isPrimary) return -1;
        if (b.isPrimary) return 1;
        return a.displayOrder - b.displayOrder;
      });
      for (const img of sorted) {
        if (img.imageUrl && !list.includes(img.imageUrl)) {
          list.push(img.imageUrl);
        }
      }
    } else {
      if (this.product.imageUrl) list.push(this.product.imageUrl);
      if (this.product.secondaryImageUrl) {
        const parts = this.product.secondaryImageUrl.split(';').map(s => s.trim()).filter(Boolean);
        for (const part of parts) {
          if (!list.includes(part)) {
            list.push(part);
          }
        }
      }
    }
    if (list.length === 0) list.push('/assets/images/branding/product-placeholder.svg');
    return list;
  }

  get currentImageUrl(): string {
    const imgs = this.galleryImages;
    return imgs[this.activeImageIndex] || imgs[0];
  }

  nextImage(e?: Event) {
    if (e) e.stopPropagation();
    const total = this.galleryImages.length;
    if (total > 1) {
      this.activeImageIndex = (this.activeImageIndex + 1) % total;
    }
  }

  prevImage(e?: Event) {
    if (e) e.stopPropagation();
    const total = this.galleryImages.length;
    if (total > 1) {
      this.activeImageIndex = (this.activeImageIndex - 1 + total) % total;
    }
  }

  get calculatedEstimatedWeightGrams(): number {
    if (this.product.pricingType !== 'ByWeight') return 0;
    if (this.orderMode === 'weight') return this.customWeightGrams;
    const avg = this.product.averageUnitWeightGrams || 500;
    return this.piecesCount * avg;
  }

  get allSelectedModifiers(): ModifierOption[] {
    const rawList: ModifierOption[] = [...this.multiSelectedModifiers];
    for (const key of Object.keys(this.selectedModifiersByGroup)) {
      const opt = this.selectedModifiersByGroup[Number(key)];
      if (opt && !rawList.some(m => m.id === opt.id)) {
        rawList.push(opt);
      }
    }

    const list: ModifierOption[] = rawList.map(opt => ({
      ...opt,
      selectedQuantity: this.getModifierQty(opt)
    }));

    // Smart pipe extension modifier if selected
    if (this.selectedPipeType !== 'none') {
      const pGroup = this.pipeGroup;
      const rate = this.selectedPipeRate;
      const typeLabel = this.selectedPipeType === 'install_only' 
        ? 'تمديد وتركيب فقط' 
        : 'توريد وتركيب شامل المواسير';

      let optId = 99901;
      if (pGroup && pGroup.options) {
        const found = pGroup.options.find(o => 
          this.selectedPipeType === 'install_only' 
            ? (o.nameAr.includes('تركيب فقط') || o.price === 25)
            : (o.nameAr.includes('توريد وتركيب') || o.price === 85)
        );
        if (found) optId = found.id;
      }

      const pipeMod: ModifierOption = {
        id: optId,
        groupId: pGroup?.id ?? 999,
        nameAr: `خدمة إضافية: ${typeLabel} (${this.pipeMeters} وحدة × ${rate} = ${this.pipeTotalCost})`,
        price: this.pipeTotalCost,
        isAvailable: true,
        displayOrder: 99,
        selectedQuantity: 1
      };

      list.push(pipeMod);
    }

    return list;
  }

  get calculatedEstimatedTotal(): number {
    let total = 0;

    if (this.product.pricingType === 'ByWeight') {
      const pricePerKg = this.product.pricePerKg || this.product.pricePerUnit;
      const weightInKg = this.calculatedEstimatedWeightGrams / 1000;
      total = weightInKg * pricePerKg;

      const units = this.orderMode === 'pieces' ? this.piecesCount : Math.max(1, Math.round(this.customWeightGrams / (this.product.averageUnitWeightGrams || 500)));

      if (this.selectedPrepOption) {
        if (this.selectedPrepOption.pricingType === 'FinalPrice') {
          total = this.selectedPrepOption.price * units;
        } else {
          total += this.selectedPrepOption.price * units;
        }
      }

      const mods = this.allSelectedModifiers;
      if (mods.length > 0) {
        const modSum = mods.reduce((acc, m) => acc + (m.price * (m.selectedQuantity || 1)), 0);
        total += modSum * units;
      }
    } else {
      total = this.variantPrice * this.piecesCount * (this.booking?.blocks||1);

      if (this.selectedPrepOption) {
        if (this.selectedPrepOption.pricingType === 'FinalPrice') {
          total = this.selectedPrepOption.price * this.piecesCount;
        } else {
          total += this.selectedPrepOption.price * this.piecesCount;
        }
      }

      const mods = this.allSelectedModifiers;
      if (mods.length > 0) {
        const modSum = mods.reduce((acc, m) => acc + (m.price * (m.selectedQuantity || 1)), 0);
        total += modSum * this.piecesCount;
      }
    }

    return Math.round(total * 100) / 100;
  }

  setOrderMode(mode: 'pieces' | 'weight') {
    this.orderMode = mode;
  }

  changePieces(delta: number) {
    const c=this.product.commerce;if(delta>0&&(c?.mode==='Subscription'||c?.mode==='Digital'&&c.digitalDelivery!=='Code'))return;
    const next = this.piecesCount + delta;
    if (next >= 1 && next <= 50) {
      this.piecesCount = next;
    }
  }

  changeWeight(deltaGrams: number) {
    const next = this.customWeightGrams + deltaGrams;
    if (next >= 250 && next <= 20000) {
      this.customWeightGrams = next;
    }
  }

  selectPrep(option: PreparationOption) {
    this.selectedPrepOption = option;
    this.clearAttention('prep');
  }

  get selectedActivityName(): string | null {
    for (const key of Object.keys(this.selectedModifiersByGroup)) {
      const opt = this.selectedModifiersByGroup[Number(key)];
      if (opt && (opt.nameAr === 'سكني' || opt.nameAr === 'تجاري')) {
        return opt.nameAr;
      }
    }
    return null;
  }

  // --- Smart Pipe Extension Network (Meters Counter) ---
  selectedPipeType: 'none' | 'install_only' | 'supply_and_install' = 'none';
  pipeMeters: number = 20;

  isPipeGroup(group: ModifierGroup): boolean {
    return group.nameAr.includes('مواسير') || group.nameAr.includes('تمديد شبكة');
  }

  get pipeGroup(): ModifierGroup | undefined {
    return this.product.modifierGroups?.find(g => this.isPipeGroup(g));
  }

  get isTank(): boolean {
    return false;
  }

  get selectedPipeRate(): number {
    if (this.selectedPipeType === 'install_only') return 25;
    if (this.selectedPipeType === 'supply_and_install') return 85;
    return 0;
  }

  get pipeTotalCost(): number {
    if (this.selectedPipeType === 'none') return 0;
    return this.pipeMeters * this.selectedPipeRate;
  }

  selectPipeType(type: 'none' | 'install_only' | 'supply_and_install') {
    this.selectedPipeType = type;
    if (type !== 'none' && this.pipeMeters < 20) {
      this.pipeMeters = 20;
    }
  }

  changePipeMeters(delta: number) {
    const next = this.pipeMeters + delta;
    if (next >= 20 && next <= 1000) {
      this.pipeMeters = next;
    }
  }

  setPipeMeters(meters: number) {
    if (meters >= 20) {
      this.pipeMeters = meters;
    }
  }

  onPipeMetersManualChange(val: any) {
    const num = Number(val);
    if (!isNaN(num) && num >= 20) {
      this.pipeMeters = Math.min(1000, num);
    }
  }

  onPipeMetersBlur() {
    if (!this.pipeMeters || this.pipeMeters < 20) {
      this.pipeMeters = 20;
    }
  }

  isGroupVisible(group: ModifierGroup): boolean {
    if (group.nameAr.includes('منظم أو بدون')) {
      return !!this.selectedActivityName;
    }
    return true;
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
    const next = this.getModifierQty(opt) + delta;
    this.modifierQuantities[opt.id] = Math.min(max, Math.max(min, next));
  }

  setModifierQty(opt: ModifierOption, qty: number, event?: Event): void {
    event?.stopPropagation();
    const min = Math.max(1, Number(opt.minQuantity) || 1);
    const max = Math.max(min, Number(opt.maxQuantity) || 100);
    this.modifierQuantities[opt.id] = Math.min(max, Math.max(min, Math.round(Number(qty) || min)));
  }

  onModifierQtyInput(opt: ModifierOption, rawVal: any): void {
    const parsed = parseInt(String(rawVal), 10);
    if (!isNaN(parsed)) {
      const min = Math.max(1, Number(opt.minQuantity) || 1);
      const max = Math.max(min, Number(opt.maxQuantity) || 100);
      this.modifierQuantities[opt.id] = Math.min(max, Math.max(min, parsed));
    }
  }

  onModifierQtyBlur(opt: ModifierOption): void {
    this.setModifierQty(opt, this.modifierQuantities[opt.id] ?? this.getModifierDefaultQty(opt));
  }

  getModifierUnitLabel(opt: ModifierOption): string {
    return this.languageService.text(opt?.unitLabelAr || opt?.unitLabelEn || '', opt?.unitLabelEn || opt?.unitLabelAr || '');
  }

  getModifierTotalCost(opt: ModifierOption): number {
    return Math.round(((Number(opt?.price) || 0) * this.getModifierQty(opt)) * 100) / 100;
  }

  getFilteredGroupOptions(group: ModifierGroup): ModifierOption[] {
    if (!group.options) return [];
    if (group.nameAr.includes('منظم أو بدون')) {
      const activity = this.selectedActivityName;
      if (activity === 'سكني') {
        return group.options.filter(o => o.nameAr === 'بدون' || o.nameAr.includes('سكني') || (!o.nameAr.includes('ضغط عالي') && !o.nameAr.includes('تجاري')));
      } else if (activity === 'تجاري') {
        return group.options.filter(o => o.nameAr === 'بدون' || o.nameAr.includes('ضغط عالي') || o.nameAr.includes('تجاري'));
      }
    }
    return group.options;
  }

  onSingleModifierChange(group: ModifierGroup, optionIdVal: any) {
    if (optionIdVal != null && optionIdVal !== 'null') this.clearAttention(`mod-${group.id}`);
    if (optionIdVal === null || optionIdVal === undefined || optionIdVal === 'null') {
      this.selectedModifiersByGroup[group.id] = null;
      if (group.nameAr.includes('نوع النشاط')) {
        this.resetRegulatorSelection(false);
      }
      return;
    }
    const optionId = Number(optionIdVal);
    const found = group.options?.find(o => o.id === optionId) || null;
    this.selectedModifiersByGroup[group.id] = found;
    if (found?.allowQuantity && this.modifierQuantities[found.id] === undefined) {
      this.modifierQuantities[found.id] = this.getModifierDefaultQty(found);
    }

    if (group.nameAr.includes('نوع النشاط')) {
      this.resetRegulatorSelection(true);
    }
  }

  private resetRegulatorSelection(selectDefaultBedoon = false) {
    if (!this.product.modifierGroups) return;
    const regGroup = this.product.modifierGroups.find(g => g.nameAr.includes('منظم أو بدون'));
    if (regGroup) {
      if (selectDefaultBedoon) {
        const bedoon = regGroup.options?.find(o => o.nameAr === 'بدون') || null;
        this.selectedModifiersByGroup[regGroup.id] = bedoon;
      } else {
        this.selectedModifiersByGroup[regGroup.id] = null;
      }
    }
  }

  toggleMultiModifier(mod: ModifierOption) {
    const exists = this.multiSelectedModifiers.some(m => m.id === mod.id);
    if (exists) {
      this.multiSelectedModifiers = this.multiSelectedModifiers.filter(m => m.id !== mod.id);
    } else {
      if (mod.allowQuantity && this.modifierQuantities[mod.id] === undefined) {
        this.modifierQuantities[mod.id] = this.getModifierDefaultQty(mod);
      }
      this.multiSelectedModifiers = [...this.multiSelectedModifiers, mod];
    }
  }

  isMultiModifierSelected(modId: number): boolean {
    return this.multiSelectedModifiers.some(m => m.id === modId);
  }

  isSuccess = false;

  isAdding = false;
  async onAddToCart(buyNow = false, event?: MouseEvent) {
    if (this.isAdding || this.isSuccess || !this.product?.isAvailable) return;
    if (buyNow && !this.settingsService.settings().enableBuyNow) return;
    if (!this.settingsService.isOnlineOrderingEnabled()) return;
    if(this.product.commerce?.mode==='Vehicle'){this.toast.info('استخدم نموذج طلب المعاينة أو العرض.');return;}
    const missing = this.firstMissingChoice;
    if (missing) {
      this.triggerOptionsAttention(missing);
      return;
    }

    if (this.isSuccess) return;

    const qty = this.orderMode === 'pieces'
      ? this.piecesCount
      : Math.max(1, Math.round(this.customWeightGrams / (this.product.averageUnitWeightGrams || 500)));

    const customGrams = this.orderMode === 'weight'
      ? this.customWeightGrams
      : (this.product.pricingType === 'ByWeight' ? this.piecesCount * (this.product.averageUnitWeightGrams || 500) : undefined);

    this.isAdding = true;
    let added: boolean;
    try {
      const args = [
        this.product,
        qty,
        this.selectedPrepOption ?? undefined,
        this.allSelectedModifiers,
        customGrams,
        this.specialInstructions,
        this.orderMode,
        this.selectedPipeType !== 'none' ? this.pipeMeters : undefined,
        this.selectedVariant ?? undefined, this.booking ?? undefined
      ] as const;

      added = buyNow
        ? await this.cartService.setBuyNowItem(...args)
        : await this.cartService.addItem(...args);

    } catch {
      this.toast.error('تعذر إضافة المنتج. حاول مرة أخرى.');
      return;
    } finally { this.isAdding = false; }

    if (!added) {
      this.isSuccess = false;
      return;
    }

    if (buyNow) {
      this.closeModal.emit();
      await this.router.navigate(['/checkout'], { queryParams: { mode: 'buyNow' }, queryParamsHandling: 'merge' });
      return;
    }
    this.isSuccess = true;
    const btnEl = (event?.currentTarget as HTMLElement | null)
      || (typeof document !== 'undefined' ? document.querySelector('.btn-add-to-basket') as HTMLElement | null : null);
    const startRect = btnEl?.getBoundingClientRect() ?? null;
    const dotBg = (btnEl && typeof window !== 'undefined')
      ? (window.getComputedStyle(btnEl).backgroundColor || '#0a3d62')
      : '#0a3d62';

    this.dismissModal();
    setTimeout(() => {
      this.launchFlyingCartDotFromRect(startRect, dotBg);
    }, 235);
  }

  private launchFlyingCartDotFromRect(startRect: DOMRect | null, dotBg: string): void {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.popCartBadges();
      return;
    }

    const isMobile = window.innerWidth <= 767;
    let cartTarget = isMobile
      ? document.querySelector('.store-bottom-nav .cart-icon, .store-bottom-nav button')
      : document.querySelector('.cart-trigger-btn .cart-icon-wrapper, .cart-trigger-btn');
    if (!cartTarget) {
      cartTarget = document.querySelector('.cart-trigger-btn, .store-bottom-nav .cart-icon');
    }
    if (!startRect || !cartTarget) {
      this.popCartBadges();
      return;
    }

    const cartRect = cartTarget.getBoundingClientRect();
    const startX = startRect.left + startRect.width / 2;
    const startY = startRect.top + startRect.height / 2;
    const targetX = cartRect.left + cartRect.width / 2;
    const targetY = cartRect.top + cartRect.height / 2;

    const dx = targetX - startX;
    const dy = targetY - startY;

    const wrap = document.createElement('div');
    wrap.className = 'flying-cart-dot-wrap';
    wrap.style.cssText = `
      position: fixed;
      left: ${startX}px;
      top: ${startY}px;
      width: 18px;
      height: 18px;
      margin-left: -9px;
      margin-top: -9px;
      z-index: 999999;
      pointer-events: none;
      transition: transform 680ms linear;
    `;

    const dot = document.createElement('div');
    dot.className = 'flying-cart-dot';
    dot.style.cssText = `
      width: 18px;
      height: 18px;
      border-radius: 50%;
      background-color: ${dotBg};
      border: 2px solid #ffffff;
      box-shadow: 0 4px 14px rgba(15, 23, 42, 0.28);
      transition: transform 680ms cubic-bezier(0.2, 0.8, 0.2, 1), opacity 680ms ease;
    `;

    wrap.appendChild(dot);
    document.body.appendChild(wrap);
    void wrap.offsetWidth;

    wrap.style.transform = `translateX(${dx}px)`;
    dot.style.transform = `translateY(${dy}px) scale(0.48)`;
    dot.style.opacity = '0.75';

    setTimeout(() => {
      wrap.remove();
      this.cartService.triggerCartBump();
      this.popCartBadges();
    }, 680);
  }

  private popCartBadges(): void {
    if (typeof document === 'undefined') return;
    const badges = document.querySelectorAll('.cart-badge, .store-bottom-nav .cart-icon b');
    badges.forEach(badge => {
      badge.classList.remove('cart-badge-pop');
      void (badge as HTMLElement).offsetWidth;
      badge.classList.add('cart-badge-pop');
      setTimeout(() => badge.classList.remove('cart-badge-pop'), 450);
    });
  }

  isCopied = false;
  private copyTimeout: any;

  async onShareProduct(event?: Event) {
    if (event) {
      event.stopPropagation();
    }

    if (typeof window === 'undefined') return;

    const productUrl = new URL('/product/' + this.product.id, window.location.origin);
    const tenant = new URLSearchParams(window.location.search).get('tenant');
    if (tenant) productUrl.searchParams.set('tenant', tenant);
    const shareUrl = productUrl.href;
    const storeName = this.settingsService.settings().restaurantName || 'منصة التجارة';
    const shareTitle = `${this.product.nameAr} - ${storeName}`;
    const shareText = `شاهد تفاصيل ومواصفات (${this.product.nameAr}) من ${storeName} 🛒`;

    // Native Web Share API (Pass text without url so apps like WhatsApp won't duplicate the URL)
    if (navigator.share) {
      try {
        await navigator.share({
          title: shareTitle,
          text: shareText,
          url: shareUrl
        });
        this.triggerCopiedState();
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          return;
        }
      }
    }

    // Fallback: Clipboard copy (include URL here so paste has full text + link)
    const clipboardText = `${shareText}\n${shareUrl}`;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(clipboardText);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = clipboardText;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }

      this.triggerCopiedState();
      this.toast.success('تم نسخ الرابط بنجاح! 📋');
    } catch {
      this.toast.info(`رابط الصنف: ${shareUrl}`);
    }
  }

  private triggerCopiedState() {
    this.isCopied = true;
    if (this.copyTimeout) clearTimeout(this.copyTimeout);
    this.copyTimeout = setTimeout(() => {
      this.isCopied = false;
    }, 2500);
  }

  // ===== TOUCH GESTURES (SWIPE BETWEEN IMAGES + SMOOTH iOS FINGER DRAG) =====
  touchStartX = 0;
  touchCurrentX = 0;
  touchStartY = 0;
  touchCurrentY = 0;
  private touchStartTime = 0;
  private bodyDragCandidate = false;
  isDragging = false;
  dragTranslateY = 0;
  isClosing = false;

  get backdropOpacity(): number {
    if (this.isClosing) return 0;
    if (this.dragTranslateY > 0) {
      return Math.max(0.12, 1 - (this.dragTranslateY / 360));
    }
    return 1;
  }

  get modalTransform(): string | null {
    if (this.isClosing) return null;
    if (this.dragTranslateY !== 0) {
      return `translate3d(0, ${this.dragTranslateY}px, 0)`;
    }
    return null;
  }

  get modalTransition(): string {
    if (this.isDragging) return 'none';
    if (this.isClosing) return 'transform 0.18s cubic-bezier(0.32, 0.72, 0, 1)';
    return 'transform 0.24s cubic-bezier(0.22, 1.08, 0.36, 1)';
  }

  onBodyTouchStart(event: TouchEvent, scrollEl: HTMLElement) {
    if (event.touches.length !== 1) return;
    this.bodyDragCandidate = scrollEl.scrollTop <= 1;
    if (this.bodyDragCandidate) {
      this.touchStartX = event.touches[0].clientX;
      this.touchCurrentX = this.touchStartX;
      this.touchStartY = event.touches[0].clientY;
      this.touchCurrentY = this.touchStartY;
      this.touchStartTime = performance.now();
    }
  }

  onBodyTouchMove(event: TouchEvent, scrollEl: HTMLElement) {
    if (!this.bodyDragCandidate || event.touches.length !== 1) return;
    if (!this.isDragging && scrollEl.scrollTop > 1) {
      this.bodyDragCandidate = false;
      return;
    }
    this.touchCurrentX = event.touches[0].clientX;
    this.touchCurrentY = event.touches[0].clientY;
    const deltaX = this.touchCurrentX - this.touchStartX;
    const deltaY = this.touchCurrentY - this.touchStartY;

    // Only engage sheet drag when pulling downward at top of scroll
    if (!this.isDragging) {
      if (deltaY > 8 && Math.abs(deltaY) > Math.abs(deltaX)) {
        this.isDragging = true;
        this.touchStartY = this.touchCurrentY - 8;
      } else if (deltaY < -6) {
        this.bodyDragCandidate = false;
        return;
      } else {
        return;
      }
    }

    const activeDeltaY = this.touchCurrentY - this.touchStartY;
    if (activeDeltaY > 0) {
      this.dragTranslateY = activeDeltaY;
      if (event.cancelable) event.preventDefault();
    } else {
      this.dragTranslateY = Math.max(-18, activeDeltaY * 0.2);
    }
  }

  private isInteractiveGalleryTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    return !!target.closest(
      'button, a, .top-bar-actions, .hero-top-bar, .gallery-nav-btn, .gallery-pagination, .dot-indicator, .gallery-thumbs-strip, .thumb-item'
    );
  }

  private gestureLock: 'none' | 'horizontal' | 'vertical' = 'none';

  onTouchStart(event: TouchEvent) {
    if (this.isInteractiveGalleryTarget(event.target)) return;
    if (event.touches.length === 1) {
      this.touchStartX = event.touches[0].clientX;
      this.touchCurrentX = this.touchStartX;
      this.touchStartY = event.touches[0].clientY;
      this.touchCurrentY = this.touchStartY;
      this.touchStartTime = performance.now();
      this.gestureLock = 'none';
      this.isDragging = false;
      this.dragTranslateY = 0;
    }
  }

  onTouchMove(event: TouchEvent) {
    if (event.touches.length !== 1) return;
    if (this.isInteractiveGalleryTarget(event.target) && this.gestureLock === 'none') return;
    this.touchCurrentX = event.touches[0].clientX;
    this.touchCurrentY = event.touches[0].clientY;
    const deltaX = this.touchCurrentX - this.touchStartX;
    const deltaY = this.touchCurrentY - this.touchStartY;

    if (this.gestureLock === 'none') {
      if (Math.abs(deltaX) < 8 && Math.abs(deltaY) < 8) return;
      if (Math.abs(deltaX) > Math.abs(deltaY) * 1.1) {
        this.gestureLock = 'horizontal';
        this.isDragging = false;
        this.dragTranslateY = 0;
      } else {
        this.gestureLock = 'vertical';
        this.isDragging = true;
        this.touchStartY = this.touchCurrentY;
      }
    }

    if (this.gestureLock === 'horizontal') {
      if (event.cancelable) {
        event.preventDefault();
      }
      return;
    }

    const activeDeltaY = this.touchCurrentY - this.touchStartY;
    if (activeDeltaY > 0) {
      this.dragTranslateY = activeDeltaY;
      if (event.cancelable && activeDeltaY > 4) {
        event.preventDefault();
      }
    } else {
      // Gentle iOS rubber-band pull-up elasticity
      this.dragTranslateY = Math.max(-22, activeDeltaY * 0.22);
      if (event.cancelable && activeDeltaY < -4) {
        event.preventDefault();
      }
    }
  }

  onTouchEnd() {
    this.bodyDragCandidate = false;
    const lock = this.gestureLock;
    const wasDragging = this.isDragging;
    this.gestureLock = 'none';
    this.isDragging = false;

    const deltaX = this.touchCurrentX - this.touchStartX;
    const deltaY = this.touchCurrentY - this.touchStartY;
    const deltaTime = performance.now() - this.touchStartTime;
    if (Math.abs(deltaX) > 12 || Math.abs(deltaY) > 12) {
      this.suppressImageClickUntil = Date.now() + 280;
    }

    // 1. Horizontal swipe gesture between product images (never moves modal)
    if (lock === 'horizontal') {
      this.dragTranslateY = 0;
      if (this.galleryImages.length > 1 && Math.abs(deltaX) > 35) {
        if (deltaX < -35) {
          this.nextImage();
        } else if (deltaX > 35) {
          this.prevImage();
        }
      }
      return;
    }

    if (!wasDragging) return;

    // 2. Vertical swipe gesture to dismiss modal (distance or fast flick)
    const velocityY = this.dragTranslateY / Math.max(1, deltaTime);
    if (this.dragTranslateY > 80 || (this.dragTranslateY > 32 && velocityY > 0.35)) {
      this.dismissModal();
    } else {
      this.dragTranslateY = 0;
    }
  }

  onPointerDown(event: PointerEvent) {
    if (event.pointerType === 'touch') return;
    if (event.button !== 0) return;
    if (this.isInteractiveGalleryTarget(event.target)) return;
    this.touchStartX = event.clientX;
    this.touchCurrentX = this.touchStartX;
    this.touchStartY = event.clientY;
    this.touchCurrentY = this.touchStartY;
    this.touchStartTime = performance.now();
    this.isDragging = true;
    (event.target as HTMLElement)?.setPointerCapture?.(event.pointerId);
  }

  onPointerMove(event: PointerEvent) {
    if (event.pointerType === 'touch') return;
    if (!this.isDragging) return;
    this.touchCurrentX = event.clientX;
    this.touchCurrentY = event.clientY;
    const deltaX = this.touchCurrentX - this.touchStartX;
    const deltaY = this.touchCurrentY - this.touchStartY;
    if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 10) {
      this.dragTranslateY = 0;
      return;
    }
    this.dragTranslateY = deltaY > 0 ? deltaY : 0;
  }

  onPointerUp(event: PointerEvent) {
    if (event.pointerType === 'touch') return;
    if (!this.isDragging) return;
    this.isDragging = false;
    (event.target as HTMLElement)?.releasePointerCapture?.(event.pointerId);
    const deltaX = this.touchCurrentX - this.touchStartX;
    const deltaY = this.touchCurrentY - this.touchStartY;
    const deltaTime = performance.now() - this.touchStartTime;
    if (Math.abs(deltaX) > 10 || Math.abs(deltaY) > 10) {
      this.suppressImageClickUntil = Date.now() + 280;
    }

    // Horizontal swipe on images
    if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 30 && this.galleryImages.length > 1) {
      if (deltaX < -30) {
        this.nextImage();
      } else if (deltaX > 30) {
        this.prevImage();
      }
      this.dragTranslateY = 0;
      return;
    }

    const velocityY = deltaY / Math.max(1, deltaTime);
    if (deltaY > 40 || (deltaY > 15 && velocityY > 0.3)) {
      this.dismissModal();
    } else {
      this.dragTranslateY = 0;
    }
  }

  dismissModal() {
    if (this.isClosing) return;
    this.isClosing = true;
    setTimeout(() => {
      this.closeModal.emit();
    }, 220);
  }

  onClose() {
    this.dismissModal();
  }
}
