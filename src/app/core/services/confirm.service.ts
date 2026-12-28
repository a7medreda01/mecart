import { Injectable, signal } from '@angular/core';

export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmText?: string;
  cancelText?: string;
  /** زر أحمر للحذف والعمليات اللي مش بترجع */
  danger?: boolean;
}

/** رسالة تأكيد واحدة لكل اللوحة. بترسمها app-confirm-dialog الموجودة في هيكل اللوحة والإعدادات. */
@Injectable({ providedIn: 'root' })
export class ConfirmService {
  readonly request = signal<ConfirmOptions | null>(null);
  private resolve: ((ok: boolean) => void) | null = null;

  ask(options: ConfirmOptions): Promise<boolean> {
    this.resolve?.(false);
    this.request.set(options);
    return new Promise(resolve => (this.resolve = resolve));
  }

  answer(ok: boolean): void {
    const resolve = this.resolve;
    this.resolve = null;
    this.request.set(null);
    resolve?.(ok);
  }
}
