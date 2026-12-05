import { ImageRevealDirective } from '../../directives/image-reveal.directive';
import { Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { Product } from '../../../core/models/models';
import { ImageUrlPipe } from '../../pipes/image-url.pipe';
import { SettingsService } from '../../../core/services/settings.service';
import { LanguageService } from '../../../core/services/language.service';
import { CartService } from '../../../core/services/cart.service';

@Component({
  selector: 'app-product-card',
  standalone: true,
  imports: [ImageRevealDirective, CommonModule, ImageUrlPipe],
  templateUrl: './product-card.component.html',
  styleUrl: './product-card.component.scss'
})
export class ProductCardComponent {
  readonly settingsService = inject(SettingsService);
  private readonly router = inject(Router);
  readonly languageService = inject(LanguageService);
  readonly cartService = inject(CartService);

  @Input({ required: true }) product!: Product;
  @Output() selectProduct = new EventEmitter<Product>();

  imgError = false;
  isHovered = false;
  isFavorite = false;
  isAdding = false;

  get displayName(): string {
    const raw = this.languageService.getLocalizedName(this.product) || '';
    return raw.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, '').replace(/\s{2,}/g, ' ').trim();
  }

  get cartItemsForProduct() {
    if (!this.product) return [];
    return this.cartService.items().filter(i => i.product?.id === this.product.id);
  }

  get cartQuantity(): number {
    return this.cartItemsForProduct.reduce((sum, i) => sum + (i.quantityUnits || 0), 0);
  }

  private get hasCustomOptions(): boolean {
    return Boolean(
      this.isWeightBased ||
      this.product?.allowOrderByWeight ||
      this.product?.hasOptions ||
      this.product?.variantStartingPrice != null ||
      this.product?.variants?.length ||
      this.product?.modifierGroups?.length ||
      this.product?.preparationGroups?.length ||
      this.product?.commerce?.mode === 'Booking' ||
      this.product?.commerce?.mode === 'Vehicle' ||
      this.product?.commerce?.prescriptionRequired
    );
  }

  async onQuickAdd(event: Event) {
    event.stopPropagation();
    if (!this.product?.isAvailable || this.isAdding) return;
    if (this.hasCustomOptions) {
      this.cartService.pendingOptionProductId.set(this.product.id);
      this.onSelect();
      return;
    }
    this.isAdding = true;
    try {
      const existing = this.cartItemsForProduct[0];
      if (existing) {
        await this.cartService.updateQuantity(existing.id, existing.quantityUnits + 1);
      } else {
        const added = await this.cartService.addItem(this.product, 1);
        if (!added && this.product.isAvailable) {
          this.cartService.pendingOptionProductId.set(this.product.id);
          this.onSelect();
        }
      }
    } finally {
      this.isAdding = false;
    }
  }

  async onQuickIncrement(event: Event) {
    event.stopPropagation();
    if (!this.product?.isAvailable || this.isAdding) return;
    const list = this.cartItemsForProduct;
    const target = list[list.length - 1];
    if (!target) {
      await this.onQuickAdd(event);
      return;
    }
    this.isAdding = true;
    try {
      await this.cartService.updateQuantity(target.id, target.quantityUnits + 1);
    } finally {
      this.isAdding = false;
    }
  }

  async onQuickDecrement(event: Event) {
    event.stopPropagation();
    if (this.isAdding) return;
    const list = this.cartItemsForProduct;
    const target = list[list.length - 1];
    if (!target) return;
    this.isAdding = true;
    try {
      await this.cartService.updateQuantity(target.id, target.quantityUnits - 1);
    } finally {
      this.isAdding = false;
    }
  }

  get currencySymbol(): string {
    return this.languageService.currencySymbol;
  }

  get isWeightBased(): boolean {
    if (!this.product) return false;
    return this.product.pricingType === 'ByWeight' || (this.product.pricingType as any) === 1 || (this.product.pricingType as any) === 'WeightedByKilo';
  }

  get displayPrice(): number {
    if (!this.product) return 0;
    if (this.product.variantStartingPrice != null) return this.product.variantStartingPrice;
    if(this.product.variants?.length)return Math.min(...this.product.variants.map(v=>v.price??this.product.pricePerUnit));
    if (this.isWeightBased && this.product.pricePerKg != null && this.product.pricePerKg > 0) {
      return this.product.pricePerKg;
    }
    return this.product.pricePerUnit || 0;
  }

  get hasDiscount(): boolean {
    return !!(this.product?.originalPrice && this.product.originalPrice > this.displayPrice);
  }

  get discountPercent(): number {
    if (!this.hasDiscount || !this.product.originalPrice) return 0;
    return Math.round(((this.product.originalPrice - this.displayPrice) / this.product.originalPrice) * 100);
  }

  get discountAmount(): number {
    if (!this.hasDiscount || !this.product.originalPrice) return 0;
    return Math.max(0, Math.round(this.product.originalPrice - this.displayPrice));
  }

  get discountBadgeText(): string {
    const mode = this.settingsService.settings().storeLayout?.discountBadgeMode || 'percent';
    if (mode === 'amount') {
      return this.languageService.text('وفر ' + this.discountAmount + ' ' + this.currencySymbol, 'Save ' + this.discountAmount + ' ' + this.currencySymbol);
    }
    if (mode === 'both') {
      return this.languageService.text('خصم ' + this.discountPercent + '% (وفر ' + this.discountAmount + ')', 'Save ' + this.discountPercent + '%');
    }
    return this.languageService.text('خصم', 'Save') + ' ' + this.discountPercent + '%';
  }

  get cardStyleClass(): string {
    const style = this.settingsService.settings().storeLayout?.productCardStyle || 'modern';
    return 'card-style-' + style;
  }

  get secondaryImage(): string | undefined {
    if (this.product?.images && this.product.images.length > 1) {
      const nonPrimary = this.product.images.find(img => !img.isPrimary);
      if (nonPrimary?.imageUrl) return nonPrimary.imageUrl;
      return this.product.images[1]?.imageUrl;
    }
    if (!this.product?.secondaryImageUrl) return undefined;
    const first = this.product.secondaryImageUrl.split(';')[0]?.trim();
    return first || undefined;
  }

  toggleFavorite(event: Event) {
    event.stopPropagation();
    this.isFavorite = !this.isFavorite;
  }

  onImageError(event: Event) {
    const image = event.target as HTMLImageElement;
    if (!image.src.endsWith('/assets/images/branding/product-placeholder.svg')) image.src = '/assets/images/branding/product-placeholder.svg';
  }

  onSelect() {
    if (this.settingsService.isPageProductMode()) {
      this.router.navigate(['/product', this.product.id]);
    } else {
      this.selectProduct.emit(this.product);
    }
  }
}
