import { firstValueFrom } from 'rxjs';
import { ApiService } from './api.service';
import { NotificationService } from './notification.service';
import { MarketingPixelsService } from './marketing-pixels.service';
import { Injectable, computed, signal, effect, inject } from '@angular/core';
import { customerSessionKey } from './tenant-session';
import { CartItem, ModifierOption, PreparationOption, Product, ProductVariant } from '../models/models';

@Injectable({
  providedIn: 'root'
})
export class CartService {
  private readonly pixels=inject(MarketingPixelsService);
  private readonly toast = inject(NotificationService);
  private readonly api = inject(ApiService);
  private readonly pendingStock = new Set<number>();
  items = signal<CartItem[]>([]);
  buyNowItem = signal<CartItem | null>(null);
  isDrawerOpen = signal<boolean>(false);
  cartBumped = signal<boolean>(false);
  pendingOptionProductId = signal<number | null>(null);
  private bumpTimeout: any;

  constructor() {
    if (typeof window === 'undefined') return;
    const key = customerSessionKey('store_cart_v1');
    const buyNowKey = customerSessionKey('store_buy_now_v1');
    const isValidCartItem = (item: CartItem): boolean =>
      typeof item?.id === 'string' && Number.isInteger(item.product?.id) && typeof item.product?.nameAr === 'string' &&
      Number.isInteger(item.quantityUnits) && item.quantityUnits >= 1 && item.quantityUnits <= 100 &&
      Number.isFinite(item.estimatedLineTotal) && item.estimatedLineTotal >= 0 && Number.isFinite(item.estimatedUnitPrice) &&
      Array.isArray(item.selectedModifiers);

    try {
      const saved = JSON.parse(localStorage.getItem(key) || 'null');
      if (saved?.version === 1 && Date.now() - saved.savedAt < 7 * 86400000 && Array.isArray(saved.items)) {
        this.items.set(saved.items.slice(0, 100).filter(isValidCartItem));
      }
    } catch { /* Unavailable or corrupt storage must not prevent shopping. */ }

    try {
      const savedBuyNow = JSON.parse(sessionStorage.getItem(buyNowKey) || 'null');
      if (savedBuyNow?.version === 1 && Date.now() - savedBuyNow.savedAt < 86400000 && isValidCartItem(savedBuyNow.item)) {
        this.buyNowItem.set(savedBuyNow.item);
      }
    } catch { /* Unavailable or corrupt storage must not prevent shopping. */ }

    effect(() => {
      const items = this.items();
      try { if (items.length) localStorage.setItem(key, JSON.stringify({ version: 1, savedAt: Date.now(), items })); else localStorage.removeItem(key); }
      catch { /* Private browsing and storage limits keep the cart in memory. */ }
    });

    effect(() => {
      const item = this.buyNowItem();
      try { if (item) sessionStorage.setItem(buyNowKey, JSON.stringify({ version: 1, savedAt: Date.now(), item })); else sessionStorage.removeItem(buyNowKey); }
      catch { /* Private browsing and storage limits keep buyNow in memory. */ }
    });
  }

  triggerCartBump() {
    this.cartBumped.set(true);
    if (this.bumpTimeout) {
      clearTimeout(this.bumpTimeout);
    }
    this.bumpTimeout = setTimeout(() => {
      this.cartBumped.set(false);
    }, 900);
  }

  // Computed totals
  totalItemsCount = computed(() => {
    return this.items().reduce((sum, item) => sum + item.quantityUnits, 0);
  });

  estimatedSubtotal = computed(() => {
    return this.items().reduce((sum, item) => sum + item.estimatedLineTotal, 0);
  });

  totalEstimatedWeightGrams = computed(() => {
    return this.items().reduce((sum, item) => sum + (item.estimatedWeightGrams || 0), 0);
  });

  hasWeightedItems = computed(() => {
    return this.items().some(
      item => item.product?.pricingType === 'ByWeight' || (item.estimatedWeightGrams != null && item.estimatedWeightGrams > 0)
    );
  });

  openDrawer() {
    this.isDrawerOpen.set(true);
  }

  closeDrawer() {
    this.isDrawerOpen.set(false);
  }

  toggleDrawer() {
    this.isDrawerOpen.update(v => !v);
  }

