import { ImageUrlPipe } from '../../shared/pipes/image-url.pipe';
import { ChangeDetectorRef, NgZone, OnDestroy } from '@angular/core';import { finalize, Subscription } from 'rxjs';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { CommerceService } from '../../core/services/commerce.service';
import { MarketingPixelsService } from '../../core/services/marketing-pixels.service';
import { GuestOrdersService } from '../../core/services/guest-orders.service';
import { PaymentGatewayService, StorefrontPaymentGatewayInfo } from '../../core/services/payment-gateway.service';
import { Component, OnInit, inject, signal, effect, untracked, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, NavigationExtras, Router, RouterLink } from '@angular/router';
import { CartService } from '../../core/services/cart.service';
import { OrderService } from '../../core/services/order.service';
import { SettingsService } from '../../core/services/settings.service';
import { AuthService } from '../../core/services/auth.service';
import { NotificationService } from '../../core/services/notification.service';
import { LanguageService } from '../../core/services/language.service';
import {
  CartItem,
  CreateOrderRequest,
  CustomerAddress,
  DeliveryZone,
  OrderQuoteResponse,
  OrderType,
  PaymentMethod
} from '../../core/models/models';

import { TransferReceiptComponent } from './transfer-receipt/transfer-receipt.component';
import { PhoneInputComponent } from '../../shared/components/phone-input/phone-input.component';
import { SheetDirective } from '../../shared/directives/sheet.directive';
import { StoreDialogDirective } from '../../shared/directives/store-dialog.directive';
import { LocationPickerModalComponent, PickedLocationResult } from '../../shared/components/location-picker-modal/location-picker-modal.component';

@Component({
  selector: 'app-checkout',
  standalone: true,
  imports: [ImageUrlPipe, CommonModule, FormsModule, PhoneInputComponent, SheetDirective, StoreDialogDirective, RouterLink, LocationPickerModalComponent, TransferReceiptComponent],
  templateUrl: './checkout.component.html',
  styleUrl: './checkout.component.scss'
})
export class CheckoutComponent implements OnInit, OnDestroy {
  readonly cartService = inject(CartService);
  readonly orderService = inject(OrderService);
  readonly settingsService = inject(SettingsService);
  readonly languageService = inject(LanguageService);
  readonly authService = inject(AuthService);
  private readonly toast = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly isBuyNowMode = signal<boolean>(false);

  /** أصناف الطلب اللي اتعمل: السلة بتتفضّى فورًا، والصفحة تفضل ثابتة تحت التحميل لحد ما صفحة النجاح تفتح */
  private readonly placedItems = signal<CartItem[] | null>(null);

  get checkoutItems(): CartItem[] {
    const placed = this.placedItems();
    if (placed) return placed;
    if (this.isBuyNowMode()) {
      const item = this.cartService.buyNowItem();
      return item ? [item] : [];
    }
    return this.cartService.items();
  }

  get checkoutSubtotal(): number {
    if (this.isBuyNowMode()) {
      return this.cartService.buyNowItem()?.estimatedLineTotal || 0;
    }
    return this.cartService.estimatedSubtotal();
  }

  /** The server leaves out of the quote any item the store no longer sells. */
  isUnavailableItem(item: { product: { id: number } }): boolean {
    const lines = this.serverQuote()?.lines;
    return !!lines && !lines.some(line => line.productId === item.product.id);
  }

  get hasUnavailableItems(): boolean {
    return this.checkoutItems.some(item => this.isUnavailableItem(item));
  }

  removeUnavailableItem(itemId: string): void {
    if (this.isBuyNowMode()) this.cartService.clearBuyNowItem();
    else this.cartService.removeItem(itemId);
  }

  /** Minutes to show the customer, or null when the store has not set the times. */
  get expectedMinutes(): number | null {
    const prep = Math.max(0, ...this.checkoutItems.map(item => item.product.preparationTimeMinutes || 0));
    if (this.orderType === 'Delivery' && this.deliveryEnabled) {
      const travel = this.selectedZone?.estimatedDeliveryTimeMinutes || 0;
      return travel > 0 ? travel + prep : null;
    }
    return prep || null;
  }

  get checkoutTotalItemsCount(): number {
    return this.checkoutItems.reduce((sum, item) => sum + item.quantityUnits, 0);
  }

  get checkoutHasWeightedItems(): boolean {
    return this.checkoutItems.some(
      item => item.product?.pricingType === 'ByWeight' || (item.estimatedWeightGrams != null && item.estimatedWeightGrams > 0)
    );
  }

  get currencySymbol(): string {
    return this.languageService.currencySymbol;
  }

  // Form Fields
  private readonly commerceApi=inject(CommerceService);private readonly commerceCdr=inject(ChangeDetectorRef);
  private readonly ngZone = inject(NgZone);
  private readonly paymentGatewayService = inject(PaymentGatewayService);
  private readonly sanitizer = inject(DomSanitizer);
  storefrontGateway = signal<StorefrontPaymentGatewayInfo | null>(null);
  isPaymentReturnMode = signal<boolean>(false);
  /** checking: لسه بنتأكد، failed: الدفع ما تمش، unknown: ما عرفناش نوصل للنتيجة */
  readonly paymentReturnState = signal<'checking' | 'failed' | 'unknown'>('checking');
  readonly paymentReturnMessage = signal<string>('');
  private returnedPayment: { sessionToken: string; queryParams: Record<string, string> } | null = null;
  isVerifyingPayment = signal<boolean>(false);
  showPaymentEmbedModal = signal<boolean>(false);
  embeddedPaymentUrl = signal<SafeResourceUrl | null>(null);
  activePaymentSessionToken = signal<string | null>(null);
  private paymentPollTimer: any = null;
  private tapSdkLoaded = false;
  private tapCardRendered = false;
  private verifyReturnCalledForSession: string | null = null;
  private orderSuccessHandled = false;
  private lastPaymentMeta: { purchasedIds: string[]; purchasedQty: number; wasBuyNow: boolean } = { purchasedIds: [], purchasedQty: 0, wasBuyNow: false };
  private paymentBroadcastChannel: BroadcastChannel | null = null;
  private readonly paymentMessageHandler = (event: MessageEvent) => this.onPaymentWindowMessage(event);
  private readonly paymentStorageHandler = (event: StorageEvent) => this.onPaymentStorageEvent(event);
  prescriptionToken='';prescriptionBusy=false;
  get requiresPrescription(){return this.checkoutItems.some(i=>i.product.commerce?.prescriptionRequired);}
  get requiresDelivery(){return this.checkoutItems.some(i=>!['Booking','Digital','Subscription'].includes(i.product.commerce?.mode||'Physical'));}
  get deliveryEnabled(): boolean { return this.settingsService.settings().checkoutEnableDelivery !== false; }
  get pickupEnabled(): boolean { return this.settingsService.settings().checkoutEnablePickup !== false; }
  get schedulingEnabled(): boolean { return this.settingsService.settings().checkoutEnableScheduled !== false; }
  get checkoutLocationEnabled(): boolean { return this.deliveryEnabled && this.settingsService.settings().storeLayout?.checkoutEnableLocation !== false; }
  get checkoutLocationRequired(): boolean { return this.checkoutLocationEnabled && this.settingsService.settings().storeLayout?.checkoutRequireLocation === true; }
  get showFulfillmentSection(): boolean { return this.requiresDelivery && (this.deliveryEnabled || this.pickupEnabled); }
  get isDigitalOnly(){return this.checkoutItems.length>0&&this.checkoutItems.every(i=>['Digital','Subscription'].includes(i.product.commerce?.mode||''));}
  uploadPrescription(event:Event){const file=(event.target as HTMLInputElement).files?.[0];if(!file)return;this.prescriptionToken="";this.prescriptionBusy=true;this.commerceApi.uploadPrescription(file).pipe(finalize(()=>this.commerceCdr.markForCheck())).subscribe({next:r=>{this.prescriptionBusy=false;this.prescriptionToken=r.token;this.toast.success('تم رفع الروشتة بشكل خاص');},error:e=>{this.prescriptionBusy=false;this.prescriptionToken='';this.toast.error(e.error?.message||'تعذر رفع الروشتة');}});}
  customerName: string = '';
  customerPhone: string = '';
  selectedPickupBranchId = signal<number | null>(null);
  get selectedPickupBranch() {
    const branches = this.settingsService.settings().branches || [];
    const id = this.selectedPickupBranchId();
    return branches.find(b => b.id === id) || branches[0] || null;
  }
  orderType: OrderType = 'Delivery';
  paymentMethod: PaymentMethod = 'CashOnDelivery';
  get paymentLabels(): Record<PaymentMethod, string> {
    return {
      CashOnDelivery: this.languageService.text('الدفع عند الاستلام', 'Cash on Delivery'),
      CardOnDelivery: this.languageService.text('بطاقة عند الاستلام', 'Card on Delivery'),
      OnlinePayment: this.languageService.text('الدفع الإلكتروني', 'Online Payment'),
      WalletTransfer: this.languageService.text('تحويل إلكتروني', 'E-Wallet / Transfer')
    };
  }
  get customPaymentMethods() {
    return (this.settingsService.settings().storeLayout?.customPaymentMethods || [])
      .filter(m => m?.name?.trim() && m?.number?.trim());
  }

