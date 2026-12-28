import { booleanAttribute,
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  ViewChild,
  computed,
  input,
  output,
  signal
} from '@angular/core';
import { CommonModule } from '@angular/common';

const AR_MONTHS = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'
];

const AR_WEEKDAYS_SHORT = ['سبت', 'أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة'];
const AR_WEEKDAYS_FULL = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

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
    </div>

    <div #portalHost class="pdi-portal" dir="rtl">
      @if (isOpen()) {
        <div class="pdi-backdrop" (click)="close()">
          <div class="pdi-modal" role="dialog" aria-modal="true" [attr.aria-label]="mode() === 'datetime' ? 'اختيار الموعد والوقت' : 'اختيار التاريخ'" (click)="$event.stopPropagation()">
            <div class="pdi-head">
              <div class="pdi-head-text">
                <h3>
                  <i class="bi" [class.bi-calendar-event]="mode() === 'datetime'" [class.bi-calendar3]="mode() === 'date'"></i>
                  {{ mode() === 'datetime' ? 'اختيار الموعد والوقت' : 'اختيار التاريخ' }}
                </h3>
                <p class="pdi-preview">{{ previewLabel() }}</p>
              </div>
              <button type="button" class="pdi-x" (click)="close()" aria-label="إغلاق">
                <i class="bi bi-x-lg"></i>
              </button>
            </div>

            <div class="pdi-body">
              <div class="pdi-quick">
                @for (q of quickDays(); track q.offset) {
                  <button type="button" class="pdi-qbtn" [class.on]="isQuickDay(q.offset)" (click)="selectQuickDay(q.offset)">{{ q.label }}</button>
                }
              </div>

              <div class="pdi-cal">
                <div class="pdi-cal-nav">
                  <button type="button" class="pdi-nav-btn" (click)="shiftMonth(-1)" aria-label="الشهر السابق">
                    <i class="bi bi-chevron-right"></i>
                  </button>
                  <span class="pdi-month-lbl">{{ monthTitle() }}</span>
                  <button type="button" class="pdi-nav-btn" (click)="shiftMonth(1)" aria-label="الشهر التالي">
                    <i class="bi bi-chevron-left"></i>
                  </button>
                </div>

                <div class="pdi-weekdays">
                  @for (w of weekdays; track w) {
                    <span>{{ w }}</span>
                  }
                </div>

                <div class="pdi-days">
                  @for (cell of calendarCells(); track $index) {
                    @if (cell === null) {
                      <span class="pdi-day-empty"></span>
                    } @else {
                      <button
                        type="button"
                        class="pdi-day"
                        [class.today]="isToday(cell)"
                        [class.on]="isSelectedDay(cell)"
                        (click)="selectDay(cell)"
                      >
                        {{ cell }}
                      </button>
                    }
                  }
                </div>
              </div>

              @if (mode() === 'datetime') {
                <div class="pdi-time">
                  <div class="pdi-time-head">
                    <span class="pdi-time-title"><i class="bi bi-clock"></i> الوقت (نظام 12 ساعة)</span>
                    <span class="pdi-time-badge" dir="ltr">{{ formattedTime12() }}</span>
                  </div>

                  <div class="pdi-period">
                    <button type="button" [class.on]="selPeriod() === 'am'" (click)="selPeriod.set('am')">صباحاً (ص)</button>
                    <button type="button" [class.on]="selPeriod() === 'pm'" (click)="selPeriod.set('pm')">مساءً (م)</button>
                  </div>

                  <div class="pdi-sub-lbl">الساعة</div>
                  <div class="pdi-grid6" dir="ltr">
                    @for (h of hours12; track h) {
                      <button type="button" class="pdi-tbtn" [class.on]="selHour12() === h" (click)="selHour12.set(h)">{{ h }}</button>
                    }
                  </div>

                  <div class="pdi-min-head">
                    <span class="pdi-sub-lbl">الدقيقة</span>
                    <div class="pdi-nudge" dir="ltr">
                      <button type="button" (click)="nudgeMinute(-1)" aria-label="إنقاص دقيقة">−1</button>
                      <span>{{ pad2(selMinute()) }}</span>
                      <button type="button" (click)="nudgeMinute(1)" aria-label="زيادة دقيقة">+1</button>
                    </div>
                  </div>
                  <div class="pdi-grid6" dir="ltr">
                    @for (m of minutesPreset; track m) {
                      <button type="button" class="pdi-tbtn" [class.on]="selMinute() === m" (click)="selMinute.set(m)">{{ pad2(m) }}</button>
                    }
                  </div>
                </div>
              }
            </div>

            <div class="pdi-foot">
              <button type="button" class="pdi-btn primary" (click)="confirm()">
                <i class="bi bi-check2-circle"></i> تأكيد
              </button>
              @if (value()) {
                <button type="button" class="pdi-btn danger-soft" (click)="clearFromModal()">مسح</button>
              }
              <button type="button" class="pdi-btn" (click)="close()">إلغاء</button>
            </div>
          </div>
        </div>
      }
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
      min-height: 42px;
      padding: 6px 13px;
      border-radius: 12px;
      border: 1.5px solid var(--al-line);
      background: var(--al-surface);
      color: var(--al-ink);
      font-size: 12.5px;
      font-weight: 700;
      cursor: pointer;
      user-select: none;
      transition: border-color 0.14s, box-shadow 0.14s;
    }
    .pdi:hover { border-color: var(--al-brand); }
    .pdi.has-val { border-color: var(--al-brand-e); background: var(--al-brand-s); }
    .pdi-ico { color: var(--al-brand-t); font-size: 14px; flex-shrink: 0; }
    .pdi-txt {
      flex: 1;
      min-width: 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      text-align: start;
      direction: rtl;
    }
    .pdi-txt.placeholder { color: var(--al-muted); font-weight: 600; }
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

    .pdi-portal {
      --pdi-primary: var(--al-brand);
      --pdi-primary-t: var(--al-brand-t);
      --pdi-primary-soft: var(--al-brand-s);
      --pdi-primary-tint: var(--al-brand-s);
      --pdi-ink: var(--al-ink);
      --pdi-ink-2: var(--al-text);
      --pdi-muted: var(--al-muted);
      --pdi-line: var(--al-line-soft);
      --pdi-line-2: var(--al-line);
      --pdi-surface: var(--al-surface);
      --pdi-surface-2: var(--al-surface-2);
      --pdi-surface-3: var(--al-track);
      font-family: 'Cairo', 'Tajawal', system-ui, 'Segoe UI', sans-serif;
    }
    .pdi-portal * { box-sizing: border-box; }
    .pdi-backdrop {
      position: fixed;
      inset: 0;
      z-index: 2900;
      background: rgba(15, 23, 42, 0.52);
      backdrop-filter: blur(2px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 12px;
      animation: pdiFade 0.16s ease;
    }
    @keyframes pdiFade { from { opacity: 0; } to { opacity: 1; } }
    @keyframes pdiPop { from { opacity: 0; transform: scale(0.96) translateY(8px); } to { opacity: 1; transform: scale(1) translateY(0); } }

    .pdi-modal {
      width: min(410px, 100%);
      max-height: calc(100dvh - 88px);
      background: var(--pdi-surface);
      border-radius: 18px;
      box-shadow: 0 24px 60px rgba(15, 23, 42, 0.28);
      border: 1px solid var(--pdi-line);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      color: var(--pdi-ink);
      animation: pdiPop 0.18s ease;
    }
    .pdi-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
      padding: 13px 16px;
      border-bottom: 1px solid var(--pdi-line);
      background: var(--pdi-surface-2);
      flex-shrink: 0;
    }
    .pdi-head-text h3 {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
      display: flex;
      align-items: center;
      gap: 7px;
      color: var(--pdi-ink);
    }
    .pdi-head-text h3 .bi { color: var(--pdi-primary-t); }
    .pdi-preview {
      margin: 3px 0 0;
      font-size: 12.5px;
      font-weight: 700;
      color: var(--pdi-primary-t);
    }
    .pdi-x {
      width: 34px;
      height: 34px;
      border-radius: 10px;
      border: 0;
      background: var(--pdi-surface-3);
      color: var(--pdi-ink-2);
      display: grid;
      place-items: center;
      cursor: pointer;
      flex-shrink: 0;
      font-size: 14px;
    }
    .pdi-x:hover { background: #e2e8f0; }

    .pdi-body {
      padding: 12px 14px;
      overflow-y: auto;
      -webkit-overflow-scrolling: touch;
      overscroll-behavior: contain;
      display: flex;
      flex-direction: column;
      gap: 11px;
      flex: 1 1 auto;
      min-height: 0;
    }

    .pdi-quick {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 7px;
    }
    .pdi-qbtn {
      font: inherit;
      min-height: 36px;
      border-radius: 10px;
      border: 1.5px solid var(--pdi-line-2);
      background: var(--pdi-surface);
      color: var(--pdi-ink-2);
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.12s;
    }
    .pdi-qbtn:hover { border-color: var(--pdi-primary); color: var(--pdi-primary-t); }
    .pdi-qbtn.on {
      background: var(--pdi-primary-tint);
      border-color: var(--pdi-primary);
      color: var(--pdi-primary-t);
    }

    .pdi-cal {
      border: 1px solid var(--pdi-line);
      border-radius: 14px;
      padding: 10px;
      background: var(--pdi-surface);
    }
    .pdi-cal-nav {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 8px;
    }
    .pdi-month-lbl {
      font-size: 14.5px;
      font-weight: 600;
      color: var(--pdi-ink);
    }
    .pdi-nav-btn {
      width: 34px;
      height: 34px;
      border-radius: 9px;
      border: 1px solid var(--pdi-line-2);
      background: var(--pdi-surface-2);
      color: var(--pdi-ink-2);
      display: grid;
      place-items: center;
      cursor: pointer;
      font-size: 14px;
    }
    .pdi-nav-btn:hover { border-color: var(--pdi-primary); color: var(--pdi-primary-t); }

    .pdi-weekdays {
      display: grid;
      grid-template-columns: repeat(7, 1fr);
      gap: 3px;
      margin-bottom: 5px;
      text-align: center;
    }
    .pdi-weekdays span {
      font-size: 11px;
      font-weight: 600;
      color: var(--pdi-muted);
      padding: 2px 0;
    }
    .pdi-days {
      display: grid;
      grid-template-columns: repeat(7, 1fr);
      gap: 4px;
    }
    .pdi-day-empty { height: 34px; }
    .pdi-day {
      font: inherit;
      height: 34px;
      border-radius: 9px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--pdi-ink);
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
      display: grid;
      place-items: center;
      transition: all 0.12s;
    }
    .pdi-day:hover { background: var(--pdi-surface-3); }
    .pdi-day.today { border-color: var(--pdi-primary); color: var(--pdi-primary-t); font-weight: 600; }
    .pdi-day.on {
      background: var(--al-grad);
      border-color: transparent;
      color: var(--al-on-brand);
      font-weight: 600;
      box-shadow: var(--al-glow);
    }

    .pdi-time {
      border: 1px solid var(--pdi-line);
      border-radius: 14px;
      padding: 10px 11px;
      background: var(--pdi-surface-2);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .pdi-time-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .pdi-time-title {
      font-size: 13px;
      font-weight: 600;
      color: var(--pdi-ink-2);
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }
    .pdi-time-title .bi { color: var(--pdi-primary-t); }
    .pdi-time-badge {
      font-size: 13.5px;
      font-weight: 600;
      color: var(--pdi-primary-t);
      background: var(--pdi-primary-soft);
      padding: 2px 10px;
      border-radius: 999px;
      unicode-bidi: isolate;
    }
    .pdi-period {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
      background: var(--pdi-surface-3);
      padding: 3px;
      border-radius: 10px;
    }
    .pdi-period button {
      font: inherit;
      min-height: 34px;
      border: 0;
      border-radius: 8px;
      background: transparent;
      color: var(--pdi-muted);
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.12s;
    }
    .pdi-period button.on {
      background: var(--pdi-surface);
      color: var(--pdi-primary-t);
      box-shadow: 0 2px 6px rgba(15, 23, 42, 0.08);
    }
    .pdi-sub-lbl {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--pdi-muted);
    }
    .pdi-min-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-top: 2px;
    }
    .pdi-nudge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      background: var(--pdi-surface);
      border: 1px solid var(--pdi-line-2);
      border-radius: 999px;
      padding: 2px 4px;
    }
    .pdi-nudge button {
      font: inherit;
      border: 0;
      background: var(--pdi-surface-3);
      color: var(--pdi-ink-2);
      font-size: 11px;
      font-weight: 600;
      border-radius: 999px;
      padding: 2px 8px;
      cursor: pointer;
    }
    .pdi-nudge button:hover { background: var(--pdi-primary-soft); color: var(--pdi-primary-t); }
    .pdi-nudge span {
      min-width: 24px;
      text-align: center;
      font-size: 12px;
      font-weight: 600;
      color: var(--pdi-ink);
    }
    .pdi-grid6 {
      display: grid;
      grid-template-columns: repeat(6, 1fr);
      gap: 5px;
    }
    .pdi-tbtn {
      font: inherit;
      min-height: 34px;
      border-radius: 9px;
      border: 1px solid var(--pdi-line-2);
      background: var(--pdi-surface);
      color: var(--pdi-ink-2);
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.1s;
    }
    .pdi-tbtn:hover { border-color: var(--pdi-primary); color: var(--pdi-primary-t); }
    .pdi-tbtn.on {
      background: var(--pdi-primary);
      border-color: var(--pdi-primary);
      color: var(--al-on-brand);
      box-shadow: var(--al-glow);
    }

    .pdi-foot {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 11px 14px;
      border-top: 1px solid var(--pdi-line);
      background: var(--pdi-surface);
      flex-shrink: 0;
    }
    .pdi-btn {
      font: inherit;
      min-height: 42px;
      padding: 8px 14px;
      border-radius: 10px;
      border: 1.5px solid var(--pdi-line-2);
      background: var(--pdi-surface);
      color: var(--pdi-ink-2);
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
    }
    .pdi-btn.primary {
      flex: 1;
      border: 0;
      background: var(--al-grad);
      color: var(--al-on-brand);
      box-shadow: var(--al-glow);
    }
    .pdi-btn.danger-soft {
      border-color: #fecaca;
      background: #fef2f2;
      color: #dc2626;
    }

    @media (max-width: 520px) {
      .pdi-modal { width: 100%; border-radius: 16px; }
      .pdi-body { padding: 10px 11px; gap: 9px; }
      .pdi-day, .pdi-day-empty { height: 32px; }
      .pdi-tbtn { min-height: 32px; font-size: 12.5px; }
    }
  `]
})
export class PosDateInputComponent implements AfterViewInit, OnDestroy {
  readonly value = input<string>('');
  readonly mode = input<'date' | 'datetime'>('date');
  readonly placeholder = input<string>('اختر التاريخ');
  /** الوقت اللي بيفتح عليه لو مفيش قيمة: أول اليوم أو آخره (لفلاتر من/إلى). */
  readonly defaultTime = input<'now' | 'start' | 'end'>('now');
  /** للفلاتر: أزرار سريعة لأيام فاتت بدل أيام جاية */
  readonly past = input(false, { transform: booleanAttribute });
  readonly valueChange = output<string>();

  readonly quickDays = computed(() => this.past()
    ? [{ offset: 0, label: 'اليوم' }, { offset: -1, label: 'أمبارح' }, { offset: -2, label: 'أول أمبارح' }]
    : [{ offset: 0, label: 'اليوم' }, { offset: 1, label: 'غداً' }, { offset: 2, label: 'بعد غد' }]);

  @ViewChild('portalHost') private readonly portalHost?: ElementRef<HTMLDivElement>;

  readonly weekdays = AR_WEEKDAYS_SHORT;
  readonly hours12 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  readonly minutesPreset = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];

  readonly isOpen = signal(false);
  readonly viewYear = signal(new Date().getFullYear());
  readonly viewMonth = signal(new Date().getMonth());
  readonly selYear = signal(new Date().getFullYear());
  readonly selMonth = signal(new Date().getMonth());
  readonly selDay = signal(new Date().getDate());
  readonly selHour12 = signal(12);
  readonly selMinute = signal(0);
  readonly selPeriod = signal<'am' | 'pm'>('pm');

  readonly pad2 = pad2;

  readonly monthTitle = computed(() => `${AR_MONTHS[this.viewMonth()]} ${this.viewYear()}`);

  readonly calendarCells = computed<(number | null)[]>(() => {
    const y = this.viewYear();
    const m = this.viewMonth();
    const first = new Date(y, m, 1);
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    // الأسبوع يبدأ بالسبت: getDay() -> السبت(6) تصبح 0، الأحد(0) تصبح 1، ... الجمعة(5) تصبح 6
    const offset = (first.getDay() + 1) % 7;
    const cells: (number | null)[] = Array(offset).fill(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    return cells;
  });

  readonly formattedTime12 = computed(() => {
    const ampm = this.selPeriod() === 'am' ? 'ص' : 'م';
    return `${pad2(this.selHour12())}:${pad2(this.selMinute())} ${ampm}`;
  });

  readonly previewLabel = computed(() => {
    const d = new Date(this.selYear(), this.selMonth(), this.selDay());
    const wd = AR_WEEKDAYS_FULL[d.getDay()] ?? '';
    const mName = AR_MONTHS[this.selMonth()] ?? '';
    if (this.mode() === 'date') {
      return `${wd} ${this.selDay()} ${mName} ${this.selYear()}`;
    }
    const ampm = this.selPeriod() === 'am' ? 'ص' : 'م';
    return `${wd} ${this.selDay()} ${mName} · ${this.selHour12()}:${pad2(this.selMinute())} ${ampm}`;
  });

  readonly displayLabel = computed(() => {
    const v = this.value();
    if (!v) return this.placeholder();
    try {
      const d = new Date(this.mode() === 'date' ? `${v}T00:00:00` : v);
      if (isNaN(d.getTime())) return v;
      const dateStr = `${d.getFullYear()}/${pad2(d.getMonth() + 1)}/${pad2(d.getDate())}`;
      if (this.mode() === 'date') return dateStr;
      let h = d.getHours();
      const ampm = h >= 12 ? 'م' : 'ص';
      h = h % 12 || 12;
      return `${dateStr} · ${h}:${pad2(d.getMinutes())} ${ampm}`;
    } catch {
      return v;
    }
  });

  ngAfterViewInit(): void {
    if (typeof document !== 'undefined' && this.portalHost?.nativeElement) {
      document.body.appendChild(this.portalHost.nativeElement);
    }
  }

  ngOnDestroy(): void {
    const el = this.portalHost?.nativeElement;
    if (el && el.parentElement) {
      el.parentElement.removeChild(el);
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.isOpen()) this.close();
  }

  openPicker(): void {
    const v = (this.value() || '').trim();
    let d: Date | null = null;
    if (v) {
      const parsed = new Date(this.mode() === 'date' ? `${v}T00:00:00` : v);
      if (!isNaN(parsed.getTime())) d = parsed;
    }
    if (!d) {
      d = new Date();
      if (this.mode() === 'datetime' && this.defaultTime() === 'start') {
        d.setHours(0, 0, 0, 0);
      } else if (this.mode() === 'datetime' && this.defaultTime() === 'end') {
        d.setHours(23, 59, 0, 0);
      } else if (this.mode() === 'datetime') {
        const rounded = Math.ceil((d.getMinutes() + 1) / 15) * 15;
        d.setSeconds(0, 0);
        if (rounded >= 60) {
          d.setHours(d.getHours() + 1, 0, 0, 0);
        } else {
          d.setMinutes(rounded, 0, 0);
        }
      }
    }

    this.selYear.set(d.getFullYear());
    this.selMonth.set(d.getMonth());
    this.selDay.set(d.getDate());
    this.viewYear.set(d.getFullYear());
    this.viewMonth.set(d.getMonth());

    if (this.mode() === 'datetime') {
      const h24 = d.getHours();
      this.selPeriod.set(h24 >= 12 ? 'pm' : 'am');
      this.selHour12.set(h24 % 12 || 12);
      this.selMinute.set(d.getMinutes());
    }

    this.isOpen.set(true);
  }

  close(): void {
    this.isOpen.set(false);
  }

  shiftMonth(delta: number): void {
    const dt = new Date(this.viewYear(), this.viewMonth() + delta, 1);
    this.viewYear.set(dt.getFullYear());
    this.viewMonth.set(dt.getMonth());
  }

  selectDay(day: number): void {
    this.selYear.set(this.viewYear());
    this.selMonth.set(this.viewMonth());
    this.selDay.set(day);
  }

  selectQuickDay(offset: number): void {
    const now = new Date();
    const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    this.selYear.set(target.getFullYear());
    this.selMonth.set(target.getMonth());
    this.selDay.set(target.getDate());
    this.viewYear.set(target.getFullYear());
    this.viewMonth.set(target.getMonth());
  }

  isQuickDay(offset: number): boolean {
    const now = new Date();
    const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    return (
      this.selYear() === target.getFullYear() &&
      this.selMonth() === target.getMonth() &&
      this.selDay() === target.getDate()
    );
  }

  isToday(day: number): boolean {
    const now = new Date();
    return (
      this.viewYear() === now.getFullYear() &&
      this.viewMonth() === now.getMonth() &&
      day === now.getDate()
    );
  }

  isSelectedDay(day: number): boolean {
    return (
      this.viewYear() === this.selYear() &&
      this.viewMonth() === this.selMonth() &&
      day === this.selDay()
    );
  }

  nudgeMinute(delta: number): void {
    const next = (this.selMinute() + delta + 60) % 60;
    this.selMinute.set(next);
  }

  confirm(): void {
    const datePart = `${this.selYear()}-${pad2(this.selMonth() + 1)}-${pad2(this.selDay())}`;
    if (this.mode() === 'date') {
      this.valueChange.emit(datePart);
      this.close();
      return;
    }
    const h12 = this.selHour12();
    const h24 = this.selPeriod() === 'am' ? (h12 === 12 ? 0 : h12) : (h12 === 12 ? 12 : h12 + 12);
    this.valueChange.emit(`${datePart}T${pad2(h24)}:${pad2(this.selMinute())}`);
    this.close();
  }

  clearFromModal(): void {
    this.valueChange.emit('');
    this.close();
  }

  clear(e: Event): void {
    e.stopPropagation();
    this.valueChange.emit('');
  }
}