  private async hasStock(product: Product, quantity: number, variant?: ProductVariant, excludedItemId?: string, ignoreExistingCart = false): Promise<boolean> {
    if (this.pendingStock.has(product.id)) return false;
    this.pendingStock.add(product.id);
    try {
      const alreadyInCart = ignoreExistingCart
        ? 0
        : this.items()
          .filter(item => item.id !== excludedItemId && item.product.id === product.id && item.selectedVariant?.id === variant?.id)
          .reduce((total, item) => total + item.quantityUnits, 0);
      await firstValueFrom(this.api.get<number | null>(`storefront/products/${product.id}/stock`, {
        quantity: alreadyInCart + quantity,
        variantId: variant?.id
      }));
      return true;
    } catch (error: any) {
      let msg = '';
      if (typeof error === 'string') {
        msg = error;
      } else if (error?.error) {
        if (typeof error.error === 'string') {
          try {
            const parsed = JSON.parse(error.error);
            msg = parsed.message || (Array.isArray(parsed.errors) ? parsed.errors.join(' - ') : '') || parsed.title || error.error;
          } catch {
            msg = error.error;
          }
        } else if (typeof error.error === 'object') {
          msg = error.error.message || (Array.isArray(error.error.errors) ? error.error.errors.join(' - ') : '') || error.error.title;
        }
      }
      if (!msg && error?.message && !error.message.includes('Http failure response')) {
        msg = error.message;
      }
      this.toast.error(msg || 'الكمية المطلوبة غير متوفرة في المخزون.');
      return false;
    } finally {
      this.pendingStock.delete(product.id);
    }
  }

  private async buildCartItem(
    product: Product,
    quantityUnits: number,
    prepOption?: PreparationOption,
    modifiers: ModifierOption[] = [],
    customWeightGrams?: number,
    specialInstructions?: string,
    orderMode?: 'pieces' | 'weight',
    pipeMeters?: number,
    variant?: ProductVariant,
    booking?: {start:string;end:string;blocks:number},
    ignoreExistingCart = false
  ): Promise<CartItem | null> {
    if(product.variants?.length&&!variant){
      const hasSizes = product.variants.some(v => !!v.size?.trim());
      throw new Error(hasSizes ? 'اختر اللون والخيار المطلوب.' : 'اختر اللون.');
    }
    // الصنف بياخد طريقة تحضير واحدة من أي مجموعة فيه (نفس قاعدة السيرفر)
    if (product.preparationGroups?.some(g => g.isRequired) && !product.preparationGroups.some(g => g.options?.some(o => o.id === prepOption?.id))) {
      return null;
    }
    if (product.modifierGroups?.some(g => {
      if (!g.isRequired) return false;
      const minSel = Math.max(1, g.minSelection || 1);
      const matched = (modifiers || []).filter(m => g.options?.some(o => o.id === m.id)).length;
      return matched < minSel;
    })) {
      return null;
    }
    if (!await this.hasStock(product, Math.max(1, quantityUnits), variant, undefined, ignoreExistingCart)) return null;
    if(variant){
      const variantDesc = variant.size?.trim() ? `${variant.color} / ${variant.size}` : variant.color;
      product={...product,variants:[variant],pricePerUnit:variant.price??product.pricePerUnit,nameAr:product.nameAr + (variantDesc ? ' — ' + variantDesc : ''),imageUrl:variant.images?.[0]||product.imageUrl};
    }
    if(booking)product={...product,pricePerUnit:product.pricePerUnit*booking.blocks};
    let estimatedWeight: number | undefined;
    let lineTotal = 0;
    let estimatedUnitPrice = 0;

    const resolvedOrderMode: 'pieces' | 'weight' = orderMode ||
      (product.pricingType === 'ByWeight'
        ? (customWeightGrams && customWeightGrams > 0 && !product.allowOrderByPieces ? 'weight' : (customWeightGrams ? 'weight' : 'pieces'))
        : 'pieces');

    if (product.pricingType === 'ByWeight') {
      const pricePerKg = product.pricePerKg ?? product.pricePerUnit;
      const avgUnitWeight = product.averageUnitWeightGrams ?? 500;

      estimatedWeight = customWeightGrams && customWeightGrams > 0
        ? customWeightGrams
        : Math.max(1, quantityUnits) * avgUnitWeight;

      const fishBaseCost = (estimatedWeight / 1000) * pricePerKg;
      estimatedUnitPrice = pricePerKg;
      lineTotal = fishBaseCost;
    } else {
      estimatedUnitPrice = product.pricePerUnit;
      lineTotal = product.pricePerUnit * Math.max(1, quantityUnits);
    }

    // Prep Option
    if (prepOption) {
      if (prepOption.pricingType === 'FinalPrice') {
        lineTotal = prepOption.price * Math.max(1, quantityUnits);
      } else {
        lineTotal += prepOption.price * Math.max(1, quantityUnits);
      }
    }

    // Modifiers
    const normalizedModifiers = (modifiers || []).map(m => ({
      ...m,
      selectedQuantity: this.getModifierQuantity(m)
    }));
    if (normalizedModifiers.length > 0) {
      const modSum = normalizedModifiers.reduce((acc, m) => acc + this.getModifierTotal(m), 0);
      lineTotal += modSum * Math.max(1, quantityUnits);
    }

    return {
      id: 'item_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
      product,
      quantityUnits: Math.max(1, quantityUnits),
      customWeightGrams,
      orderMode: resolvedOrderMode,
      selectedPrepOption: prepOption,
      selectedVariant: variant,
      bookingStartUtc:booking?.start,bookingEndUtc:booking?.end,
      selectedModifiers: normalizedModifiers,
      pipeMeters,
      specialInstructions,
      estimatedWeightGrams: estimatedWeight,
      estimatedUnitPrice,
      estimatedLineTotal: Math.round(lineTotal * 100) / 100
    };
  }

