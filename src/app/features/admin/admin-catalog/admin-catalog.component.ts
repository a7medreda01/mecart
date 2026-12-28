import { ChangeDetectorRef, DestroyRef, ElementRef } from '@angular/core';
import { CommerceService } from '../../../core/services/commerce.service';
import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { AdminService } from '../../../core/services/admin.service';
import { SettingsService } from '../../../core/services/settings.service';
import { AuthService } from '../../../core/services/auth.service';
import { hasPosModule } from '../../../core/constants/store-modules';
import { NotificationService } from '../../../core/services/notification.service';
import {
  BusinessDomain,
  MenuCategory,
  ModifierGroup,
  ModifierOption,
  PreparationOption,
  PreparationOptionGroup,
  PricingType,
  Product,
  ProductImage
} from '../../../core/models/models';
import { ImageUrlPipe } from '../../../shared/pipes/image-url.pipe';
import { LoadingStateComponent } from '../../../shared/components/loading-state/loading-state.component';
import { CustomSelectComponent, CustomSelectOption } from '../../../shared/components/custom-select/custom-select.component';
import { compressImage } from '../../../core/utils/image-compressor.util';
import { SheetDirective } from '../../../shared/directives/sheet.directive';
import { TapOpenDirective } from '../../../shared/directives/tap-open.directive';
import { ConfirmService } from '../../../core/services/confirm.service';

@Component({
  selector: 'app-admin-catalog',
  standalone: true,
  imports: [CommonModule, FormsModule, ImageUrlPipe, LoadingStateComponent, CustomSelectComponent, SheetDirective, TapOpenDirective],
  templateUrl: './admin-catalog.component.html',
  styleUrl: './admin-catalog.component.scss'
})
export class AdminCatalogComponent implements OnInit {
  private readonly confirm = inject(ConfirmService);
  private readonly adminService = inject(AdminService);
  readonly settingsService = inject(SettingsService);
  private readonly toast = inject(NotificationService);
  private readonly auth = inject(AuthService);
  /** السعر المفتوح بيتكتب في الكاشير، فمالوش لازمة من غيره */
  readonly hasPos = computed(() => hasPosModule(this.auth.currentAdmin()?.modules));

  readonly categoryFilterOptions = computed<CustomSelectOption[]>(() => [
    { value: null, label: `كل الأقسام (${this.categories().length})` },
    ...this.categories().map(c => ({ value: c.id, label: c.nameAr }))
  ]);

  readonly expandedModifierIds = signal<number[]>([]);
  readonly expandedPrepIds = signal<number[]>([]);

  isModifierGroupOpen(id: number): boolean {
    return this.expandedModifierIds().includes(id);
  }

