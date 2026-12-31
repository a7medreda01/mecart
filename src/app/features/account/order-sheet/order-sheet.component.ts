import { Component, inject, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Order, OrderLine, OrderStatus } from '../../../core/models/models';
import { LanguageService } from '../../../core/services/language.service';
import { OrderCommerceComponent } from '../../../shared/components/order-commerce/order-commerce.component';
import { SheetDirective } from '../../../shared/directives/sheet.directive';
import { ImageUrlPipe } from '../../../shared/pipes/image-url.pipe';

/** تفاصيل الطلب وتتبعه عند العميل، بنفس شكل وحركة تفاصيل الطلب في لوحة التحكم */
@Component({
  selector: 'app-order-sheet',
  standalone: true,
  imports: [CommonModule, SheetDirective, OrderCommerceComponent, ImageUrlPipe],
  templateUrl: './order-sheet.component.html',
  styleUrl: './order-sheet.component.scss'
})
export class OrderSheetComponent {
  readonly languageService = inject(LanguageService);

  readonly order = input.required<Order>();
  readonly statusLabel = input.required<string>();
  readonly payment = input.required<{ label: string; icon: string; cssClass: string }>();
  readonly refreshing = input(false);
  readonly canReorder = input(true);

  readonly closed = output<void>();
  readonly refresh = output<void>();
  readonly reorder = output<void>();

  get currencySymbol(): string {
    return this.languageService.currencySymbol;
  }

  isStopped(order: Order): boolean {
    return order.status === 'Cancelled' || order.status === 'Rejected';
  }

  steps(order: Order): { label: string; icon: string }[] {
    const t = (ar: string, en: string) => this.languageService.text(ar, en);
    return [
      { label: t('استلام', 'Placed'), icon: 'bi-inbox' },
      { label: t('تأكيد', 'Confirmed'), icon: 'bi-check2-circle' },
      { label: t('تجهيز', 'Preparing'), icon: 'bi-box-seam' },
      order.orderType === 'Delivery'
        ? { label: t('توصيل', 'On the way'), icon: 'bi-scooter' }
        : { label: t('جاهز', 'Ready'), icon: 'bi-bag-check' },
      { label: t('تسليم', 'Completed'), icon: 'bi-flag' }
    ];
  }

  stepIndex(order: Order): number {
    const at: Partial<Record<OrderStatus, number>> = { Confirmed: 1, Preparing: 2, OutForDelivery: 3, Completed: 4 };
    if (order.status === 'ReadyForPickup') return order.orderType === 'Delivery' ? 2 : 3;
    return at[order.status] ?? 0;
  }

  lineName(line: OrderLine): string {
    return this.languageService.currentLang() === 'en' && line.productNameEn ? line.productNameEn : line.productNameAr;
  }
}
