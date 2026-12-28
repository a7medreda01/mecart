import { Directive, ElementRef, OnDestroy, OnInit, inject, input, output } from '@angular/core';
import { shouldSwipeClose } from './sheet.directive';

/** سحب القائمة الجانبية ناحية اليمين (مكانها) عشان تقفل على الموبايل. مفيش أي تغيير في شكلها. */
@Directive({ selector: '[appSwipeAside]', standalone: true })
export class SwipeAsideDirective implements OnInit, OnDestroy {
  /** القائمة مفتوحة؟ على الكمبيوتر دايمًا false لأنها ثابتة */
  readonly appSwipeAside = input<boolean>(false);
  readonly swipeClosed = output<void>();

  private readonly el: HTMLElement = inject(ElementRef).nativeElement;
  private startX = 0;
  private startY = 0;
  private startedAt = 0;
  private offset = 0;
  private phase: 'idle' | 'maybe' | 'drag' = 'idle';

  ngOnInit(): void {
    this.el.addEventListener('touchstart', this.onStart, { passive: true });
    this.el.addEventListener('touchmove', this.onMove, { passive: false });
    this.el.addEventListener('touchend', this.onEnd, { passive: true });
    this.el.addEventListener('touchcancel', this.onCancel, { passive: true });
  }

  ngOnDestroy(): void {
    this.el.removeEventListener('touchstart', this.onStart);
    this.el.removeEventListener('touchmove', this.onMove);
    this.el.removeEventListener('touchend', this.onEnd);
    this.el.removeEventListener('touchcancel', this.onCancel);
  }

  private readonly onStart = (event: TouchEvent): void => {
    this.phase = 'idle';
    if (!this.appSwipeAside() || event.touches.length !== 1) return;
    if ((event.target as HTMLElement).closest('input, textarea, select')) return;
    this.startX = event.touches[0].clientX;
    this.startY = event.touches[0].clientY;
    this.startedAt = Date.now();
    this.offset = 0;
    this.phase = 'maybe';
  };

  private readonly onMove = (event: TouchEvent): void => {
    if (this.phase === 'idle') return;
    const dx = event.touches[0].clientX - this.startX;
    const dy = Math.abs(event.touches[0].clientY - this.startY);
    if (this.phase === 'maybe') {
      if (dy > 12 && dy * 1.25 > dx || dx < -12) {
        this.phase = 'idle';
        return;
      }
      if (dx > 0 && dx >= dy && event.cancelable) event.preventDefault();
      if (dx <= 10 || dx <= dy * 1.25) return;
      this.phase = 'drag';
      this.el.style.transition = 'none';
    }
    if (event.cancelable) event.preventDefault();
    this.offset = Math.max(0, dx);
    this.el.style.transform = `translateX(${this.offset}px)`;
  };

  private readonly onEnd = (): void => {
    const wasDragging = this.phase === 'drag';
    this.phase = 'idle';
    if (!wasDragging) return;
    const close = shouldSwipeClose(this.offset, Date.now() - this.startedAt);
    this.el.style.transition = 'transform 0.18s ease-out';
    this.el.style.transform = close ? 'translateX(100%)' : 'translateX(0)';
    setTimeout(() => {
      if (close) this.swipeClosed.emit();
      // بعد ما الصفحة تشيل class الفتح نسيب الـCSS الأصلي يتحكم
      setTimeout(() => (this.el.style.transform = this.el.style.transition = ''), 60);
    }, 180);
  };

  private readonly onCancel = (): void => {
    if (this.phase === 'drag') this.offset = 0;
    this.onEnd();
  };
}
