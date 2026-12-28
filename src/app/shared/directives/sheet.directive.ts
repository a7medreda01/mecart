import { AfterViewInit, Directive, ElementRef, OnDestroy, booleanAttribute, effect, inject, input, output } from '@angular/core';
import { ConfirmService } from '../../core/services/confirm.service';
import { SheetRef, SheetStackService } from '../../core/services/sheet-stack.service';

/** يقفل لو السحب عدّى 85px، أو 42px بحركة سريعة */
export const shouldSwipeClose = (distance: number, elapsedMs: number): boolean =>
  distance > 85 || (distance > 42 && elapsedMs < 280);

const HEAD = '.modal-header, .dropdown-head, .acct-head, .sheet-head, .assign-head';
const NO_SWIPE = 'input, textarea, select, [contenteditable="true"], .no-swipe, .drag-handle, .leaflet-container';
const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

let nextTitleId = 0;

/**
 * بتتحط على خلفية النافذة، وأول عنصر جواها هو النافذة نفسها.
 * على الموبايل بتطلع من تحت وتقفل بالسحب، وعلى الكمبيوتر في النص. الشكل في styles/_admin-sheet.scss.
 */
@Directive({
  selector: '[appSheet]',
  standalone: true,
  host: {
    class: 'al-sheet',
    '[class.al-sheet-menu]': 'sheetMenu()',
    '(pointerdown)': 'onPointerDown($event)',
    '(click)': 'onClick($event)'
  }
})
export class SheetDirective implements AfterViewInit, OnDestroy, SheetRef {
  /** قائمة منسدلة: على الكمبيوتر تفضل قائمة عادية، وعلى الموبايل تبقى نافذة من تحت */
  readonly sheetMenu = input(false, { transform: booleanAttribute });
  /** أثناء الحفظ مفيش إغلاق */
  readonly sheetBusy = input<boolean>(false);
  /** يسأل قبل ما يقفل لو فيه بيانات متحفظتش */
  readonly sheetAsk = input<boolean>(true);
  /** رسالة تظهر دايمًا قبل الإغلاق، لبيانات مش هتتعرض تاني */
  readonly sheetWarn = input<string>('');
  /** بيانات النموذج، عشان نلاحظ التغيير اللي بيحصل بأزرار مش بكتابة */
  readonly sheetModel = input<unknown>(undefined);
  /** لما يتغير (مثلًا بعد حفظ والنافذة لسه مفتوحة) نبدأ حساب التغييرات من جديد */
  readonly sheetKey = input<unknown>(undefined);
  readonly sheetClose = output<void>();

  protected readonly host: HTMLElement = inject(ElementRef).nativeElement;
  protected pressedBackdrop = false;
  private readonly confirm = inject(ConfirmService);
  private readonly stack = inject(SheetStackService);
  private panel!: HTMLElement;
  private returnFocus: HTMLElement | null = null;
  private typed = false;
  private snapshot: string | undefined;
  private asking = false;
  private closing = false;

  private startX = 0;
  private startY = 0;
  private startedAt = 0;
  private offset = 0;
  private phase: 'idle' | 'maybe' | 'drag' = 'idle';

  constructor() {
    effect(() => {
      this.sheetKey();
      this.typed = false;
      this.snapshot = undefined;
    });
  }

