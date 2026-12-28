import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  HostBinding,
  HostListener,
  Input,
  Output,
  ViewChild,
  forwardRef,
  inject
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

import { SheetDirective } from '../../directives/sheet.directive';

export interface CustomSelectOption<T = any> {
  value: T;
  label: string;
  sub?: string;
  icon?: string;
  disabled?: boolean;
}

@Component({
  selector: 'app-custom-select',
  standalone: true,
  imports: [CommonModule, SheetDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => CustomSelectComponent),
      multi: true
    }
  ],
  template: `
    <div
      class="cs-wrap"
      [class.cs-full]="fullWidth"
      [class.cs-open]="isOpen"
      [class.cs-disabled]="isDisabled"
      [class.cs-sm]="size === 'sm'"
    >
      <button
        #triggerBtn
        type="button"
        class="cs-trigger"
        [attr.aria-expanded]="isOpen"
        aria-haspopup="listbox"
        [disabled]="isDisabled"
        (click)="toggle()"
        (keydown)="onTriggerKeydown($event)"
      >
        <span class="cs-value" [class.is-placeholder]="!selectedOption">
          @if (selectedOption?.icon) {
            <i class="bi cs-opt-icon" [ngClass]="selectedOption?.icon"></i>
          }
          <span class="cs-label">{{ selectedOption ? selectedOption.label : placeholder }}</span>
        </span>
        <i class="bi bi-chevron-down cs-chevron" aria-hidden="true"></i>
      </button>

      @if (isOpen) {
        <div appSheet sheetMenu (sheetClose)="close(true)">
        <div
          #menuEl
          class="cs-menu"
          role="listbox"
          [style.top.px]="menuTop"
          [style.left.px]="menuLeft"
          [style.width.px]="menuWidth"
          [style.maxHeight.px]="menuMaxHeight"
          [class.cs-menu-up]="openUpward"
        >
          @for (opt of options; track $index) {
            <button
              type="button"
              role="option"
              class="cs-option"
              [attr.aria-selected]="isSelected(opt)"
              [class.is-selected]="isSelected(opt)"
              [class.is-active]="highlightedIndex === $index"
              [class.is-disabled]="opt.disabled"
              [disabled]="opt.disabled"
              (mouseenter)="highlightedIndex = $index"
              (click)="selectOption(opt)"
            >
              <span class="cs-option-main">
                @if (opt.icon) {
                  <i class="bi cs-opt-icon" [ngClass]="opt.icon"></i>
                }
                <span class="cs-option-text">
                  <span class="cs-option-label">{{ opt.label }}</span>
                  @if (opt.sub) {
                    <span class="cs-option-sub">{{ opt.sub }}</span>
                  }
                </span>
              </span>
              @if (isSelected(opt)) {
                <i class="bi bi-check2 cs-check" aria-hidden="true"></i>
              }
            </button>
          } @empty {
            <div class="cs-empty">لا توجد خيارات</div>
          }
        </div>
        </div>
      }
    </div>
  `,
  styles: [`
    :host {
      display: inline-block;
      max-width: 100%;
    }

    :host(.cs-full-host),
    :host([class*="w-100"]),
    :host(.cs-block) {
      display: block;
      width: 100%;
    }

    .cs-wrap {
      position: relative;
      display: inline-flex;
      max-width: 100%;
      vertical-align: middle;

      &.cs-full {
        display: flex;
        width: 100%;
      }
    }

    .cs-trigger {
      width: 100%;
      min-height: 40px;
      height: 40px;
      padding: 0.3rem 0.7rem;
      display: inline-flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      background: var(--al-surface);
      border: 1px solid var(--al-line);
      border-radius: var(--al-r-btn);
      color: var(--al-ink);
      font-size: 0.84rem;
      font-weight: 600;
      font-family: inherit;
      line-height: 1.3;
      text-align: start;
      cursor: pointer;
      transition: border-color 0.16s ease, box-shadow 0.16s ease, background-color 0.16s ease;

      &:hover:not(:disabled) {
        border-color: var(--al-line-2);
        background: var(--al-surface-2);
      }

      &:focus-visible {
        outline: none;
        border-color: var(--al-brand);
        box-shadow: 0 0 0 3px color-mix(in srgb, var(--al-brand) 12%, transparent);
      }

      &:disabled {
        opacity: 0.6;
        cursor: not-allowed;
        background: var(--al-surface-2);
      }
    }

    .cs-open .cs-trigger {
      border-color: var(--al-brand);
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--al-brand) 12%, transparent);
      background: var(--al-surface);
    }

    .cs-sm .cs-trigger {
      min-height: 36px;
      height: 36px;
      padding: 0.22rem 0.62rem;
      border-radius: 8px;
      font-size: 0.82rem;
      min-width: 108px;
    }

    .cs-value {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      min-width: 0;
      flex: 1;

      &.is-placeholder {
        color: var(--al-subtle);
        font-weight: 500;
      }
    }

    .cs-label {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .cs-opt-icon {
      font-size: 0.92rem;
      color: var(--al-muted);
      flex-shrink: 0;
    }

    .cs-chevron {
      font-size: 0.72rem;
      color: var(--al-muted);
      flex-shrink: 0;
      transition: transform 0.18s ease, color 0.18s ease;
    }

    .cs-open .cs-chevron {
      transform: rotate(180deg);
      color: var(--al-brand-t);
    }

    .cs-menu {
      position: fixed;
      z-index: 2050;
      background: var(--al-surface);
      border: 1px solid var(--al-line);
      border-radius: 12px;
      padding: 0.3rem;
      box-shadow: var(--al-shadow-pop);
      overflow-y: auto;
      overscroll-behavior: contain;
      animation: csMenuIn 0.14s cubic-bezier(0.16, 1, 0.3, 1);
      transform-origin: top center;

      &.cs-menu-up {
        transform-origin: bottom center;
        animation-name: csMenuInUp;
      }
    }

    .cs-option {
      width: 100%;
      border: 0;
      background: transparent;
      border-radius: 8px;
      padding: 0.5rem 0.68rem;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.6rem;
      color: var(--al-ink);
      font-family: inherit;
      text-align: start;
      cursor: pointer;
      transition: background-color 0.12s ease, color 0.12s ease;

      &:hover:not(:disabled),
      &.is-active:not(:disabled) {
        background: var(--al-surface-2);
      }

      &.is-selected {
        background: var(--al-brand-s);
        color: var(--al-brand-t);

        &:hover:not(:disabled),
        &.is-active:not(:disabled) {
          background: var(--al-brand-s);
        }

        .cs-opt-icon {
          color: var(--al-brand-t);
        }

        .cs-option-sub {
          color: var(--al-brand-t);
        }
      }

      &.is-disabled,
      &:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }
    }

    .cs-option-main {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      min-width: 0;
    }

    .cs-option-text {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    .cs-option-label {
      font-size: 0.85rem;
      font-weight: 700;
      line-height: 1.3;
    }

    .cs-option-sub {
      font-size: 0.72rem;
      font-weight: 500;
      color: var(--al-muted);
      line-height: 1.3;
      margin-top: 1px;
    }

    .cs-check {
      font-size: 1rem;
      color: var(--al-brand-t);
      flex-shrink: 0;
    }

    .cs-empty {
      padding: 0.6rem 0.75rem;
      font-size: 0.82rem;
      color: var(--al-subtle);
      text-align: center;
    }

    @keyframes csMenuIn {
      from {
        opacity: 0;
        transform: translateY(-4px) scale(0.98);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }

    @keyframes csMenuInUp {
      from {
        opacity: 0;
        transform: translateY(4px) scale(0.98);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }
  `]
})
export class CustomSelectComponent implements ControlValueAccessor {
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly cdr = inject(ChangeDetectorRef);

