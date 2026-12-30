import { ChangeDetectorRef } from '@angular/core';
import { CommerceService } from '../../core/services/commerce.service';
import { OrderCommerceComponent } from '../../shared/components/order-commerce/order-commerce.component';
import { CatalogService } from '../../core/services/catalog.service';
import { GuestOrdersService } from '../../core/services/guest-orders.service';
import { from, of, Subscription } from 'rxjs';
import { catchError, mergeMap, toArray, map } from 'rxjs/operators';
import { Component, OnInit, OnDestroy, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { NotificationService } from '../../core/services/notification.service';
import { OrderService } from '../../core/services/order.service';
import { CartService } from '../../core/services/cart.service';
import { SettingsService } from '../../core/services/settings.service';
import { LanguageService } from '../../core/services/language.service';
import { CustomerAddress, CustomerProfile, DeliveryZone, Order, OrderStatus, Product, PreparationOption } from '../../core/models/models';
import { LoadingStateComponent } from '../../shared/components/loading-state/loading-state.component';
import { PhoneInputComponent } from '../../shared/components/phone-input/phone-input.component';
import { StoreDialogDirective } from '../../shared/directives/store-dialog.directive';

@Component({
  selector: 'app-account',
  standalone: true,
  imports: [OrderCommerceComponent,CommonModule, FormsModule, RouterLink, LoadingStateComponent, PhoneInputComponent, StoreDialogDirective],
  templateUrl: './account.component.html',
  styleUrl: './account.component.scss'
})
export class AccountComponent implements OnInit, OnDestroy {
  readonly authService = inject(AuthService);
  private readonly toast = inject(NotificationService);
  private readonly orderService = inject(OrderService);
  readonly cartService = inject(CartService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly settingsService = inject(SettingsService);
  readonly languageService = inject(LanguageService);

  get currencySymbol(): string {
    return this.languageService.currencySymbol;
  }

  readonly guestOrders=inject(GuestOrdersService);
  guestOrderList=signal<Order[]>([]);
  guestOrdersLoading=signal(false);
  guestOrdersError=signal(false);
  private guestRequests?:Subscription;
  guestTrackingUrl(order:Order){const url=new URL('/account',window.location.origin);const tenant=new URLSearchParams(window.location.search).get('tenant');if(tenant)url.searchParams.set('tenant',tenant);url.searchParams.set('track',order.publicTrackingToken);return url.href;}
  private mergeUniqueOrders(lists: (Order | Order[] | null | undefined)[]): Order[] {
    const mapByKey = new Map<string, Order>();
    for (const item of lists) {
      if (!item) continue;
      const arr = Array.isArray(item) ? item : [item];
      for (const ord of arr) {
        if (!ord) continue;
        const key = ord.id ? `id:${ord.id}` : `tok:${ord.publicTrackingToken}`;
        if (!mapByKey.has(key)) {
          mapByKey.set(key, ord);
        }
      }
    }
    return Array.from(mapByKey.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  loadGuestOrders() {
    this.guestRequests?.unsubscribe();
    const tokens = this.guestOrders.list().map(r => r.token);
    const phones = this.guestOrders.listPhones();
    if (tokens.length === 0 && phones.length === 0) {
      this.guestOrderList.set([]);
      this.guestOrdersLoading.set(false);
      return;
    }

    this.guestOrdersLoading.set(true);
    this.guestOrdersError.set(false);
    const sources = [
      ...tokens.map(token => () =>
        this.orderService.getOrderByTrackingToken(token).pipe(
          catchError(() => {
            this.guestOrdersError.set(true);
            return of(null);
          })
        )
      ),
      ...phones.map(phone => () =>
        this.orderService.getOrdersByPhone(phone).pipe(catchError(() => of(null)))
      )
    ];

    this.guestRequests = from(sources)
      .pipe(mergeMap(fn => fn(), 4), toArray())
      .subscribe(rows => {
        this.guestOrderList.set(this.mergeUniqueOrders(rows));
        this.guestOrdersLoading.set(false);
      });
  }
  private readonly commerceCdr=inject(ChangeDetectorRef);readonly commerce=inject(CommerceService);inquiries:any[]=[];trackedInquiryToken='';
  loadInquiries(){from(this.commerce.inquiryTokens()).pipe(mergeMap(token=>this.commerce.inquiryStatus(token).pipe(map(row=>({...row,token})),catchError(()=>of(null))),4),toArray()).subscribe(async rows=>{this.inquiries=rows.filter(Boolean);this.commerceCdr.markForCheck();});}
  // Tabs
  activeTab = signal<'orders' | 'addresses'>('orders');

  // Orders
  customerOrders = signal<Order[]>([]);
  isLoadingOrders = signal<boolean>(false);
  selectedOrder = signal<Order | null>(null);
  isRefreshingOrder = signal<boolean>(false);
  private orderRefreshTimer?: any;

  // OTP Login Flow
  phoneNumber: string = '';
  otpCode: string = '';
  fullName: string = '';
  readonly showGuestLogin = signal(false);
  isOtpSent = signal<boolean>(false);
  isLoading = signal<boolean>(false);
  resendCountdown = signal<number>(30);
  fallbackOtpCode = signal<string | null>(null);
  otpNoticeMessage = signal<string>('');
  otpFailureCount = signal<number>(0);
  private resendTimer?: any;
  private resolveTimer?: any;

  // Profile data
  profile = signal<CustomerProfile | null>(null);

  // Delivery Zones & Auto-Resolution
  deliveryZones = signal<DeliveryZone[]>([]);
  selectedZoneId = signal<number | null>(null);
  resolvedZoneName = signal<string | null>(null);
  isResolvingZone = signal<boolean>(false);
  zoneResolutionMessage = signal<string>('');

  // New address form
  showAddressModal = signal<boolean>(false);
  isSavingAddress = signal<boolean>(false);
  newAddress = {
    label: 'المنزل',
    city: '',
    district: '',
    streetAddress: '',
    buildingNumber: '',
    floor: '',
    apartment: '',
    landmark: '',
    isDefault: true
  };

  ngOnInit() {
    this.newAddress.city = this.settingsService.settings().city || '';
    this.checkCurrentProfile();
    if(!this.authService.currentCustomer())this.loadGuestOrders();
    this.loadDeliveryZones();
    this.handleRouteTracking();
    this.loadInquiries();
  }

  ngOnDestroy() {
    this.guestRequests?.unsubscribe();
    this.stopOrderAutoRefresh();
    if (this.resendTimer) clearInterval(this.resendTimer);
    if (this.resolveTimer) clearTimeout(this.resolveTimer);
  }

  loadDeliveryZones() {
    this.orderService.getDeliveryZones().subscribe({
      next: (zones) => {
        if (zones && zones.length > 0) {
          this.deliveryZones.set(zones);
          if (!this.selectedZoneId()) {
            this.selectedZoneId.set(zones[0].id);
            this.newAddress.district = zones[0].name;
          }
        }
      }
    });
  }

  onZoneSelected(zoneId: any) {
    this.zoneResolutionVersion++;
    if (this.resolveTimer) clearTimeout(this.resolveTimer);
    this.isResolvingZone.set(false);
    const id = Number(zoneId);
    this.selectedZoneId.set(id);
    const z = this.deliveryZones().find(x => x.id === id);
    if (z) {
      this.resolvedZoneName.set(z.name);
      this.newAddress.district = z.name;
      this.zoneResolutionMessage.set('تم اختيار منطقة التوصيل: ' + z.name);
    }
  }

  private zoneResolutionVersion = 0;
  onAddressChange() {
    const version = ++this.zoneResolutionVersion;
    if (this.resolveTimer) clearTimeout(this.resolveTimer);
    const addr = this.newAddress.streetAddress.trim();
    if (!addr || addr.length < 3) return;

    if (this.resolveTimer) clearTimeout(this.resolveTimer);
    this.resolveTimer = setTimeout(() => {
      this.isResolvingZone.set(true);
      this.orderService.resolveDeliveryZone(this.newAddress.city || this.settingsService.settings().city || '', addr).subscribe({
        next: (res) => {
          if (version !== this.zoneResolutionVersion) return;
          this.isResolvingZone.set(false);
          if (res?.matchFound && res.resolvedZone) {
            this.resolvedZoneName.set(res.resolvedZone.name);
            this.selectedZoneId.set(res.resolvedZone.id);
            this.newAddress.district = res.resolvedZone.name;
            this.zoneResolutionMessage.set(`تم التعرف تلقائيًا على منطقة: ${res.resolvedZone.name}`);
          } else {
            this.resolvedZoneName.set(null);
            this.zoneResolutionMessage.set('تعذر التعرف التلقائي، يرجى اختيار المنطقة يدويًا');
          }
        },
        error: () => {
          if (version !== this.zoneResolutionVersion) return;
          this.isResolvingZone.set(false);
        }
      });
    }, 500);
  }

  checkCurrentProfile() {
    const user = this.authService.currentCustomer();
    if (user && user.userId && user.role === 'Customer') {
      this.authService.getCustomerProfile(user.userId).subscribe({
        next: (p) => this.profile.set(p),
        error: () => {}
      });
      this.loadUserOrders(user.usernameOrPhone);
    }
  }

  loadUserOrders(phone?: string) {
    const targetPhone = (phone || this.authService.currentCustomer()?.usernameOrPhone || '').trim();
    if (targetPhone) {
      this.guestOrders.rememberPhone(targetPhone);
    }

    const phones = Array.from(
      new Set([targetPhone, ...this.guestOrders.listPhones()].map(p => p.trim()).filter(Boolean))
    );
    const tokens = this.guestOrders.list().map(r => r.token);
    if (phones.length === 0 && tokens.length === 0) return;

    this.isLoadingOrders.set(true);
    const sources = [
      ...phones.map(p => () => this.orderService.getOrdersByPhone(p).pipe(catchError(() => of(null)))),
      ...tokens.map(t => () => this.orderService.getOrderByTrackingToken(t).pipe(catchError(() => of(null))))
    ];

    from(sources)
      .pipe(mergeMap(fn => fn(), 4), toArray())
      .subscribe({
        next: (rows) => {
          this.isLoadingOrders.set(false);
          this.customerOrders.set(this.mergeUniqueOrders(rows));
        },
        error: () => {
          this.isLoadingOrders.set(false);
        }
      });
  }

  getLineProductName(line: { productNameAr: string; productNameEn?: string }): string {
    return this.languageService.currentLang() === 'en' && line.productNameEn
      ? line.productNameEn
      : line.productNameAr;
  }

  getOrderItemsSummary(ord: Order): string {
    if (!ord || !ord.orderLines || ord.orderLines.length === 0) return this.languageService.text('لا توجد أصناف', 'No items');
    const sep = this.languageService.currentLang() === 'en' ? ', ' : '، ';
    return ord.orderLines.map(l => `${this.getLineProductName(l)} (×${l.quantityUnits})`).join(sep);
  }

  getStatusStepIndex(status: OrderStatus | string): number {
    switch (status) {
      case 'Placed':
      case 'AwaitingConfirmation':
        return 1;
      case 'Confirmed':
      case 'Preparing':
        return 2;
      case 'ReadyForPickup':
      case 'OutForDelivery':
        return 3;
      case 'Completed':
        return 4;
      case 'Cancelled':
        return -1;
      default:
        return 1;
    }
  }

  getStatusLabel(status: OrderStatus | string): string {
    switch (status) {
      case 'Placed': return this.languageService.text('تم استلام الطلب', 'Order Placed');
      case 'AwaitingConfirmation': return this.languageService.text('بانتظار التأكيد', 'Awaiting Confirmation');
      case 'Confirmed': return this.languageService.text('تم التأكيد', 'Confirmed');
      case 'Preparing': return this.languageService.text('قيد التجهيز', 'Preparing');
      case 'ReadyForPickup': return this.languageService.text('جاهز للاستلام', 'Ready for Pickup');
      case 'OutForDelivery': return this.languageService.text('خرج للتوصيل 🚚', 'Out for Delivery 🚚');
      case 'Completed': return this.languageService.text('تم التسليم بنجاح ✅', 'Completed ✅');
      case 'Cancelled': return this.languageService.text('تم إلغاء الطلب ❌', 'Cancelled ❌');
      default: return status;
    }
  }

  getPaymentBadge(order: Order): { label: string; icon: string; cssClass: string } {
    const isPaid = order.paymentStatus === 'Paid';
    if (order.paymentMethod === 'OnlinePayment') {
      return isPaid
        ? { label: this.languageService.text('مدفوع أونلاين', 'Paid Online'), icon: 'bi-patch-check-fill', cssClass: 'paid-online' }
        : { label: this.languageService.text('دفع إلكتروني', 'Online Payment'), icon: 'bi-credit-card', cssClass: 'online-pending' };
    }
    if (order.paymentMethod === 'WalletTransfer') {
      return isPaid
        ? { label: this.languageService.text('تحويل إلكتروني (مدفوع)', 'Transfer (Paid)'), icon: 'bi-check-circle-fill', cssClass: 'paid-online' }
        : { label: this.languageService.text('تحويل إلكتروني', 'Wallet / Transfer'), icon: 'bi-wallet2', cssClass: 'wallet' };
    }
    if (order.paymentMethod === 'CardOnDelivery') {
      return { label: this.languageService.text('بطاقة عند الاستلام', 'Card on Delivery'), icon: 'bi-credit-card-2-front', cssClass: 'cod' };
    }
    return isPaid
      ? { label: this.languageService.text('مدفوع', 'Paid'), icon: 'bi-check-circle-fill', cssClass: 'paid-online' }
      : { label: this.languageService.text('دفع عند الاستلام', 'Cash on Delivery'), icon: 'bi-cash-stack', cssClass: 'cod' };
  }

  private startOrderAutoRefresh() {
    this.stopOrderAutoRefresh();
    if (typeof window === 'undefined') return;
    this.orderRefreshTimer = setInterval(() => {
      const ord = this.selectedOrder();
      if (!ord || !ord.publicTrackingToken) {
        this.stopOrderAutoRefresh();
        return;
      }
      if (ord.status === 'Completed' || ord.status === 'Cancelled' || ord.status === 'Rejected') {
        this.stopOrderAutoRefresh();
        return;
      }
      if (typeof document !== 'undefined' && document.hidden) return;
      this.refreshSelectedOrder(true);
    }, 15_000);
  }

  private stopOrderAutoRefresh() {
    if (this.orderRefreshTimer) {
      clearInterval(this.orderRefreshTimer);
      this.orderRefreshTimer = undefined;
    }
  }

  refreshSelectedOrder(silent = false) {
    const ord = this.selectedOrder();
    if (!ord?.publicTrackingToken || this.isRefreshingOrder()) return;
    this.isRefreshingOrder.set(true);
    this.orderService.getOrderByTrackingToken(ord.publicTrackingToken).subscribe({
      next: (fresh) => {
        this.isRefreshingOrder.set(false);
        if (fresh) {
          this.selectedOrder.set(fresh);
          this.guestOrderList.update(list => list.map(o => o.id === fresh.id ? fresh : o));
          this.customerOrders.update(list => list.map(o => o.id === fresh.id ? fresh : o));
          if (fresh.status === 'Completed' || fresh.status === 'Cancelled' || fresh.status === 'Rejected') {
            this.stopOrderAutoRefresh();
          }
        }
      },
      error: () => {
        this.isRefreshingOrder.set(false);
        if (!silent) this.toast.error(this.languageService.text('تعذر تحديث حالة الطلب.', 'Could not refresh order status.'));
      }
    });
  }

  closeOrderDetails() {
    this.stopOrderAutoRefresh();
    this.selectedOrder.set(null);
  }

  openOrderDetails(order: Order) {
    this.selectedOrder.set(order);
    this.startOrderAutoRefresh();
  }

  handleRouteTracking() {
    // 1. Check path parameter (e.g. /track/:token)
    const routeToken = this.route.snapshot.paramMap.get('token');
    if (routeToken) {
      this.fetchAndOpenOrderByToken(routeToken);
      return;
    }

    // 2. Check query parameters (e.g. /account?track=:token or /account?order=:id)
    this.route.queryParamMap.subscribe(params => {
      const inquiry=params.get('inquiry');if(inquiry){this.trackedInquiryToken=inquiry;this.commerce.inquiryStatus(inquiry).subscribe({next:()=>{this.commerce.rememberInquiry(inquiry);this.loadInquiries();this.router.navigate([], {queryParams:{inquiry:null},queryParamsHandling:'merge',replaceUrl:true});}});}
      const trackToken = params.get('track') || params.get('token');
      const orderId = params.get('order') || params.get('orderId');
      const orderNumber = params.get('orderNumber');

      if (trackToken) {
        this.fetchAndOpenOrderByToken(trackToken);
      } else if (orderId) {
        this.fetchAndOpenOrderById(Number(orderId));
      } else if (orderNumber) {
        this.fetchAndOpenOrderByNumber(orderNumber);
      }
    });
  }

  /** رابط متابعة غلط أو قديم */
  readonly trackingLinkFailed = signal(false);

  fetchAndOpenOrderByToken(token: string) {
    this.trackingLinkFailed.set(false);
    this.isLoadingOrders.set(true);
    this.orderService.getOrderByTrackingToken(token).subscribe({
      next: (order) => {
        this.isLoadingOrders.set(false);
        if (order) {
          this.selectedOrder.set(order);
          this.startOrderAutoRefresh();
          const hasRouteToken = !!this.route.snapshot.paramMap.get('token');
          if (!hasRouteToken) {
            this.router.navigate([], {
              queryParams: { track: null, token: null, order: null, orderId: null, orderNumber: null },
              queryParamsHandling: 'merge',
              replaceUrl: true
            });
          }
          if (!this.authService.currentCustomer()) {
            this.guestOrders.remember(token);
            this.loadGuestOrders();
          }
          if (order.customerPhone && !this.phoneNumber) {
            this.phoneNumber = order.customerPhone;
          }
        }
      },
      error: () => {
        this.isLoadingOrders.set(false);
        this.trackingLinkFailed.set(true);
      }
    });
  }

  fetchAndOpenOrderById(id: number) {
    this.isLoadingOrders.set(true);
    this.orderService.getOrderById(id).subscribe({
      next: (order) => {
        this.isLoadingOrders.set(false);
        if (order) {
          this.selectedOrder.set(order);
          this.startOrderAutoRefresh();
        }
      },
      error: () => {
        this.isLoadingOrders.set(false);
      }
    });
  }

  fetchAndOpenOrderByNumber(orderNumber: string) {
    const existing = this.customerOrders().find(o => o.orderNumber === orderNumber);
    if (existing) {
      this.selectedOrder.set(existing);
    }
  }

  startResendTimer() {
    this.resendCountdown.set(30);
    if (this.resendTimer) clearInterval(this.resendTimer);
    this.resendTimer = setInterval(() => {
      if (this.resendCountdown() > 0) {
        this.resendCountdown.update(v => v - 1);
      } else {
        clearInterval(this.resendTimer);
      }
    }, 1000);
  }

  get requireWhatsAppOtp(): boolean {
    return this.settingsService.settings().storeLayout?.requireWhatsAppOtp === true;
  }

  sendOtp(isRetry: boolean = false) {
    if (!isRetry && !this.fullName.trim()) {
      this.toast.error('يرجى إدخال الاسم بالكامل.');
      return;
    }

    if (!this.phoneNumber.trim()) {
      this.toast.error('يرجى إدخال رقم الهاتف.');
      return;
    }

    if (!this.requireWhatsAppOtp) {
      this.isLoading.set(true);
      this.authService.verifyOtp(this.phoneNumber.trim(), '', this.fullName.trim()).subscribe({
        next: () => {
          this.isLoading.set(false);
          this.showGuestLogin.set(false);
          this.toast.success('تم تسجيل الدخول بنجاح ✅');
          this.checkCurrentProfile();
          if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'instant' });
        },
        error: (err: any) => {
          this.isLoading.set(false);
          this.toast.error(err?.error?.message || 'تعذر تسجيل الدخول. حاول مرة أخرى.');
        }
      });
      return;
    }

    this.isLoading.set(true);
    this.authService.requestOtp(this.phoneNumber.trim(), isRetry).subscribe({
      next: (res) => {
        this.isLoading.set(false);
        this.isOtpSent.set(true);
        this.startResendTimer();
        if (res && res.existingCustomerName) {
          this.fullName = res.existingCustomerName;
        }
        if (res && res.fallbackCode) {
          this.fallbackOtpCode.set(res.fallbackCode);
          this.setDigitsFromCode(res.fallbackCode);
          this.otpNoticeMessage.set('تعذر إرسال الواتساب. يمكنك استخدام كود التأكيد المباشر أدناه لإتمام الدخول فوراً.');
          this.toast.info('تم توفير كود تأكيد مباشر لإكمال الدخول ✅');
        } else {
          this.fallbackOtpCode.set(null);
          this.otpNoticeMessage.set('');
          this.otpFailureCount.set(0);
          this.toast.success('تم إرسال كود التحقق بنجاح إلى هاتفك 💬');
        }
      },
      error: (err) => {
        this.isLoading.set(false);
        const existingName = err?.error?.data?.existingCustomerName;
        if (existingName) {
          this.fullName = existingName;
        }
        const currentFailures = this.otpFailureCount() + 1;
        this.otpFailureCount.set(currentFailures);
        this.isOtpSent.set(true);
        this.startResendTimer();

        this.fallbackOtpCode.set(null);
        this.setDigitsFromCode('');
        const message = err?.error?.message || 'تعذر إرسال رمز التحقق. أعد المحاولة لاحقًا أو تواصل مع المتجر.';
        this.otpNoticeMessage.set(message);
        this.toast.error(message);
      }
    });
  }

  resendOtp() {
    this.sendOtp(true);
  }

  setDigitsFromCode(code: string) {
    this.otpCode = code.replace(/\D/g, '').slice(0, 6);
  }

  useFallbackCode() {
    const code = this.fallbackOtpCode();
    if (code) {
      this.setDigitsFromCode(code);
      this.verifyOtp();
    }
  }

  async pasteFromClipboard() {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        const text = await navigator.clipboard.readText();
        const digits = text.replace(/\D/g, '').slice(0, 6);
        if (digits) {
          this.setDigitsFromCode(digits);
          this.toast.success('تم لصق الكود بنجاح 📋');
          if (digits.length === 6) {
            this.verifyOtp();
          }
        }
      }
    } catch {
      this.toast.info('يرجى كتابة الكود في الخانات المخصصة.');
    }
  }

  changePhone() {
    this.isOtpSent.set(false);
    this.otpCode = '';
    this.fallbackOtpCode.set(null);
    this.otpNoticeMessage.set('');
  }

  verifyOtp() {
    if (this.isLoading()) return;
    if (this.otpCode.length !== 6) {
      this.toast.error('يرجى إدخال رمز التحقق.');
      return;
    }

    this.isLoading.set(true);
    this.authService.verifyOtp(this.phoneNumber.trim(), this.otpCode.trim(), this.fullName.trim()).subscribe({
      next: (_res: unknown) => {
        this.isLoading.set(false);
        this.showGuestLogin.set(false);
        this.toast.success('تم تسجيل الدخول.');
        this.checkCurrentProfile();
        if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'instant' });
      },
      error: (err: any) => {
        this.isLoading.set(false);
        this.toast.error(err?.error?.message || 'رمز التحقق غير صحيح.');
      }
    });
  }

  logout() {
    this.authService.logoutCustomer();
    this.profile.set(null);
    this.customerOrders.set([]);
    this.isOtpSent.set(false);
    this.otpCode = '';
    this.toast.info('تم تسجيل الخروج بنجاح.');
  }

  // Reorder functionality
  private readonly catalog=inject(CatalogService);
  isReordering=signal(false);
  reorder(order: Order) {
    if(this.isReordering()||!order.orderLines?.length)return;
    this.isReordering.set(true);
    from(order.orderLines).pipe(mergeMap(line=>this.catalog.getProductById(line.productId).pipe(map(product=>({line,product})),catchError(()=>of(null))),4),toArray()).subscribe(async rows=>{
      let added=0,skipped=0;
      for(const row of rows){
        if(!row?.product?.isAvailable){skipped++;continue;}
        const p=row.product,line=row.line;
        if(['Booking','Vehicle'].includes(p.commerce?.mode||'')){skipped++;continue;}
        const variant=p.variants?.find(v=>v.id===line.variantId);
        if(p.variants?.length&&(!variant||!variant.isAvailable||(variant.stockQuantity!=null&&variant.stockQuantity<line.quantityUnits))){skipped++;continue;}
        const prep=p.preparationGroups?.flatMap(g=>g.options).find(o=>o.nameAr===line.preparationOptionNameAr&&o.isAvailable);
        if(line.preparationOptionNameAr&&!prep){skipped++;continue;}
        const available=p.modifierGroups?.flatMap(g=>g.options)||[];
        const mods=(line.modifiers||[]).map(m=>available.find(o=>o.nameAr===m.modifierOptionNameAr&&o.isAvailable));
        if(mods.some(m=>!m)){skipped++;continue;}
        const selected=mods.filter((m):m is NonNullable<typeof m>=>!!m);
        if(p.modifierGroups?.some(g=>{const n=selected.filter(m=>g.options.some(o=>o.id===m.id)).length;return n<(g.isRequired?Math.max(1,g.minSelection):g.minSelection)||n>g.maxSelection;})||p.preparationGroups?.some(g=>g.isRequired&&!g.options.some(o=>o.id===prep?.id))){skipped++;continue;}
        if (await this.cartService.addItem(p,line.quantityUnits,prep,selected,line.actualWeightGrams||line.estimatedWeightGrams,line.specialInstructions,undefined,undefined,variant)) added++;
      }
      this.isReordering.set(false);
      if(added){this.toast.success('تمت إضافة '+added+' أصناف بالأسعار والخيارات الحالية.');this.cartService.openDrawer();}
      if(skipped)this.toast.info('بعض الأصناف أو خياراتها غير متاحة الآن. اخترها من صفحة المنتج من جديد.');
    });
  }

  saveAddress() {
    const user = this.authService.currentCustomer();
    const identifier = user?.userId || user?.usernameOrPhone;
    if (!identifier) {
      this.toast.error('يرجى تسجيل الدخول أولاً لإضافة العنوان.');
      return;
    }

    if (!this.newAddress.streetAddress.trim()) {
      this.toast.error('يرجى إدخال تفاصيل العنوان بالتفصيل.');
      return;
    }

    if (!this.newAddress.district.trim() && this.selectedZoneId()) {
      const matched = this.deliveryZones().find(z => z.id === this.selectedZoneId());
      if (matched) this.newAddress.district = matched.name;
    }

    this.isSavingAddress.set(true);
    this.authService.addCustomerAddress(identifier, { ...this.newAddress, deliveryZoneId: this.selectedZoneId() || undefined }).subscribe({
      next: () => {
        this.isSavingAddress.set(false);
        this.toast.success('تمت إضافة العنوان بنجاح! 📍');
        this.showAddressModal.set(false);
        this.newAddress = {
          label: 'المنزل',
          city: this.settingsService.settings().city || '',
          district: this.deliveryZones()[0]?.name || '',
          streetAddress: '',
          buildingNumber: '',
          floor: '',
          apartment: '',
          landmark: '',
          isDefault: false
        };
        this.resolvedZoneName.set(null);
        this.zoneResolutionMessage.set('');
        this.checkCurrentProfile();
      },
      error: (err: any) => {
        this.isSavingAddress.set(false);
        const msg = err?.error?.message || 'حدث خطأ أثناء حفظ العنوان.';
        this.toast.error(msg);
      }
    });
  }

  deleteAddress(addressId: number) {
    const user = this.authService.currentCustomer();
    const identifier = user?.userId || user?.usernameOrPhone;
    if (!identifier) return;

    this.authService.deleteCustomerAddress(identifier, addressId).subscribe({
      next: () => {
        this.toast.success('تم حذف العنوان.');
        this.checkCurrentProfile();
      }
    });
  }
}
