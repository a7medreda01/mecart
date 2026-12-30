import { Injectable, inject } from '@angular/core';
import { NavigationStart, Router } from '@angular/router';
import { setPopStateHandler } from '../utils/popstate-guard.util';

export interface SheetRef {
  dismiss(): void;
  trapTab(event: KeyboardEvent): void;
}

/**
 * ترتيب النوافذ المفتوحة فوق بعض: Escape وزر الرجوع في الموبايل يقفلوا اللي فوق بس.
 * زر الرجوع شغال بخطوة واحدة وهمية في الـhistory طول ما فيه نافذة مفتوحة.
 */
@Injectable({ providedIn: 'root' })
export class SheetStackService {
  private readonly router = inject(Router);
  private readonly stack: SheetRef[] = [];
  private pushed = false;
  private unwinding = false;

  constructor() {
    if (typeof window === 'undefined') return;
    setPopStateHandler(this.onPopState);
    document.addEventListener('keydown', this.onKeydown);
    this.router.events.subscribe(event => {
      if (event instanceof NavigationStart && event.navigationTrigger === 'imperative') this.replaceDummyEntry();
    });
  }

  /** رابط اتفتح من جوه نافذة: الصفحة الجديدة تاخد مكان الخطوة الوهمية، بدل ما نرجع خطوة والصفحة بتتغير */
  private replaceDummyEntry(): void {
    if (!this.pushed || this.unwinding || !history.state?.alSheet) return;
    const navigation = this.router.getCurrentNavigation();
    if (!navigation) return;
    navigation.extras.replaceUrl = true;
    this.pushed = false;
  }

  /** بيرجّع رقم الطبقة عشان النافذة الأحدث تبقى فوق */
  add(ref: SheetRef): number {
    this.stack.push(ref);
    setTimeout(this.syncHistory);
    return this.stack.length;
  }

  remove(ref: SheetRef): void {
    const index = this.stack.indexOf(ref);
    if (index >= 0) this.stack.splice(index, 1);
    setTimeout(this.syncHistory);
  }

  private readonly syncHistory = (): void => {
    if (this.unwinding) return;
    if (this.stack.length && !this.pushed) {
      if (!window.matchMedia('(max-width: 900px), (pointer: coarse)').matches) return;
      history.pushState({ ...history.state, alSheet: true }, '');
      this.pushed = true;
    } else if (!this.stack.length && this.pushed) {
      this.pushed = false;
      if (!history.state?.alSheet) return;
      this.unwinding = true;
      history.back();
      setTimeout(() => (this.unwinding = false), 600);
    }
  };

  private readonly onPopState = (event: PopStateEvent): void => {
    const samePage = this.router.url === location.pathname + location.search + location.hash;
    const ours = this.unwinding || this.pushed || !!event.state?.alSheet;
    const wasOpen = this.pushed;
    const wasUnwinding = this.unwinding;
    this.pushed = this.unwinding = false;
    if (!samePage || !ours) return;
    event.stopImmediatePropagation();
    if (wasOpen && !wasUnwinding) this.stack.at(-1)?.dismiss();
    setTimeout(this.syncHistory);
  };

  private readonly onKeydown = (event: KeyboardEvent): void => {
    const top = this.stack.at(-1);
    if (!top || event.defaultPrevented) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      top.dismiss();
    } else if (event.key === 'Tab') {
      top.trapTab(event);
    }
  };
}