  @ViewChild('triggerBtn') private triggerBtn?: ElementRef<HTMLButtonElement>;
  @ViewChild('menuEl') private menuEl?: ElementRef<HTMLDivElement>;

  @Input() options: CustomSelectOption[] = [];
  @Input() placeholder = 'اختر...';
  @Input() size: 'sm' | 'md' = 'md';
  @Input() fullWidth = true;
  @HostBinding('class.cs-full-host') get isFullHost(): boolean {
    return this.fullWidth;
  }
  @Input() minMenuWidth = 0;

  private _disabled = false;
  @Input() set disabled(val: boolean) {
    this._disabled = !!val;
    if (this._disabled && this.isOpen) {
      this.close();
    }
    this.cdr.markForCheck();
  }
  get isDisabled(): boolean {
    return this._disabled || this.cvaDisabled;
  }

  @Output() valueChange = new EventEmitter<any>();

  private cvaDisabled = false;
  value: any = null;
  isOpen = false;
  highlightedIndex = -1;

  menuTop = 0;
  menuLeft = 0;
  menuWidth = 0;
  menuMaxHeight = 260;
  openUpward = false;

  private onChange: (val: any) => void = () => {};
  private onTouched: () => void = () => {};

  get selectedOption(): CustomSelectOption | undefined {
    return this.options.find(o => o.value === this.value);
  }

  isSelected(opt: CustomSelectOption): boolean {
    return opt.value === this.value;
  }

  writeValue(val: any): void {
    this.value = val;
    this.cdr.markForCheck();
  }

  registerOnChange(fn: (val: any) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.cvaDisabled = isDisabled;
    if (isDisabled && this.isOpen) {
      this.close();
    }
    this.cdr.markForCheck();
  }

