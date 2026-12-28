import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ConfirmService } from '../../../core/services/confirm.service';
import { SheetDirective } from '../../directives/sheet.directive';

@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  imports: [SheetDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (confirm.request(); as r) {
      <div appSheet [sheetAsk]="false" (sheetClose)="confirm.answer(false)">
        <div class="al-confirm" style="--sheet-w: 400px">
          <span class="al-confirm-ico" [class.danger]="r.danger" aria-hidden="true">
            <i class="bi" [class.bi-trash3]="r.danger && isDelete(r.title)" [class.bi-exclamation-triangle]="r.danger && !isDelete(r.title)" [class.bi-question-lg]="!r.danger"></i>
          </span>
          <h3>{{ r.title }}</h3>
          @if (r.message) { <p>{{ r.message }}</p> }
          <div class="al-confirm-actions">
            <button type="button" class="al-confirm-btn" (click)="confirm.answer(false)">{{ r.cancelText || 'إلغاء' }}</button>
            <button type="button" class="al-confirm-btn main" [class.danger]="r.danger" (click)="confirm.answer(true)">{{ r.confirmText || 'تأكيد' }}</button>
          </div>
        </div>
      </div>
    }
  `
})
export class ConfirmDialogComponent {
  readonly confirm = inject(ConfirmService);

  isDelete(title: string): boolean {
    return /حذف|تحذف|مسح|تمسح|تشيل/.test(title);
  }
}
