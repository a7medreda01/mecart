import {
  Component,
  EventEmitter,
  HostListener,
  Input,
  OnDestroy,
  OnInit,
  Output,
  inject
} from '@angular/core';
import { SheetRef, SheetStackService } from '../../../core/services/sheet-stack.service';
import { CommonModule } from '@angular/common';
import { ImageUrlPipe } from '../../pipes/image-url.pipe';

@Component({
  selector: 'app-product-image-lightbox',
  standalone: true,
  imports: [CommonModule, ImageUrlPipe],
  template: `
    <div
      class="lightbox-backdrop"
      role="dialog"
      aria-modal="true"
      [attr.aria-label]="title || 'عرض صور المنتج'"
      (click)="onBackdropClick($event)"
    >
      <!-- Top Translucent Glass Header -->
      <header class="lightbox-topbar" (click)="$event.stopPropagation()">
        <div class="lightbox-meta">
          @if (title) {
            <span class="lightbox-title">{{ title }}</span>
          }
          @if (normalizedImages.length > 1) {
            <span class="lightbox-counter">{{ safeIndex + 1 }} / {{ normalizedImages.length }}</span>
          }
        </div>

        <div class="lightbox-controls">
          <button
            type="button"
            class="lb-btn"
            (click)="zoomOut()"
            [disabled]="scale <= 1"
            aria-label="تصغير"
            title="تصغير"
          >
            <i class="bi bi-zoom-out"></i>
          </button>

          <button
            type="button"
            class="lb-btn lb-btn-percent"
            (click)="resetZoom()"
            [class.is-active]="scale > 1"
            aria-label="إعادة ضبط التكبير"
            title="اضغط لإعادة الحجم الطبيعي"
          >
            {{ zoomPercent }}%
          </button>

          <button
            type="button"
            class="lb-btn"
            (click)="zoomIn()"
            [disabled]="scale >= maxScale"
            aria-label="تكبير"
            title="تكبير"
          >
            <i class="bi bi-zoom-in"></i>
          </button>

          <button
            type="button"
            class="lb-btn lb-btn-close"
            (click)="close.emit()"
            aria-label="إغلاق"
            title="إغلاق"
          >
            <i class="bi bi-x-lg"></i>
          </button>
        </div>
      </header>

      <!-- Main Fullscreen Stage (No White Box) -->
      <div
        class="lightbox-stage"
        dir="ltr"
        (wheel)="onWheel($event)"
        (touchstart)="onTouchStart($event)"
        (touchmove)="onTouchMove($event)"
        (touchend)="onTouchEnd()"
        (touchcancel)="onTouchEnd()"
        (pointerdown)="onPointerDown($event)"
        (pointermove)="onPointerMove($event)"
        (pointerup)="onPointerUp($event)"
        (pointercancel)="onPointerUp($event)"
      >
        <img
          [src]="currentImage | imageUrl:'product':cacheKey"
          [alt]="title"
          class="lightbox-image"
          [class.is-dragging]="isPanning"
          [class.is-zoomed]="scale > 1"
          [style.transform]="imageTransform"
          (click)="onImageClick($event)"
          (dblclick)="toggleDoubleZoom($event)"
          draggable="false"
        />

        @if (normalizedImages.length > 1) {
          <button
            type="button"
            class="lb-nav-arrow lb-arrow-left"
            (click)="prev($event)"
            aria-label="الصورة السابقة"
            title="الصورة السابقة"
          >
            <i class="bi bi-chevron-left"></i>
          </button>

          <button
            type="button"
            class="lb-nav-arrow lb-arrow-right"
            (click)="next($event)"
            aria-label="الصورة التالية"
            title="الصورة التالية"
          >
            <i class="bi bi-chevron-right"></i>
          </button>
        }
      </div>

      <!-- Bottom Thumbnail Strip -->
      @if (normalizedImages.length > 1) {
        <div class="lightbox-thumbs" dir="ltr" (click)="$event.stopPropagation()">
          @for (img of normalizedImages; track img + '-' + $index) {
            <button
              type="button"
              class="lb-thumb-btn"
              [class.active]="$index === safeIndex"
              (click)="select($index)"
              [attr.aria-label]="'صورة ' + ($index + 1)"
            >
              <img [src]="img | imageUrl:'product':cacheKey" [alt]="title" draggable="false" />
            </button>
          }
        </div>
      }
    </div>
  `,
  styles: [`
    .lightbox-backdrop {
      position: fixed;
      inset: 0;
      z-index: 99999;
      display: flex;
      flex-direction: column;
      background: rgba(7, 10, 18, 0.94);
      backdrop-filter: blur(18px);
      -webkit-backdrop-filter: blur(18px);
      color: #ffffff;
      user-select: none;
      -webkit-user-select: none;
      overscroll-behavior: none;
      animation: lbFadeIn 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    }

    @keyframes lbFadeIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    .lightbox-topbar {
      position: relative;
      z-index: 4;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: calc(12px + env(safe-area-inset-top, 0px)) 16px 12px;
      background: linear-gradient(to bottom, rgba(7, 10, 18, 0.72), transparent);
    }

    .lightbox-meta {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
      flex: 1;
    }

    .lightbox-title {
      font-size: 0.95rem;
      font-weight: 700;
      color: rgba(255, 255, 255, 0.96);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .lightbox-counter {
      flex-shrink: 0;
      font-size: 0.78rem;
      font-weight: 700;
      direction: ltr;
      padding: 4px 10px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.14);
      border: 1px solid rgba(255, 255, 255, 0.18);
      color: #ffffff;
    }

    .lightbox-controls {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }

    .lb-btn {
      width: 40px;
      height: 40px;
      border-radius: 50%;
      border: 1px solid rgba(255, 255, 255, 0.22);
      background: rgba(255, 255, 255, 0.12);
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      color: #ffffff;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 1rem;
      cursor: pointer;
      transition: transform 0.15s ease, background-color 0.15s ease, opacity 0.15s ease;

      &:hover:not(:disabled) {
        background: rgba(255, 255, 255, 0.24);
        transform: scale(1.06);
      }

      &:active:not(:disabled) {
        transform: scale(0.93);
      }

      &:disabled {
        opacity: 0.35;
        cursor: not-allowed;
      }

      &.lb-btn-percent {
        width: auto;
        min-width: 54px;
        padding: 0 11px;
        border-radius: 999px;
        font-size: 0.76rem;
        font-weight: 700;
        direction: ltr;

        &.is-active {
          background: rgba(255, 255, 255, 0.24);
          border-color: rgba(255, 255, 255, 0.45);
        }
      }

      &.lb-btn-close {
        background: rgba(239, 68, 68, 0.22);
        border-color: rgba(248, 113, 113, 0.4);

        &:hover {
          background: rgba(239, 68, 68, 0.45);
        }
      }
    }

    .lightbox-stage {
      position: relative;
      flex: 1;
      min-height: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 8px 16px;
      overflow: hidden;
      touch-action: none;
    }

    .lightbox-image {
      max-width: min(96vw, 1280px);
      max-height: 100%;
      width: auto;
      height: auto;
      object-fit: contain;
      border-radius: 12px;
      box-shadow: 0 24px 64px rgba(0, 0, 0, 0.55);
      transition: transform 0.18s cubic-bezier(0.22, 1, 0.36, 1);
      transform-origin: center center;
      cursor: zoom-in;

      &.is-zoomed {
        cursor: grab;
      }

      &.is-dragging {
        transition: none;
        cursor: grabbing;
      }
    }

    .lb-nav-arrow {
      position: absolute;
      top: 50%;
      transform: translateY(-50%);
      z-index: 3;
      width: 44px;
      height: 44px;
      border-radius: 50%;
      border: 1px solid rgba(255, 255, 255, 0.24);
      background: rgba(15, 23, 42, 0.58);
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      color: #ffffff;
      font-size: 1.2rem;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: transform 0.16s ease, background-color 0.16s ease;

      &:hover {
        background: rgba(255, 255, 255, 0.22);
        transform: translateY(-50%) scale(1.08);
      }

      &:active {
        transform: translateY(-50%) scale(0.94);
      }
    }

    .lb-arrow-left { left: 14px; }
    .lb-arrow-right { right: 14px; }

    .lightbox-thumbs {
      position: relative;
      z-index: 4;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
      padding: 10px 16px calc(14px + env(safe-area-inset-bottom, 0px));
      overflow-x: auto;
      background: linear-gradient(to top, rgba(7, 10, 18, 0.72), transparent);
      scrollbar-width: none;

      &::-webkit-scrollbar { display: none; }
    }

    .lb-thumb-btn {
      width: 54px;
      height: 54px;
      flex-shrink: 0;
      padding: 0;
      border-radius: 10px;
      overflow: hidden;
      border: 2px solid rgba(255, 255, 255, 0.24);
      background: rgba(255, 255, 255, 0.08);
      opacity: 0.65;
      cursor: pointer;
      transition: opacity 0.16s ease, transform 0.16s ease, border-color 0.16s ease;

      img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      &:hover {
        opacity: 0.92;
      }

      &.active {
        opacity: 1;
        border-color: #ffffff;
        transform: scale(1.08);
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.5);
      }
    }

    @media (max-width: 576px) {
      .lightbox-topbar {
        padding: calc(10px + env(safe-area-inset-top, 0px)) 12px 10px;
      }

      .lb-btn {
        width: 36px;
        height: 36px;
        font-size: 0.92rem;
      }

      .lb-btn.lb-btn-percent {
        min-width: 46px;
        padding: 0 9px;
        font-size: 0.72rem;
      }

      .lb-nav-arrow {
        width: 38px;
        height: 38px;
        font-size: 1rem;
      }

      .lb-arrow-left { left: 8px; }
      .lb-arrow-right { right: 8px; }

      .lb-thumb-btn {
        width: 48px;
        height: 48px;
      }
    }
  `]
})
export class ProductImageLightboxComponent implements OnInit, OnDestroy {
  @Input() images: string[] = [];
  @Input() activeIndex = 0;
  @Input() title = '';
  @Input() cacheKey?: string | number | Date;
  @Output() activeIndexChange = new EventEmitter<number>();
  @Output() close = new EventEmitter<void>();

