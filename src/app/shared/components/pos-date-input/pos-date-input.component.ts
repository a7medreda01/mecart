import { ChangeDetectionStrategy, Component, ElementRef, ViewChild, computed, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-pos-date-input',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pdi" [class.has-val]="!!value()" (click)="openPicker()">
      <i class="bi pdi-ico" [class.bi-calendar3]="mode() === 'date'" [class.bi-clock]="mode() === 'datetime'"></i>
      <span class="pdi-txt" [class.placeholder]="!value()">{{ displayLabel() }}</span>
      @if (value()) {
        <button type="button" class="pdi-clr" (click)="clear($event)" aria-label="مسح التاريخ">
          <i class="bi bi-x-lg"></i>
        </button>
      }
      <input
        #nativeInput
        class="pdi-native"
        [type]="mode() === 'datetime' ? 'datetime-local' : 'date'"
        [value]="value()"
        (input)="onInput($event)"
        tabindex="-1"
        aria-hidden="true"
      />
    </div>
  `,
  styles: [`
    :host { display: block; width: 100%; min-width: 0; }
    .pdi {
      position: relative;
      display: flex;
      align-items: center;
      gap: 7px;
      width: 100%;
      min-height: 38px;
      padding: 6px 10px;
      border-radius: 10px;
      border: 1.5px solid var(--line-2, #dde3ea);
      background: var(--surface, #fff);
      color: var(--ink, #0f172a);
      font-size: 12.5px;
      font-weight: 700;
      cursor: pointer;
      user-select: none;
      transition: border-color 0.14s, box-shadow 0.14s;
    }
    .pdi:hover { border-color: var(--primary, #0e8f82); }
    .pdi.has-val { border-color: #99f6e4; background: #f0fdfa; }
    .pdi-ico { color: var(--primary, #0e8f82); font-size: 14px; flex-shrink: 0; }
    .pdi-txt {
      flex: 1;
      min-width: 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      text-align: start;
      direction: rtl;
    }
    .pdi-txt.placeholder { color: var(--muted, #64748b); font-weight: 600; }
    .pdi-clr {
      width: 20px;
      height: 20px;
      border-radius: 50%;
      border: 0;
      background: rgba(15, 23, 42, 0.08);
      color: #475569;
      display: grid;
      place-items: center;
      font-size: 10px;
      padding: 0;
      flex-shrink: 0;
      cursor: pointer;
      z-index: 2;
    }
    .pdi-clr:hover { background: #fee2e2; color: #e11d48; }
    .pdi-native {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      opacity: 0;
      pointer-events: none;
      border: 0;
      padding: 0;
      margin: 0;
    }
  `]
})
export class PosDateInputComponent {
  readonly value = input<string>('');
  readonly mode = input<'date' | 'datetime'>('date');
  readonly placeholder = input<string>('اختر التاريخ');
  readonly valueChange = output<string>();

  @ViewChild('nativeInput') private readonly nativeInput?: ElementRef<HTMLInputElement>;

  readonly displayLabel = computed(() => {
    const v = this.value();
    if (!v) return this.placeholder();
    try {
      const d = new Date(this.mode() === 'date' ? `${v}T00:00:00` : v);
      if (isNaN(d.getTime())) return v;
      const dateStr = `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
      if (this.mode() === 'date') return dateStr;
      let h = d.getHours();
      const ampm = h >= 12 ? 'م' : 'ص';
      h = h % 12 || 12;
      const m = String(d.getMinutes()).padStart(2, '0');
      return `${dateStr} · ${h}:${m} ${ampm}`;
    } catch {
      return v;
    }
  });

  openPicker(): void {
    const el = this.nativeInput?.nativeElement;
    if (!el) return;
    try {
      if (typeof (el as any).showPicker === 'function') {
        (el as any).showPicker();
      } else {
        el.focus();
        el.click();
      }
    } catch {
      el.focus();
      el.click();
    }
  }

  onInput(e: Event): void {
    const v = (e.target as HTMLInputElement).value || '';
    this.valueChange.emit(v);
  }

  clear(e: Event): void {
    e.stopPropagation();
    this.valueChange.emit('');
    const el = this.nativeInput?.nativeElement;
    if (el) el.value = '';
  }
}