  toggleModifierGroupPanel(id: number): void {
    this.expandedModifierIds.update(ids =>
      ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]
    );
  }

  isPrepGroupOpen(id: number): boolean {
    return this.expandedPrepIds().includes(id);
  }

  togglePrepGroupPanel(id: number): void {
    this.expandedPrepIds.update(ids =>
      ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]
    );
  }

  readonly isEnglishEnabled = computed(() => {
    const s = this.settingsService.settings();
    return s.languageMode !== 'ar_only' && s.enableEnglish !== false;
  });

  get currencySymbol(): string {
    return this.settingsService.settings().currencySymbol || 'ج.م';
  }

  activeTab: 'products' | 'categories' | 'modifiers' | 'cooking-methods' = 'products';

  categories = signal<MenuCategory[]>([]);
  products = signal<Product[]>([]);
  prepGroups = signal<PreparationOptionGroup[]>([]);
  modifierGroups = signal<ModifierGroup[]>([]);
  isLoading = signal<boolean>(false);
  isUploadingProductImage = signal<boolean>(false);
  uploadProgressText = signal<string>('');
  isUploadingCategoryImage = signal<boolean>(false);

  // Search & Filter & Pagination State
  productSearch = signal<string>('');
  categoryFilter = signal<number | null>(null);
  categorySearch = signal<string>('');
  pageIndex = signal<number>(1);
  pageSize = signal<number>(20);
  totalProductsCount = signal<number>(0);
  totalPages = signal<number>(1);
  isLoadingProducts = signal<boolean>(false);
  private searchDebounceTimer?: any;

  // Modifier Groups & Options Management
  showModifierGroupModal = signal<boolean>(false);
  isEditingModifierGroup = signal<boolean>(false);
  modifierGroupForm = {
    id: 0,
    nameAr: '',
    nameEn: '',
    isRequired: false,
    minSelection: 0,
    maxSelection: 1,
    displayOrder: 1
  };

  showModifierOptionModal = signal<boolean>(false);
  isEditingModifierOption = signal<boolean>(false);
  targetModifierGroupId = signal<number>(1);
  modifierOptionForm = {
    id: 0,
    groupId: 1,
    nameAr: '',
    nameEn: '',
    price: 0,
    isAvailable: true,
    displayOrder: 1,
    allowQuantity: false,
    minQuantity: 1,
    maxQuantity: 100,
    defaultQuantity: 1,
    unitLabelAr: '',
    unitLabelEn: '',
    quickQuantitiesText: ''
  };

  filteredProducts = computed(() => this.products());

  filteredCategories = computed(() => {
    const q = this.categorySearch().trim().toLowerCase();
    const list = this.categories();
    if (!q) return list;
    return list.filter(c =>
      (c.nameAr && c.nameAr.toLowerCase().includes(q)) ||
      (c.nameEn && c.nameEn.toLowerCase().includes(q)) ||
      (c.description && c.description.toLowerCase().includes(q))
    );
  });

  // Preparation Option Form Modal
  showPrepOptionModal = signal<boolean>(false);
  isEditingPrepOption = signal<boolean>(false);
  targetGroupId = signal<number>(1);
  prepOptionForm = {
    id: 0,
    groupId: 1,
    nameAr: '',
    nameEn: '',
    price: 0,
    isAvailable: true,
    displayOrder: 1
  };

  // Product Images Gallery State
  productImages: { id?: number; imageUrl: string; isPrimary: boolean; displayOrder: number }[] = [];

  // Business Domains Catalog
  businessDomains: { id: BusinessDomain; label: string; icon: string; description: string }[] = [
    { id: 'Supermarket', label: 'سوبرماركت ومواد غذائية', icon: 'bi-basket2-fill', description: 'أغذية، مشروبات، معلبات، منظفات، مجمدات' },
    { id: 'Restaurant', label: 'مطاعم ومأكولات وكافيهات', icon: 'bi-cup-hot-fill', description: 'وجبات، سندوتشات، مشروبات، حلويات' },
    { id: 'Pharmacy', label: 'صيدلية وعناية طبية', icon: 'bi-capsule', description: 'أدوية، فيتامينات، مستحضرات تجميل، أجهزة طبية' },
    { id: 'AutoParts', label: 'قطع غيار سيارات وورش', icon: 'bi-gear-wide-connected', description: 'قطع غيار، إطارات، بطاريات، فلاتر وزيوت' },
    { id: 'Electronics', label: 'إلكترونيات وأجهزة منزلية', icon: 'bi-tv-fill', description: 'شاشات، هواتف، أجهزة مطبخ، لابتوبات، كابلات' },
    { id: 'GeneralRetail', label: 'تجارة عامة وتوريدات وخدمات', icon: 'bi-shop', description: 'أدوات، ملابس، خدمات، توريدات ومقاولات' },
  ];

  // Product Form Modal
  showProductModal = signal<boolean>(false);
  isEditingProduct = signal<boolean>(false);
  productModalTab = signal<'basic' | 'variants' | 'modifiers' | 'specs'>('basic');

  setProductTab(tab: 'basic' | 'variants' | 'modifiers' | 'specs') {
    this.productModalTab.set(tab);
  }

  nextProductTab() {
    const tabs: ('basic' | 'variants' | 'modifiers' | 'specs')[] = ['basic', 'variants', 'modifiers', 'specs'];
    const idx = tabs.indexOf(this.productModalTab());
    if (idx < tabs.length - 1) this.productModalTab.set(tabs[idx + 1]);
  }

  prevProductTab() {
    const tabs: ('basic' | 'variants' | 'modifiers' | 'specs')[] = ['basic', 'variants', 'modifiers', 'specs'];
    const idx = tabs.indexOf(this.productModalTab());
    if (idx > 0) this.productModalTab.set(tabs[idx - 1]);
  }

  productForm = {
    id: 0,
    categoryId: 1,
    domain: 'Supermarket' as BusinessDomain,
    nameAr: '',
    nameEn: '',
    description: '',
    descriptionEn: '',
    imageUrl: '',
    secondaryImageUrl: '',
    images: [] as { id?: number; imageUrl: string; isPrimary: boolean; displayOrder: number }[],
    brand: '',
    sku: '',
    barcode: '',
    pricingType: 'FixedPerUnit' as PricingType,
    pricePerUnit: 0,
    originalPrice: null as number | null,
    pricePerKg: 0 as number | undefined,
    averageUnitWeightGrams: 500 as number | undefined,
    allowOrderByPieces: true,
    allowOrderByWeight: false,
    preparationTimeMinutes: 0,
    allergyNotice: '',
    allergyNoticeEn: '',
    displayOrder: 0,
    isAvailable: true,
    showOnWebsite: true,
    openPrice: false,
    stockQuantity: 100 as number | null,
    specificationsJson: '',
    preparationOptionGroupIds: [] as number[],
    /** رقم المجموعة ← الطرق المختارة منها للصنف. مش موجودة = كل الطرق. */
    preparationAllowed: {} as Record<number, number[]>,
    modifierGroupIds: [] as number[],

    // Domain Specific Presets & Key-Value Specs
    unitSize: '',
    unitSizeEn: '',
    originCountry: '',
    originCountryEn: '',
    storageType: '',
    activeIngredient: '',
    dosageForm: '',
    requiresPrescription: false,
    oemNumber: '',
    compatibleVehicles: '',
    partCondition: 'جديد أصلي',
    warrantyYears: '',
    warrantyYearsEn: '',
    powerVoltage: '',
    customSpecs: [] as { key: string; keyEn?: string; value: string; valueEn?: string; showEn?: boolean }[]
  };

  specEnExpanded: Record<string, boolean> = {};
  get showEnglishInputs(): boolean {
    const s = this.settingsService.settings();
    const mode = s.languageMode || 'both';
    return mode !== 'ar_only' && Boolean(s.enableEnglish);
  }

  // Quick Add Modifier / Options inside Product Modal
  showQuickModifierPanel = signal<boolean>(false);
  quickModifierMode: 'new_group' | 'add_to_existing' = 'new_group';
  quickSelectedGroupId: number = 0;
  quickGroupNameAr = '';
  quickGroupNameEn = '';
  showQuickGroupEn = false;
  quickGroupType: 'single' | 'multiple' = 'single';
  quickGroupIsRequired = false;
  quickGroupOptions: { nameAr: string; nameEn?: string; price: number; showEn?: boolean }[] = [
    { nameAr: '', nameEn: '', price: 0, showEn: false }
  ];
  quickExistingOptionNameAr = '';
  quickExistingOptionNameEn = '';
  showQuickExistingEn = false;
  quickExistingOptionPrice = 0;
  isSavingQuickModifier = signal<boolean>(false);

  // Category Form Modal
  showCategoryModal = signal<boolean>(false);
  isEditingCategory = signal<boolean>(false);
  categoryForm = {
    id: 0,
    nameAr: '',
    nameEn: '',
    description: '',
    descriptionEn: '',
    imageUrl: '',
    iconName: 'bi-grid-fill',
    domain: 'Supermarket' as BusinessDomain,
    displayOrder: 0,
    isActive: true
  };

  private readonly commerceApi = inject(CommerceService);
  private readonly commerceCdr = inject(ChangeDetectorRef);
  activityPresets: any[] = [];
  commerceResources: any[] = [];
  productActivityPreset = '';
  showAllCommerceModes = signal(false);

  readonly allCommerceModes = [
    { id: 'Physical', label: 'منتج عادي ملموس (شحن / استلام)', desc: 'منتج فيزيائي يمر بمراحل الشحن والتسليم المعتادة', icon: 'bi-box-seam' },
    { id: 'Booking', label: 'حجز موعد أو خدمة أو تأجير', desc: 'تحديد فترة وسعة الموعد أو تأجير مرن', icon: 'bi-calendar-check' },
    { id: 'Vehicle', label: 'معاينة وعرض موديل / مركبة / تقسيط', desc: 'معاينة ميدانية، عروض أسعار، وحساب أقساط ومقدم', icon: 'bi-clipboard-check' },
    { id: 'Digital', label: 'منتج رقمي (ملفات / أكواد تفعيل)', desc: 'تنزيل ملفات PDF أو أكواد وسيريالات ضمان بعد الدفع', icon: 'bi-file-earmark-code' },
    { id: 'Subscription', label: 'اشتراك دوري متجدد', desc: 'تجديد دوري ومتابعة استحقاق بعد تأكيد الدفع', icon: 'bi-arrow-repeat' },
    { id: 'Perishable', label: 'تشغيلات وتواريخ صلاحية', desc: 'مخزون بتواريخ صلاحية وسحب الأقرب انتهاءً أولاً', icon: 'bi-calendar-date' },
    { id: 'Prescription', label: 'صيدلية (أدوية وروشتات طبية)', desc: 'يشترط مراجعة وصفة طبية معتمدة قبل الصرف', icon: 'bi-capsule' }
  ];

  readonly storeActivityPreset = computed(() => this.settingsService.settings().activityPreset || 'all');

  readonly availableCommerceModes = computed(() => {
    if (this.showAllCommerceModes()) {
      return this.allCommerceModes;
    }
    const preset = this.productActivityPreset || this.storeActivityPreset();
    const domain = this.productForm.domain || this.settingsService.settings().defaultDomain || 'GeneralRetail';

    if (preset === 'all' || (!preset && !domain)) {
      return this.allCommerceModes;
    }

    if (preset === 'furniture' || preset === 'homeware') {
      return this.allCommerceModes.filter(m => ['Physical', 'Booking', 'Vehicle', 'Digital', 'Subscription'].includes(m.id));
    }
    if (preset === 'clothing' || preset === 'shoes') {
      return this.allCommerceModes.filter(m => ['Physical', 'Digital'].includes(m.id));
    }
    if (preset === 'pharmacy' || domain === 'Pharmacy') {
      return this.allCommerceModes.filter(m => ['Physical', 'Prescription', 'Perishable', 'Subscription', 'Booking'].includes(m.id));
    }
    if (preset === 'grocery' || preset === 'perishable' || domain === 'Supermarket') {
      return this.allCommerceModes.filter(m => ['Physical', 'Perishable', 'Subscription', 'Booking'].includes(m.id));
    }
    if (preset === 'restaurant' || domain === 'Restaurant') {
      return this.allCommerceModes.filter(m => ['Physical', 'Booking', 'Subscription'].includes(m.id));
    }
    if (preset === 'auto-parts' || domain === 'AutoParts') {
      return this.allCommerceModes.filter(m => ['Physical', 'Vehicle', 'Booking'].includes(m.id));
    }
    if (preset === 'electronics' || domain === 'Electronics') {
      return this.allCommerceModes.filter(m => ['Physical', 'Digital', 'Vehicle', 'Booking', 'Subscription'].includes(m.id));
    }
    if (preset === 'cars') {
      return this.allCommerceModes.filter(m => ['Vehicle', 'Booking', 'Physical', 'Digital'].includes(m.id));
    }
    if (preset === 'services' || preset === 'rental') {
      return this.allCommerceModes.filter(m => ['Booking', 'Subscription', 'Physical'].includes(m.id));
    }
    if (preset === 'digital') {
      return this.allCommerceModes.filter(m => ['Digital', 'Subscription'].includes(m.id));
    }

    return this.allCommerceModes;
  });

  readonly suggestedSpecs = computed(() => {
    const preset = this.productActivityPreset || this.storeActivityPreset();
    const domain = this.productForm.domain || this.settingsService.settings().defaultDomain || 'GeneralRetail';

    let base: string[];
    if (preset === 'furniture') {
      base = ['نوع الخشب والخامة', 'الاستخدام (داخلي/خارجي)', 'الوزن التقريبي', 'عدد القطع'];
    } else if (preset === 'homeware') {
      base = ['الخامة', 'عدد القطع', 'آمن لغسالة الأطباق / الميكروويف', 'اللون'];
    } else if (preset === 'clothing') {
      base = ['الخامة', 'القصة / الموديل', 'تعليمات الغسيل والعناية', 'الموسم'];
    } else if (preset === 'shoes') {
      base = ['خامة الجلد / القماش', 'نوع البطانة', 'الاستخدام', 'مقاوم للماء'];
    } else if (preset === 'pharmacy' || domain === 'Pharmacy') {
      base = ['التركيز', 'حجم العبوة', 'طريقة الحفظ', 'دواعي الاستعمال'];
    } else if (preset === 'grocery' || preset === 'perishable' || domain === 'Supermarket') {
      base = ['القيمة الغذائية', 'المكونات', 'العدد داخل العبوة', 'درجة التحميص / النكهة'];
    } else if (preset === 'restaurant' || domain === 'Restaurant') {
      base = ['المكونات الأساسية', 'درجة الحرارة (سبايسي)', 'السعرات الحرارية', 'يكفي كم فرد'];
    } else if (preset === 'auto-parts' || domain === 'AutoParts') {
      base = ['بلد الصنع', 'فترة الضمان', 'موضع التركيب'];
    } else if (preset === 'electronics' || domain === 'Electronics') {
      base = ['الذاكرة العشوائية (RAM)', 'سعة التخزين', 'المعالج', 'حجم الشاشة', 'سعة البطارية'];
    } else if (preset === 'cars') {
      base = ['سنة الصنع', 'الفئة', 'ناقل الحركة', 'نوع الوقود', 'الكيلومترات', 'سعة المحرك (CC)', 'حالة الدهان والفحص'];
    } else if (preset === 'beauty') {
      base = ['المكونات', 'التركيز', 'نوع البشرة المناسب', 'طريقة الاستخدام'];
    } else {
      base = ['الخامة', 'الوزن', 'عدد القطع', 'ملاحظات إضافية'];
    }

    const addedKeys = new Set((this.productForm.customSpecs || []).map((s: any) => (s.key || '').trim()));
    return base.filter(k => !addedKeys.has(k));
  });

  addQuickSpec(specKey: string) {
    if (!this.productForm.customSpecs) {
      this.productForm.customSpecs = [];
    }
    const existing = this.productForm.customSpecs.find((s: any) => s.key === specKey);
    if (!existing) {
      this.productForm.customSpecs.push({ key: specKey, value: '' });
    }
  }

  productCommerce: any = { mode: 'Physical', prescriptionRequired: false, resourceId: null, durationMinutes: 60, flexibleDuration: false, maxDurationMinutes: 43200, subscriptionDays: 30, digitalDelivery: 'File', depositAmount: 0 };

  applyPreset(id: string) {
    if (!id) {
      this.productActivityPreset = '';
      return;
    }
    const preset = this.activityPresets.find(p => p.id === id);
    if (!preset) return;
    this.productActivityPreset = id;
    this.productForm.domain = preset.domain;
    this.productCommerce = { ...this.productCommerce, mode: preset.mode, prescriptionRequired: id === 'pharmacy', flexibleDuration: id === 'rental' };
    if (preset.mode !== 'Physical' && preset.mode !== 'Perishable') {
      this.setPricing('FixedPerUnit');
      this.variantRows = [];
      this.variantGroupBy = 'color';
      this.bulkVariantInputs = {};
      this.productForm.preparationOptionGroupIds = [];
    }
    for (const key of preset.fields || []) {
      if (!this.productForm.customSpecs.some((s: any) => s.key === key)) {
        this.productForm.customSpecs.push({ key, value: '' });
      }
    }
  }
  ngOnInit() {
    this.commerceApi.presets.subscribe(rows=>{this.activityPresets=rows;this.commerceCdr.markForCheck();});this.commerceApi.resources().subscribe(rows=>{this.commerceResources=rows;this.commerceCdr.markForCheck();});
    this.loadAll();
  }

  loadAll() {
    this.isLoading.set(true);
    this.adminService.getCategories().subscribe(cats => this.categories.set(cats || []));
    this.loadProducts(1);
    this.adminService.getPreparationGroups().subscribe(groups => this.prepGroups.set(groups || []));
    this.adminService.getModifierGroups().subscribe(groups => this.modifierGroups.set(groups || []));
  }

  loadProducts(page: number = 1) {
    this.pageIndex.set(page);
    this.isLoadingProducts.set(true);
    this.adminService.getProducts({
      categoryId: this.categoryFilter(),
      search: this.productSearch().trim() || undefined,
      page: page,
      pageSize: this.pageSize()
    }).subscribe({
      next: (res) => {
        this.products.set(res?.items || []);
        this.totalProductsCount.set(res?.totalCount || 0);
        this.totalPages.set(res?.totalPages || Math.ceil((res?.totalCount || 0) / this.pageSize()) || 1);
        this.isLoadingProducts.set(false);
        this.isLoading.set(false);
      },
      error: () => {
        this.isLoadingProducts.set(false);
        this.isLoading.set(false);
      }
    });
  }

  /** رقم الصنف اللي بيتحرك دلوقتي (عشان ضغطتين ورا بعض مايتلخبطوش) */
  readonly movingProductId = signal<number | null>(null);

  /** الترتيب بيتغير على القايمة الكاملة أو القسم، مش على نتايج البحث. */
  canMoveProduct(index: number, direction: 'up' | 'down'): boolean {
    if (this.movingProductId() !== null || this.isLoadingProducts() || this.productSearch().trim()) return false;
    const position = (this.pageIndex() - 1) * this.pageSize() + index;
    return direction === 'up' ? position > 0 : position < this.totalProductsCount() - 1;
  }

  moveProduct(prod: Product, index: number, direction: 'up' | 'down') {
    if (!this.canMoveProduct(index, direction)) return;
    this.movingProductId.set(prod.id);
    this.adminService.moveProduct(prod.id, direction, this.categoryFilter()).subscribe({
      next: position => {
        this.movingProductId.set(null);
        // لو الصنف عدّى لصفحة تانية نروح معاه
        this.loadProducts(Math.floor(position / this.pageSize()) + 1);
      },
      error: () => {
        this.movingProductId.set(null);
        this.toast.error('تعذر تغيير ترتيب الصنف، حاول مرة أخرى.');
        this.loadProducts(this.pageIndex());
      }
    });
  }

  // ===== ترتيب الأصناف بالسحب =====
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly dragProduct = signal<Product | null>(null);
  /** الصنف هيقع قبل/بعد أنهي صنف لو اتساب دلوقتي (فاضي = مكانه زي ما هو). */
  readonly dropSpot = signal<{ id: number; after: boolean } | null>(null);
  readonly dragPoint = signal({ x: 0, y: 0 });
  private endDrag?: (drop: boolean) => void;

  readonly canDragProducts = computed(() =>
    !this.productSearch().trim() && this.movingProductId() === null && this.totalProductsCount() > 1
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => this.endDrag?.(false));
  }

  startProductDrag(event: PointerEvent, prod: Product) {
    if (event.button !== 0 || this.dragProduct() || !this.canDragProducts()) return;
    event.preventDefault();
    const handle = event.currentTarget as HTMLElement;
    // اللمس بيثبّت الأحداث على المقبض، والمقبض بيختفي لو الصفحة اتغيرت أثناء السحب
    if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);

    const scroller = this.scrollParent(handle);
    let frame = 0;
    let pageTimer: ReturnType<typeof setInterval> | undefined;
    let pageStep = 0;

    const track = () => {
      const { x, y } = this.dragPoint();
      this.dropSpot.set(this.findDropSpot(prod.id, y));
      // الوقوف بالصنف على زرار السابق/التالي بيقلّب الصفحة
      const nav = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-page-step]');
      const step = Number(nav?.dataset['pageStep'] || 0);
      if (step === pageStep) return;
      pageStep = step;
      clearInterval(pageTimer);
      if (step) pageTimer = setInterval(() => { if (!this.isLoadingProducts()) this.goToPage(this.pageIndex() + step); }, 800);
    };
    const loop = () => {
      const { y } = this.dragPoint();
      const edge = 90;
      const speed = y < edge ? y - edge : y > window.innerHeight - edge ? y - (window.innerHeight - edge) : 0;
      if (speed) scroller.scrollTop += Math.max(-18, Math.min(18, speed / 4));
      track();
      frame = requestAnimationFrame(loop);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== event.pointerId) return;
      this.dragPoint.set({ x: e.clientX, y: e.clientY });
      track();
    };
    const up = (e: PointerEvent) => { if (e.pointerId === event.pointerId) this.endDrag?.(true); };
    const cancel = (e: PointerEvent) => { if (e.pointerId === event.pointerId) this.endDrag?.(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') this.endDrag?.(false); };

    this.endDrag = drop => {
      this.endDrag = undefined;
      cancelAnimationFrame(frame);
      clearInterval(pageTimer);
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', cancel);
      document.removeEventListener('keydown', key);
      document.body.style.userSelect = '';
      const spot = drop ? this.findDropSpot(prod.id, this.dragPoint().y) : null;
      this.dragProduct.set(null);
      this.dropSpot.set(null);
      if (spot) this.placeProduct(prod, spot);
    };

    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', cancel);
    document.addEventListener('keydown', key);
    document.body.style.userSelect = 'none';
    this.dragPoint.set({ x: event.clientX, y: event.clientY });
    this.dragProduct.set(prod);
    frame = requestAnimationFrame(loop);
  }

  private findDropSpot(id: number, y: number): { id: number; after: boolean } | null {
    // جدول الكمبيوتر وكروت الموبايل الاتنين في الصفحة؛ اللي ظاهر بس هو اللي بيتحسب
    const rows = Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('[data-product-id]')).filter(r => r.offsetParent);
    if (!rows.length) return null;
    const ids = rows.map(r => Number(r.dataset['productId']));
    const found = rows.findIndex(r => { const box = r.getBoundingClientRect(); return y < box.top + box.height / 2; });
    const at = found < 0 ? rows.length : found;
    const from = ids.indexOf(id);
    if (from >= 0 && (at === from || at === from + 1)) return null;
    const spot = at < rows.length ? { id: ids[at], after: false } : { id: ids[rows.length - 1], after: true };
    const current = this.dropSpot();
    return current?.id === spot.id && current.after === spot.after ? current : spot;
  }

  private scrollParent(el: HTMLElement): Element {
    for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
      if (node.scrollHeight > node.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(node).overflowY)) return node;
    }
    return document.scrollingElement ?? document.documentElement;
  }

  private placeProduct(prod: Product, spot: { id: number; after: boolean }) {
    this.movingProductId.set(prod.id);
    // الصف بيروح مكانه فوراً، والقايمة بتتحدّث من السيرفر بعدها
    this.products.update(list => {
      const rest = list.filter(p => p.id !== prod.id);
      rest.splice(rest.findIndex(p => p.id === spot.id) + (spot.after ? 1 : 0), 0, prod);
      return rest;
    });
    this.adminService.placeProduct(prod.id, spot.id, spot.after, this.categoryFilter()).subscribe({
      next: () => {
        this.movingProductId.set(null);
        this.loadProducts(this.pageIndex());
      },
      error: (err) => {
        this.movingProductId.set(null);
        this.toast.error(this.extractErrorMessage(err, 'تعذر تغيير ترتيب الصنف، حاول مرة أخرى.'));
        this.loadProducts(this.pageIndex());
      }
    });
  }

  onProductSearchChange(val: string) {
    this.productSearch.set(val);
    if (this.searchDebounceTimer) clearTimeout(this.searchDebounceTimer);
    this.searchDebounceTimer = setTimeout(() => {
      this.loadProducts(1);
    }, 300);
  }

  onCategoryFilterChange(catId: any) {
    const parsed = (catId === 'null' || catId === null || catId === '') ? null : Number(catId);
    this.categoryFilter.set(parsed);
    this.loadProducts(1);
  }

  onPageSizeChange(size: any) {
    this.pageSize.set(Number(size));
    this.loadProducts(1);
  }

  goToPage(page: number) {
    if (page >= 1 && page <= this.totalPages() && page !== this.pageIndex()) {
      this.loadProducts(page);
    }
  }

  openNewProductModal() {
    const storePreset = this.settingsService.settings().activityPreset || '';
    const storeDomain = this.settingsService.settings().defaultDomain || 'GeneralRetail';
    const isAll = storePreset === 'all' || this.settingsService.settings().isMultiDomain === true;

    this.productActivityPreset = isAll ? '' : storePreset;
    this.productCommerce = { mode: 'Physical', prescriptionRequired: false, resourceId: null, durationMinutes: 60, flexibleDuration: false, maxDurationMinutes: 43200, subscriptionDays: 30, digitalDelivery: 'File', depositAmount: 0 };
    this.isEditingProduct.set(false);
    this.variantRows = [];
    this.variantGroupBy = 'color';
    this.bulkVariantInputs = {};
    this.editingProductVersion = undefined;
    this.productImages = [];
    const firstCat = this.categories()[0];
    const catId = firstCat?.id || 1;
    const catDomain = firstCat?.domain || storeDomain;
    this.productForm = {
      id: 0,
      categoryId: catId,
      domain: catDomain,
      nameAr: '',
      nameEn: '',
      description: '',
      descriptionEn: '',
      imageUrl: '',
      secondaryImageUrl: '',
      images: [],
      brand: '',
      sku: '',
      barcode: '',
      pricingType: 'FixedPerUnit',
      pricePerUnit: 0,
      originalPrice: null,
      pricePerKg: undefined,
      averageUnitWeightGrams: undefined,
      allowOrderByPieces: true,
      allowOrderByWeight: false,
      preparationTimeMinutes: 0,
      allergyNotice: '',
      allergyNoticeEn: '',
      displayOrder: 0,
      isAvailable: true,
      showOnWebsite: true,
      openPrice: false,
      stockQuantity: 100,
      specificationsJson: '',
      preparationOptionGroupIds: [],
      preparationAllowed: {},
      modifierGroupIds: [],
      unitSize: '',
      unitSizeEn: '',
      originCountry: '',
      originCountryEn: '',
      storageType: '',
      activeIngredient: '',
      dosageForm: '',
      requiresPrescription: false,
      oemNumber: '',
      compatibleVehicles: '',
      partCondition: 'جديد أصلي',
      warrantyYears: '',
      warrantyYearsEn: '',
      powerVoltage: '',
      customSpecs: []
    };
    if (this.productActivityPreset) {
      this.applyPreset(this.productActivityPreset);
    }
    this.showQuickModifierPanel.set(false);
    this.productModalTab.set('basic');
    this.showProductModal.set(true);
  }

  onProductCategoryChange(catId: any) {
    const num = Number(catId);
    this.productForm.categoryId = num;
    const cat = this.categories().find(c => c.id === num);
    if (cat?.domain) {
      this.productForm.domain = cat.domain;
    }
  }

  openEditProductModal(prod: Product) {
    const storePreset = this.settingsService.settings().activityPreset || '';
    const isAll = storePreset === 'all' || this.settingsService.settings().isMultiDomain === true;
    this.productActivityPreset = prod.activityPreset || (!isAll ? storePreset : '');
    this.productCommerce = { mode: 'Physical', ...prod.commerce };
    this.isEditingProduct.set(true);
    this.editingProductVersion = prod.version;

    const imgs: { id?: number; imageUrl: string; isPrimary: boolean; displayOrder: number }[] = [];
    if (prod.images && prod.images.length > 0) {
      const sorted = [...prod.images].sort((a, b) => {
        if (a.isPrimary) return -1;
        if (b.isPrimary) return 1;
        return a.displayOrder - b.displayOrder;
      });
      sorted.forEach((img) => {
        if (img.imageUrl && !imgs.some(x => x.imageUrl === img.imageUrl)) {
          imgs.push({
            id: img.id,
            imageUrl: img.imageUrl,
            isPrimary: imgs.length === 0,
            displayOrder: imgs.length
          });
        }
      });
    } else {
      if (prod.imageUrl && prod.imageUrl.trim()) {
        imgs.push({ imageUrl: prod.imageUrl.trim(), isPrimary: true, displayOrder: 0 });
      }
      if (prod.secondaryImageUrl) {
        const parts = prod.secondaryImageUrl.split(';').map(s => s.trim()).filter(Boolean);
        for (const p of parts) {
          if (!imgs.some(x => x.imageUrl === p)) {
            imgs.push({ imageUrl: p, isPrimary: false, displayOrder: imgs.length });
          }
        }
      }
    }
    this.productImages = imgs;
    this.variantRows = JSON.parse(JSON.stringify(prod.variants || [])).map((v: any) => ({ ...v, images: Array.isArray(v.images) ? v.images : [] }));
    this.normalizeVariantKeys();
    this.variantGroupBy = prod.commerce?.variantGroupBy === 'size' ? 'size' : 'color';
    this.bulkVariantInputs = {};

    const cat = this.categories().find(c => c.id === prod.categoryId);
    const domain = prod.domain || cat?.domain || 'Supermarket';

    this.productForm = {
      id: prod.id,
      categoryId: prod.categoryId,
      domain: domain,
      nameAr: prod.nameAr,
      nameEn: prod.nameEn || '',
      description: prod.description || '',
      descriptionEn: prod.descriptionEn || '',
      imageUrl: prod.imageUrl || '',
      secondaryImageUrl: prod.secondaryImageUrl || '',
      images: imgs,
      brand: prod.brand || '',
      sku: prod.sku || '',
      barcode: prod.barcode || '',
      pricingType: prod.pricingType,
      pricePerUnit: prod.pricePerUnit,
      originalPrice: prod.originalPrice || null,
      pricePerKg: prod.pricePerKg || prod.pricePerUnit,
      averageUnitWeightGrams: prod.averageUnitWeightGrams || 500,
      allowOrderByPieces: prod.allowOrderByPieces,
      allowOrderByWeight: prod.allowOrderByWeight,
      preparationTimeMinutes: prod.preparationTimeMinutes,
      allergyNotice: prod.allergyNotice || '',
      allergyNoticeEn: '',
      displayOrder: prod.displayOrder,
      isAvailable: prod.isAvailable,
      showOnWebsite: prod.showOnWebsite !== false,
      openPrice: !!prod.openPrice,
      stockQuantity: prod.stockQuantity ?? 100,
      specificationsJson: prod.specificationsJson || '',
      ...this.prepSelectionOf(prod),
      modifierGroupIds: (prod.modifierGroups?.map(g => Number(g.id)) || []).filter(n => n > 0),
      unitSize: '',
      unitSizeEn: '',
      originCountry: '',
      originCountryEn: '',
      storageType: '',
      activeIngredient: '',
      dosageForm: '',
      requiresPrescription: false,
      oemNumber: '',
      compatibleVehicles: '',
      partCondition: 'جديد أصلي',
      warrantyYears: '',
      warrantyYearsEn: '',
      powerVoltage: '',
      customSpecs: []
    };

    this.parseSpecificationsJson(prod.specificationsJson);
    this.syncProductImagesToForm();
    this.showQuickModifierPanel.set(false);
    this.productModalTab.set('basic');
    this.showProductModal.set(true);

    // Fetch fresh full product details to ensure groups and specs are completely up to date
    this.adminService.getProductById(prod.id).subscribe({
      next: (fresh) => {
        if (!fresh || this.productForm.id !== fresh.id || !this.showProductModal()) return;
        this.editingProductVersion = fresh.version;
        this.productForm.showOnWebsite = fresh.showOnWebsite !== false;
        this.productForm.openPrice = !!fresh.openPrice;
        if (fresh.preparationGroups) {
          Object.assign(this.productForm, this.prepSelectionOf(fresh));
        }
        if (fresh.modifierGroups) {
          this.productForm.modifierGroupIds = fresh.modifierGroups.map(g => Number(g.id)).filter(n => n > 0);
        }
      },
      error: () => {}
    });
  }

  // Specifications Parsing & Building
  addCustomSpec() {
    this.productForm.customSpecs.push({ key: '', value: '' });
  }

  removeCustomSpec(index: number) {
    this.productForm.customSpecs.splice(index, 1);
  }

  buildSpecificationsJson(): string {
    const specs: { [key: string]: any } = {};

    if (this.productForm.unitSize?.trim()) specs['unitSize'] = this.productForm.unitSize.trim();
    if (this.productForm.unitSizeEn?.trim()) specs['unitSizeEn'] = this.productForm.unitSizeEn.trim();
    if (this.productForm.originCountry?.trim()) specs['originCountry'] = this.productForm.originCountry.trim();
    if (this.productForm.originCountryEn?.trim()) specs['originCountryEn'] = this.productForm.originCountryEn.trim();
    if (this.productForm.storageType?.trim()) specs['storageType'] = this.productForm.storageType.trim();
    if (this.productForm.activeIngredient?.trim()) specs['activeIngredient'] = this.productForm.activeIngredient.trim();
    if (this.productForm.dosageForm?.trim()) specs['dosageForm'] = this.productForm.dosageForm.trim();
    if (this.productForm.requiresPrescription) specs['requiresPrescription'] = 'نعم - يلزم وصفة طبية';
    if (this.productForm.domain === 'AutoParts') {
      if (this.productForm.oemNumber?.trim()) specs['oemNumber'] = this.productForm.oemNumber.trim();
      if (this.productForm.compatibleVehicles?.trim()) specs['compatibleVehicles'] = this.productForm.compatibleVehicles.trim();
      if (this.productForm.partCondition?.trim()) specs['partCondition'] = this.productForm.partCondition.trim();
    }
    if (this.productForm.warrantyYears?.trim()) specs['warrantyYears'] = this.productForm.warrantyYears.trim();
    if (this.productForm.warrantyYearsEn?.trim()) specs['warrantyYearsEn'] = this.productForm.warrantyYearsEn.trim();
    if (this.productForm.powerVoltage?.trim()) specs['powerVoltage'] = this.productForm.powerVoltage.trim();
    if (this.productForm.allergyNoticeEn?.trim()) specs['allergyNoticeEn'] = this.productForm.allergyNoticeEn.trim();

    const customEn: Record<string, { keyEn?: string; valueEn?: string }> = {};
    if (this.productForm.customSpecs && this.productForm.customSpecs.length > 0) {
      for (const row of this.productForm.customSpecs) {
        const k = row.key?.trim();
        const v = row.value?.trim();
        if (k && v) {
          specs[k] = v;
          if (row.keyEn?.trim() || row.valueEn?.trim()) {
            customEn[k] = {
              keyEn: row.keyEn?.trim() || '',
              valueEn: row.valueEn?.trim() || ''
            };
          }
        }
      }
    }
    if (Object.keys(customEn).length > 0) {
      specs['__customEn'] = customEn;
    }

    return Object.keys(specs).length > 0 ? JSON.stringify(specs) : '';
  }

  parseSpecificationsJson(jsonStr?: string) {
    this.productForm.unitSize = '';
    this.productForm.unitSizeEn = '';
    this.productForm.originCountry = '';
    this.productForm.originCountryEn = '';
    this.productForm.storageType = '';
    this.productForm.activeIngredient = '';
    this.productForm.dosageForm = '';
    this.productForm.requiresPrescription = false;
    this.productForm.oemNumber = '';
    this.productForm.compatibleVehicles = '';
    this.productForm.partCondition = 'جديد أصلي';
    this.productForm.warrantyYears = '';
    this.productForm.warrantyYearsEn = '';
    this.productForm.powerVoltage = '';
    this.productForm.allergyNoticeEn = '';
    this.productForm.customSpecs = [];
    this.specEnExpanded = {};

    if (!jsonStr) return;

    try {
      const obj = JSON.parse(jsonStr);
      if (typeof obj === 'object' && obj !== null) {
        if (obj['unitSize']) this.productForm.unitSize = obj['unitSize'];
        if (obj['unitSizeEn']) { this.productForm.unitSizeEn = obj['unitSizeEn']; this.specEnExpanded['unitSize'] = true; }
        if (obj['originCountry']) this.productForm.originCountry = obj['originCountry'];
        if (obj['originCountryEn']) { this.productForm.originCountryEn = obj['originCountryEn']; this.specEnExpanded['originCountry'] = true; }
        if (obj['storageType']) this.productForm.storageType = obj['storageType'];
        if (obj['activeIngredient']) this.productForm.activeIngredient = obj['activeIngredient'];
        if (obj['dosageForm']) this.productForm.dosageForm = obj['dosageForm'];
        if (obj['requiresPrescription']) this.productForm.requiresPrescription = true;
        if (obj['oemNumber']) this.productForm.oemNumber = obj['oemNumber'];
        if (obj['compatibleVehicles']) this.productForm.compatibleVehicles = obj['compatibleVehicles'];
        if (obj['partCondition']) this.productForm.partCondition = obj['partCondition'];
        if (obj['warrantyYears']) this.productForm.warrantyYears = obj['warrantyYears'];
        if (obj['warrantyYearsEn']) { this.productForm.warrantyYearsEn = obj['warrantyYearsEn']; this.specEnExpanded['warrantyYears'] = true; }
        if (obj['powerVoltage']) this.productForm.powerVoltage = obj['powerVoltage'];
        if (obj['allergyNoticeEn']) { this.productForm.allergyNoticeEn = obj['allergyNoticeEn']; this.specEnExpanded['allergyNotice'] = true; }

        const standardKeys = new Set([
          'unitSize', 'unitSizeEn', 'originCountry', 'originCountryEn', 'storageType', 'activeIngredient',
          'dosageForm', 'requiresPrescription', 'oemNumber', 'compatibleVehicles',
          'partCondition', 'warrantyYears', 'warrantyYearsEn', 'powerVoltage', 'allergyNoticeEn', 'category', '__customEn'
        ]);
        const customEn = (obj['__customEn'] && typeof obj['__customEn'] === 'object') ? obj['__customEn'] : {};

        for (const [k, v] of Object.entries(obj)) {
          if (!standardKeys.has(k) && typeof v === 'string' && v.trim()) {
            const enData = customEn[k];
            const hasEn = Boolean(enData?.keyEn || enData?.valueEn);
            this.productForm.customSpecs.push({
              key: k,
              keyEn: enData?.keyEn || '',
              value: v.trim(),
              valueEn: enData?.valueEn || '',
              showEn: hasEn
            });
          }
        }
      }
    } catch {
      // Ignore
    }
  }

  // Quick Add Options & Modifiers Methods
  toggleQuickModifierPanel() {
    this.showQuickModifierPanel.update(v => !v);
    if (this.showQuickModifierPanel()) {
      this.resetQuickModifierForm();
    }
  }

  resetQuickModifierForm() {
    this.quickGroupNameAr = '';
    this.quickGroupNameEn = '';
    this.showQuickGroupEn = false;
    this.quickGroupType = 'single';
    this.quickGroupIsRequired = false;
    this.quickGroupOptions = [{ nameAr: '', nameEn: '', price: 0, showEn: false }];
    this.quickSelectedGroupId = this.modifierGroups()[0]?.id || 0;
    this.quickExistingOptionNameAr = '';
    this.quickExistingOptionNameEn = '';
    this.showQuickExistingEn = false;
    this.quickExistingOptionPrice = 0;
  }

  addQuickOptionRow() {
    this.quickGroupOptions.push({ nameAr: '', nameEn: '', price: 0, showEn: false });
  }

  removeQuickOptionRow(index: number) {
    if (this.quickGroupOptions.length > 1) {
      this.quickGroupOptions.splice(index, 1);
    }
  }

  saveQuickModifierGroup(onCompleted?: () => void) {
    const name = this.quickGroupNameAr.trim();
    if (!name) {
      this.toast.error('يرجى كتابة اسم مجموعة الخيارات (مثال: الحجم، الإضافات، اللون...)');
      return;
    }

    const validOptions = this.quickGroupOptions.filter(o => o.nameAr.trim().length > 0);
    if (validOptions.length === 0) {
      this.toast.error('يرجى إضافة خيار واحد على الأقل داخل المجموعة (مثال: حجم كبير، صوص خاص...)');
      return;
    }

    this.isSavingQuickModifier.set(true);

    const groupDto = {
      nameAr: name,
      nameEn: this.quickGroupNameEn.trim() || undefined,
      isRequired: this.quickGroupIsRequired,
      minSelection: this.quickGroupIsRequired ? 1 : 0,
      maxSelection: this.quickGroupType === 'single' ? 1 : 10,
      displayOrder: this.modifierGroups().length + 1
    };

    this.adminService.createModifierGroup(groupDto).subscribe({
      next: (createdGroup) => {
        const createdGroupId = Number(createdGroup.id);
        const optionObservables = validOptions.map((opt, idx) =>
          this.adminService.createModifierOption(createdGroupId, {
            nameAr: opt.nameAr.trim(),
            nameEn: opt.nameEn?.trim() || undefined,
            price: Number(opt.price) || 0,
            displayOrder: idx + 1,
            isAvailable: true
          })
        );

        const attachGroupAndFinish = () => {
          this.adminService.getModifierGroups().subscribe({
            next: groups => {
              this.modifierGroups.set(groups || []);
              if (createdGroupId > 0 && !this.productForm.modifierGroupIds.map(Number).includes(createdGroupId)) {
                this.productForm.modifierGroupIds = [...this.productForm.modifierGroupIds.map(Number), createdGroupId];
              }
              this.isSavingQuickModifier.set(false);
              this.showQuickModifierPanel.set(false);
              this.toast.success(`تم إنشاء مجموعة "${name}" وربطها بالصنف.`);
              onCompleted?.();
            },
            error: () => {
              if (createdGroupId > 0 && !this.productForm.modifierGroupIds.map(Number).includes(createdGroupId)) {
                this.productForm.modifierGroupIds = [...this.productForm.modifierGroupIds.map(Number), createdGroupId];
              }
              this.isSavingQuickModifier.set(false);
              this.showQuickModifierPanel.set(false);
              onCompleted?.();
            }
          });
        };

        forkJoin(optionObservables).subscribe({
          next: attachGroupAndFinish,
          error: () => {
            this.toast.error('تم إنشاء المجموعة ولكن تعذر حفظ بعض الخيارات.');
            attachGroupAndFinish();
          }
        });
      },
      error: () => {
        this.isSavingQuickModifier.set(false);
        this.toast.error('حدث خطأ أثناء إنشاء مجموعة الخيارات.');
      }
    });
  }

  saveQuickOptionToExisting(onCompleted?: () => void) {
    const groupId = Number(this.quickSelectedGroupId);
    const optName = this.quickExistingOptionNameAr.trim();
    if (!groupId) {
      this.toast.error('يرجى اختيار المجموعة لإضافة الخيار إليها');
      return;
    }
    if (!optName) {
      this.toast.error('يرجى كتابة اسم الإضافة أو الخيار');
      return;
    }

    this.isSavingQuickModifier.set(true);
    this.adminService.createModifierOption(groupId, {
      nameAr: optName,
      nameEn: this.quickExistingOptionNameEn.trim() || undefined,
      price: Number(this.quickExistingOptionPrice) || 0,
      displayOrder: 99,
      isAvailable: true
    }).subscribe({
      next: () => {
        this.adminService.getModifierGroups().subscribe({
          next: groups => {
            this.modifierGroups.set(groups || []);
            if (!this.productForm.modifierGroupIds.map(Number).includes(groupId)) {
              this.productForm.modifierGroupIds = [...this.productForm.modifierGroupIds.map(Number), groupId];
            }
            this.isSavingQuickModifier.set(false);
            this.showQuickModifierPanel.set(false);
            this.toast.success(`تم إضافة الخيار "${optName}" وربطه بالصنف.`);
            onCompleted?.();
          },
          error: () => {
            if (!this.productForm.modifierGroupIds.map(Number).includes(groupId)) {
              this.productForm.modifierGroupIds = [...this.productForm.modifierGroupIds.map(Number), groupId];
            }
            this.isSavingQuickModifier.set(false);
            this.showQuickModifierPanel.set(false);
            onCompleted?.();
          }
        });
      },
      error: () => {
        this.isSavingQuickModifier.set(false);
        this.toast.error('حدث خطأ أثناء إضافة الخيار.');
      }
    });
  }

  syncProductImagesToForm() {
    this.productImages.forEach((img, idx) => {
      img.displayOrder = idx;
      img.isPrimary = (idx === 0);
    });

    if (this.productImages.length > 0) {
      this.productForm.imageUrl = this.productImages[0].imageUrl;
      this.productForm.secondaryImageUrl = this.productImages.slice(1).map(i => i.imageUrl).join(';');
      this.productForm.images = this.productImages.map(i => ({
        id: i.id,
        imageUrl: i.imageUrl,
        isPrimary: i.isPrimary,
        displayOrder: i.displayOrder
      }));
    } else {
      this.productForm.imageUrl = '';
      this.productForm.secondaryImageUrl = '';
      this.productForm.images = [];
    }
  }

  variantRows: any[] = [];
  variantGroupBy: 'color' | 'size' = 'color';
  bulkVariantInputs: Record<string, string> = {};
  editingProductVersion?: string;

  private newVariantRow(patch: any = {}): any {
    return { id: crypto.randomUUID(), color: '', colorEn: '', colorId: 'size-only', colorHex: null, size: '', sizeEn: '', sizeId: 'no-size', sku: '', price: null, stockQuantity: null, isAvailable: true, images: [], ...patch };
  }

  private get variantNoneKey(): string { return this.variantGroupBy === 'color' ? 'size-only' : 'no-size'; }

  get variantGroups(): { key: string; isNone: boolean; rows: any[]; first: any }[] {
    const noneKey = this.variantNoneKey;
    const map = new Map<string, any[]>();
    for (const r of this.variantRows) {
      const k = (this.variantGroupBy === 'color' ? r.colorId : r.sizeId) || noneKey;
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(r);
    }
    const groups = [...map.entries()].map(([key, rows]) => ({ key, isNone: key === noneKey, rows, first: rows[0] }));
    return [...groups.filter(g => !g.isNone), ...groups.filter(g => g.isNone)];
  }

  hasNoneVariantGroup(): boolean {
    const noneKey = this.variantNoneKey;
    return this.variantRows.some(r => ((this.variantGroupBy === 'color' ? r.colorId : r.sizeId) || noneKey) === noneKey);
  }

  setVariantGroupBy(mode: 'color' | 'size'): void {
    this.normalizeVariantKeys();
    this.variantGroupBy = mode;
  }

  /** Re-derive colorId/sizeId from the typed names so the same name always shares one id and different names never share. */
  normalizeVariantKeys(): void {
    const colorMap = new Map<string, { id: string; hex: string | null }>();
    const usedColorIds = new Set<string>();
    const sizeMap = new Map<string, string>();
    const usedSizeIds = new Set<string>();
    for (const r of this.variantRows) {
      const c = (r.color || '').trim().toLowerCase();
      if (!c) { r.colorId = 'size-only'; }
      else {
        const ex = colorMap.get(c);
        if (ex) { r.colorId = ex.id; r.colorHex = ex.hex; }
        else {
          if (!r.colorId || r.colorId === 'size-only' || usedColorIds.has(r.colorId)) r.colorId = crypto.randomUUID();
          if (!r.colorHex) r.colorHex = '#171717';
          usedColorIds.add(r.colorId);
          colorMap.set(c, { id: r.colorId, hex: r.colorHex });
        }
      }
      const s = (r.size || '').trim().toLowerCase();
      if (!s) { r.sizeId = 'no-size'; }
      else {
        const ex = sizeMap.get(s);
        if (ex) { r.sizeId = ex; }
        else {
          if (!r.sizeId || r.sizeId === 'no-size' || usedSizeIds.has(r.sizeId)) r.sizeId = crypto.randomUUID();
          usedSizeIds.add(r.sizeId);
          sizeMap.set(s, r.sizeId);
        }
      }
    }
  }

  addVariantGroup(): void {
    if (this.variantGroupBy === 'color') this.variantRows.push(this.newVariantRow({ colorId: crypto.randomUUID(), colorHex: '#171717' }));
    else this.variantRows.push(this.newVariantRow({ sizeId: crypto.randomUUID() }));
  }

  addNoneGroupRow(): void {
    if (this.variantGroupBy === 'color') this.variantRows.push(this.newVariantRow());
    else this.variantRows.push(this.newVariantRow({ colorId: crypto.randomUUID(), colorHex: '#171717' }));
  }

  addRowToGroup(g: { isNone: boolean; first: any }): any {
    const f = g.first;
    let row: any;
    if (this.variantGroupBy === 'color') {
      row = this.newVariantRow(g.isNone ? {} : { color: f.color, colorEn: f.colorEn, colorId: f.colorId, colorHex: f.colorHex, images: [...(f.images || [])] });
    } else {
      row = this.newVariantRow(g.isNone
        ? { colorId: crypto.randomUUID(), colorHex: '#171717' }
        : { size: f.size, sizeEn: f.sizeEn, sizeId: f.sizeId, colorId: crypto.randomUUID(), colorHex: '#171717' });
    }
    this.variantRows.push(row);
    return row;
  }

  bulkAddToGroup(g: { key: string; isNone: boolean; rows: any[]; first: any }): void {
    const raw = (this.bulkVariantInputs[g.key] || '').trim();
    if (!raw) return;
    const byColor = this.variantGroupBy === 'color';
    const field = byColor ? 'size' : 'color';
    const values = [...new Set(raw.split(/[,،;\n]+/).map(x => x.trim()).filter(Boolean))];
    let added = 0;
    for (const val of values) {
      if (g.rows.some(r => (r[field] || '').trim().toLowerCase() === val.toLowerCase())) continue;
      let row = g.rows.find(r => !(r[field] || '').trim());
      if (!row) { row = this.addRowToGroup(g); g.rows.push(row); }
      row[field] = val;
      if (!byColor) this.adoptExistingColor(row);
      added++;
    }
    this.bulkVariantInputs[g.key] = '';
    if (added) this.toast.success(`تمت إضافة ${added} اختيار.`);
  }

  adoptExistingColor(row: any): void {
    const name = (row.color || '').trim().toLowerCase();
    if (!name) return;
    const other = this.variantRows.find(r => r !== row && r.colorId !== 'size-only' && (r.color || '').trim().toLowerCase() === name);
    if (other) { row.colorId = other.colorId; row.colorHex = other.colorHex; row.images = [...(other.images || [])]; }
    else if (!row.colorId || row.colorId === 'size-only') { row.colorId = crypto.randomUUID(); row.colorHex = row.colorHex || '#171717'; }
  }

  setGroupLabel(g: { rows: any[] }, value: string): void {
    const field = this.variantGroupBy === 'color' ? 'color' : 'size';
    for (const r of g.rows) r[field] = value;
  }

  setGroupLabelEn(g: { rows: any[] }, value: string): void {
    const field = this.variantGroupBy === 'color' ? 'colorEn' : 'sizeEn';
    for (const r of g.rows) r[field] = value;
  }

  /** On blur: if another group already has this exact name, merge into it. */
  commitGroupLabel(g: { rows: any[]; first: any }): void {
    const byColor = this.variantGroupBy === 'color';
    const field = byColor ? 'color' : 'size';
    const keyField = byColor ? 'colorId' : 'sizeId';
    const name = (g.first?.[field] || '').trim().toLowerCase();
    if (!name) return;
    const other = this.variantRows.find(r => !g.rows.includes(r) && (r[field] || '').trim().toLowerCase() === name);
    if (!other) return;
    for (const r of g.rows) {
      r[keyField] = other[keyField];
      if (byColor) { r.colorHex = other.colorHex; r.images = [...(other.images || [])]; }
    }
    this.toast.info('تم دمج المجموعة مع المجموعة الموجودة بنفس الاسم.');
  }

  setGroupHex(g: { rows: any[] }, hex: string): void {
    for (const r of g.rows) r.colorHex = hex;
  }

  setRowHex(row: any, hex: string): void {
    row.colorHex = hex;
    const name = (row.color || '').trim().toLowerCase();
    if (!name) return;
    for (const r of this.variantRows) if ((r.color || '').trim().toLowerCase() === name) r.colorHex = hex;
  }

  toggleGroupImage(g: { rows: any[]; first: any }, url: string): void {
    const cur: string[] = g.first?.images || [];
    const next = cur.includes(url) ? cur.filter(x => x !== url) : [...cur, url];
    for (const r of g.rows) r.images = [...next];
  }

  async removeVariantGroup(g: { key: string; rows: any[] }): Promise<void> {
    if (g.rows.length > 1 && !(await this.confirm.ask({ title: `حذف ${g.rows.length} اختيارات؟`, message: 'كل الاختيارات اللي في المجموعة دي هتتشال.', confirmText: 'احذفهم', danger: true }))) return;
    this.variantRows = this.variantRows.filter(r => !g.rows.includes(r));
    delete this.bulkVariantInputs[g.key];
  }

  removeVariantRow(row: any): void {
    this.variantRows = this.variantRows.filter(r => r !== row);
  }
  saveProduct() {
    if (!this.productForm.nameAr.trim()) {
      this.toast.error('يرجى إدخال اسم الصنف باللغة العربية.');
      return;
    }

    // If user left the inline quick-modifier form open with filled data, save and attach it automatically first
    if (this.showQuickModifierPanel()) {
      if (this.quickModifierMode === 'new_group' && this.quickGroupNameAr.trim()) {
        const hasValidOpts = this.quickGroupOptions.some(o => o.nameAr.trim().length > 0);
        if (hasValidOpts) {
          this.saveQuickModifierGroup(() => this.persistProductPayload());
          return;
        }
      } else if (this.quickModifierMode === 'add_to_existing' && Number(this.quickSelectedGroupId) > 0 && this.quickExistingOptionNameAr.trim()) {
        this.saveQuickOptionToExisting(() => this.persistProductPayload());
        return;
      }
    }

    this.persistProductPayload();
  }

  setPricing(kind: PricingType | 'Open'): void {
    this.productForm.openPrice = kind === 'Open';
    this.productForm.pricingType = kind === 'Open' ? 'FixedPerUnit' : kind;
  }

  private persistProductPayload() {
    this.syncProductImagesToForm();

    if (this.productForm.pricingType === 'FixedPerUnit') {
      this.productForm.allowOrderByWeight = false;
      this.productForm.allowOrderByPieces = true;
      this.productForm.pricePerKg = undefined;
      this.productForm.averageUnitWeightGrams = undefined;
    }

    // Build specs JSON from domain inputs + custom specs
    this.productForm.specificationsJson = this.buildSpecificationsJson();

    const prepIds = Array.from(new Set((this.productForm.preparationOptionGroupIds || []).map(Number).filter(id => id > 0)));
    const emptyPrep = this.prepGroups().find(g => prepIds.includes(g.id) && this.productForm.preparationAllowed[g.id]?.length === 0);
    if (emptyPrep) {
      this.toast.error(`اختار طريقة واحدة على الأقل من "${emptyPrep.nameAr}"، أو شيل علامتها من الصنف.`);
      return;
    }
    const modIds = Array.from(new Set((this.productForm.modifierGroupIds || []).map(Number).filter(id => id > 0)));

    this.normalizeVariantKeys();
    const cleanedVariants = (this.variantRows || [])
      .map((v: any) => {
        const color = (v.color || '').trim();
        const size = (v.size || '').trim();
        return {
          id: v.id || crypto.randomUUID(),
          color,
          colorEn: color ? ((v.colorEn || '').trim() || undefined) : undefined,
          colorId: color ? v.colorId : 'size-only',
          colorHex: color ? (v.colorHex || '#171717') : null,
          size,
          sizeEn: size ? ((v.sizeEn || '').trim() || undefined) : undefined,
          sku: v.sku?.trim() || null,
          price: v.price !== null && v.price !== undefined && v.price !== '' ? Number(v.price) : null,
          stockQuantity: v.stockQuantity !== null && v.stockQuantity !== undefined && v.stockQuantity !== '' ? Number(v.stockQuantity) : null,
          isAvailable: v.isAvailable !== false,
          images: Array.isArray(v.images) ? v.images : []
        };
      })
      .filter((v: any) => v.color.length > 0 || v.size.length > 0);

    const seenVariantKeys = new Set<string>();
    for (const v of cleanedVariants) {
      const k = v.color.toLowerCase() + '|' + v.size.toLowerCase();
      if (seenVariantKeys.has(k)) {
        this.toast.error(`يوجد اختيار مكرر: ${[v.color, v.size].filter(Boolean).join(' — ')}`);
        return;
      }
      seenVariantKeys.add(k);
    }

    this.productCommerce = {
      ...this.productCommerce,
      variantGroupBy: this.variantGroupBy === 'size' ? 'size' : undefined
    };

    const payload: any = {
      categoryId: this.productForm.categoryId,
      activityPreset:this.productActivityPreset,commerce:this.productCommerce,
      variants: cleanedVariants,
      version: this.editingProductVersion,
      nameAr: this.productForm.nameAr.trim(),
      nameEn: this.productForm.nameEn?.trim() || null,
      description: this.productForm.description?.trim() || null,
      descriptionEn: this.productForm.descriptionEn?.trim() || null,
      imageUrl: this.productForm.imageUrl,
      secondaryImageUrl: this.productForm.secondaryImageUrl && this.productForm.secondaryImageUrl.length > 500
        ? this.productForm.secondaryImageUrl.substring(0, 500)
        : this.productForm.secondaryImageUrl,
      images: this.productForm.images,
      brand: this.productForm.brand?.trim() || null,
      sku: this.productForm.sku?.trim() || null,
      barcode: this.productForm.barcode?.trim() || null,
      pricingType: this.productForm.pricingType,
      pricePerUnit: Number(this.productForm.pricePerUnit) || 0,
      originalPrice: this.productForm.originalPrice ? Number(this.productForm.originalPrice) : null,
      pricePerKg: this.productForm.pricePerKg ? Number(this.productForm.pricePerKg) : null,
      averageUnitWeightGrams: this.productForm.averageUnitWeightGrams ? Number(this.productForm.averageUnitWeightGrams) : null,
      allowOrderByPieces: this.productForm.allowOrderByPieces,
      allowOrderByWeight: this.productForm.allowOrderByWeight,
      preparationTimeMinutes: Number(this.productForm.preparationTimeMinutes) || 0,
      allergyNotice: this.productForm.allergyNotice?.trim() || null,
      specificationsJson: this.productForm.specificationsJson || null,
      displayOrder: Number(this.productForm.displayOrder) || 0,
      isAvailable: this.productForm.isAvailable,
      showOnWebsite: this.productForm.showOnWebsite && !this.productForm.openPrice,
      openPrice: this.productForm.openPrice,
      stockQuantity: this.productForm.stockQuantity !== null && this.productForm.stockQuantity !== undefined ? Number(this.productForm.stockQuantity) : null,
      preparationOptionGroupIds: prepIds,
      preparationAllowedOptionIds: Object.fromEntries(
        prepIds.filter(id => this.productForm.preparationAllowed[id]).map(id => [id, this.productForm.preparationAllowed[id]])
      ),
      modifierGroupIds: modIds
    };

    if (this.isEditingProduct()) {
      this.adminService.updateProduct(this.productForm.id, payload).subscribe({
        next: () => {
          this.toast.success('تم حفظ وتحديث الصنف بنجاح.');
          this.showProductModal.set(false);
          this.loadAll();
        },
        error: (err) => this.toast.error(this.extractErrorMessage(err, 'حدث خطأ أثناء تعديل الصنف.'))
      });
    } else {
      this.adminService.createProduct(payload).subscribe({
        next: () => {
          this.toast.success('تم إضافة الصنف بنجاح.');
          this.showProductModal.set(false);
          this.loadAll();
        },
        error: (err) => this.toast.error(this.extractErrorMessage(err, 'حدث خطأ أثناء إضافة الصنف.'))
      });
    }
  }

  private extractErrorMessage(err: any, fallback: string): string {
    if (!err) return fallback;
    if (typeof err === 'string') return err;
    if (err.error?.message) return err.error.message;
    if (err.error?.errors) {
      const errs = err.error.errors;
      if (Array.isArray(errs)) return errs.join(' - ');
      if (typeof errs === 'object') return Object.values(errs).flat().join(' - ');
    }
    if (err.error?.title) return err.error.title;
    if (err.message && !err.message.includes('Http failure response')) return err.message;
    return fallback;
  }

  toggleAvailability(prod: Product) {
    const previousState = prod.isAvailable;
    const newState = !previousState;

    // 1. Instant optimistic UI update with Angular Signals
    prod.isAvailable = newState;
    this.products.update(list =>
      list.map(p => (p.id === prod.id ? { ...p, isAvailable: newState } : p))
    );

    this.adminService.toggleProductAvailability(prod.id, newState).subscribe({
      next: () => {
        this.toast.success(`تم تغيير حالة (${prod.nameAr}) إلى: ${newState ? 'متوفر' : 'غير متوفر'}`);
      },
      error: () => {
        // Rollback on failure
        prod.isAvailable = previousState;
        this.products.update(list =>
          list.map(p => (p.id === prod.id ? { ...p, isAvailable: previousState } : p))
        );
        this.toast.error(`تعذر تحديث حالة الصنف (${prod.nameAr}).`);
      }
    });
  }

  toggleWebsite(prod: Product) {
    const show = prod.showOnWebsite === false;
    const apply = (value: boolean) =>
      this.products.update(list => list.map(p => (p.id === prod.id ? { ...p, showOnWebsite: value } : p)));

    apply(show);
    this.adminService.setProductWebsiteVisibility(prod.id, show).subscribe({
      next: () => this.toast.success(show ? `(${prod.nameAr}) ظاهر على الويبسايت.` : `(${prod.nameAr}) اتخفى من الويبسايت، ولسه موجود في شاشة البيع.`),
      error: (err) => {
        apply(!show);
        this.toast.error(this.extractErrorMessage(err, `تعذر تغيير ظهور (${prod.nameAr}) على الويبسايت.`));
      }
    });
  }

  async deleteProduct(prod: Product): Promise<void> {
    if (!(await this.confirm.ask({ title: `حذف «${prod.nameAr}»؟`, message: 'الصنف هيتشال من المتجر ومن الكاشير.', confirmText: 'احذف الصنف', danger: true }))) return;
    this.adminService.deleteProduct(prod.id).subscribe({
      next: () => {
        this.toast.success('تم حذف الصنف بنجاح.');
        this.loadAll();
      },
      error: (err) => this.toast.error(this.extractErrorMessage(err, 'حدث خطأ أثناء حذف الصنف.'))
    });
  }

  /** المجموعات والطرق المتعلّمة للصنف زي ما هي محفوظة. مجموعة كل طرقها المختارة اتحذفت = كأنها مش متعلّمة. */
  private prepSelectionOf(prod: Product) {
    const groups = (prod.preparationGroups || []).filter(g => g.id > 0 && g.allowedOptionIds?.length !== 0);
    return {
      preparationOptionGroupIds: groups.map(g => Number(g.id)),
      preparationAllowed: Object.fromEntries(
        groups.filter(g => g.allowedOptionIds).map(g => [g.id, [...g.allowedOptionIds!]])
      ) as Record<number, number[]>
    };
  }

  selectedPrepGroups(): PreparationOptionGroup[] {
    return this.prepGroups().filter(g => this.productForm.preparationOptionGroupIds.includes(g.id));
  }

  /** أرقام الطرق المتعلّمة للصنف من المجموعة دي. */
  prepOptionsOn(grp: PreparationOptionGroup): number[] {
    const picked = this.productForm.preparationAllowed[grp.id];
    return picked ? grp.options.filter(o => picked.includes(o.id)).map(o => o.id) : grp.options.map(o => o.id);
  }

  togglePrepOption(grp: PreparationOptionGroup, optionId: number) {
    const on = this.prepOptionsOn(grp);
    this.setPrepOptions(grp, on.includes(optionId) ? on.filter(id => id !== optionId) : [...on, optionId]);
  }

  toggleAllPrepOptions(grp: PreparationOptionGroup) {
    this.setPrepOptions(grp, this.prepOptionsOn(grp).length === grp.options.length ? [] : grp.options.map(o => o.id));
  }

  private setPrepOptions(grp: PreparationOptionGroup, ids: number[]) {
    const allowed = { ...this.productForm.preparationAllowed };
    // كل الطرق متعلّمة = من غير تحديد، عشان الطريقة اللي تتضاف للمجموعة بعدين تظهر لوحدها
    if (ids.length === grp.options.length) delete allowed[grp.id];
    else allowed[grp.id] = ids;
    this.productForm.preparationAllowed = allowed;
  }

  togglePrepGroup(groupId: number) {
    const ids = this.productForm.preparationOptionGroupIds;
    const { [groupId]: _, ...allowed } = this.productForm.preparationAllowed;
    this.productForm.preparationAllowed = allowed;
    if (ids.includes(groupId)) {
      this.productForm.preparationOptionGroupIds = ids.filter(id => id !== groupId);
    } else {
      this.productForm.preparationOptionGroupIds = [...ids, groupId];
    }
  }

  toggleModifierGroup(groupId: number) {
    const ids = this.productForm.modifierGroupIds;
    if (ids.includes(groupId)) {
      this.productForm.modifierGroupIds = ids.filter(id => id !== groupId);
    } else {
      this.productForm.modifierGroupIds = [...ids, groupId];
    }
  }

  // ===== PRODUCT IMAGES GALLERY =====
  async onProductImagesSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;

    const files = Array.from(input.files);
    this.isUploadingProductImage.set(true);
    const layout = this.settingsService.settings().storeLayout;
    const enabled = layout?.enableImageCompression !== false;
    const maxKb = layout?.maxImageCompressionKb || 150;
    this.uploadProgressText.set(
      enabled
        ? `جاري ضغط ${files.length} صورة لتصبح كل صورة ${maxKb} كيلوبايت أو أقل...`
        : `جاري تجهيز ${files.length} صورة للرفع...`
    );

    try {
      // Auto compress & convert to ultra-fast WebP without visible quality loss
      const compressedFiles = await Promise.all(
        files.map(file => compressImage(file, { maxWidth: 1400, quality: 0.85, enabled, maxBytes: maxKb * 1024 }))
      );

      this.uploadProgressText.set(`جاري رفع ${compressedFiles.length} صورة...`);
      const uploads$ = compressedFiles.map(file => this.adminService.uploadImage(file, 'products'));

      forkJoin(uploads$).subscribe({
        next: (urls: string[]) => {
          for (const url of urls) {
            if (url && !this.productImages.some(i => i.imageUrl === url)) {
              this.productImages.push({
                imageUrl: url,
                isPrimary: this.productImages.length === 0,
                displayOrder: this.productImages.length
              });
            }
          }
          this.syncProductImagesToForm();
          this.isUploadingProductImage.set(false);
          this.uploadProgressText.set('');
          this.toast.success(`تم ضغط ورفع ${urls.length} صورة؛ حجم كل صورة لا يتجاوز 30 كيلوبايت.`);
          input.value = '';
        },
        error: () => {
          this.isUploadingProductImage.set(false);
          this.uploadProgressText.set('');
          this.toast.error('تعذر ضغط الصورة إلى 30 كيلوبايت أو رفعها. جرّب صورة أبسط.');
          input.value = '';
        }
      });
    } catch {
      this.isUploadingProductImage.set(false);
      this.uploadProgressText.set('');
      this.toast.error('حدث خطأ أثناء معالجة وضغط الصور.');
      input.value = '';
    }
  }

  setAsPrimaryProductImage(index: number) {
    if (index <= 0 || index >= this.productImages.length) return;
    const selected = this.productImages.splice(index, 1)[0];
    this.productImages.unshift(selected);
    this.syncProductImagesToForm();
    this.toast.success('تم تعيين الصورة كصورة رئيسية (غلاف) للصنف.');
  }

  moveProductImage(index: number, direction: 'prev' | 'next') {
    const targetIndex = direction === 'prev' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= this.productImages.length) return;
    const temp = this.productImages[index];
    this.productImages[index] = this.productImages[targetIndex];
    this.productImages[targetIndex] = temp;
    this.syncProductImagesToForm();
  }

  removeProductImage(index: number) {
    if (index < 0 || index >= this.productImages.length) return;
    const removedImage = this.productImages[index]?.imageUrl;
    this.productImages.splice(index, 1);
    this.syncProductImagesToForm();
    if (removedImage) this.adminService.deleteImageIfUnused(removedImage).subscribe({ error: () => {} });
    this.toast.info('تمت إزالة الصورة من الصنف.');
  }

  async clearAllProductImages(): Promise<void> {
    if (this.productImages.length === 0) return;
    if (!(await this.confirm.ask({ title: 'مسح كل صور الصنف؟', message: 'تقدر ترفع صور جديدة بعدها.', confirmText: 'امسح الصور', danger: true }))) return;
    const removed = this.productImages.map(i => i.imageUrl).filter(Boolean);
    this.productImages = [];
    this.syncProductImagesToForm();
    removed.forEach(img => this.adminService.deleteImageIfUnused(img).subscribe({ error: () => {} }));
    this.toast.info('تم مسح كافة صور الصنف. يمكنك الآن رفع الصور الجديدة.');
  }

  // ===== CATEGORIES IMAGES =====
  async onCategoryImageSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;
    const file = input.files[0];
    this.isUploadingCategoryImage.set(true);

    try {
      const layout = this.settingsService.settings().storeLayout;
      const enabled = layout?.enableImageCompression !== false;
      const maxKb = layout?.maxImageCompressionKb || 150;
      const compressed = await compressImage(file, { maxWidth: 800, quality: 0.85, enabled, maxBytes: maxKb * 1024 });
      const previousUrl = this.categoryForm.imageUrl || undefined;
      this.adminService.uploadImage(compressed, 'categories', previousUrl).subscribe({
        next: (url) => {
          const currentUrl = this.categoryForm.imageUrl;
          this.categoryForm.imageUrl = url;
          if (currentUrl && currentUrl !== url) this.adminService.deleteImageIfUnused(currentUrl).subscribe({ error: () => {} });
          this.isUploadingCategoryImage.set(false);
          this.toast.success('تم رفع صورة القسم بنجاح.');
          input.value = '';
        },
        error: () => {
          this.isUploadingCategoryImage.set(false);
          this.toast.error('فشل رفع صورة القسم.');
          input.value = '';
        }
      });
    } catch {
      this.isUploadingCategoryImage.set(false);
      this.toast.error('حدث خطأ أثناء معالجة صورة القسم.');
      input.value = '';
    }
  }

  removeCategoryImage() {
    if (this.categoryForm.imageUrl) this.adminService.deleteImageIfUnused(this.categoryForm.imageUrl).subscribe({ error: () => {} });
    this.categoryForm.imageUrl = '';
    this.toast.info('تمت إزالة صورة القسم.');
  }

  // ===== CATEGORIES MANAGEMENT =====
  openNewCategoryModal() {
    this.isEditingCategory.set(false);
    this.categoryForm = {
      id: 0,
      nameAr: '',
      nameEn: '',
      description: '',
      descriptionEn: '',
      imageUrl: '',
      iconName: 'bi-grid-fill',
      domain: this.settingsService.settings().defaultDomain || 'Supermarket',
      displayOrder: this.categories().length + 1,
      isActive: true
    };
    this.showCategoryModal.set(true);
  }

  openEditCategoryModal(cat: MenuCategory) {
    this.isEditingCategory.set(true);
    this.categoryForm = {
      id: cat.id,
      nameAr: cat.nameAr,
      nameEn: cat.nameEn || '',
      description: cat.description || '',
      descriptionEn: cat.descriptionEn || '',
      imageUrl: cat.imageUrl || '',
      iconName: cat.iconName || 'bi-grid-fill',
      domain: cat.domain || 'Supermarket',
      displayOrder: cat.displayOrder,
      isActive: cat.isActive
    };
    this.showCategoryModal.set(true);
  }

  saveCategory() {
    if (!this.categoryForm.nameAr.trim()) {
      this.toast.error('يرجى إدخال اسم القسم باللغة العربية.');
      return;
    }

    const payload: any = {
      nameAr: this.categoryForm.nameAr.trim(),
      nameEn: this.categoryForm.nameEn?.trim() || null,
      description: this.categoryForm.description?.trim() || null,
      descriptionEn: this.categoryForm.descriptionEn?.trim() || null,
      imageUrl: this.categoryForm.imageUrl || null,
      iconName: this.categoryForm.iconName || 'bi-grid-fill',
      domain: this.categoryForm.domain || 'Supermarket',
      displayOrder: Number(this.categoryForm.displayOrder) || 0,
      isActive: this.categoryForm.isActive
    };

    if (this.isEditingCategory()) {
      this.adminService.updateCategory(this.categoryForm.id, payload).subscribe({
        next: () => {
          this.toast.success('تم تعديل القسم بنجاح.');
          this.showCategoryModal.set(false);
          this.loadAll();
        },
        error: (err) => {
          const msg = err?.error?.message || 'حدث خطأ أثناء تعديل القسم.';
          this.toast.error(msg);
        }
      });
    } else {
      this.adminService.createCategory(payload).subscribe({
        next: () => {
          this.toast.success('تم إضافة القسم بنجاح.');
          this.showCategoryModal.set(false);
          this.loadAll();
        },
        error: (err) => {
          const msg = err?.error?.message || 'حدث خطأ أثناء إضافة القسم.';
          this.toast.error(msg);
        }
      });
    }
  }

  async deleteCategory(cat: MenuCategory): Promise<void> {
    const count = this.getCategoryProductCount(cat.id);
    if (count > 0) {
      this.toast.error(`لا يمكن حذف قسم (${cat.nameAr}) لوجود ${count} صنف مرتبط به. قم بحذف أو نقل الأصناف أولاً.`);
      return;
    }

    if (!(await this.confirm.ask({ title: `حذف قسم «${cat.nameAr}»؟`, message: 'مش هينفع ترجّعه بعد الحذف.', confirmText: 'احذف القسم', danger: true }))) return;
    this.adminService.deleteCategory(cat.id).subscribe({
      next: () => {
        this.toast.success('تم حذف القسم بنجاح.');
        this.loadAll();
      },
      error: (err) => {
        const msg = err?.error?.message || 'حدث خطأ أثناء حذف القسم.';
        this.toast.error(msg);
      }
    });
  }

  toggleCategoryStatus(cat: MenuCategory) {
    const previousState = cat.isActive;
    const newState = !previousState;

    // Instant optimistic UI update
    cat.isActive = newState;
    this.categories.update(list =>
      list.map(c => (c.id === cat.id ? { ...c, isActive: newState } : c))
    );

    const updated = {
      nameAr: cat.nameAr,
      nameEn: cat.nameEn,
      description: cat.description,
      imageUrl: cat.imageUrl,
      displayOrder: cat.displayOrder,
      isActive: newState
    };

    this.adminService.updateCategory(cat.id, updated).subscribe({
      next: () => {
        this.toast.success(`تم ${newState ? 'تفعيل' : 'تعطيل'} قسم (${cat.nameAr}).`);
      },
      error: () => {
        cat.isActive = previousState;
        this.categories.update(list =>
          list.map(c => (c.id === cat.id ? { ...c, isActive: previousState } : c))
        );
        this.toast.error('حدث خطأ أثناء تحديث حالة القسم.');
      }
    });
  }

  getCategoryProductCount(catId: number): number {
    return this.products().filter(p => p.categoryId === catId).length;
  }

  // Modifier Groups Management
  openNewModifierGroupModal() {
    this.isEditingModifierGroup.set(false);
    this.modifierGroupForm = {
      id: 0,
      nameAr: '',
      nameEn: '',
      isRequired: false,
      minSelection: 0,
      maxSelection: 1,
      displayOrder: (this.modifierGroups()?.length || 0) + 1
    };
    this.showModifierGroupModal.set(true);
  }

  openEditModifierGroupModal(grp: ModifierGroup) {
    this.isEditingModifierGroup.set(true);
    this.modifierGroupForm = {
      id: grp.id,
      nameAr: grp.nameAr,
      nameEn: grp.nameEn || '',
      isRequired: grp.isRequired,
      minSelection: grp.minSelection,
      maxSelection: grp.maxSelection,
      displayOrder: grp.displayOrder
    };
    this.showModifierGroupModal.set(true);
  }

  saveModifierGroup() {
    if (!this.modifierGroupForm.nameAr.trim()) {
      this.toast.error('يرجى إدخال اسم مجموعة الخيارات والمواصفات.');
      return;
    }

    if (this.isEditingModifierGroup()) {
      this.adminService.updateModifierGroup(this.modifierGroupForm.id, {
        nameAr: this.modifierGroupForm.nameAr.trim(),
        nameEn: this.modifierGroupForm.nameEn.trim(),
        isRequired: this.modifierGroupForm.isRequired,
        minSelection: Number(this.modifierGroupForm.minSelection) || 0,
        maxSelection: Number(this.modifierGroupForm.maxSelection) || 1,
        displayOrder: this.modifierGroupForm.displayOrder
      }).subscribe({
        next: () => {
          this.toast.success('تم تعديل مجموعة الخيارات بنجاح!');
          this.showModifierGroupModal.set(false);
          this.adminService.getModifierGroups().subscribe(groups => this.modifierGroups.set(groups || []));
        },
        error: () => this.toast.error('فشل حفظ التعديلات.')
      });
    } else {
      this.adminService.createModifierGroup({
        nameAr: this.modifierGroupForm.nameAr.trim(),
        nameEn: this.modifierGroupForm.nameEn.trim(),
        isRequired: this.modifierGroupForm.isRequired,
        minSelection: Number(this.modifierGroupForm.minSelection) || 0,
        maxSelection: Number(this.modifierGroupForm.maxSelection) || 1,
        displayOrder: this.modifierGroupForm.displayOrder
      }).subscribe({
        next: () => {
          this.toast.success('تمت إضافة مجموعة الخيارات بنجاح!');
          this.showModifierGroupModal.set(false);
          this.adminService.getModifierGroups().subscribe(groups => this.modifierGroups.set(groups || []));
        },
        error: () => this.toast.error('فشل في إضافة مجموعة الخيارات.')
      });
    }
  }

  async deleteModifierGroup(grp: ModifierGroup): Promise<void> {
    if (!(await this.confirm.ask({ title: `حذف مجموعة «${grp.nameAr}»؟`, message: 'كل الخيارات اللي جواها هتتحذف معاها.', confirmText: 'احذف المجموعة', danger: true }))) return;

    this.adminService.deleteModifierGroup(grp.id).subscribe({
      next: () => {
        this.toast.success('تم حذف مجموعة الخيارات بنجاح.');
        this.adminService.getModifierGroups().subscribe(groups => this.modifierGroups.set(groups || []));
      },
      error: () => this.toast.error('فشل في حذف مجموعة الخيارات.')
    });
  }

  // Modifier Options Management
  openNewModifierOptionModal(group: ModifierGroup) {
    this.isEditingModifierOption.set(false);
    this.targetModifierGroupId.set(group.id);
    this.modifierOptionForm = {
      id: 0,
      groupId: group.id,
      nameAr: '',
      nameEn: '',
      price: 0,
      isAvailable: true,
      displayOrder: (group.options?.length || 0) + 1,
      allowQuantity: false,
      minQuantity: 1,
      maxQuantity: 100,
      defaultQuantity: 1,
      unitLabelAr: '',
      unitLabelEn: '',
      quickQuantitiesText: ''
    };
    this.showModifierOptionModal.set(true);
  }

  openEditModifierOptionModal(opt: ModifierOption) {
    this.isEditingModifierOption.set(true);
    this.targetModifierGroupId.set(opt.groupId);
    this.modifierOptionForm = {
      id: opt.id,
      groupId: opt.groupId,
      nameAr: opt.nameAr,
      nameEn: opt.nameEn || '',
      price: opt.price,
      isAvailable: opt.isAvailable,
      displayOrder: opt.displayOrder,
      allowQuantity: !!opt.allowQuantity,
      minQuantity: opt.minQuantity ?? 1,
      maxQuantity: opt.maxQuantity ?? 100,
      defaultQuantity: opt.defaultQuantity ?? (opt.minQuantity ?? 1),
      unitLabelAr: opt.unitLabelAr || '',
      unitLabelEn: opt.unitLabelEn || '',
      quickQuantitiesText: Array.isArray(opt.quickQuantities) && opt.quickQuantities.length > 0
        ? opt.quickQuantities.join(', ')
        : ''
    };
    this.showModifierOptionModal.set(true);
  }

  private parseQuickQuantitiesText(text: string): number[] {
    if (!text || !text.trim()) return [];
    return Array.from(new Set(
      text
        .split(/[,،\s]+/)
        .map(part => parseInt(part.trim(), 10))
        .filter(n => !isNaN(n) && n > 0)
    )).sort((a, b) => a - b);
  }

  saveModifierOption() {
    if (!this.modifierOptionForm.nameAr.trim()) {
      this.toast.error('يرجى إدخال اسم الخيار أو الملحق.');
      return;
    }

    const allowQuantity = !!this.modifierOptionForm.allowQuantity;
    const minQuantity = Math.max(1, Math.round(Number(this.modifierOptionForm.minQuantity) || 1));
    const maxQuantity = Math.max(minQuantity, Math.round(Number(this.modifierOptionForm.maxQuantity) || 100));
    const defaultQuantity = Math.min(
      maxQuantity,
      Math.max(minQuantity, Math.round(Number(this.modifierOptionForm.defaultQuantity) || minQuantity))
    );

    if (allowQuantity) {
      if (minQuantity < 1) {
        this.toast.error('الحد الأدنى للكمية يجب أن يكون 1 على الأقل.');
        return;
      }
      if (maxQuantity < minQuantity) {
        this.toast.error('الحد الأقصى للكمية يجب أن يكون أكبر من أو يساوي الحد الأدنى.');
        return;
      }
    }

    const quickQuantities = allowQuantity
      ? this.parseQuickQuantitiesText(this.modifierOptionForm.quickQuantitiesText)
          .filter(q => q >= minQuantity && q <= maxQuantity)
      : [];

    const payload = {
      nameAr: this.modifierOptionForm.nameAr.trim(),
      nameEn: this.modifierOptionForm.nameEn.trim(),
      price: Number(this.modifierOptionForm.price) || 0,
      isAvailable: this.modifierOptionForm.isAvailable,
      displayOrder: this.modifierOptionForm.displayOrder,
      allowQuantity,
      minQuantity,
      maxQuantity,
      defaultQuantity,
      unitLabelAr: this.modifierOptionForm.unitLabelAr?.trim() || null,
      unitLabelEn: this.modifierOptionForm.unitLabelEn?.trim() || null,
      quickQuantities
    };

    if (this.isEditingModifierOption()) {
      this.adminService.updateModifierOption(this.modifierOptionForm.id, payload).subscribe({
        next: () => {
          this.toast.success('تم تعديل الخيار بنجاح!');
          this.showModifierOptionModal.set(false);
          this.adminService.getModifierGroups().subscribe(groups => this.modifierGroups.set(groups || []));
        },
        error: (err) => this.toast.error(err?.error?.message || 'فشل في حفظ التعديلات.')
      });
    } else {
      this.adminService.createModifierOption(this.targetModifierGroupId(), payload).subscribe({
        next: () => {
          this.toast.success('تمت إضافة الخيار بنجاح!');
          this.showModifierOptionModal.set(false);
          this.adminService.getModifierGroups().subscribe(groups => this.modifierGroups.set(groups || []));
        },
        error: (err) => this.toast.error(err?.error?.message || 'فشل في إضافة الخيار.')
      });
    }
  }

  async deleteModifierOption(opt: ModifierOption): Promise<void> {
    if (!(await this.confirm.ask({ title: `حذف خيار «${opt.nameAr}»؟`, confirmText: 'احذف الخيار', danger: true }))) return;

    this.adminService.deleteModifierOption(opt.id).subscribe({
      next: () => {
        this.toast.success('تم حذف الخيار بنجاح.');
        this.adminService.getModifierGroups().subscribe(groups => this.modifierGroups.set(groups || []));
      },
      error: () => this.toast.error('فشل في حذف الخيار.')
    });
  }

  // ===== مجموعات التحضير =====
  readonly showPrepGroupModal = signal(false);
  readonly isSavingPrepGroup = signal(false);
  prepGroupForm = { id: 0, nameAr: '', nameEn: '', displayOrder: 1, options: [] as { nameAr: string; price: number }[] };

  openNewPrepGroupModal() {
    this.prepGroupForm = {
      id: 0,
      nameAr: '',
      nameEn: '',
      displayOrder: Math.max(0, ...this.prepGroups().map(g => g.displayOrder)) + 1,
      options: [{ nameAr: '', price: 0 }, { nameAr: '', price: 0 }, { nameAr: '', price: 0 }]
    };
    this.showPrepGroupModal.set(true);
  }

  openEditPrepGroupModal(grp: PreparationOptionGroup) {
    this.prepGroupForm = { id: grp.id, nameAr: grp.nameAr, nameEn: grp.nameEn || '', displayOrder: grp.displayOrder, options: [] };
    this.showPrepGroupModal.set(true);
  }

  savePrepGroup() {
    const form = this.prepGroupForm;
    const nameAr = form.nameAr.trim();
    if (!nameAr) {
      this.toast.error('اكتب اسم مجموعة التحضير.');
      return;
    }
    const options = form.options
      .filter(o => o.nameAr.trim())
      .map(o => ({ nameAr: o.nameAr.trim(), price: Number(o.price) || 0 }));
    if (!form.id && !options.length) {
      this.toast.error('ضيف طريقة واحدة على الأقل جوه المجموعة.');
      return;
    }

    const dto = { nameAr, nameEn: form.nameEn.trim(), displayOrder: form.displayOrder };
    this.isSavingPrepGroup.set(true);
    (form.id ? this.adminService.updatePreparationGroup(form.id, dto) : this.adminService.createPreparationGroup({ ...dto, options })).subscribe({
      next: saved => {
        this.isSavingPrepGroup.set(false);
        this.showPrepGroupModal.set(false);
        this.toast.success(form.id ? 'تم حفظ المجموعة.' : `تمت إضافة "${nameAr}".`);
        if (!form.id) {
          this.prepGroups.update(list => [...list, saved]);
          this.expandedPrepIds.update(ids => [...ids, saved.id]);
          // لو اتضافت من جوه الصنف تتعلّم له على طول
          if (this.showProductModal()) this.togglePrepGroup(saved.id);
        }
        this.reloadPrepGroups();
      },
      error: err => {
        this.isSavingPrepGroup.set(false);
        this.toast.error(this.extractErrorMessage(err, 'تعذر حفظ مجموعة التحضير، حاول مرة أخرى.'));
      }
    });
  }

  async deletePrepGroup(grp: PreparationOptionGroup): Promise<void> {
    if (!(await this.confirm.ask({ title: `حذف «${grp.nameAr}»؟`, message: 'كل الطرق اللي جواها هتتحذف، وهتتشال من كل الأصناف المربوطة بيها.', confirmText: 'احذف المجموعة', danger: true }))) return;
    this.adminService.deletePreparationGroup(grp.id).subscribe({
      next: () => {
        this.toast.success('تم حذف المجموعة.');
        this.reloadPrepGroups();
      },
      error: err => this.toast.error(this.extractErrorMessage(err, 'تعذر حذف المجموعة.'))
    });
  }

  private reloadPrepGroups() {
    this.adminService.getPreparationGroups().subscribe(groups => this.prepGroups.set(groups || []));
  }

  // Preparation Methods Management
  openNewPrepOptionModal(group: PreparationOptionGroup) {
    this.isEditingPrepOption.set(false);
    this.targetGroupId.set(group.id);
    this.prepOptionForm = {
      id: 0,
      groupId: group.id,
      nameAr: '',
      nameEn: '',
      price: 0,
      isAvailable: true,
      displayOrder: (group.options?.length || 0) + 1
    };
    this.showPrepOptionModal.set(true);
  }

  openEditPrepOptionModal(opt: PreparationOption) {
    this.isEditingPrepOption.set(true);
    this.targetGroupId.set(opt.groupId);
    this.prepOptionForm = {
      id: opt.id,
      groupId: opt.groupId,
      nameAr: opt.nameAr,
      nameEn: opt.nameEn || '',
      price: opt.price,
      isAvailable: opt.isAvailable,
      displayOrder: opt.displayOrder
    };
    this.showPrepOptionModal.set(true);
  }

  savePrepOption() {
    if (!this.prepOptionForm.nameAr.trim()) {
      this.toast.error('يرجى إدخال اسم الخدمة.');
      return;
    }

    if (this.isEditingPrepOption()) {
      this.adminService.updatePreparationOption(this.prepOptionForm.id, {
        nameAr: this.prepOptionForm.nameAr.trim(),
        nameEn: this.prepOptionForm.nameEn.trim(),
        price: Number(this.prepOptionForm.price) || 0,
        isAvailable: this.prepOptionForm.isAvailable,
        displayOrder: this.prepOptionForm.displayOrder
      }).subscribe({
        next: () => {
          this.toast.success('تم تعديل الخدمة وتكلفتها بنجاح!');
          this.showPrepOptionModal.set(false);
          this.adminService.getPreparationGroups().subscribe(groups => this.prepGroups.set(groups || []));
        },
        error: () => this.toast.error('فشل في حفظ التعديلات.')
      });
    } else {
      this.adminService.createPreparationOption(this.targetGroupId(), {
        nameAr: this.prepOptionForm.nameAr.trim(),
        nameEn: this.prepOptionForm.nameEn.trim(),
        price: Number(this.prepOptionForm.price) || 0,
        displayOrder: this.prepOptionForm.displayOrder
      }).subscribe({
        next: () => {
          this.toast.success('تمت إضافة الخدمة بنجاح!');
          this.showPrepOptionModal.set(false);
          this.adminService.getPreparationGroups().subscribe(groups => this.prepGroups.set(groups || []));
        },
        error: () => this.toast.error('فشل في إضافة الخدمة.')
      });
    }
  }

  async deletePrepOption(opt: PreparationOption): Promise<void> {
    if (!(await this.confirm.ask({ title: `حذف «${opt.nameAr}»؟`, confirmText: 'احذف', danger: true }))) return;

    this.adminService.deletePreparationOption(opt.id).subscribe({
      next: () => {
        this.toast.success('تم حذف الخدمة بنجاح.');
        this.adminService.getPreparationGroups().subscribe(groups => this.prepGroups.set(groups || []));
      },
      error: () => this.toast.error('فشل حذف الخدمة.')
    });
  }
}
