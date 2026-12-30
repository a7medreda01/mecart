import { AfterViewInit, Directive, ElementRef, EventEmitter, OnDestroy, Output, inject } from '@angular/core';
import { SheetRef, SheetStackService } from '../../core/services/sheet-stack.service';

// A single stack coordinates nested dialogs and restores page scrolling only after the last closes.
const openDialogs: HTMLElement[] = [];
let previousOverflow = '';
let previousRootOverflow = '';
let previousPosition = '';
let previousTop = '';
let previousWidth = '';
let lockedScrollY = 0;
@Directive({ selector: '[appStoreDialog]', standalone: true, host: { role: 'dialog', 'aria-modal': 'true', tabindex: '-1' } })
export class StoreDialogDirective implements AfterViewInit, OnDestroy, SheetRef {
  private readonly stack = inject(SheetStackService);
  private destroyed = false;
  private readonly element: HTMLElement = inject(ElementRef).nativeElement;
  private returnFocus: HTMLElement | null = null;
  private focusTimer?: ReturnType<typeof setTimeout>;
  @Output() dialogDismiss = new EventEmitter<void>();
  ngAfterViewInit() {
    if (typeof document === 'undefined') return;
    this.returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!openDialogs.length) {
      lockedScrollY = window.scrollY;
      previousOverflow = document.body.style.overflow;
      previousRootOverflow = document.documentElement.style.overflow;
      previousPosition = document.body.style.position;
      previousTop = document.body.style.top;
      previousWidth = document.body.style.width;
      document.documentElement.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';
      document.body.style.position = 'fixed';
      document.body.style.top = '-' + lockedScrollY + 'px';
      document.body.style.width = '100%';
    }
    openDialogs.push(this.element);
    this.stack.add(this);
    this.focusTimer = setTimeout(() => { if (this.element.isConnected) (this.controls()[0] || this.element).focus({ preventScroll: true }); });
  }
  private controls() {
    return Array.from(this.element.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')).filter(el => el.getClientRects().length && el.getAttribute('aria-hidden') !== 'true');
  }
  /** Escape أو زر الرجوع. بنخرج من الترتيب فورًا لأن النافذة بتفضل ظاهرة لحد ما حركة القفل تخلص. */
  dismiss() {
    this.stack.remove(this);
    this.dialogDismiss.emit();
    // الصفحة ممكن ترفض القفل (مثلًا أثناء إرسال الطلب)
    setTimeout(() => { if (this.element.isConnected && !this.destroyed) this.stack.add(this); }, 500);
  }
  trapTab(event: KeyboardEvent) {
    const controls = this.controls(), first = controls[0], last = controls.at(-1);
    if (!first) { event.preventDefault(); this.element.focus(); return; }
    if (event.shiftKey && (document.activeElement === first || !this.element.contains(document.activeElement))) { event.preventDefault(); last!.focus(); }
    else if (!event.shiftKey && (document.activeElement === last || !this.element.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
  }
  ngOnDestroy() {
    if (typeof document === 'undefined') return;
    clearTimeout(this.focusTimer);
    this.destroyed = true;
    this.stack.remove(this);
    const index = openDialogs.indexOf(this.element); if (index >= 0) openDialogs.splice(index, 1);
    if (!openDialogs.length) {
      document.body.style.overflow = previousOverflow;
      document.body.style.position = previousPosition;
      document.body.style.top = previousTop;
      document.body.style.width = previousWidth;
      document.documentElement.style.overflow = previousRootOverflow;
      window.scrollTo({ top: lockedScrollY, behavior: 'instant' });
    }
    if (this.returnFocus?.isConnected) this.returnFocus.focus({ preventScroll: true });
  }
}