  get canPayByTransfer(): boolean {
    const settings = this.settingsService.settings();
    return settings.paymentEnableWalletTransfer !== false && Boolean(
      settings.vodafoneCashNumber?.trim() ||
      settings.instaPayAccount?.trim() ||
      this.customPaymentMethods.length > 0
    );
  }
  readonly transferReceipt = viewChild(TransferReceiptComponent);
  get transferReceiptEnabled(): boolean {
    return this.canPayByTransfer && this.settingsService.settings().storeLayout?.enableTransferReceipt === true;
  }
  get transferReceiptRequired(): boolean {
    return this.transferReceiptEnabled
      && this.settingsService.settings().storeLayout?.requireTransferReceipt === true
      && this.serverQuote()?.estimatedTotal !== 0;
  }
  private transferReceiptReady(): boolean {
    const receipt = this.transferReceipt();
    if (this.paymentMethod !== 'WalletTransfer' || !this.transferReceiptEnabled || !receipt) return true;
    const problem = receipt.busy() ? 'انتظر حتى يكتمل رفع صورة التحويل.'
      : receipt.error() ? 'لم يتم رفع صورة التحويل. أعد المحاولة أو احذف الصورة.'
      : this.transferReceiptRequired && !receipt.token() ? 'ارفع صورة التحويل لإتمام الطلب.'
      : '';
    if (!problem) return true;
    this.toast.error(problem);
    receipt.reveal();
    return false;
  }
  get hasPaymentMethod(): boolean { return this.settingsService.settings().paymentEnableCOD !== false || this.canPayByTransfer || !!this.storefrontGateway()?.isOnlinePaymentAvailable; }
  private lastCartQuoteSignature: string | null = null;
  private cartQuoteSyncTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    effect(() => {
      const settings = this.settingsService.settings();
      const gw = this.storefrontGateway();
      const isCodEnabled = settings.paymentEnableCOD !== false;
      const isWalletEnabled = this.canPayByTransfer;
      const isOnlineEnabled = !!gw?.isOnlinePaymentAvailable;
      const currentPaymentValid =
        (this.paymentMethod === 'CashOnDelivery' && isCodEnabled) ||
        (this.paymentMethod === 'WalletTransfer' && isWalletEnabled) ||
        (this.paymentMethod === 'OnlinePayment' && isOnlineEnabled);
      if (!currentPaymentValid) {
        if (isCodEnabled) this.paymentMethod = 'CashOnDelivery';
        else if (isWalletEnabled) this.paymentMethod = 'WalletTransfer';
        else if (isOnlineEnabled) untracked(() => this.onSelectOnlinePayment());
      }

      const requiresDel = untracked(() => this.requiresDelivery);
      const delEnabled = settings.checkoutEnableDelivery !== false;
      const pickEnabled = settings.checkoutEnablePickup !== false;
      const locEnabled = delEnabled && settings.storeLayout?.checkoutEnableLocation !== false;
      const schedEnabled = settings.checkoutEnableScheduled !== false;

      const desiredOrderType: OrderType =
        (!requiresDel || !delEnabled) ? 'Pickup'
        : (!pickEnabled ? 'Delivery' : this.orderType);

      if (desiredOrderType !== this.orderType) {
        this.orderType = desiredOrderType;
        if (desiredOrderType === 'Pickup') {
          this.isResolvingZone.set(false);
          this.resolvedZoneName.set(null);
          this.zoneResolutionMessage.set('');
          this.clearLocation();
        }
        if (untracked(() => this.checkoutItems.length > 0)) {
          untracked(() => this.fetchQuote());
        }
      }

      if (!locEnabled) {
        this.clearLocation();
        this.showLocationPicker.set(false);
      }

      if (!schedEnabled && untracked(() => this.prepTimingType() === 'Scheduled')) {
        untracked(() => this.selectInstantPrep());
      }
    });