  async addItem(
    product: Product,
    quantityUnits: number,
    prepOption?: PreparationOption,
    modifiers: ModifierOption[] = [],
    customWeightGrams?: number,
    specialInstructions?: string,
    orderMode?: 'pieces' | 'weight',
    pipeMeters?: number,
    variant?: ProductVariant,
    booking?: {start:string;end:string;blocks:number}
  ) {
    const newItem = await this.buildCartItem(
      product, quantityUnits, prepOption, modifiers, customWeightGrams,
      specialInstructions, orderMode, pipeMeters, variant, booking, false
    );
    if (!newItem) return false;

    this.items.update(list => [...list, newItem]);
    this.pixels.track('AddToCart',{ids:[String(product.id)],value:newItem.estimatedLineTotal,quantity:quantityUnits});
    this.triggerCartBump();
    return true;
  }

  /** Sets a standalone item for immediate "Buy Now" checkout without touching the shopping cart. */
  async setBuyNowItem(
    product: Product,
    quantityUnits: number,
    prepOption?: PreparationOption,
    modifiers: ModifierOption[] = [],
    customWeightGrams?: number,
    specialInstructions?: string,
    orderMode?: 'pieces' | 'weight',
    pipeMeters?: number,
    variant?: ProductVariant,
    booking?: {start:string;end:string;blocks:number}
  ): Promise<boolean> {
    const newItem = await this.buildCartItem(
      product, quantityUnits, prepOption, modifiers, customWeightGrams,
      specialInstructions, orderMode, pipeMeters, variant, booking, true
    );
    if (!newItem) return false;

    this.buyNowItem.set(newItem);
    return true;
  }

  clearBuyNowItem() {
    this.buyNowItem.set(null);
  }

  async updateQuantity(itemId: string, newQty: number) {
    if (newQty <= 0) {
      this.removeItem(itemId);
      return;
    }

    const current = this.items().find(item => item.id === itemId);
    if (current && newQty > current.quantityUnits
      && !await this.hasStock(current.product, newQty, current.selectedVariant, itemId)) return;

    this.items.update(list =>
      list.map(item => {
        if (item.id !== itemId || item !== current) return item;

        const updated = { ...item, quantityUnits: newQty };
        let lineTotal = 0;

        if (item.product.pricingType === 'ByWeight') {
          const pricePerKg = item.product.pricePerKg ?? item.product.pricePerUnit;
          const avgUnitWeight = item.product.averageUnitWeightGrams ?? 500;
          // Scale weight dynamically according to new fish count
          const estWeight = newQty * avgUnitWeight;
          updated.customWeightGrams = estWeight;
          updated.estimatedWeightGrams = estWeight;
          lineTotal = (estWeight / 1000) * pricePerKg;
        } else {
          lineTotal = item.product.pricePerUnit * newQty;
        }

        if (item.selectedPrepOption) {
          if (item.selectedPrepOption.pricingType === 'FinalPrice') {
            lineTotal = item.selectedPrepOption.price * newQty;
          } else {
            lineTotal += item.selectedPrepOption.price * newQty;
          }
        }

        if (item.selectedModifiers && item.selectedModifiers.length > 0) {
          const modSum = item.selectedModifiers.reduce((acc, m) => acc + this.getModifierTotal(m), 0);
          lineTotal += modSum * newQty;
        }

        updated.estimatedLineTotal = Math.round(lineTotal * 100) / 100;
        return updated;
      })
    );
  }

