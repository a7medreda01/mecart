import { Component, OnInit, OnDestroy, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { AdminService } from '../../../core/services/admin.service';
import { AuthService } from '../../../core/services/auth.service';
import { NotificationService } from '../../../core/services/notification.service';
import { dropRepeatedDialCode } from '../../../core/utils/phone.util';
import { ConfirmService } from '../../../core/services/confirm.service';
import { SettingsService } from '../../../core/services/settings.service';
import { InvoiceService } from '../../../core/services/invoice.service';
import { AdminOrderAlertService } from '../../../core/services/admin-order-alert.service';
import { Order, OrderLine, OrderStatus } from '../../../core/models/models';
import { LoadingStateComponent } from '../../../shared/components/loading-state/loading-state.component';
import { InvoiceModalComponent } from '../../../shared/components/invoice-modal/invoice-modal.component';
import { ImageUrlPipe } from '../../../shared/pipes/image-url.pipe';
import { CustomSelectComponent, CustomSelectOption } from '../../../shared/components/custom-select/custom-select.component';
import { parseUtcDate, formatEgyptTime, formatEgyptDateTime, formatElapsedTime, storeDay, storeDayRange } from '../../../shared/utils/date-utils';
import { SheetDirective } from '../../../shared/directives/sheet.directive';
import { COUNTRIES_LIST } from '../../../shared/components/phone-input/phone-countries.data';
import { TapOpenDirective } from '../../../shared/directives/tap-open.directive';
import { PosDateInputComponent } from '../../../shared/components/pos-date-input/pos-date-input.component';

type DateFilter = '' | 'today' | 'yesterday' | 'week' | 'month' | 'day' | 'range';
interface OrderStep { status: OrderStatus; label: string; icon: string; }


@Component({
  selector: 'app-admin-orders',
  standalone: true,
  imports: [CommonModule, FormsModule, LoadingStateComponent, InvoiceModalComponent, ImageUrlPipe, CustomSelectComponent, SheetDirective, TapOpenDirective, PosDateInputComponent],
  templateUrl: './admin-orders.component.html',
  styleUrl: './admin-orders.component.scss'
})
export class AdminOrdersComponent implements OnInit, OnDestroy {
  private readonly adminService = inject(AdminService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly confirm = inject(ConfirmService);
  readonly settingsService = inject(SettingsService);
  readonly invoiceService = inject(InvoiceService);
  readonly alertService = inject(AdminOrderAlertService);

  private newOrderSub?: Subscription;
  private queryParamSub?: Subscription;
  private receiptSub?: Subscription;

  get currencySymbol(): string {
    return this.settingsService.settings().currencySymbol || 'ج.م';
  }

  orders = signal<Order[]>([]);
  totalCount = signal<number>(0);
  selectedStatus: OrderStatus | '' = '';
  selectedChannel = signal<string>('');
  previewProductImage = signal<{ url: string; name: string } | null>(null);

  readonly statusFilterOptions = computed<CustomSelectOption[]>(() => [
    { value: '', label: `جميع الحالات (${this.totalCount()})` },
    { value: 'Placed', label: 'تم استلام الطلب' },
    { value: 'Confirmed', label: 'تم التأكيد' },
    { value: 'Preparing', label: 'قيد التجهيز' },
    { value: 'ReadyForPickup', label: 'جاهز للاستلام' },
    { value: 'OutForDelivery', label: 'خرج للتوصيل' },
    { value: 'Completed', label: 'مكتمل' },
    { value: 'Cancelled', label: 'ملغي' }
  ]);

  // فلتر التاريخ: بتاريخ تسجيل الطلب وبتوقيت المتجر
  readonly dateFilter = signal<DateFilter>('');
  /** اليوم المحدد أو بداية الفترة */
  readonly dateFrom = signal('');
  readonly dateTo = signal('');
  readonly dateFilterOptions: CustomSelectOption[] = [
    { value: '', label: 'كل الأيام' },
    { value: 'today', label: 'اليوم' },
    { value: 'yesterday', label: 'أمبارح' },
    { value: 'week', label: 'آخر 7 أيام' },
    { value: 'month', label: 'آخر 30 يوم' },
    { value: 'day', label: 'يوم محدد' },
    { value: 'range', label: 'من تاريخ إلى تاريخ' }
  ];

  onDateFilterChange(value: DateFilter): void {
    this.dateFilter.set(value);
    this.dateFrom.set('');
    this.dateTo.set('');
    this.onDatesChange();
  }

  onDatesChange(): void {
    this.pageIndex.set(1);
    this.loadOrders();
  }

  private dateRange(): { from?: string; to?: string } {
    const from = this.dateFrom();
    const to = this.dateTo();
    switch (this.dateFilter()) {
      case 'today': return storeDayRange(storeDay());
      case 'yesterday': return storeDayRange(storeDay(-1));
      case 'week': return storeDayRange(storeDay(-6), storeDay());
      case 'month': return storeDayRange(storeDay(-29), storeDay());
      case 'day': return from ? storeDayRange(from) : {};
      case 'range':
        if (from && to) return storeDayRange(from, to);
        return { from: from ? storeDayRange(from).from : undefined, to: to ? storeDayRange(to).to : undefined };
      default: return {};
    }
  }

  resetFilters(): void {
    this.searchTerm = '';
    this.selectedStatus = '';
    this.onDateFilterChange('');
  }

  readonly channelOptions = computed(() => {
    const mods = this.auth.currentAdmin()?.modules ?? [];
    const has = (m: string) => mods.length === 0 || mods.includes(m);
    const list: { key: string; label: string; icon: string }[] = [
      { key: '', label: 'كل الطلبات', icon: 'bi-layers' }
    ];
    if (has('Online')) list.push({ key: 'online', label: 'أونلاين', icon: 'bi-globe' });
    if (has('Delivery')) list.push({ key: 'delivery', label: 'توصيل', icon: 'bi-truck' });
    if (has('Takeaway')) list.push({ key: 'takeaway', label: 'استلام', icon: 'bi-bag' });
    if (has('DineIn')) list.push({ key: 'dinein', label: 'صالة', icon: 'bi-cup-hot' });
    return list;
  });

  selectChannel(ch: string): void {
    if (this.selectedChannel() === ch) return;
    this.selectedChannel.set(ch);
    this.pageIndex.set(1);
    this.loadOrders();
  }

  channelBadge(ord: any): { label: string; icon: string; cls: string } {
    if (ord.source === 'online' || ord.source === 'Online') return { label: 'أونلاين', icon: 'bi-globe', cls: 'ch-online' };
    if (ord.orderType === 'DineIn') return { label: 'صالة', icon: 'bi-cup-hot', cls: 'ch-dinein' };
    if (ord.orderType === 'Pickup') return { label: 'استلام', icon: 'bi-bag', cls: 'ch-takeaway' };
    return { label: 'توصيل', icon: 'bi-truck', cls: 'ch-delivery' };
  }

  openProductImagePreview(url: string | undefined, name: string) {
    if (!url) return;
    this.previewProductImage.set({ url, name });
  }

  closeProductImagePreview() {
    this.previewProductImage.set(null);
  }
  searchTerm: string = '';
  isLoading = signal<boolean>(false);

  // Pagination state (Backend Pagination)
  pageIndex = signal<number>(1);
  pageSize = signal<number>(20);
  readonly pageSizeOptions = [10, 20, 50, 100];

  totalPages = computed(() => {
    const total = this.totalCount();
    const size = this.pageSize();
    return Math.max(1, Math.ceil(total / size));
  });

  fromItemIndex = computed(() => {
    if (this.totalCount() === 0) return 0;
    return (this.pageIndex() - 1) * this.pageSize() + 1;
  });

  toItemIndex = computed(() => {
    return Math.min(this.pageIndex() * this.pageSize(), this.totalCount());
  });

  // Live Elapsed Timer
  currentTime = signal<Date>(new Date());
  private timerInterval?: any;

  // Selected Order for Modal
  selectedOrder = signal<Order | null>(null);
  /** نافذة تغيير الحالة يدويًا، فوق نافذة الطلب */
  readonly showStates = signal(false);
  invoiceOrder = signal<Order | null>(null);
  updatingStatus = signal<OrderStatus | null>(null);
  updatingOrderId = signal<number | null>(null);
  readonly manualStates: OrderStatus[] = ['Confirmed', 'Preparing', 'ReadyForPickup', 'OutForDelivery', 'Completed', 'Cancelled'];
  readonly stateIcons: Partial<Record<OrderStatus, string>> = {
    Confirmed: 'bi-check2-circle', Preparing: 'bi-box-seam', ReadyForPickup: 'bi-bag-check',
    OutForDelivery: 'bi-scooter', Completed: 'bi-flag', Cancelled: 'bi-x-circle'
  };
  savingWeights = signal<boolean>(false);
  resendingWa = signal<boolean>(false);

  // Bi-directional weight & price buffers
  qtyInputs: { [orderLineId: number]: number } = {};
  weightInputs: { [orderLineId: number]: number } = {};
  priceInputs: { [orderLineId: number]: number } = {};

  // Search Debounce
  private searchTimeout?: any;

  ngOnInit() {
    this.loadOrders();
    this.timerInterval = setInterval(() => {
      this.currentTime.set(new Date());
    }, 1000);

    // Auto-refresh orders list on live new order notification
    this.newOrderSub = this.alertService.newOrder$.subscribe(() => {
      this.loadOrders();
    });

    // Handle direct navigation from notification click (?orderId=123)
    this.queryParamSub = this.route.queryParams.subscribe(params => {
      if (params['orderId']) {
        const id = Number(params['orderId']);
        if (id > 0) {
          this.adminService.getOrderById(id).subscribe({
            next: (order) => {
              if (order) this.viewOrder(order);
            }
          });
        }
      }
    });
  }

  ngOnDestroy() {
    this.clearReceipt();
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
    }
    if (this.searchTimeout) {
      clearTimeout(this.searchTimeout);
    }
    if (this.newOrderSub) {
      this.newOrderSub.unsubscribe();
    }
    if (this.queryParamSub) {
      this.queryParamSub.unsubscribe();
    }
  }

  getElapsedTime(createdAt: string | Date | undefined): string {
    return formatElapsedTime(createdAt, this.currentTime());
  }

  getElapsedMinutes(createdAt: string | Date | undefined): number {
    if (!createdAt) return 0;
    const now = this.currentTime().getTime();
    const created = parseUtcDate(createdAt).getTime();
    return Math.floor((now - created) / 60000);
  }

  getTimerClass(createdAt: string | Date | undefined, status?: OrderStatus | string): string {
    if (this.isTerminalStatus(status)) {
      return 'timer-normal';
    }
    const mins = this.getElapsedMinutes(createdAt);
    if (mins >= 35) return 'timer-critical';
    if (mins >= 20) return 'timer-warning';
    return 'timer-normal';
  }

  formatOrderTime(createdAt: string | Date | undefined): string {
    return formatEgyptTime(createdAt);
  }

  formatScheduledDate(scheduledFor: string | Date | undefined): string {
    return formatEgyptDateTime(scheduledFor);
  }

  onSearchInput() {
    if (this.searchTimeout) {
      clearTimeout(this.searchTimeout);
    }
    this.searchTimeout = setTimeout(() => {
      this.pageIndex.set(1);
      this.loadOrders();
    }, 350);
  }

  clearSearch() {
    this.searchTerm = '';
    this.pageIndex.set(1);
    this.loadOrders();
  }

  onStatusChange() {
    this.pageIndex.set(1);
    this.loadOrders();
  }

  loadOrders() {
    this.isLoading.set(true);
    const statusParam = this.selectedStatus ? (this.selectedStatus as OrderStatus) : undefined;
    const search = this.searchTerm ? this.searchTerm.trim() : undefined;

    const { from, to } = this.dateRange();

    this.adminService.getOrders(
      statusParam,
      from,
      to,
      search,
      this.pageIndex(),
      this.pageSize(),
      this.selectedChannel() || undefined
    ).subscribe({
      next: paged => {
        this.orders.set(paged.items || []);
        this.totalCount.set(paged.totalCount);
        this.isLoading.set(false);
      },
      error: () => this.isLoading.set(false)
    });
  }

  goToPage(page: number | string) {
    if (typeof page !== 'number') return;
    if (page < 1 || page > this.totalPages() || page === this.pageIndex()) return;
    this.pageIndex.set(page);
    this.loadOrders();
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  nextPage() {
    if (this.pageIndex() < this.totalPages()) {
      this.goToPage(this.pageIndex() + 1);
    }
  }

  prevPage() {
    if (this.pageIndex() > 1) {
      this.goToPage(this.pageIndex() - 1);
    }
  }

  onPageSizeChange(newSize: any) {
    this.pageSize.set(Number(newSize));
    this.pageIndex.set(1);
    this.loadOrders();
  }

  getPageNumbers(): (number | string)[] {
    const total = this.totalPages();
    const current = this.pageIndex();
    const pages: (number | string)[] = [];

    if (total <= 7) {
      for (let i = 1; i <= total; i++) pages.push(i);
      return pages;
    }

    pages.push(1);
    if (current > 3) {
      pages.push('...');
    }

    const start = Math.max(2, current - 1);
    const end = Math.min(total - 1, current + 1);

    for (let i = start; i <= end; i++) {
      pages.push(i);
    }

    if (current < total - 2) {
      pages.push('...');
    }
    pages.push(total);

    return pages;
  }

  isTerminalStatus(status: OrderStatus | string | undefined): boolean {
    if (!status) return false;
    return status === 'Completed' || status === 'Cancelled' || status === 'Rejected';
  }

  readonly receiptUrl = signal('');
  readonly receiptFailed = signal(false);

  private loadReceipt(order: Order) {
    this.clearReceipt();
    if (!order.hasTransferReceipt) return;
    this.receiptSub = this.adminService.getTransferReceipt(order.id).subscribe({
      next: blob => this.receiptUrl.set(URL.createObjectURL(blob)),
      error: () => this.receiptFailed.set(true)
    });
  }

  private clearReceipt() {
    this.receiptSub?.unsubscribe();
    if (this.receiptUrl()) URL.revokeObjectURL(this.receiptUrl());
    this.receiptUrl.set('');
    this.receiptFailed.set(false);
  }

  viewOrder(ord: Order) {
    this.alertService.markHandled(ord.id);
    this.adminService.getOrderById(ord.id).subscribe({
      next: fullOrder => {
        if (fullOrder) {
          this.initBuffers(fullOrder);
          this.selectedOrder.set(fullOrder);
          this.loadReceipt(fullOrder);
        }
      },
      error: () => {
        this.initBuffers(ord);
        this.selectedOrder.set(ord);
        this.loadReceipt(ord);
      }
    });
  }

  closeModal() {
    this.showStates.set(false);
    this.selectedOrder.set(null);
    this.clearReceipt();
  }

  initBuffers(order: Order) {
    order.orderLines?.forEach(l => {
      if (this.isLineByWeight(l)) {
        this.qtyInputs[l.id] = l.quantityUnits || 1;
        const grams = l.actualWeightGrams || l.estimatedWeightGrams || 500;
        this.weightInputs[l.id] = grams;
        const price = l.finalLineTotal || l.estimatedLineTotal || this.calculatePriceFromWeight(l, grams);
        this.priceInputs[l.id] = Math.round(price * 100) / 100;
      }
    });
  }

  hasWeightItems(order: Order): boolean {
    return order.orderLines?.some(l => this.isLineByWeight(l)) || false;
  }

  isLineByWeight(line: OrderLine): boolean {
    return line.pricingType === 'ByWeight';
  }

  getLineUnitPrice(line: OrderLine): number {
    const total = (this.isLineByWeight(line) ? this.priceInputs[line.id] : null) 
      ?? line.finalLineTotal 
      ?? line.estimatedLineTotal 
      ?? 0;
    const qty = (this.isLineByWeight(line) ? this.qtyInputs[line.id] : null) 
      ?? line.quantityUnits 
      ?? 1;
    if (qty <= 0) return total;
    return Math.round((total / qty) * 100) / 100;
  }

  calculatePriceFromWeight(line: OrderLine, grams: number, qtyUnits?: number): number {
    const unitPriceKg = line.unitPriceSnapshot || 0;
    const qty = qtyUnits ?? this.qtyInputs[line.id] ?? line.quantityUnits ?? 1;
    const prepCost = (line.preparationPriceSnapshot || 0) * qty;
    const modCost = (line.modifiers?.reduce((sum, m) => sum + (m.priceSnapshot || 0), 0) || 0) * qty;
    const fishCost = (grams / 1000) * unitPriceKg;
    return Math.round((fishCost + prepCost + modCost) * 100) / 100;
  }

  calculateWeightFromPrice(line: OrderLine, price: number, qtyUnits?: number): number {
    const unitPriceKg = line.unitPriceSnapshot || 0;
    if (unitPriceKg <= 0) return 0;
    const qty = qtyUnits ?? this.qtyInputs[line.id] ?? line.quantityUnits ?? 1;
    const prepCost = (line.preparationPriceSnapshot || 0) * qty;
    const modCost = (line.modifiers?.reduce((sum, m) => sum + (m.priceSnapshot || 0), 0) || 0) * qty;
    const fishCost = Math.max(0, price - prepCost - modCost);
    return Math.round((fishCost / unitPriceKg) * 1000);
  }

  onQtyChanged(line: OrderLine, qty: number | null) {
    const validQty = Math.max(1, Number(qty) || 1);
    this.qtyInputs[line.id] = validQty;
    const currentGrams = this.weightInputs[line.id] || line.actualWeightGrams || line.estimatedWeightGrams || 500;
    this.priceInputs[line.id] = this.calculatePriceFromWeight(line, currentGrams, validQty);
  }

  onWeightChanged(line: OrderLine, grams: number | null) {
    const validGrams = Math.max(0, Number(grams) || 0);
    this.weightInputs[line.id] = validGrams;
    const newPrice = this.calculatePriceFromWeight(line, validGrams);
    this.priceInputs[line.id] = newPrice;
  }

  onPriceChanged(line: OrderLine, price: number | null) {
    const validPrice = Math.max(0, Number(price) || 0);
    this.priceInputs[line.id] = validPrice;
    const newGrams = this.calculateWeightFromPrice(line, validPrice);
    this.weightInputs[line.id] = newGrams;
  }

  getCalculatedOrderTotal(order: Order): number {
    let subtotal = 0;
    order.orderLines?.forEach(l => {
      if (this.isLineByWeight(l)) {
        subtotal += this.priceInputs[l.id] ?? l.finalLineTotal ?? l.estimatedLineTotal ?? 0;
      } else {
        subtotal += l.finalLineTotal ?? l.estimatedLineTotal ?? 0;
      }
    });
    return Math.round((subtotal + (order.deliveryFee || 0)) * 100) / 100;
  }

  saveActualWeights(order: Order) {
    if (this.savingWeights()) return;
    const items = order.orderLines
      .filter(l => this.isLineByWeight(l))
      .map(l => ({
        orderLineId: l.id,
        actualWeightGrams: this.weightInputs[l.id] || l.estimatedWeightGrams || 500,
        quantityUnits: this.qtyInputs[l.id] || l.quantityUnits || 1
      }));

    if (items.length === 0) {
      this.toast.info('الطلب لا يحتوي على أصناف بالوزن.');
      return;
    }

    this.savingWeights.set(true);
    this.toast.info('جاري حفظ الأوزان وإعادة احتساب الفاتورة...');
    this.adminService.updateActualWeights(order.id, items, 'الإدارة', 'تم تحديث الوزن الفعلي والعدد وإعادة احتساب الفاتورة').subscribe({
      next: (updated: Order) => {
        this.savingWeights.set(false);
        this.toast.success(`تم حفظ الأوزان والكميات بنجاح. الإجمالي الجديد: ${updated.finalTotal || updated.estimatedTotal} ${this.currencySymbol}`);
        this.selectedOrder.set(updated);
        this.initBuffers(updated);
        this.loadOrders();
      },
      error: () => {
        this.savingWeights.set(false);
        this.toast.error('فشل حفظ الأوزان الفعلية.');
      }
    });
  }

  /** مراحل الطلب بالترتيب: التوصيل بيخرج مع مندوب، والاستلام بيستنى العميل. */
  flowSteps(order: Order): OrderStep[] {
    return [
      { status: 'Placed', label: 'استلام', icon: 'bi-inbox' },
      { status: 'Confirmed', label: 'تأكيد', icon: 'bi-check2-circle' },
      { status: 'Preparing', label: 'تجهيز', icon: 'bi-box-seam' },
      order.orderType === 'Delivery'
        ? { status: 'OutForDelivery', label: 'توصيل', icon: 'bi-scooter' }
        : { status: 'ReadyForPickup', label: 'جاهز', icon: 'bi-bag-check' },
      { status: 'Completed', label: 'تسليم', icon: 'bi-flag' }
    ];
  }

  stepIndex(order: Order): number {
    const at: Partial<Record<OrderStatus, number>> = { Placed: 0, AwaitingConfirmation: 0, Confirmed: 1, Preparing: 2, OutForDelivery: 3, Completed: 4 };
    if (order.status === 'ReadyForPickup') return order.orderType === 'Delivery' ? 2 : 3;
    return at[order.status] ?? 0;
  }

  /** الخطوة الجاية للطلب، أو null لو الطلب خلص */
  nextStep(order: Order): OrderStep | null {
    switch (order.status) {
      case 'Placed':
      case 'AwaitingConfirmation':
        return { status: 'Confirmed', label: 'تأكيد الطلب', icon: 'bi-check2-circle' };
      case 'Confirmed':
        return { status: 'Preparing', label: 'ابدأ التجهيز', icon: 'bi-box-seam' };
      case 'Preparing':
        return order.orderType === 'Delivery'
          ? { status: 'OutForDelivery', label: 'خرج للتوصيل', icon: 'bi-scooter' }
          : { status: 'ReadyForPickup', label: 'جاهز للاستلام', icon: 'bi-bag-check' };
      case 'ReadyForPickup':
        return order.orderType === 'Delivery'
          ? { status: 'OutForDelivery', label: 'خرج للتوصيل', icon: 'bi-scooter' }
          : { status: 'Completed', label: 'تم التسليم', icon: 'bi-flag' };
      case 'OutForDelivery':
        return { status: 'Completed', label: 'تم التسليم', icon: 'bi-flag' };
      default:
        return null;
    }
  }

  customerWhatsAppUrl(order: Order): string {
    const country = this.settingsService.settings().countryCode || 'EG';
    const dial = (COUNTRIES_LIST.find(c => c.code === country)?.dialCode || '').replace('+', '');
    let phone = (order.customerPhone || '').replace(/\D/g, '').replace(/^00/, '');
    if (dial && phone.startsWith(dial)) phone = dial + dropRepeatedDialCode(phone.slice(dial.length), dial);
    if (phone.startsWith('0')) phone = dial + phone.slice(1);
    else if (dial && !phone.startsWith(dial) && phone.length <= 10) phone = dial + phone;
    const text = `مرحبًا ${order.customerName}، بخصوص طلبك رقم #${order.orderNumber}`;
    return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
  }

  /** كل تغيير حالة بيتأكد الأول، عشان الضغطة بالغلط ماتغيرش الطلب. */
  async updateOrderStatus(order: Order, status: OrderStatus) {
    if (this.updatingStatus()) return;
    const orderId = order.id;
    const open = this.selectedOrder()?.id === orderId;
    if (open && this.selectedOrder()?.status === status) {
      this.toast.info(`الطلب بالفعل في حالة «${this.getStatusLabel(status)}»`);
      return;
    }

    const cancel = status === 'Cancelled';
    const ok = await this.confirm.ask({
      title: cancel ? `إلغاء الطلب #${order.orderNumber}؟` : `تغيير حالة الطلب #${order.orderNumber}؟`,
      message: `${order.customerName}: من «${this.getStatusLabel(order.status)}» إلى «${this.getStatusLabel(status)}»`,
      confirmText: cancel ? 'إلغاء الطلب' : 'تأكيد التغيير',
      cancelText: 'رجوع',
      danger: cancel
    });
    if (!ok || this.updatingStatus()) return;

    this.updatingStatus.set(status);
    this.updatingOrderId.set(orderId);
    this.toast.info(`جاري تغيير حالة الطلب إلى «${this.getStatusLabel(status)}»...`);

    this.adminService.updateOrderStatus(orderId, status).subscribe({
      next: updated => {
        this.updatingStatus.set(null);
        this.updatingOrderId.set(null);
        this.alertService.markHandled(orderId);
        this.toast.success(`تم تحديث حالة الطلب #${updated.orderNumber} إلى «${this.getStatusLabel(status)}»`);
        if (open) this.selectedOrder.set(updated);
        this.showStates.set(false);
        // من غير فلتر حالة بنحدّث الكارت مكانه بدل ما القايمة كلها تتحمّل من جديد
        if (this.selectedStatus) this.loadOrders();
        else this.orders.update(list => list.map(o => (o.id === orderId ? { ...o, status: updated.status, outForDeliveryAt: updated.outForDeliveryAt } : o)));
      },
      error: () => {
        this.updatingStatus.set(null);
        this.updatingOrderId.set(null);
        this.toast.error('حدث خطأ أثناء تحديث حالة الطلب.');
      }
    });
  }

  resendNotification(orderId: number) {
    if (this.resendingWa()) return;
    this.resendingWa.set(true);
    this.toast.info('جاري إرسال إشعار الواتساب...');
    this.adminService.resendNotification(orderId).subscribe({
      next: () => {
        this.resendingWa.set(false);
        this.toast.success('تمت إعادة إرسال إشعار الواتساب للعميل بنجاح');
      },
      error: () => {
        this.resendingWa.set(false);
        this.toast.error('فشل إرسال إشعار الواتساب.');
      }
    });
  }

  getGoogleMapsUrl(order: Order): string {
    if (order.deliveryLatitude == null || order.deliveryLongitude == null) return '';
    return `https://www.google.com/maps?q=${order.deliveryLatitude},${order.deliveryLongitude}`;
  }

  copyOrderLocationLink(order: Order): void {
    const url = this.getGoogleMapsUrl(order);
    if (!url) return;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(url).then(
        () => this.toast.success('تم نسخ رابط موقع العميل بنجاح'),
        () => this.toast.error('تعذر نسخ الرابط، يمكنك فتح الخريطة ونسخها يدوياً.')
      );
    }
  }

  getDriverWhatsAppShareUrl(order: Order): string {
    const mapUrl = this.getGoogleMapsUrl(order);
    const lines = [
      `طلب رقم: #${order.orderNumber}`,
      `العميل: ${order.customerName}`,
      `الهاتف: ${order.customerPhone}`,
      order.deliveryAddress ? `العنوان: ${order.deliveryAddress}` : '',
      mapUrl ? `اللوكيشن على الخريطة: ${mapUrl}` : ''
    ].filter(Boolean);
    return `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
  }

  getStatusLabel(status: string): string {
    const map: Record<string, string> = {
      Placed: 'تم استلام الطلب',
      AwaitingConfirmation: 'بانتظار التأكيد',
      Confirmed: 'تم التأكيد',
      Preparing: 'قيد التجهيز',
      ReadyForPickup: 'جاهز للاستلام',
      OutForDelivery: 'خرج للتوصيل',
      Completed: 'تم التسليم بنجاح',
      Cancelled: 'ملغي',
      Rejected: 'مرفوض'
    };
    return map[status] || status;
  }

  getPaymentBadge(order: Order): { label: string; icon: string; cssClass: string } {
    const isPaid = order.paymentStatus === 'Paid';
    if (order.paymentMethod === 'OnlinePayment') {
      return isPaid
        ? { label: 'مدفوع أونلاين', icon: 'bi-patch-check-fill', cssClass: 'paid-online' }
        : { label: 'دفع إلكتروني (قيد التأكيد)', icon: 'bi-credit-card', cssClass: 'online-pending' };
    }
    if (order.paymentMethod === 'WalletTransfer') {
      return isPaid
        ? { label: 'تحويل إلكتروني (مدفوع)', icon: 'bi-check-circle-fill', cssClass: 'paid-online' }
        : { label: 'تحويل إلكتروني', icon: 'bi-wallet2', cssClass: 'wallet' };
    }
    if (order.paymentMethod === 'CardOnDelivery') {
      return { label: 'بطاقة عند الاستلام', icon: 'bi-credit-card-2-front', cssClass: 'cod' };
    }
    return isPaid
      ? { label: 'مدفوع نقداً', icon: 'bi-cash-coin', cssClass: 'paid-online' }
      : { label: 'دفع عند الاستلام', icon: 'bi-cash-stack', cssClass: 'cod' };
  }

  printOrder(order: Order) {
    this.invoiceService.printInvoice(order);
    this.toast.info('تم إرسال أمر طباعة البون');
  }

  openInvoiceModal(order: Order) {
    this.invoiceOrder.set(order);
  }

  closeInvoiceModal() {
    this.invoiceOrder.set(null);
  }
}
