import { Component, ElementRef, OnDestroy, inject, input, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import { CommerceService } from '../../../core/services/commerce.service';
import { LanguageService } from '../../../core/services/language.service';
import { compressImage } from '../../../core/utils/image-compressor.util';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** رفع صورة التحويل: بتتضغط على جهاز العميل وتترفع فورًا، والطلب بياخد الرمز بس. */
@Component({
  selector: 'app-transfer-receipt',
  standalone: true,
  templateUrl: './transfer-receipt.component.html',
  styleUrl: './transfer-receipt.component.scss'
})
export class TransferReceiptComponent implements OnDestroy {
  private readonly commerce = inject(CommerceService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly lang = inject(LanguageService);

  readonly required = input(false);

  readonly token = signal('');
  readonly busy = signal(false);
  readonly error = signal('');
  readonly previewUrl = signal('');
  readonly previewBroken = signal(false);
  readonly dragging = signal(false);

  private file: File | null = null;
  private lastToken = '';
  private run = 0;
  private upload?: Subscription;

  onPick(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) this.send(file);
  }

  onDrop(event: DragEvent) {
    event.preventDefault();
    this.dragging.set(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) this.send(file);
  }

  retry() {
    if (this.file) this.send(this.file);
  }

  remove() {
    this.reset();
    this.setPreview(null);
    this.file = null;
  }

  reveal() {
    this.host.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  private async send(file: File) {
    this.reset();
    const run = this.run;
    this.file = file;
    this.setPreview(file);
    this.busy.set(true);

    // JPEG لأن سفاري مش بيعرف يصدّر WebP. لو المتصفح مقدرش يفتح الصورة (HEIC مثلًا) السيرفر بيحولها.
    const prepared = await compressImage(file, { maxWidth: 1920, maxHeight: 1920, maxBytes: 200 * 1024, mimeType: 'image/jpeg' })
      .catch(() => file);
    if (run !== this.run) return;
    if (prepared.size > MAX_UPLOAD_BYTES) {
      this.fail(this.lang.text('حجم الصورة أكبر من 10MB.', 'The image is larger than 10MB.'));
      return;
    }

    this.upload = this.commerce.uploadTransferReceipt(prepared, this.lastToken).subscribe({
      next: result => {
        this.lastToken = result.token;
        this.token.set(result.token);
        this.busy.set(false);
      },
      error: err => this.fail(err?.status === 429
        ? this.lang.text('محاولات رفع كثيرة. حاول بعد قليل.', 'Too many uploads. Please try again later.')
        : err?.error?.message || this.lang.text('تعذر رفع الصورة. تأكد من الاتصال وحاول مرة أخرى.', 'Upload failed. Check your connection and try again.'))
    });
  }

  private fail(message: string) {
    this.busy.set(false);
    this.error.set(message);
  }

  private reset() {
    this.run++;
    this.upload?.unsubscribe();
    this.token.set('');
    this.error.set('');
    this.busy.set(false);
  }

  private setPreview(file: File | null) {
    if (this.previewUrl()) URL.revokeObjectURL(this.previewUrl());
    this.previewBroken.set(false);
    this.previewUrl.set(file ? URL.createObjectURL(file) : '');
  }

  ngOnDestroy() {
    this.run++;
    this.upload?.unsubscribe();
    if (this.previewUrl()) URL.revokeObjectURL(this.previewUrl());
  }
}