  toggle(): void {
    if (this.isDisabled) return;
    if (this.isOpen) {
      this.close();
    } else {
      this.open();
    }
  }

  open(): void {
    if (this.isDisabled || typeof window === 'undefined') return;
    this.computeMenuPosition();
    this.isOpen = true;
    const selectedIdx = this.options.findIndex(o => o.value === this.value);
    this.highlightedIndex = selectedIdx >= 0 ? selectedIdx : this.firstEnabledIndex();
    this.cdr.markForCheck();
  }

  close(returnFocus = false): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.highlightedIndex = -1;
    this.onTouched();
    this.cdr.markForCheck();
    if (returnFocus) {
      this.triggerBtn?.nativeElement.focus();
    }
  }

  selectOption(opt: CustomSelectOption): void {
    if (opt.disabled) return;
    this.value = opt.value;
    this.onChange(opt.value);
    this.valueChange.emit(opt.value);
    this.close(true);
  }

  onTriggerKeydown(event: KeyboardEvent): void {
    if (this.isDisabled) return;
    const key = event.key;

    if (key === 'Escape' && this.isOpen) {
      event.preventDefault();
      event.stopPropagation();
      this.close(true);
      return;
    }

    if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault();
      if (!this.isOpen) {
        this.open();
        return;
      }
      this.moveHighlight(key === 'ArrowDown' ? 1 : -1);
      return;
    }

    if (key === 'Enter' || key === ' ') {
      event.preventDefault();
      if (!this.isOpen) {
        this.open();
        return;
      }
      const opt = this.options[this.highlightedIndex];
      if (opt && !opt.disabled) {
        this.selectOption(opt);
      } else {
        this.close(true);
      }
    }
  }

  @HostListener('document:mousedown', ['$event'])
  onDocumentMouseDown(event: MouseEvent): void {
    if (!this.isOpen) return;
    const target = event.target as Node | null;
    // على الموبايل القائمة بتبقى بره العنصر
    if (target && !this.host.nativeElement.contains(target) && !(target as Element).closest?.('.al-sheet-menu')) {
      this.close();
    }
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    if (this.isOpen) {
      this.close();
    }
  }

  @HostListener('window:scroll', ['$event'])
  onWindowScroll(event: Event): void {
    if (!this.isOpen) return;
    const target = event.target as Node | null;
    if (target && this.menuEl?.nativeElement.contains(target)) {
      return;
    }
    this.close();
  }

  private computeMenuPosition(): void {
    const el = this.triggerBtn?.nativeElement;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    const gap = 6;
    const viewportPad = 8;
    const maxAllowed = 260;

    const hasSubs = this.options.some(o => !!o.sub);
    const estRowHeight = hasSubs ? 50 : 38;
    const estMenuHeight = Math.min(
      maxAllowed,
      Math.max(48, this.options.length * estRowHeight + 12)
    );

    const spaceBelow = window.innerHeight - rect.bottom - viewportPad;
    const spaceAbove = rect.top - viewportPad;

    this.openUpward = spaceBelow < estMenuHeight && spaceAbove > spaceBelow;
    if (this.openUpward) {
      this.menuMaxHeight = Math.max(120, Math.min(maxAllowed, spaceAbove - gap));
      const actualH = Math.min(estMenuHeight, this.menuMaxHeight);
      this.menuTop = Math.max(viewportPad, rect.top - actualH - gap);
    } else {
      this.menuMaxHeight = Math.max(120, Math.min(maxAllowed, spaceBelow - gap));
      this.menuTop = rect.bottom + gap;
    }

    const desiredWidth = Math.max(rect.width, this.minMenuWidth || 0);
    const clampedWidth = Math.min(desiredWidth, window.innerWidth - viewportPad * 2);
    this.menuWidth = clampedWidth;

    const isRtl = getComputedStyle(el).direction === 'rtl';
    let left = isRtl ? rect.right - clampedWidth : rect.left;
    if (left + clampedWidth > window.innerWidth - viewportPad) {
      left = window.innerWidth - clampedWidth - viewportPad;
    }
    if (left < viewportPad) {
      left = viewportPad;
    }
    this.menuLeft = left;
  }

  private firstEnabledIndex(): number {
    return this.options.findIndex(o => !o.disabled);
  }

  private moveHighlight(step: 1 | -1): void {
    const len = this.options.length;
    if (len === 0) return;
    let idx = this.highlightedIndex;
    for (let i = 0; i < len; i++) {
      idx = (idx + step + len) % len;
      if (!this.options[idx].disabled) {
        this.highlightedIndex = idx;
        this.cdr.markForCheck();
        return;
      }
    }
  }
}