  updateWeight(itemId: string, newWeightGrams: number) {
    if (newWeightGrams <= 0) {
      this.removeItem(itemId);
      return;
    }

    this.items.update(list =>
      list.map(item => {
        if (item.id !== itemId) return item;

        const updated = { ...item };
        const pricePerKg = item.product.pricePerKg ?? item.product.pricePerUnit;
        const avgUnitWeight = item.product.averageUnitWeightGrams ?? 500;

        let pieces = item.quantityUnits;
        if (item.product.allowOrderByPieces) {
          pieces = Math.max(1, Math.round(newWeightGrams / avgUnitWeight));
        }

        updated.quantityUnits = pieces;
        updated.customWeightGrams = newWeightGrams;
        updated.estimatedWeightGrams = newWeightGrams;

        const fishBaseCost = (newWeightGrams / 1000) * pricePerKg;
        let lineTotal = fishBaseCost;

        if (item.selectedPrepOption) {
          if (item.selectedPrepOption.pricingType === 'FinalPrice') {
            lineTotal = item.selectedPrepOption.price * pieces;
          } else {
            lineTotal += item.selectedPrepOption.price * pieces;
          }
        }

        if (item.selectedModifiers && item.selectedModifiers.length > 0) {
          const modSum = item.selectedModifiers.reduce((acc, m) => acc + this.getModifierTotal(m), 0);
          lineTotal += modSum * pieces;
        }

        updated.estimatedLineTotal = Math.round(lineTotal * 100) / 100;
        return updated;
      })
    );
  }

  adjustWeight(itemId: string, direction: number) {
    const item = this.items().find(i => i.id === itemId);
    if (!item) return;

    // الزيادة أو النقصان بمقدار الوزن التقريبي للوحدة الواحدة
    const fishUnitWeight = (item.product.averageUnitWeightGrams && item.product.averageUnitWeightGrams > 0)
      ? item.product.averageUnitWeightGrams
      : 250;

    const currentWeight = item.estimatedWeightGrams || item.customWeightGrams || fishUnitWeight;
    const deltaGrams = direction > 0 ? fishUnitWeight : -fishUnitWeight;
    const newWeight = currentWeight + deltaGrams;

    if (newWeight <= 0) {
      this.removeItem(itemId);
      return;
    }

    const minWeight = fishUnitWeight;
    const clampedWeight = Math.max(minWeight, newWeight);
    this.updateWeight(itemId, clampedWeight);
  }

  removeItem(itemId: string) {
    this.items.update(list => list.filter(i => i.id !== itemId));
  }

  clearCart() {
    this.items.set([]);
  }

  getModifierQuantity(mod: ModifierOption): number {
    if (!mod?.allowQuantity) {
      return Number(mod?.selectedQuantity) > 1 ? Math.round(Number(mod.selectedQuantity)) : 1;
    }
    const min = Math.max(1, Number(mod.minQuantity) || 1);
    const max = Math.max(min, Number(mod.maxQuantity) || 100);
    const raw = Number(mod.selectedQuantity) || Number(mod.defaultQuantity) || min;
    return Math.min(max, Math.max(min, Math.round(raw)));
  }

  getModifierTotal(mod: ModifierOption): number {
    return Math.round(((Number(mod?.price) || 0) * this.getModifierQuantity(mod)) * 100) / 100;
  }

  formatModifierLabel(mod: ModifierOption, lang: 'ar' | 'en' = 'ar', currencySymbol = ''): string {
    if (!mod) return '';
    const name = (lang === 'en' && mod.nameEn?.trim()) ? mod.nameEn.trim() : mod.nameAr;
    const qty = this.getModifierQuantity(mod);
    const unit = lang === 'en'
      ? (mod.unitLabelEn?.trim() || mod.unitLabelAr?.trim() || '')
      : (mod.unitLabelAr?.trim() || mod.unitLabelEn?.trim() || '');
    const total = this.getModifierTotal(mod);

    if (mod.allowQuantity || qty > 1) {
      const qtyPart = unit ? ` × ${qty} ${unit}` : ` × ${qty}`;
      const pricePart = total > 0 && currencySymbol ? ` — ${total.toLocaleString()} ${currencySymbol}` : '';
      return `${name}${qtyPart}${pricePart}`;
    }

    return total > 0 && currencySymbol
      ? `${name} (+${total.toLocaleString()} ${currencySymbol})`
      : name;
  }
}