    effect(() => {
      const items = this.cartService.items();
      if (this.isBuyNowMode() || untracked(this.placedItems)) return;
      const sig = items.map(i =>
        `${i.product.id}:${i.selectedVariant?.id ?? ''}:${i.quantityUnits}:${i.customWeightGrams ?? ''}:${i.selectedPrepOption?.id ?? ''}:${(i.selectedModifiers || []).map(m => `${m.id}x${this.cartService.getModifierQuantity(m)}`).join(',')}:${i.pipeMeters ?? ''}`
      ).join('|');

      if (this.lastCartQuoteSignature === null) {
        this.lastCartQuoteSignature = sig;
        return;
      }
      if (sig === this.lastCartQuoteSignature) return;
      this.lastCartQuoteSignature = sig;

      if (this.cartQuoteSyncTimer) clearTimeout(this.cartQuoteSyncTimer);
      if (items.length === 0) {
        this.serverQuote.set(null);
        return;
      }
      this.cartQuoteSyncTimer = setTimeout(() => {
        this.fetchQuote();
      }, 150);
    });
  }
  notes: string = '';
  readonly notesOpen = signal(false);

  /** في التحويل الملاحظات ظاهرة دايمًا، لأن العميل بيكتب فيها رقم المحفظة أو اسم المحوّل */
  get notesVisible(): boolean {
    return this.notesOpen() || !!this.notes || this.paymentMethod === 'WalletTransfer';
  }

  openNotes() {
    this.notesOpen.set(true);
    setTimeout(() => document.getElementById('ordNotes')?.focus());
  }

  // Address
  city: string = '';
  district: string = '';
  streetAddress: string = '';

  // Map / GPS Location
  deliveryLatitude = signal<number | null>(null);
  deliveryLongitude = signal<number | null>(null);
  showLocationPicker = signal<boolean>(false);
  isDetectingGps = signal<boolean>(false);

  get defaultMapCenter(): { lat: number; lng: number } {
    const s = this.settingsService.settings();
    if (s.countryCode === 'SA' || s.currencySymbol?.includes('ر.س')) {
      return { lat: 24.7136, lng: 46.6753 };
    }
    return { lat: 30.0444, lng: 31.2357 };
  }

  detectCurrentLocation(): void {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      this.toast.error(this.languageService.text('المتصفح لا يدعم تحديد الموقع تلقائياً.', 'Geolocation is not supported.'));
      this.showLocationPicker.set(true);
      return;
    }

    this.isDetectingGps.set(true);
    navigator.geolocation.getCurrentPosition(
      async pos => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        this.deliveryLatitude.set(lat);
        this.deliveryLongitude.set(lng);

        if (!this.streetAddress.trim()) {
          try {
            const lang = this.languageService.currentLang() === 'en' ? 'en' : 'ar';
            const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&accept-language=${lang}`);
            if (res.ok) {
              const data = await res.json();
              const addr = data?.address;
              if (addr) {
                const parts = [addr.road || addr.neighbourhood || addr.suburb, addr.city || addr.town || addr.state].filter(Boolean);
                const text = parts.join(' - ');
                if (text) {
                  this.streetAddress = text;
                  this.onAddressChange();
                }
              }
            }
          } catch {
            // Optional reverse geocode
          }
        }

        this.isDetectingGps.set(false);
        this.toast.success(this.languageService.text('تم تحديد موقعك الحالي بنجاح 📍', 'Current location detected successfully'));
      },
      err => {
        this.isDetectingGps.set(false);
        if (err?.code === 1) {
          this.toast.info(this.languageService.text('يرجى السماح بإذن الموقع من المتصفح/إعدادات الهاتف أو تحديده على الخريطة.', 'Please allow location access in browser/device settings or pick on the map.'));
        } else {
          this.toast.info(this.languageService.text('تعذر تحديد الموقع تلقائياً، اختر موقعك من الخريطة.', 'Could not detect location automatically; please pick on the map.'));
        }
        this.showLocationPicker.set(true);
      },
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 }
    );
  }

  onLocationPicked(res: PickedLocationResult): void {
    this.deliveryLatitude.set(res.latitude);
    this.deliveryLongitude.set(res.longitude);
    this.showLocationPicker.set(false);
    if (!this.streetAddress.trim() && res.addressText) {
      this.streetAddress = res.addressText;
      this.onAddressChange();
    }
    this.toast.success(this.languageService.text('تم حفظ الموقع على الخريطة 📍', 'Map location saved'));
  }

  clearLocation(): void {
    this.deliveryLatitude.set(null);
    this.deliveryLongitude.set(null);
  }

  // Payment & Clipboard State
  copiedField: string | null = null;
  copyToClipboard(text: string, field: string) {
    if (navigator?.clipboard) {
      navigator.clipboard.writeText(text);
    }
    this.copiedField = field;
    this.toast.success('تم نسخ الرقم بنجاح 📋');
    setTimeout(() => {
      if (this.copiedField === field) this.copiedField = null;
    }, 2500);
  }

  // Saved Customer Addresses State
  savedAddresses = signal<CustomerAddress[]>([]);
  selectedAddressId = signal<number | null>(null);
  isCustomAddress = signal<boolean>(false);
  saveAddressToAccount = signal<boolean>(true);
  newAddressLabel = signal<string>('المنزل');
  isLoadingAddresses = signal<boolean>(false);

  // Delivery Zones
  deliveryZones = signal<DeliveryZone[]>([]);
  selectedZoneId: number | null = null;
  resolvedZoneName = signal<string | null>(null);
  zoneResolutionMessage = signal<string>('');
  isResolvingZone = signal<boolean>(false);

  // Server Quote
  serverQuote = signal<OrderQuoteResponse | null>(null);
  isCalculatingQuote = signal<boolean>(false);
  isSubmitting = signal<boolean>(false);

  // Auth / OTP Modal State
  showAuthModal = signal<boolean>(false);
  authStep = signal<'info' | 'otp'>('info');
  authFullName: string = '';
  authPhone: string = '';
  authOtpCode: string = '';
  isRequestingOtp = signal<boolean>(false);
  isVerifyingOtp = signal<boolean>(false);
  otpResendCountdown = signal<number>(0);
  otpFailureCount = signal<number>(0);
  fallbackOtpCode = signal<string | null>(null);
  otpNoticeMessage = signal<string>('');
  private timerInterval: any = null;

  // Order Confirmation Modal State

  // Scheduled Order Timing State
  prepTimingType = signal<'Now' | 'Scheduled'>('Now');
  showScheduleModal = signal<boolean>(false);
  scheduleDateOption = signal<'today' | 'tomorrow' | 'custom'>('today');
  customScheduleDate: string = '';
  scheduleTime: string = '';
  scheduledForDate = signal<string | null>(null);
  scheduledDisplaySummary = signal<string>('');

  ngOnInit() {
    this.city = this.settingsService.settings().city || '';
    const buyNowActive = this.route.snapshot.queryParamMap.get('mode') === 'buyNow' && !!this.cartService.buyNowItem();
    this.isBuyNowMode.set(buyNowActive);

    this.route.queryParamMap.subscribe(params => {
      const nextBuyNow = params.get('mode') === 'buyNow' && !!this.cartService.buyNowItem();
      if (nextBuyNow !== this.isBuyNowMode()) {
        this.isBuyNowMode.set(nextBuyNow);
        if (!this.requiresDelivery) this.orderType = 'Pickup';
        if (this.checkoutItems.length > 0) this.fetchQuote();
      }
    });

    const parsedReturn = this.parseSearchParams(typeof window !== 'undefined' ? window.location.search : '');
    const returnedSession = (parsedReturn['paymentSession'] || this.route.snapshot.queryParamMap.get('paymentSession') || '').split('?')[0].trim();
    if (returnedSession) {
      this.isPaymentReturnMode.set(true);
      const isInIframe = typeof window !== 'undefined' && window.self !== window.top;
      if (isInIframe) {
        this.emitPaymentReturnToParent({ type: 'MECART_PAYMENT_RETURN', sessionToken: returnedSession, queryParams: parsedReturn });
      }
      this.activePaymentSessionToken.set(returnedSession);
      this.returnedPayment = { sessionToken: returnedSession, queryParams: parsedReturn };
      this.verifyAndFinalizeReturn(returnedSession, parsedReturn, isInIframe);
      return;
    }

    this.startCheckout();
  }

  private startCheckout() {
    if (typeof window !== 'undefined') {
      window.addEventListener('message', this.paymentMessageHandler);
      window.addEventListener('storage', this.paymentStorageHandler);
      if ('BroadcastChannel' in window) {
        try {
          this.paymentBroadcastChannel = new BroadcastChannel('mecart_payment_return');
          this.paymentBroadcastChannel.onmessage = (ev: MessageEvent) => this.handleReturnSignalData(ev.data);
        } catch {}
      }
    }

    if (!this.requiresDelivery || !this.deliveryEnabled) {
      this.orderType = 'Pickup';
    } else if (!this.pickupEnabled) {
      this.orderType = 'Delivery';
    }
    if (this.checkoutItems.length === 0) {
      return;
    }

    // Prefill from authenticated user if available
    const user = this.authService.currentCustomer();
    if (user) {
      this.customerName = user.fullName || '';
      this.customerPhone = user.usernameOrPhone || '';
      this.loadSavedAddresses(user.userId || user.usernameOrPhone);
    }

    this.paymentGatewayService.getStorefrontGateway().subscribe({
      next: (info) => {
        this.storefrontGateway.set(info);
        if (info?.isOnlinePaymentAvailable && info.providerCode === 'Tap' && info.publicKey) {
          this.ensureTapSdkLoaded();
        }
      },
      error: () => {}
    });

    if (this.deliveryEnabled && this.requiresDelivery) {
      this.orderService.getDeliveryZones().subscribe({
        next: zones => {
          this.deliveryZones.set(zones || []);
          this.settleDeliveryZone();
          this.fetchQuote();
        },
        error: () => this.fetchQuote()
      });
    } else {
      this.fetchQuote();
    }
  }

  /** العنوان المحفوظ ممكن يوصل قبل المناطق، فأول منطقة بتتحط بس لو مفيش منطقة متحددة */
  private settleDeliveryZone() {
    const zones = this.deliveryZones();
    if (!this.selectedZoneId) {
      this.selectedZoneId = zones[0]?.id ?? null;
      return;
    }
    const zone = zones.find(z => z.id === this.selectedZoneId);
    if (zone) {
      if (this.selectedAddressId()) this.showSavedAddressZone(zone);
    } else {
      // منطقة العنوان اتلغت: العميل يختار بنفسه بدل ما ياخد رسوم منطقة تانية
      this.selectedZoneId = null;
      this.askForZone();
    }
  }

  private showSavedAddressZone(zone: DeliveryZone) {
    this.resolvedZoneName.set(zone.name);
    this.zoneResolutionMessage.set(`تم تحديد المنطقة: ${zone.name} 🛵`);
  }

  private askForZone() {
    this.resolvedZoneName.set(null);
    this.zoneResolutionMessage.set(this.languageService.text('اختر منطقة التوصيل من القائمة.', 'Please choose your delivery zone from the list.'));
  }

  loadSavedAddresses(identifier?: number | string) {
    const id = identifier || this.authService.currentCustomer()?.userId || this.authService.currentCustomer()?.usernameOrPhone || this.customerPhone;
    if (!id) return;

    this.isLoadingAddresses.set(true);
    this.authService.getCustomerAddresses(id).subscribe({
      next: (addresses) => {
        this.isLoadingAddresses.set(false);
        this.savedAddresses.set(addresses || []);
        if (addresses && addresses.length > 0) {
          const defaultAddr = addresses.find(a => a.isDefault) || addresses[0];
          this.selectSavedAddress(defaultAddr);
        } else {
          this.isCustomAddress.set(true);
          this.selectedAddressId.set(null);
        }
      },
      error: () => {
        this.isLoadingAddresses.set(false);
        this.isCustomAddress.set(true);
      }
    });
  }

  selectSavedAddress(addr: CustomerAddress) {
    this.selectedAddressId.set(addr.id);
    this.isCustomAddress.set(false);
    this.streetAddress = addr.streetAddress;
    this.district = addr.district;
    this.city = addr.city || this.settingsService.settings().city || '';
    this.deliveryLatitude.set(addr.latitude ?? null);
    this.deliveryLongitude.set(addr.longitude ?? null);

    if (addr.deliveryZoneId) {
      // أي بحث لسه شغال عن منطقة عنوان قديم ما يغيّرش منطقة العنوان ده
      this.zoneResolutionVersion++;
      clearTimeout(this.addressDebounceTimer);
      this.isResolvingZone.set(false);
      this.selectedZoneId = addr.deliveryZoneId;
      if (this.deliveryZones().length) this.settleDeliveryZone();
      this.fetchQuote();
    } else {
      this.onAddressChange();
    }
  }

  switchToNewAddress() {
    this.isCustomAddress.set(true);
    this.selectedAddressId.set(null);
    this.streetAddress = '';
    this.district = '';
    this.deliveryLatitude.set(null);
    this.deliveryLongitude.set(null);
    this.resolvedZoneName.set(null);
    this.zoneResolutionMessage.set('');
  }

  setOrderType(type: OrderType) {
    if (type === 'Delivery' && !this.deliveryEnabled) return;
    if (type === 'Pickup' && !this.pickupEnabled && this.deliveryEnabled) return;
    this.orderType = type;
    this.fetchQuote();
  }

  private addressDebounceTimer: any = null;
  private zoneResolutionVersion = 0;

  onAddressChange() {
    const version = ++this.zoneResolutionVersion;
    if (this.addressDebounceTimer) clearTimeout(this.addressDebounceTimer);
    const query = (this.streetAddress || '').trim();
    if (!query || this.orderType !== 'Delivery') return;

    if (this.addressDebounceTimer) clearTimeout(this.addressDebounceTimer);
    this.addressDebounceTimer = setTimeout(() => {
      this.isResolvingZone.set(true);
      this.orderService.resolveDeliveryZone(this.city, query).subscribe({
        next: (res: any) => {
          if (version !== this.zoneResolutionVersion) return;
          this.isResolvingZone.set(false);
          if (res.matchFound && res.resolvedZone) {
            this.selectedZoneId = res.resolvedZone.id;
            this.resolvedZoneName.set(this.languageService.getLocalizedName({ nameAr: res.resolvedZone.name, nameEn: res.resolvedZone.nameEn }));
            this.district = res.resolvedZone.name;
            this.zoneResolutionMessage.set(res.message);
            this.fetchQuote();
          } else {
            this.resolvedZoneName.set(null);
            this.zoneResolutionMessage.set(res.message);
          }
        },
        error: () => {
          if (version !== this.zoneResolutionVersion) return;
          this.isResolvingZone.set(false);
        }
      });
    }, 400);
  }

  // Alias for backward compatibility
  onDistrictChange() {
    this.onAddressChange();
  }

  onZoneSelected(zoneId: any) {
    this.zoneResolutionVersion++;
    if (this.addressDebounceTimer) clearTimeout(this.addressDebounceTimer);
    this.isResolvingZone.set(false);
    this.selectedZoneId = Number(zoneId);
    const matched = this.deliveryZones().find(z => z.id === this.selectedZoneId);
    if (matched) {
      this.resolvedZoneName.set(matched.name);
      this.district = matched.name;
      this.zoneResolutionMessage.set(`تم تحديد المنطقة: ${matched.name} (رسوم التوصيل: ${matched.deliveryFee} ${this.currencySymbol}) 🛵`);
    }
    this.fetchQuote();
  }

  private quoteRequest?: Subscription;
  readonly showOrderReview = signal(false);
  couponCodeInput: string = '';
  readonly appliedCouponCode = signal<string | null>(null);
  readonly couponError = signal<string | null>(null);

  applyCoupon(): void {
    const code = (this.couponCodeInput || '').trim().toUpperCase();
    if (!code) {
      this.couponError.set(this.languageService.text('أدخل كود الكوبون أولاً.', 'Please enter a coupon code.'));
      return;
    }
    this.couponCodeInput = code;
    this.appliedCouponCode.set(code);
    this.couponError.set(null);
    this.fetchQuote();
  }

  removeCoupon(): void {
    this.couponCodeInput = '';
    this.appliedCouponCode.set(null);
    this.couponError.set(null);
    this.fetchQuote();
  }

  fetchQuote() {
    this.quoteRequest?.unsubscribe();
    this.serverQuote.set(null);
    if (this.checkoutItems.length === 0) return;

    this.isCalculatingQuote.set(true);
    const items = this.checkoutItems.map(i => ({
      productId: i.product.id,
      variantId: i.selectedVariant?.id,
      bookingStartUtc: i.bookingStartUtc,
      bookingEndUtc: i.bookingEndUtc,
      quantityUnits: i.quantityUnits,
      customWeightGrams: i.customWeightGrams,
      preparationOptionId: i.selectedPrepOption?.id,
      modifierOptionIds: i.selectedModifiers.map(m => m.id),
      modifierSelections: i.selectedModifiers.map(m => ({
        modifierOptionId: m.id,
        quantity: this.cartService.getModifierQuantity(m)
      })),
      pipeMeters: i.pipeMeters,
      specialInstructions: i.pipeMeters ? `${i.specialInstructions ? i.specialInstructions + ' | ' : ''}[خدمات إضافية: ${i.pipeMeters} وحدة]` : i.specialInstructions
    }));

    const effectiveOrderType: OrderType = this.deliveryEnabled ? this.orderType : 'Pickup';
    this.quoteRequest = this.orderService.calculateQuote({
      orderType: effectiveOrderType,
      deliveryZoneId: effectiveOrderType === 'Delivery' ? (this.selectedZoneId ?? undefined) : undefined,
      couponCode: this.appliedCouponCode() || undefined,
      items
    }).subscribe({
      next: (quote: OrderQuoteResponse) => {
        this.serverQuote.set(quote);
        if (quote.couponError) {
          this.couponError.set(quote.couponError);
          this.appliedCouponCode.set(null);
        } else {
          this.couponError.set(null);
          if (quote.appliedCouponCode) {
            this.appliedCouponCode.set(quote.appliedCouponCode);
          }
        }
        this.isCalculatingQuote.set(false);
      },
      error: (err: any) => {
        console.error('Error getting server quote', err);
        this.isCalculatingQuote.set(false);
      }
    });
  }

  get fullFormattedAddress(): string {
    const zone = this.resolvedZoneName() || this.selectedZone?.name || this.district;
    if (!this.streetAddress) return zone || '';
    if (zone && this.streetAddress.includes(zone)) {
      return this.streetAddress.trim();
    }
    const parts = [
      this.streetAddress.trim(),
      zone
    ].filter(p => p && p.trim().length > 0);

    return parts.join(' - ');
  }

  get selectedZone(): DeliveryZone | undefined {
    return this.deliveryZones().find(z => z.id === this.selectedZoneId);
  }

  // Calculation of Longest Item Prep Time + Delivery Duration
  get longestItemPrepTime(): { minutes: number; productName: string } {
    const items = this.checkoutItems;
    if (!items || items.length === 0) {
      return { minutes: 30, productName: 'منتجات المتجر' };
    }

    let maxTime = 0;
    let maxItemName = '';

    for (const item of items) {
      const itemTime = item.product.preparationTimeMinutes && item.product.preparationTimeMinutes > 0
        ? item.product.preparationTimeMinutes
        : 25;
      
      if (itemTime > maxTime) {
        maxTime = itemTime;
        maxItemName = this.languageService.getLocalizedName(item.product);
      }
    }

    return { minutes: maxTime || 25, productName: maxItemName || this.languageService.getLocalizedName(items[0].product) };
  }

  get deliveryDurationMinutes(): number {
    if (this.orderType !== 'Delivery') return 0;
    return this.selectedZone?.estimatedDeliveryTimeMinutes && this.selectedZone.estimatedDeliveryTimeMinutes > 0
      ? this.selectedZone.estimatedDeliveryTimeMinutes
      : 30;
  }

  get totalEstimatedMinutes(): number {
    if (this.orderType === 'Pickup') {
      return this.longestItemPrepTime.minutes;
    }
    return this.longestItemPrepTime.minutes + this.deliveryDurationMinutes;
  }

  get isAddressDetermined(): boolean {
    if (this.orderType === 'Pickup') return true;
    return !!(this.selectedZoneId || this.resolvedZoneName() || this.streetAddress.trim());
  }

  get estimatedArrivalFormatted(): string {
    const totalMinutes = this.totalEstimatedMinutes;
    const now = new Date();
    const arrivalDate = new Date(now.getTime() + totalMinutes * 60 * 1000);
    
    let hours = arrivalDate.getHours();
    const minutes = arrivalDate.getMinutes();
    const ampm = hours >= 12 ? 'م' : 'ص';
    hours = hours % 12;
    hours = hours ? hours : 12;
    const minutesFormatted = minutes < 10 ? '0' + minutes : minutes;
    return `حوالي ${hours}:${minutesFormatted} ${ampm}`;
  }

  getModifiersSummary(item: any): string {
    if (!item?.selectedModifiers || item.selectedModifiers.length === 0) return '';
    return item.selectedModifiers
      .map((m: any) => this.cartService.formatModifierLabel(m, this.languageService.currentLang(), this.currencySymbol))
      .join('، ');
  }

  // Initiates checkout validations and triggers Auth or Confirmation Modal
  openCheckoutLogin() {
    this.authFullName = this.customerName;
    this.authPhone = this.customerPhone;
    this.authOtpCode = '';
    this.authStep.set('info');
    this.showAuthModal.set(true);
  }

  handleCheckoutClick() {
    if (this.isSubmitting() || !this.settingsService.isOnlineOrderingEnabled()) return;
    const customer = this.authService.currentCustomer();
    if (!customer && this.settingsService.settings().storeLayout?.guestCheckout === false) {
      this.openCheckoutLogin();
      return;
    }
    if (this.customerName.trim().length < 2 || this.customerName.trim().length > 100) {
      this.toast.error('أدخل اسمك لإتمام الطلب.');
      return;
    }
    if (!/^\+?[0-9]{8,15}$/.test(this.customerPhone.trim().replace(/[\s-]/g, ''))) {
      this.toast.error('أدخل رقم هاتف صحيح للتواصل بشأن الطلب.');
      return;
    }
    if(this.requiresPrescription&&!this.prescriptionToken){this.toast.error('ارفع الروشتة أولًا.');return;}
    if (!this.hasPaymentMethod) { this.toast.error('لا توجد وسيلة دفع متاحة حاليًا. يرجى التواصل مع المتجر.'); return; }
    if (!this.transferReceiptReady()) return;


    if (this.orderType === 'Delivery' && this.deliveryEnabled) {
      if (!this.streetAddress.trim()) {
        this.toast.error('يرجى إدخال العنوان بالتفصيل للتوصيل.');
        return;
      }
      if (!this.selectedZoneId) {
        this.toast.error('يرجى اختيار منطقة التوصيل.');
        return;
      }
      if (this.checkoutLocationRequired && (this.deliveryLatitude() === null || this.deliveryLongitude() === null)) {
        this.toast.error('يرجى تحديد موقعك على الخريطة أو باستخدام GPS لإتمام الطلب.');
        return;
      }
    }

    const quote = this.serverQuote();
    if (quote && !quote.meetsMinimumOrder) {
      this.toast.error(`قيمة الطلب أقل من الحد الأدنى (${quote.minimumOrderRequired} ${this.currencySymbol}).`);
      return;
    }

    this.pixels.track('InitiateCheckout',{ids:this.checkoutItems.map(i=>String(i.product.id)),value:this.checkoutSubtotal});
    if (!quote) {
      if (!this.isCalculatingQuote()) this.fetchQuote();
      this.toast.info('انتظر حساب الإجمالي قبل تأكيد الطلب.');
      return;
    }
    this.showOrderReview.set(true);
  }


  get requireWhatsAppOtp(): boolean {
    return this.settingsService.settings().storeLayout?.requireWhatsAppOtp === true;
  }

  // OTP Flow
  requestAuthOtp(isRetry: boolean = false) {
    const resolvedName = (this.authFullName || this.customerName || '').trim();
    if (!isRetry && !resolvedName) {
      this.toast.error('يرجى إدخال الاسم بالكامل.');
      return;
    }

    if (!this.authPhone.trim()) {
      this.toast.error('يرجى إدخال رقم الهاتف / الواتساب.');
      return;
    }

    if (!this.requireWhatsAppOtp) {
      this.isRequestingOtp.set(true);
      this.authService.verifyOtp(this.authPhone.trim(), '', resolvedName).subscribe({
        next: (res) => {
          this.isRequestingOtp.set(false);
          this.toast.success('تم تسجيل الدخول بنجاح ✅');
          this.customerName = resolvedName || res.fullName || '';
          this.customerPhone = this.authPhone.trim();
          this.showAuthModal.set(false);
          this.loadSavedAddresses(res.userId || this.customerPhone);
        },
        error: (err) => {
          this.isRequestingOtp.set(false);
          this.toast.error(err?.error?.message || 'تعذر تسجيل الدخول. حاول مرة أخرى.');
        }
      });
      return;
    }

    this.isRequestingOtp.set(true);
    this.authService.requestOtp(this.authPhone.trim(), isRetry).subscribe({
      next: (res) => {
        this.isRequestingOtp.set(false);
        if (res && res.existingCustomerName) {
          this.authFullName = res.existingCustomerName;
          if (!this.customerName.trim() || this.customerName.trim() === 'عميل' || this.customerName.trim() === 'عميل المتجر') {
            this.customerName = res.existingCustomerName;
          }
        }
        if (res && res.fallbackCode) {
          this.fallbackOtpCode.set(res.fallbackCode);
          this.authOtpCode = res.fallbackCode;
          this.otpNoticeMessage.set('تعذر إرسال الواتساب. يمكنك استخدام كود التأكيد المباشر أدناه لإتمام طلبك فوراً.');
          this.toast.info('تم توفير كود تأكيد مباشر لإكمال طلبك ✅');
        } else {
          this.fallbackOtpCode.set(null);
          this.otpNoticeMessage.set('');
          this.otpFailureCount.set(0);
          this.toast.success('تم إرسال رمز التحقق عبر واتساب بنجاح 📲');
        }
        this.authStep.set('otp');
        this.startOtpCountdown();
      },
      error: (err) => {
        this.isRequestingOtp.set(false);
        const existingName = err?.error?.data?.existingCustomerName;
        if (existingName) {
          this.authFullName = existingName;
          if (!this.customerName.trim() || this.customerName.trim() === 'عميل' || this.customerName.trim() === 'عميل المتجر') {
            this.customerName = existingName;
          }
        }
        const currentFailures = this.otpFailureCount() + 1;
        this.otpFailureCount.set(currentFailures);

        this.fallbackOtpCode.set(null);
        this.authOtpCode = '';
        this.authStep.set('otp');
        const message = err?.error?.message || 'تعذر إرسال رمز التحقق. أعد المحاولة لاحقًا أو تواصل مع المتجر.';
        this.otpNoticeMessage.set(message);
        this.toast.error(message);
      }
    });
  }

  getShortZoneName(name?: string | null): string {
    if (!name) return '';
    const clean = name.trim();
    // Split by common delimiters: (, -, —, –, /, ،
    let part = clean.split(/[(\-–—/،]/)[0].trim();
    const words = part.split(/\s+/);
    if (words.length > 3 || part.length > 18) {
      part = words.slice(0, 2).join(' ');
    }
    if (part.length < clean.length && !part.endsWith('...')) {
      return part + '...';
    }
    return part;
  }

  onOtpCodeChange(value: string) {
    this.authOtpCode = value.replace(/\D/g, '').slice(0, 6);
    if (this.authOtpCode.length === 6) {
      this.verifyAuthOtp();
    }
  }

  useFallbackCode() {
    const code = this.fallbackOtpCode();
    if (code) {
      this.authOtpCode = code;
      this.verifyAuthOtp();
    }
  }

  async pasteFromClipboard() {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        const text = await navigator.clipboard.readText();
        const digits = text.replace(/\D/g, '').slice(0, 6);
        if (digits) {
          this.authOtpCode = digits;
          this.toast.success('تم لصق الكود بنجاح 📋');
          if (digits.length === 6) {
            this.verifyAuthOtp();
          }
        }
      }
    } catch {
      this.toast.info('يرجى كتابة الكود في الخانة المخصصة.');
    }
  }

  verifyAuthOtp() {
    if (!this.authOtpCode.trim()) {
      this.toast.error('يرجى إدخال رمز التحقق.');
      return;
    }

    this.isVerifyingOtp.set(true);
    const resolvedName = (this.authFullName || this.customerName || '').trim();
    this.authService.verifyOtp(this.authPhone.trim(), this.authOtpCode.trim(), resolvedName).subscribe({
      next: (res) => {
        this.isVerifyingOtp.set(false);
        this.toast.success('تم تسجيل الدخول وتأكيد الحساب بنجاح ✅');
        this.customerName = resolvedName || res.fullName || '';
        this.customerPhone = this.authPhone.trim();
        this.showAuthModal.set(false);
        this.loadSavedAddresses(res.userId || this.customerPhone);
        

      },
      error: (err) => {
        this.isVerifyingOtp.set(false);
        const msg = err?.error?.message || 'رمز التحقق غير صحيح أو منتهي الصلاحية.';
        this.toast.error(msg);
      }
    });
  }

  startOtpCountdown() {
    this.otpResendCountdown.set(60);
    if (this.timerInterval) clearInterval(this.timerInterval);
    this.timerInterval = setInterval(() => {
      const current = this.otpResendCountdown();
      if (current <= 1) {
        clearInterval(this.timerInterval);
        this.otpResendCountdown.set(0);
      } else {
        this.otpResendCountdown.set(current - 1);
      }
    }, 1000);
  }

  closeAuthModal() {
    this.showAuthModal.set(false);
  }


  // --- Scheduled Prep Flow ---
  openScheduleModal() {
    const now = new Date();
    this.scheduleDateOption.set('today');
    this.customScheduleDate = now.toISOString().split('T')[0];

    // Default to 1 hour from now rounded to next 15 minutes
    const target = new Date(now.getTime() + 60 * 60 * 1000);
    const remainder = target.getMinutes() % 15;
    if (remainder > 0) {
      target.setMinutes(target.getMinutes() + (15 - remainder));
    }
    const hours = String(target.getHours()).padStart(2, '0');
    const minutes = String(target.getMinutes()).padStart(2, '0');
    this.scheduleTime = `${hours}:${minutes}`;

    this.showScheduleModal.set(true);
  }

  closeScheduleModal() {
    this.showScheduleModal.set(false);
  }

  selectInstantPrep() {
    this.prepTimingType.set('Now');
    this.scheduledForDate.set(null);
    this.scheduledDisplaySummary.set('');
  }

  confirmSchedule() {
    if (!this.scheduleTime) {
      this.toast.error('يرجى تحديد وقت التجهيز المطلوب.');
      return;
    }

    const today = new Date();
    let targetDate = new Date();

    if (this.scheduleDateOption() === 'tomorrow') {
      targetDate.setDate(today.getDate() + 1);
    } else if (this.scheduleDateOption() === 'custom') {
      if (!this.customScheduleDate) {
        this.toast.error('يرجى اختيار التاريخ المحدد.');
        return;
      }
      const parts = this.customScheduleDate.split('-');
      targetDate = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    }

    const [hrs, mins] = this.scheduleTime.split(':').map(Number);
    targetDate.setHours(hrs, mins, 0, 0);

    // Validate that schedule time is in future
    if (targetDate.getTime() <= Date.now() + 15 * 60 * 1000) {
      this.toast.error('يرجى اختيار موعد يبدأ بعد 15 دقيقة على الأقل من الآن.');
      return;
    }

    const isoString = targetDate.toISOString();
    this.scheduledForDate.set(isoString);
    this.prepTimingType.set('Scheduled');

    // Create friendly summary
    const dayName = targetDate.toLocaleDateString('ar-SA', { weekday: 'long', day: 'numeric', month: 'long' });
    const timeFormatted = targetDate.toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' });
    this.scheduledDisplaySummary.set(`${dayName} - الساعة ${timeFormatted}`);

    this.showScheduleModal.set(false);
    this.toast.success(`تم ضبط موعد التوريد: ${this.scheduledDisplaySummary()} 📅`);
  }

  private readonly pixels=inject(MarketingPixelsService);
  private readonly guestOrders=inject(GuestOrdersService);

  // Final Order Submission
  closeOrderReview() {
    if (!this.isSubmitting()) this.showOrderReview.set(false);
  }

  confirmAndSubmitOrder() {
    if (!this.showOrderReview() || !this.serverQuote()?.meetsMinimumOrder || this.isCalculatingQuote()) return;
    if (this.isSubmitting() || !this.settingsService.isOnlineOrderingEnabled()) return;
    if (!this.authService.currentCustomer() && this.settingsService.settings().storeLayout?.guestCheckout === false) return;
    if(this.requiresPrescription&&!this.prescriptionToken){this.toast.error('ارفع الروشتة أولًا.');return;}
    if (!this.hasPaymentMethod || (this.paymentMethod === 'CashOnDelivery' && this.settingsService.settings().paymentEnableCOD === false) || (this.paymentMethod === 'WalletTransfer' && !this.canPayByTransfer) || (this.paymentMethod === 'OnlinePayment' && !this.storefrontGateway()?.isOnlinePaymentAvailable)) { this.toast.error('وسيلة الدفع المختارة غير متاحة.'); return; }
    if (!this.transferReceiptReady()) return;
    this.isSubmitting.set(true);

    const isDeliveryOrder = this.orderType === 'Delivery' && this.deliveryEnabled;
    const isSched = this.schedulingEnabled && this.prepTimingType() === 'Scheduled' && !!this.scheduledForDate();
    
    let noteParts: string[] = [];
    if (this.paymentMethod === 'WalletTransfer') {
      noteParts.push('[طريقة الدفع: تحويل إلكتروني / محفظة]');
    }
    if (isSched && this.scheduledDisplaySummary()) {
      noteParts.push(`[موعد التوريد المجدول: ${this.scheduledDisplaySummary()}]`);
    }
    if (this.notes.trim()) {
      noteParts.push(this.notes.trim());
    }
    const finalNotes = noteParts.join(' ');

    const request: CreateOrderRequest = {
      prescriptionToken:this.prescriptionToken||undefined,
      transferReceiptToken: this.paymentMethod === 'WalletTransfer' ? (this.transferReceipt()?.token() || undefined) : undefined,
      customerId: this.authService.currentCustomer()?.userId,
      customerName: this.customerName.trim(),
      customerPhone: this.customerPhone.trim(),
      orderType: isDeliveryOrder ? 'Delivery' : 'Pickup',
      paymentMethod: this.paymentMethod,
      branchId: !isDeliveryOrder ? (this.selectedPickupBranch?.id ?? undefined) : undefined,
      deliveryZoneId: isDeliveryOrder ? (this.selectedZoneId ?? undefined) : undefined,
      deliveryAddress: isDeliveryOrder ? this.fullFormattedAddress : undefined,
      deliveryLatitude: isDeliveryOrder && this.checkoutLocationEnabled ? (this.deliveryLatitude() ?? undefined) : undefined,
      deliveryLongitude: isDeliveryOrder && this.checkoutLocationEnabled ? (this.deliveryLongitude() ?? undefined) : undefined,
      notes: finalNotes,
      couponCode: this.appliedCouponCode() || undefined,
      scheduledFor: isSched ? this.scheduledForDate()! : undefined,
      items: this.checkoutItems.map(i => ({
        productId: i.product.id,
        variantId: i.selectedVariant?.id,
        quantityUnits: i.quantityUnits,
        customWeightGrams: i.customWeightGrams,
        bookingStartUtc: i.bookingStartUtc,
        bookingEndUtc: i.bookingEndUtc,
        preparationOptionId: i.selectedPrepOption?.id,
        modifierOptionIds: i.selectedModifiers.map(m => m.id),
        modifierSelections: i.selectedModifiers.map(m => ({
          modifierOptionId: m.id,
          quantity: this.cartService.getModifierQuantity(m)
        })),
        pipeMeters: i.pipeMeters,
        specialInstructions: i.pipeMeters ? `${i.specialInstructions ? i.specialInstructions + ' | ' : ''}[خدمات إضافية: ${i.pipeMeters} وحدة]` : i.specialInstructions
      }))
    };

    const purchasedIds = this.checkoutItems.map(i => String(i.product.id));
    const purchasedQty = this.checkoutTotalItemsCount;
    const wasBuyNow = this.isBuyNowMode();

    if (this.paymentMethod === 'OnlinePayment') {
      const gw = this.storefrontGateway();
      if (gw?.providerCode === 'Tap') {
        this.tokenizeTapAndInitiate(request, purchasedIds, purchasedQty, wasBuyNow);
      } else {
        this.initiateGatewayOrder(request, undefined, purchasedIds, purchasedQty, wasBuyNow);
      }
      return;
    }

    this.orderService.createOrder(request).subscribe({
      next: (order: any) => this.handleOrderSuccess(order, purchasedIds, purchasedQty, wasBuyNow),
      error: (err: any) => {
        this.isSubmitting.set(false);
        const errMsg = err?.error?.message || 'حدث خطأ أثناء تأكيد الطلب. يرجى المحاولة ثانية.';
        this.toast.error(errMsg);
      }
    });
  }

  private handleOrderSuccess(order: any, purchasedIds: string[], purchasedQty: number, wasBuyNow: boolean) {
        if (this.orderSuccessHandled) return;
        this.orderSuccessHandled = true;
        // القفل والتحميل يفضلوا شغالين لحد ما صفحة النجاح تفتح فعلًا
        this.isSubmitting.set(true);
        this.placedItems.set([...this.checkoutItems]);
        this.closeEmbeddedPayment();

        if (order?.publicTrackingToken) {
          this.guestOrders.remember(order.publicTrackingToken, order.customerPhone || this.customerPhone);
        } else {
          this.guestOrders.rememberPhone(order?.customerPhone || this.customerPhone);
        }
        if(order.paymentStatus!=='Pending')this.pixels.track('Purchase',{orderId:String(order.id),ids:purchasedIds,value:order.estimatedTotal,quantity:purchasedQty});
        if (wasBuyNow) {
          this.cartService.clearBuyNowItem();
        } else {
          this.cartService.clearCart();
        }

        // Auto-save new address to profile automatically as 'موقع المشروع / المقر'
        if (this.authService.currentCustomer() && this.orderType === 'Delivery' && this.deliveryEnabled && (this.isCustomAddress() || !this.selectedAddressId())) {
          const user = this.authService.currentCustomer();
          const identifier = user?.userId || user?.usernameOrPhone || this.customerPhone.trim();
          if (identifier && this.streetAddress.trim()) {
            this.authService.addCustomerAddress(identifier, {
              label: 'عنوان التوصيل',
              city: this.city || this.settingsService.settings().city || '',
              district: this.district || this.resolvedZoneName() || 'المنطقة المركزية',
              streetAddress: this.streetAddress.trim(),
              deliveryZoneId: this.selectedZoneId || undefined,
              latitude: this.deliveryLatitude() ?? undefined,
              longitude: this.deliveryLongitude() ?? undefined,
              isDefault: true
            }).subscribe({
              next: () => console.log('Address successfully auto-saved to account as default موقع المشروع'),
              error: (e) => console.warn('Could not auto-save address', e)
            });
          }
        }

        this.openSuccessPage({
          state: { order },
          queryParams: {
            ...(order?.publicTrackingToken ? { track: order.publicTrackingToken } : {}),
            ...(order?.orderNumber ? { orderNumber: order.orderNumber } : {}),
            ...(order?.paymentStatus === 'Paid' ? { paid: '1' } : {})
          }
        }).catch(() => false).then(opened => {
          if (opened) return;
          // صفحة النجاح مافتحتش، فالعميل لازم يعرف إن الطلب اتعمل
          this.toast.success('تم استلام طلبك بنجاح. احتفظ برابط متابعة الطلب.');
          this.isSubmitting.set(false);
          this.showOrderReview.set(false);
          this.placedItems.set(null);
        });
  }

  /** المودال بينزل لتحت وصفحة النجاح بتبان وراه. المتصفح القديم: المودال ينزل الأول وبعدها الصفحة تفتح. */
  private async openSuccessPage(extras: NavigationExtras): Promise<boolean> {
    const open = () => this.ngZone.run(() => this.router.navigate(['/order-success'], extras));
    if (!this.showOrderReview()) return open();

    // الصفحة تتحمّل والتحميل لسه شغال، عشان الحركة ماتقفش في النص
    await import('./order-success/order-success.component').catch(() => null);
    if (!('startViewTransition' in document)) {
      this.showOrderReview.set(false);
      await new Promise(resolve => setTimeout(resolve, 240));
      return open();
    }

    let opened = false;
    const transition = document.startViewTransition(async () => {
      opened = await open();
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
    // المتصفح ممكن يلغي الحركة (تبويب مخفي مثلًا)، والصفحة بتفتح عادي
    transition.ready.catch(() => {});
    transition.finished.catch(() => {});
    await transition.updateCallbackDone;
    return opened;
  }

  onSelectOnlinePayment() {
    this.paymentMethod = 'OnlinePayment';
    const gw = this.storefrontGateway();
    if (gw?.providerCode === 'Tap' && gw.publicKey) {
      setTimeout(() => this.renderTapCardForm(gw.publicKey!), 80);
    }
  }

  private ensureTapSdkLoaded() {
    if (this.tapSdkLoaded || typeof document === 'undefined') return;
    const existing = document.getElementById('tap-card-sdk-script');
    if (existing) {
      this.tapSdkLoaded = true;
      return;
    }
    const script = document.createElement('script');
    script.id = 'tap-card-sdk-script';
    script.src = 'https://tap-sdks.b-cdn.net/card/1.0.2/index.js';
    script.async = true;
    script.onload = () => {
      this.tapSdkLoaded = true;
      const gw = this.storefrontGateway();
      if (this.paymentMethod === 'OnlinePayment' && gw?.providerCode === 'Tap' && gw.publicKey) {
        this.renderTapCardForm(gw.publicKey);
      }
    };
    document.head.appendChild(script);
  }

  private renderTapCardForm(publicKey: string) {
    if (this.tapCardRendered || typeof window === 'undefined') return;
    const w = window as any;
    if (!w.CardSDK?.renderTapCard) {
      this.ensureTapSdkLoaded();
      return;
    }
    const container = document.getElementById('tap-card-container');
    if (!container) return;
    this.tapCardRendered = true;
    w.CardSDK.renderTapCard('tap-card-container', {
      publicKey,
      transaction: {
        amount: this.serverQuote()?.estimatedTotal || this.checkoutSubtotal || 1,
        currency: 'SAR'
      },
      acceptance: {
        supportedBrands: ['MADA', 'VISA', 'MASTERCARD'],
        supportedCards: 'ALL'
      },
      fields: { cardHolder: true },
      addons: { displayPaymentBrands: true, loadCardScanner: false },
      interface: {
        locale: this.languageService.isRtl() ? 'ar' : 'en',
        theme: 'light',
        edges: 'curved',
        direction: this.languageService.isRtl() ? 'rtl' : 'ltr'
      }
    });
  }

  private async tokenizeTapAndInitiate(request: CreateOrderRequest, purchasedIds: string[], purchasedQty: number, wasBuyNow: boolean) {
    const w = window as any;
    if (!w.CardSDK?.tokenize) {
      this.isSubmitting.set(false);
      this.toast.error('جاري تحميل نموذج البطاقة، يرجى المحاولة بعد لحظة.');
      return;
    }
    try {
      const tokenRes = await w.CardSDK.tokenize();
      const tokenId = tokenRes?.id || tokenRes?.token?.id;
      if (!tokenId) {
        this.isSubmitting.set(false);
        this.toast.error(tokenRes?.error?.message || 'يرجى التحقق من بيانات البطاقة.');
        return;
      }
      this.initiateGatewayOrder(request, tokenId, purchasedIds, purchasedQty, wasBuyNow);
    } catch (err: any) {
      this.isSubmitting.set(false);
      this.toast.error(err?.message || 'يرجى التحقق من بيانات البطاقة.');
    }
  }

  private initiateGatewayOrder(
    request: CreateOrderRequest,
    clientToken: string | undefined,
    purchasedIds: string[],
    purchasedQty: number,
    wasBuyNow: boolean
  ) {
    this.verifyReturnCalledForSession = null;
    this.orderSuccessHandled = false;
    this.isVerifyingPayment.set(false);
    this.lastPaymentMeta = { purchasedIds, purchasedQty, wasBuyNow };
    this.paymentGatewayService.initiateCheckout(request, clientToken).subscribe({
      next: (res) => {
        if (res.order) {
          this.handleOrderSuccess(res.order, purchasedIds, purchasedQty, wasBuyNow);
          return;
        }
        if (res.checkoutUrl) {
          this.isSubmitting.set(false);
          this.showOrderReview.set(false);
          this.activePaymentSessionToken.set(res.sessionToken);
          this.embeddedPaymentUrl.set(this.sanitizer.bypassSecurityTrustResourceUrl(res.checkoutUrl));
          this.showPaymentEmbedModal.set(true);
          this.startPaymentSessionPolling(res.sessionToken, purchasedIds, purchasedQty, wasBuyNow);
        } else {
          this.isSubmitting.set(false);
          this.toast.error('تعذر فتح نافذة الدفع الإلكتروني.');
        }
      },
      error: (err) => {
        this.isSubmitting.set(false);
        this.toast.error(err?.error?.message || 'تعذر بدء عملية الدفع الإلكتروني.');
      }
    });
  }

  private parseSearchParams(search: string): Record<string, string> {
    const out: Record<string, string> = {};
    if (!search || search.length <= 1) return out;
    const normalized = '?' + search.slice(1).replace(/\?/g, '&');
    new URLSearchParams(normalized).forEach((v, k) => { out[k] = v; });
    return out;
  }

  private emitPaymentReturnToParent(payload: any) {
    if (typeof window === 'undefined') return;
    try { window.top?.postMessage(payload, window.location.origin); } catch {}
    try {
      if (window.parent && window.parent !== window.top) {
        window.parent.postMessage(payload, window.location.origin);
      }
    } catch {}
    try {
      const bc = new BroadcastChannel('mecart_payment_return');
      bc.postMessage(payload);
      bc.close();
    } catch {}
    try {
      localStorage.setItem('mecart_payment_return_evt', JSON.stringify({ ...payload, ts: Date.now() }));
    } catch {}
  }

  onPaymentIframeLoad(event: Event) {
    try {
      const iframe = event.target as HTMLIFrameElement;
      const loc = iframe?.contentWindow?.location;
      if (loc && loc.origin === window.location.origin && loc.search.includes('paymentSession=')) {
        const qParams = this.parseSearchParams(loc.search);
        const token = (qParams['paymentSession'] || '').split('?')[0].trim();
        if (token) {
          this.ngZone.run(() => {
            this.verifyAndFinalizeReturn(token, qParams, false);
            this.commerceCdr.markForCheck();
          });
        }
      }
    } catch {
      // Cross-origin while user is completing payment on gateway page
    }
  }

  private onPaymentWindowMessage(event: MessageEvent) {
    if (typeof window === 'undefined' || event.origin !== window.location.origin) return;
    this.handleReturnSignalData(event.data);
  }

  private onPaymentStorageEvent(event: StorageEvent) {
    if (event.key !== 'mecart_payment_return_evt' || !event.newValue) return;
    try {
      this.handleReturnSignalData(JSON.parse(event.newValue));
    } catch {}
  }

  private handleReturnSignalData(data: any) {
    if (!data || data.type !== 'MECART_PAYMENT_RETURN' || !data.sessionToken) return;
    const sessionToken = String(data.sessionToken).split('?')[0].trim();
    if (!sessionToken) return;
    const activeToken = this.activePaymentSessionToken();
    if (activeToken && activeToken !== sessionToken) return;

    this.ngZone.run(() => {
      const meta = this.lastPaymentMeta;
      if (data.status === 'Paid' && data.order) {
        this.handleOrderSuccess(data.order, meta.purchasedIds, meta.purchasedQty, meta.wasBuyNow);
        this.commerceCdr.markForCheck();
        return;
      }
      if (data.status === 'Failed') {
        this.closeEmbeddedPayment();
        this.toast.error(data.failureReason || this.languageService.text('لم تكتمل عملية الدفع. لم يتم إنشاء أي طلب.', 'Payment failed. No order was created.'));
        this.commerceCdr.markForCheck();
        return;
      }
      this.verifyAndFinalizeReturn(sessionToken, data.queryParams || {}, false);
      this.commerceCdr.markForCheck();
    });
  }

  private handleInsideIframePaid(order: any) {
    const token = this.activePaymentSessionToken();
    if (token) {
      this.emitPaymentReturnToParent({ type: 'MECART_PAYMENT_RETURN', sessionToken: token, status: 'Paid', order });
    }
    setTimeout(() => {
      if (typeof window === 'undefined') return;
      if (order?.publicTrackingToken) {
        this.guestOrders.remember(order.publicTrackingToken, order.customerPhone || this.customerPhone);
      } else {
        this.guestOrders.rememberPhone(order?.customerPhone || this.customerPhone);
      }
      if (this.lastPaymentMeta.wasBuyNow || this.isBuyNowMode()) {
        this.cartService.clearBuyNowItem();
      } else {
        this.cartService.clearCart();
      }
      const qs = new URLSearchParams();
      if (order?.publicTrackingToken) qs.set('track', order.publicTrackingToken);
      if (order?.orderNumber) qs.set('orderNumber', order.orderNumber);
      if (order?.paymentStatus === 'Paid') qs.set('paid', '1');
      const queryStr = qs.toString();
      const targetPath = queryStr ? `/order-success?${queryStr}` : '/order-success';
      try {
        (window.top || window).location.href = `${window.location.origin}${targetPath}`;
      } catch {
        this.router.navigateByUrl(targetPath);
      }
    }, 1200);
  }

  private verifyAndFinalizeReturn(sessionToken: string, queryParams: Record<string, string>, isInsideIframe: boolean = false) {
    if (this.verifyReturnCalledForSession === sessionToken) return;
    this.verifyReturnCalledForSession = sessionToken;
    this.isVerifyingPayment.set(true);
    if (!isInsideIframe) {
      this.embeddedPaymentUrl.set(null);
    }

    if (queryParams['success'] === 'false') {
      if (isInsideIframe) {
        this.emitPaymentReturnToParent({
          type: 'MECART_PAYMENT_RETURN',
          sessionToken,
          queryParams,
          status: 'Failed',
          failureReason: this.languageService.text('لم تكتمل عملية الدفع — لم يتم إنشاء الطلب.', 'Payment was not completed — no order was created.')
        });
      } else {
        this.reportPaymentFailure(this.languageService.text('لم تكتمل عملية الدفع — لم يتم إنشاء الطلب.', 'Payment was not completed — no order was created.'));
      }
      return;
    }

    const meta = this.lastPaymentMeta;
    this.paymentGatewayService.verifySessionReturn(sessionToken, queryParams).subscribe({
      next: (st) => this.ngZone.run(() => {
        if (st.status === 'Paid' && st.order) {
          if (isInsideIframe) {
            this.handleInsideIframePaid(st.order);
          } else {
            this.handleOrderSuccess(st.order, meta.purchasedIds, meta.purchasedQty, meta.wasBuyNow);
          }
        } else if (st.status === 'Failed') {
          if (isInsideIframe) {
            this.emitPaymentReturnToParent({
              type: 'MECART_PAYMENT_RETURN',
              sessionToken,
              queryParams,
              status: 'Failed',
              failureReason: st.failureReason || this.languageService.text('لم تكتمل عملية الدفع. لم يتم إنشاء أي طلب.', 'Payment failed. No order was created.')
            });
          } else {
            this.reportPaymentFailure(st.failureReason || this.languageService.text('لم تكتمل عملية الدفع. لم يتم إنشاء أي طلب.', 'Payment failed. No order was created.'));
          }
        } else {
          this.startPaymentSessionPolling(sessionToken, meta.purchasedIds, meta.purchasedQty, meta.wasBuyNow, isInsideIframe);
        }
        this.commerceCdr.markForCheck();
      }),
      error: (err) => this.ngZone.run(() => {
        if (isInsideIframe) {
          if (err?.status >= 400 && err?.status < 500) {
            this.emitPaymentReturnToParent({
              type: 'MECART_PAYMENT_RETURN',
              sessionToken,
              queryParams,
              status: 'Failed',
              failureReason: err?.error?.message || this.languageService.text('تعذر تأكيد عملية الدفع. يرجى المحاولة مرة أخرى.', 'Could not verify payment. Please try again.')
            });
          } else {
            this.startPaymentSessionPolling(sessionToken, meta.purchasedIds, meta.purchasedQty, meta.wasBuyNow, true);
          }
        } else {
          const rejected = err?.status >= 400 && err?.status < 500;
          this.reportPaymentFailure(
            (rejected && err?.error?.message) || this.languageService.text('لم نصل لنتيجة الدفع بعد. لو المبلغ اتخصم ما تدفعش مرة تانية، واضغط تحقق مرة أخرى.', 'We do not have the payment result yet. If you were charged, do not pay again; press Check again.'),
            rejected ? 'failed' : 'unknown');
        }
        this.commerceCdr.markForCheck();
      })
    });
  }

  private startPaymentSessionPolling(
    sessionToken: string,
    purchasedIds: string[] = [],
    purchasedQty: number = 0,
    wasBuyNow: boolean = false,
    isInsideIframe: boolean = false
  ) {
    if (this.paymentPollTimer) clearInterval(this.paymentPollTimer);
    this.paymentPollTimer = setInterval(() => {
      this.paymentGatewayService.getSessionStatus(sessionToken).subscribe({
        next: (st) => this.ngZone.run(() => {
          if (st.status === 'Paid' && st.order) {
            if (this.paymentPollTimer) {
              clearInterval(this.paymentPollTimer);
              this.paymentPollTimer = null;
            }
            if (isInsideIframe) {
              this.handleInsideIframePaid(st.order);
            } else {
              this.handleOrderSuccess(st.order, purchasedIds, purchasedQty, wasBuyNow);
            }
          } else if (st.status === 'Failed') {
            if (this.paymentPollTimer) {
              clearInterval(this.paymentPollTimer);
              this.paymentPollTimer = null;
            }
            if (isInsideIframe) {
              this.emitPaymentReturnToParent({
                type: 'MECART_PAYMENT_RETURN',
                sessionToken,
                status: 'Failed',
                failureReason: st.failureReason
              });
            } else {
              this.reportPaymentFailure(st.failureReason || this.languageService.text('لم تكتمل عملية الدفع. لم يتم إنشاء أي طلب.', 'Payment failed. No order was created.'));
            }
          }
          this.commerceCdr.markForCheck();
        }),
        error: () => {}
      });
    }, 1800);
  }

  /** في نافذة الدفع بنقفلها ونعرض رسالة، وفي صفحة الرجوع من البوابة بنعرض السبب وأزرار تكمّل بيها */
  private reportPaymentFailure(message: string, state: 'failed' | 'unknown' = 'failed') {
    this.closeEmbeddedPayment();
    if (!this.isPaymentReturnMode()) {
      this.toast.error(message);
      return;
    }
    this.paymentReturnMessage.set(message);
    this.paymentReturnState.set(state);
  }

  recheckReturnedPayment() {
    if (!this.returnedPayment) return;
    this.paymentReturnState.set('checking');
    this.verifyReturnCalledForSession = null;
    this.activePaymentSessionToken.set(this.returnedPayment.sessionToken);
    this.verifyAndFinalizeReturn(this.returnedPayment.sessionToken, this.returnedPayment.queryParams);
  }

  /** يرجع لبيانات الطلب والسلة زي ما هي عشان يدفع تاني أو يغيّر طريقة الدفع */
  async returnToCheckout() {
    const buyNow = this.cartService.items().length === 0 && !!this.cartService.buyNowItem();
    await this.router.navigate(['/checkout'], {
      queryParams: { tenant: this.route.snapshot.queryParamMap.get('tenant'), mode: buyNow ? 'buyNow' : null },
      replaceUrl: true
    });
    this.returnedPayment = null;
    this.verifyReturnCalledForSession = null;
    this.isBuyNowMode.set(buyNow);
    this.isPaymentReturnMode.set(false);
    this.startCheckout();
  }

  closeEmbeddedPayment(userCancelled: boolean = false) {
    if (this.paymentPollTimer) {
      clearInterval(this.paymentPollTimer);
      this.paymentPollTimer = null;
    }
    const activeToken = this.activePaymentSessionToken();
    if (userCancelled && activeToken) {
      this.paymentGatewayService.cancelSession(activeToken).subscribe({ error: () => {} });
    }
    this.activePaymentSessionToken.set(null);
    this.isVerifyingPayment.set(false);
    this.showPaymentEmbedModal.set(false);
    this.embeddedPaymentUrl.set(null);
  }

  ngOnDestroy() {
    if (this.paymentPollTimer) clearInterval(this.paymentPollTimer);
    if (typeof window !== 'undefined') {
      window.removeEventListener('message', this.paymentMessageHandler);
      window.removeEventListener('storage', this.paymentStorageHandler);
    }
    if (this.paymentBroadcastChannel) {
      try { this.paymentBroadcastChannel.close(); } catch {}
      this.paymentBroadcastChannel = null;
    }
  }
}