  readonly maxScale = 3;
  scale = 1;
  panX = 0;
  panY = 0;
  isPanning = false;

  private previousBodyOverflow = '';
  private pinchStartDist = 0;
  private pinchStartScale = 1;
  private touchStartX = 0;
  private touchStartY = 0;
  private touchLastX = 0;
  private touchLastY = 0;
  private touchStartedPan = false;
  private swipeTracked = false;
  private lastTapAt = 0;
  private pointerDragging = false;
  private pointerMoved = false;
  private pointerStartX = 0;
  private pointerStartY = 0;
  private panStartX = 0;
  private panStartY = 0;

  get normalizedImages(): string[] {
    return (this.images || []).filter(Boolean);
  }

  get safeIndex(): number {
    const len = this.normalizedImages.length;
    if (len === 0) return 0;
    return ((this.activeIndex % len) + len) % len;
  }

  get currentImage(): string {
    return this.normalizedImages[this.safeIndex] || '';
  }

  get zoomPercent(): number {
    return Math.round(this.scale * 100);
  }

  get imageTransform(): string {
    return `translate3d(${this.panX}px, ${this.panY}px, 0) scale(${this.scale})`;
  }

  private readonly stack = inject(SheetStackService);
  /** زر الرجوع في الموبايل يقفل الصورة بس ويسيب المنتج مفتوح */
  private readonly sheet: SheetRef = { dismiss: () => this.close.emit(), trapTab: () => {} };

