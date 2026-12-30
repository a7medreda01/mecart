import { Component, Input, Output, EventEmitter, inject, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ProductVariant } from '../../../core/models/models';
import { LanguageService } from '../../../core/services/language.service';

@Component({
  selector: 'app-variant-picker',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if(variants.length){
      <section class="variants">
        @if(isSizeFirst){
          @if(hasSizes){
            <h3>{{ sizeLabel }}</h3>
            <div class="choices" [class.attention-row]="attention && hasSizes && !selectedSize" [attr.aria-label]="sizeLabel">
              @for(sz of uniqueSizes;track sz){
                <button type="button" [disabled]="isSizeUnavailable(sz)" [class.active]="selectedSize===sz" [attr.aria-pressed]="selectedSize===sz" (click)="chooseSizeFirst(sz)">
                  {{ sizeOptionLabel(sz) }}{{ isSizeUnavailable(sz) ? languageService.text(' — غير متاح', ' — Unavailable') : '' }}
                </button>
              }
            </div>
          }
          @if(selectedSize && colorsForSelectedSize.length > 0){
            <h3>{{ languageService.text('اللون', 'Color') }}</h3>
            <div class="choices" [class.attention-row]="attention && selectedSize && colorsForSelectedSize.length > 0 && !selectedId" [attr.aria-label]="languageService.text('اللون', 'Color')">
              @for(v of colorsForSelectedSize;track v.id){
                <button type="button" [disabled]="!v.isAvailable||v.stockQuantity===0" [class.active]="selectedId===v.id" [attr.aria-pressed]="selectedId===v.id" (click)="chooseColorUnderSize(v)">
                  <span class="color-swatch" [style.background-color]="v.colorHex || colorHex(v.color)"></span>{{ languageService.getVariantColor(v) || v.color }}{{!v.isAvailable||v.stockQuantity===0 ? languageService.text(' — غير متاح', ' — Unavailable') : ''}}
                </button>
              }
            </div>
          } @else if(!selectedSize && colorOnlyVariants.length > 0){
            <h3>{{ languageService.text('اللون', 'Color') }}</h3>
            <div class="choices" [class.attention-row]="attention && !selectedId" [attr.aria-label]="languageService.text('اللون', 'Color')">
              @for(v of colorOnlyVariants;track v.id){
                <button type="button" [disabled]="!v.isAvailable||v.stockQuantity===0" [class.active]="selectedId===v.id" [attr.aria-pressed]="selectedId===v.id" (click)="chooseColorUnderSize(v)">
                  <span class="color-swatch" [style.background-color]="v.colorHex || colorHex(v.color)"></span>{{ languageService.getVariantColor(v) || v.color }}{{!v.isAvailable||v.stockQuantity===0 ? languageService.text(' — غير متاح', ' — Unavailable') : ''}}
                </button>
              }
            </div>
          }
        } @else {
          @if(hasColors){
            <h3>{{ languageService.text('اللون', 'Color') }}</h3>
            <div class="choices" [class.attention-row]="attention && hasColors && !selectedColor" [attr.aria-label]="languageService.text('اللون', 'Color')">
              @for(color of colors;track color){
                <button type="button" [class.active]="selectedColor===color" [attr.aria-pressed]="selectedColor===color" (click)="chooseColor(color)">
                  <span class="color-swatch" [style.background-color]="colorHex(color)"></span>{{colorLabel(color)}}
                </button>
              }
            </div>
          }
          @if(hasSizes && (!hasColors || selectedColor || sizeOnlyVariants.length > 0)){
            <h3>{{ sizeLabel }}</h3>
            <div class="choices" [class.attention-row]="attention && hasSizes && (!hasColors || selectedColor) && !selectedId" [attr.aria-label]="sizeLabel">
              @for(v of visibleSizes;track v.id){
                <button type="button" [disabled]="!v.isAvailable||v.stockQuantity===0" [class.active]="selectedId===v.id" [attr.aria-pressed]="selectedId===v.id" (click)="choose(v)">
                  {{ languageService.getVariantSize(v) }}{{!v.isAvailable||v.stockQuantity===0 ? languageService.text(' — غير متاح', ' — Unavailable') : ''}}
                </button>
              }
            </div>
          }
        }
      </section>
    }
  `,
  styles: [`
    :host { display: block; min-width: 0; }
    .variants { display: grid; grid-template-columns: 56px minmax(0, 1fr); align-items: start; gap: 8px; padding-block: 8px; }
    h3 { font-size: 13px; font-weight: 700; margin: 0; padding-block: 8px; color: var(--text-main, #123); }
    .choices { display: flex; flex-wrap: wrap; gap: 6px; padding: 4px; margin: -4px; border-radius: 12px; border: 1.5px solid transparent; transition: border-color 0.25s ease, background-color 0.25s ease, box-shadow 0.25s ease; }
    .choices.attention-row {
      border-color: var(--primary-color, #0a3d62);
      background: color-mix(in srgb, var(--primary-color, #0a3d62) 7%, transparent);
      box-shadow: 0 0 0 2px color-mix(in srgb, var(--primary-color, #0a3d62) 22%, transparent);
      animation: choiceRowPulse 0.9s ease-in-out 2;
    }
    @keyframes choiceRowPulse {
      0%, 100% { box-shadow: 0 0 0 2px color-mix(in srgb, var(--primary-color, #0a3d62) 22%, transparent); }
      50% { box-shadow: 0 0 0 5px color-mix(in srgb, var(--primary-color, #0a3d62) 34%, transparent); }
    }
    button { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 36px; min-width: 38px; padding: 5px 12px; border: 1.5px solid var(--border-color, #ddd); border-radius: var(--radius-control, 10px); background: var(--card-bg, #fff); color: var(--text-main, #123); font: inherit; font-size: 13px; font-weight: 600; line-height: 1.35; cursor: pointer; transition: all .18s ease; }
    .color-swatch { width: 14px; height: 14px; flex: none; border-radius: 50%; border: 1px solid #0003; background: var(--dark-soft, #eee); }
    .active { border-color: var(--primary-color); background: color-mix(in srgb, var(--primary-color) 10%, var(--card-bg, #fff)); color: var(--primary-color); box-shadow: 0 2px 8px color-mix(in srgb, var(--primary-color) 14%, transparent); }
    button:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
    button:disabled { opacity: .45; cursor: not-allowed; }
  `]
})
export class VariantPickerComponent {
  readonly languageService = inject(LanguageService);
  @Input() variants: ProductVariant[] = [];
  @Input() domain?: string;
  @Input() groupBy?: 'color' | 'size' | string | null;
  @Input() attention = false;
  @Output() selected = new EventEmitter<ProductVariant|null>();
  @Output() colorImages = new EventEmitter<string[]>();
  selectedColor = '';
  selectedSize = '';
  selectedId = '';

  get isSizeFirst(): boolean {
    return this.groupBy === 'size';
  }

  get sizeLabel(): string {
    return this.languageService.text('اختر', 'Select');
  }

  colorLabel(name: string): string {
    const match = this.variants.find(v => (v.color || '').trim() === name);
    return this.languageService.getVariantColor(match) || name;
  }

  sizeOptionLabel(size: string): string {
    const match = this.variants.find(v => (v.size || '').trim() === size);
    return this.languageService.getVariantSize(match) || size;
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['variants'] || changes['groupBy']) {
      this.selectedColor = '';
      this.selectedSize = '';
      this.selectedId = '';
    }
  }

  get uniqueSizes(): string[] {
    return [...new Set(this.variants.map(v => (v.size || '').trim()).filter(Boolean))];
  }

  isSizeUnavailable(size: string): boolean {
    const matches = this.variants.filter(v => (v.size || '').trim() === size);
    return matches.length > 0 && matches.every(v => !v.isAvailable || v.stockQuantity === 0);
  }

  get colorsForSelectedSize(): ProductVariant[] {
    if (!this.selectedSize) return [];
    return this.variants.filter(v => (v.size || '').trim() === this.selectedSize && !!(v.color || '').trim());
  }

  get colorOnlyVariants(): ProductVariant[] {
    return this.variants.filter(v => !(v.size || '').trim() && !!(v.color || '').trim());
  }

  chooseSizeFirst(size: string) {
    if (this.isSizeUnavailable(size)) return;
    this.selectedSize = size;
    const matches = this.variants.filter(v => (v.size || '').trim() === size);
    const withColor = matches.filter(v => !!(v.color || '').trim());
    if (!withColor.length) {
      const match = matches.find(v => v.isAvailable && v.stockQuantity !== 0);
      if (match) {
        this.selectedColor = '';
        this.selectedId = match.id;
        if (match.images?.length) this.colorImages.emit(match.images);
        this.selected.emit(match);
        return;
      }
    }
    this.selectedColor = '';
    this.selectedId = '';
    this.selected.emit(null);
  }

  chooseColorUnderSize(v: ProductVariant) {
    if (!v.isAvailable || v.stockQuantity === 0) return;
    if (!(v.size || '').trim()) this.selectedSize = '';
    this.selectedColor = (v.color || '').trim();
    this.selectedId = v.id;
    if (v.images?.length) this.colorImages.emit(v.images);
    this.selected.emit(v);
  }

  colorHex(name: string) {
    return this.variants.find(v => v.color === name)?.colorHex || ({'أسود':'#171717','اسود':'#171717','أبيض':'#ffffff','ابيض':'#ffffff','بيج':'#d9c6a5','رمادي':'#808080'} as Record<string,string>)[name] || null;
  }

  get hasColors(): boolean {
    return this.variants.some(v => !!v.color?.trim());
  }

  get colors(): string[] {
    return [...new Set(this.variants.map(v => (v.color || '').trim()).filter(Boolean))];
  }

  get sizeOnlyVariants(): ProductVariant[] {
    return this.variants.filter(v => !(v.color || '').trim() && !!(v.size || '').trim());
  }

  get sizes(): ProductVariant[] {
    if (!this.selectedColor) return this.sizeOnlyVariants;
    const targetColorId = this.variants.find(c => c.color?.trim() === this.selectedColor)?.colorId || this.selectedColor;
    return this.variants.filter(v => !!v.color?.trim() && ((v.colorId || v.color) === targetColorId || v.color?.trim() === this.selectedColor));
  }

  get visibleSizes(): ProductVariant[] {
    if (!this.hasColors) return this.variants.filter(v => !!(v.size || '').trim());
    if (this.selectedColor) {
      const colorSizes = this.sizes.filter(v => !!(v.size || '').trim());
      return colorSizes.length ? colorSizes : this.sizeOnlyVariants;
    }
    return this.sizeOnlyVariants;
  }

  get hasSizes(): boolean {
    return this.variants.some(v => !!v.size?.trim());
  }

  chooseColor(color: string) {
    this.selectedColor = color;
    const currentSizes = this.sizes;
    this.colorImages.emit(currentSizes.find(v => v.images?.length)?.images || []);

    const colorHasSizes = currentSizes.some(v => !!(v.size || '').trim());
    if (!colorHasSizes) {
      const match = currentSizes[0];
      if (match && match.isAvailable && match.stockQuantity !== 0) {
        this.selectedId = match.id;
        this.selected.emit(match);
        return;
      }
    }

    this.selectedId = '';
    this.selected.emit(null);
  }

  choose(v: ProductVariant) {
    if (!v.isAvailable || v.stockQuantity === 0) return;
    if (!v.color?.trim()) {
      this.selectedColor = '';
    }
    if (v.images?.length) {
      this.colorImages.emit(v.images);
    }
    this.selectedId = v.id;
    this.selected.emit(v);
  }
}