  ngAfterViewInit(): void {
    this.panel = this.host.firstElementChild as HTMLElement;
    this.panel.classList.add('al-sheet-panel');
    const isMenu = this.sheetMenu();

    // القوائم جوه شريط أو كارت بيقصّها، فعلى الموبايل بتتنقل لأول اللوحة
    if (isMenu && window.matchMedia('(max-width: 640px)').matches) {
      (this.host.closest('.admin-wrapper, .studio-shell') ?? document.body).appendChild(this.host);
    }
    this.host.style.zIndex = String(2050 + this.stack.add(this) * 2);

    this.host.addEventListener('touchstart', this.onTouchStart, { passive: true });
    this.host.addEventListener('touchmove', this.onTouchMove, { passive: false });
    this.host.addEventListener('touchend', this.onTouchEnd, { passive: true });
    this.host.addEventListener('touchcancel', this.onTouchCancel, { passive: true });
    this.host.addEventListener('click', this.onCloseButton, true);
    if (isMenu) return;

    this.panel.addEventListener('input', this.onTyped);
    this.panel.addEventListener('change', this.onTyped);
    this.panel.addEventListener('focusin', this.selectZero);
    this.panel.addEventListener('pointerdown', this.takeSnapshot, true);
    this.panel.addEventListener('keydown', this.takeSnapshot, true);

    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-modal', 'true');
    this.panel.tabIndex = -1;
    const title = this.panel.querySelector<HTMLElement>('h1, h2, h3, h4');
    if (title && !this.panel.hasAttribute('aria-label') && !this.panel.hasAttribute('aria-labelledby')) {
      title.id ||= `al-sheet-title-${++nextTitleId}`;
      this.panel.setAttribute('aria-labelledby', title.id);
    }
    this.returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!this.panel.contains(document.activeElement)) this.panel.focus({ preventScroll: true });
  }

  ngOnDestroy(): void {
    this.stack.remove(this);
    if (this.returnFocus?.isConnected) this.returnFocus.focus({ preventScroll: true });
  }

  /** إغلاق من الخلفية أو السحب أو ✕ أو Escape أو زر الرجوع. زر إلغاء بيقفل من الصفحة نفسها. */
  async dismiss(fromSwipe = false): Promise<void> {
    if (this.closing || this.asking) return;
    if (this.sheetBusy()) return this.settle();
    const warning = this.sheetWarn();
    if (warning || (this.sheetAsk() && this.isDirty())) {
      this.settle();
      this.asking = true;
      const ok = await this.confirm.ask(warning
        ? { title: 'تقفل النافذة؟', message: warning, confirmText: 'اقفل', cancelText: 'ارجع' }
        : { title: 'تقفل من غير حفظ؟', message: 'التعديلات اللي عملتها هنا هتضيع.', confirmText: 'اقفل من غير حفظ', cancelText: 'كمّل تعديل', danger: true });
      this.asking = false;
      if (!ok || !this.host.isConnected) return;
    }
    if (!fromSwipe || this.offset === 0) return this.sheetClose.emit();

    this.closing = true;
    this.panel.style.transition = 'transform 0.2s ease-out';
    this.panel.style.transform = 'translateY(110vh)';
    this.host.style.transition = 'background-color 0.2s ease-out';
    this.host.style.setProperty('--al-dim', '0');
    setTimeout(() => {
      this.closing = false;
      this.sheetClose.emit();
      // لو الصفحة رفضت الإغلاق نرجّع النافذة مكانها
      setTimeout(() => this.host.isConnected && this.settle(), 60);
    }, 190);
  }

  trapTab(event: KeyboardEvent): void {
    if (this.sheetMenu()) return;
    const items = Array.from(this.panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(el => el.getClientRects().length);
    const first = items[0];
    const last = items.at(-1);
    if (!first || !last) return event.preventDefault();
    const active = document.activeElement;
    const outside = !this.panel.contains(active) || active === this.panel;
    if (event.shiftKey ? active === first || outside : active === last || !this.panel.contains(active)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }

  // لازم دالة مابترجعش قيمة: لو الحدث رجّع false، Angular بيلغي الضغطة والخانات مابتاخدش التركيز
  protected onPointerDown(event: PointerEvent): void {
    this.pressedBackdrop = event.target === this.host;
  }

  protected onClick(event: MouseEvent): void {
    // تحديد نص بينتهي بره النافذة مش ضغطة على الخلفية
    if (event.target === this.host && this.pressedBackdrop) this.dismiss();
  }

  // ✕ بتمشي في نفس الطريق عشان تسأل عن البيانات اللي متحفظتش
  private readonly onCloseButton = (event: MouseEvent): void => {
    const button = (event.target as HTMLElement).closest('.sheet-x');
    if (!button || button.closest('.al-sheet') !== this.host) return;
    event.stopPropagation();
    this.dismiss();
  };

  private readonly onTyped = (event: Event): void => {
    if (!(event.target as HTMLElement).closest('[type="search"], [readonly], .no-dirty')) this.typed = true;
  };

  // خانة رقم فيها 0: نحدده عشان الكتابة تحل مكانه بدل ما تبقى 085
  private readonly selectZero = (event: Event): void => {
    const field = event.target as HTMLInputElement;
    if (field.type === 'number' && field.value === '0') setTimeout(() => document.activeElement === field && field.select());
  };

  private readonly takeSnapshot = (): void => {
    this.snapshot ??= this.serialize();
  };

  private serialize(): string | undefined {
    try {
      return JSON.stringify(this.sheetModel());
    } catch {
      return undefined;
    }
  }

  private isDirty(): boolean {
    return this.typed || (this.snapshot !== undefined && this.snapshot !== this.serialize());
  }

  // ===== السحب =====
  private readonly onTouchStart = (event: TouchEvent): void => {
    this.phase = 'idle';
    const target = event.target as HTMLElement;
    if (event.touches.length !== 1 || this.closing || target.closest('.al-sheet') !== this.host) return;
    if (!this.panel.contains(target) || target.closest(NO_SWIPE)) return;
    if (this.sheetMenu() && !window.matchMedia('(max-width: 640px)').matches) return;
    if (!target.closest(HEAD) && !this.isScrolledToTop(target)) return;
    this.startX = event.touches[0].clientX;
    this.startY = event.touches[0].clientY;
    this.startedAt = Date.now();
    this.offset = 0;
    this.phase = 'maybe';
  };

  private isScrolledToTop(target: HTMLElement): boolean {
    for (let el: HTMLElement | null = target; el && el !== this.host; el = el.parentElement) {
      if (el.scrollTop > 1) return false;
    }
    return true;
  }

  private readonly onTouchMove = (event: TouchEvent): void => {
    if (this.phase === 'idle') return;
    if (event.touches.length !== 1) return this.onTouchCancel();
    const dy = event.touches[0].clientY - this.startY;
    const dx = Math.abs(event.touches[0].clientX - this.startX);
    if (this.phase === 'maybe') {
      if (dx > 12 && dx * 1.25 > dy || dy < -6) {
        this.phase = 'idle';
        return;
      }
      if (dy > 0 && dy >= dx && event.cancelable) event.preventDefault();
      if (dy <= 10 || dy <= dx * 1.25) return;
      this.phase = 'drag';
      this.panel.style.transition = this.panel.style.animation = 'none';
      this.host.style.transition = this.host.style.animation = 'none';
    }
    if (event.cancelable) event.preventDefault();
    this.offset = Math.max(0, dy);
    const shown = this.sheetBusy() ? this.offset * 0.15 : this.offset;
    this.panel.style.transform = `translateY(${shown}px)`;
    this.host.style.setProperty('--al-dim', String(Math.max(0.3, 1 - shown / 420)));
  };

  private readonly onTouchEnd = (): void => {
    const wasDragging = this.phase === 'drag';
    this.phase = 'idle';
    if (!wasDragging) return;
    if (shouldSwipeClose(this.offset, Date.now() - this.startedAt)) this.dismiss(true);
    else this.settle();
  };

  private readonly onTouchCancel = (): void => {
    if (this.phase === 'drag') this.settle();
    this.phase = 'idle';
  };

  private settle(): void {
    if (!this.panel.style.transform) return;
    this.offset = 0;
    this.panel.style.transition = 'transform 0.2s ease-out';
    this.panel.style.transform = 'translateY(0)';
    this.host.style.removeProperty('--al-dim');
    // لازم يتشال بالكامل: أي transform بيغيّر مكان القوائم الثابتة اللي جوه النافذة
    setTimeout(() => {
      if (this.phase !== 'drag' && !this.closing) this.panel.style.transform = this.panel.style.transition = '';
    }, 210);
  }
}