  ngOnInit(): void {
    this.stack.add(this.sheet);
    if (typeof document !== 'undefined') {
      this.previousBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
  }

  ngOnDestroy(): void {
    this.stack.remove(this.sheet);
    if (typeof document !== 'undefined') {
      document.body.style.overflow = this.previousBodyOverflow;
    }
  }

  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.close.emit();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      this.next();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      this.prev();
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      this.zoomIn();
    } else if (event.key === '-') {
      event.preventDefault();
      this.zoomOut();
    } else if (event.key === '0') {
      event.preventDefault();
      this.resetZoom();
    }
  }

  onBackdropClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    if (!target || target.classList.contains('lightbox-backdrop') || target.classList.contains('lightbox-stage')) {
      if (!this.pointerMoved) {
        this.close.emit();
      }
    }
  }

  select(index: number): void {
    this.resetZoom();
    this.activeIndex = index;
    this.activeIndexChange.emit(index);
  }

  prev(event?: Event): void {
    event?.stopPropagation();
    const len = this.normalizedImages.length;
    if (len <= 1) return;
    this.select((this.safeIndex - 1 + len) % len);
  }

  next(event?: Event): void {
    event?.stopPropagation();
    const len = this.normalizedImages.length;
    if (len <= 1) return;
    this.select((this.safeIndex + 1) % len);
  }

  zoomIn(): void {
    this.scale = Math.min(this.maxScale, +(this.scale + 0.5).toFixed(2));
    this.clampPan();
  }

  zoomOut(): void {
    this.scale = Math.max(1, +(this.scale - 0.5).toFixed(2));
    if (this.scale <= 1) {
      this.panX = 0;
      this.panY = 0;
    } else {
      this.clampPan();
    }
  }

  resetZoom(): void {
    this.scale = 1;
    this.panX = 0;
    this.panY = 0;
  }

  toggleDoubleZoom(event: Event): void {
    event.stopPropagation();
    if (this.scale > 1) {
      this.resetZoom();
    } else {
      this.scale = 2.2;
    }
  }

  onImageClick(event: Event): void {
    event.stopPropagation();
    if (this.pointerMoved) {
      this.pointerMoved = false;
      return;
    }
    const now = Date.now();
    if (now - this.lastTapAt < 280) {
      this.toggleDoubleZoom(event);
      this.lastTapAt = 0;
    } else {
      this.lastTapAt = now;
    }
  }

  onWheel(event: WheelEvent): void {
    event.preventDefault();
    const delta = event.deltaY < 0 ? 0.25 : -0.25;
    this.scale = Math.min(this.maxScale, Math.max(1, +(this.scale + delta).toFixed(2)));
    if (this.scale <= 1) {
      this.panX = 0;
      this.panY = 0;
    } else {
      this.clampPan();
    }
  }

  onPointerDown(event: PointerEvent): void {
    if (event.pointerType === 'touch' || event.button !== 0) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('button')) return;

    this.pointerStartX = event.clientX;
    this.pointerStartY = event.clientY;
    this.pointerMoved = false;

    if (this.scale > 1) {
      this.pointerDragging = true;
      this.isPanning = true;
      this.panStartX = this.panX;
      this.panStartY = this.panY;
      target?.setPointerCapture?.(event.pointerId);
    } else if (this.normalizedImages.length > 1) {
      this.pointerDragging = true;
    }
  }

  onPointerMove(event: PointerEvent): void {
    if (event.pointerType === 'touch' || !this.pointerDragging) return;
    const dx = event.clientX - this.pointerStartX;
    const dy = event.clientY - this.pointerStartY;
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
      this.pointerMoved = true;
    }

    if (this.scale > 1) {
      this.panX = this.panStartX + dx;
      this.panY = this.panStartY + dy;
      this.clampPan();
    }
  }

  onPointerUp(event: PointerEvent): void {
    if (event.pointerType === 'touch' || !this.pointerDragging) return;
    this.pointerDragging = false;
    this.isPanning = false;
    const dx = event.clientX - this.pointerStartX;
    const dy = event.clientY - this.pointerStartY;

    if (this.scale <= 1.05 && this.normalizedImages.length > 1 && Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) {
      if (dx < 0) this.next();
      else this.prev();
    }
  }

  onTouchStart(event: TouchEvent): void {
    if (event.touches.length === 2) {
      this.pinchStartDist = this.distanceBetween(event.touches[0], event.touches[1]);
      this.pinchStartScale = this.scale;
      this.swipeTracked = false;
      this.isPanning = true;
      return;
    }

    if (event.touches.length === 1) {
      const t = event.touches[0];
      this.touchStartX = t.clientX;
      this.touchStartY = t.clientY;
      this.touchLastX = t.clientX;
      this.touchLastY = t.clientY;
      this.panStartX = this.panX;
      this.panStartY = this.panY;
      this.touchStartedPan = this.scale > 1.05;
      this.swipeTracked = !this.touchStartedPan;
      this.isPanning = this.touchStartedPan;
    }
  }

  onTouchMove(event: TouchEvent): void {
    if (event.touches.length === 2 && this.pinchStartDist > 0) {
      event.preventDefault();
      const dist = this.distanceBetween(event.touches[0], event.touches[1]);
      this.scale = Math.min(this.maxScale, Math.max(1, +(this.pinchStartScale * (dist / this.pinchStartDist)).toFixed(2)));
      if (this.scale <= 1) {
        this.panX = 0;
        this.panY = 0;
      } else {
        this.clampPan();
      }
      return;
    }

    if (event.touches.length === 1) {
      const t = event.touches[0];
      this.touchLastX = t.clientX;
      this.touchLastY = t.clientY;
      if (this.touchStartedPan && this.scale > 1) {
        event.preventDefault();
        this.panX = this.panStartX + (t.clientX - this.touchStartX);
        this.panY = this.panStartY + (t.clientY - this.touchStartY);
        this.clampPan();
      }
    }
  }

  onTouchEnd(): void {
    this.isPanning = false;
    this.pinchStartDist = 0;

    if (this.swipeTracked && this.scale <= 1.05 && this.normalizedImages.length > 1) {
      const dx = this.touchLastX - this.touchStartX;
      const dy = this.touchLastY - this.touchStartY;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) {
        if (dx < 0) this.next();
        else this.prev();
      }
    }

    this.swipeTracked = false;
    this.touchStartedPan = false;
  }

  private distanceBetween(a: Touch, b: Touch): number {
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  }

  private clampPan(): void {
    if (typeof window === 'undefined') return;
    const maxOffsetX = (window.innerWidth * (this.scale - 1)) / 2 + 80;
    const maxOffsetY = (window.innerHeight * (this.scale - 1)) / 2 + 80;
    this.panX = Math.max(-maxOffsetX, Math.min(maxOffsetX, this.panX));
    this.panY = Math.max(-maxOffsetY, Math.min(maxOffsetY, this.panY));
  }
}
