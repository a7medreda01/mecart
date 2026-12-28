import { ChangeDetectionStrategy, Component, EventEmitter, Output, inject, signal } from '@angular/core';
import { ApiService } from '../../../core/services/api.service';
import { NotificationService } from '../../../core/services/notification.service';
import { StoreTheme } from '../../../core/models/store-theme';
import { ThemeCoverComponent } from '../../../shared/components/theme-cover/theme-cover.component';
import { ConfirmService } from '../../../core/services/confirm.service';

interface Library { applied: string | null; saved: string[]; themes: StoreTheme[]; }

@Component({
  selector: 'app-theme-library',
  standalone: true,
  imports: [ThemeCoverComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="settings-card library">
      <div class="head">
        <h3><i class="bi bi-brush text-primary me-2"></i>مكتبة الثيمات</h3>
        @if (library()?.applied && library()?.saved?.includes('original')) {
          <button type="button" class="btn-ghost" [disabled]="busy()" (click)="restore()">
            <i class="bi bi-arrow-counterclockwise me-1"></i>الرجوع لتصميمي
          </button>
        }
      </div>
      <p class="text-muted">كل ثيم إعدادات جاهزة (ألوان، خط، حواف، كروت، ترتيب الرئيسية). اسمك ولوجوك ومنتجاتك مش بتتغير، وتقدر تعدل أي حاجة بعد التطبيق ونسختك بتتحفظ.</p>
      <div class="grid">
        @for (theme of library()?.themes; track theme.id) {
          <article class="theme" [class.active]="library()?.applied === theme.slug">
            <app-theme-cover [theme]="theme" />
            <div class="meta">
              <strong>{{ theme.nameAr }}</strong>
              @if (library()?.applied === theme.slug) { <span class="chip">مطبق</span> }
              <span class="swatches">
                <i [style.background]="theme.look.primaryColor"></i><i [style.background]="theme.look.accentColor"></i><i [style.background]="theme.look.surfaceColor"></i>
              </span>
              <small>{{ theme.descriptionAr }}</small>
              <small>خط {{ theme.look.fontFamily }}</small>
            </div>
            <div class="actions">
              <button type="button" class="btn-ghost" (click)="preview(theme)"><i class="bi bi-eye me-1"></i>معاينة</button>
              @if (library()?.applied === theme.slug) {
                <button type="button" class="btn-ghost" [disabled]="busy()" (click)="apply(theme, true)">إعادة ضبط</button>
              } @else {
                <button type="button" class="btn-primary" [disabled]="busy()" (click)="apply(theme, false)">تطبيق</button>
              }
            </div>
          </article>
        } @empty {
          <p class="text-muted">{{ failed() ? 'تعذر تحميل الثيمات.' : 'جاري التحميل...' }}</p>
        }
      </div>
    </div>
  `,
  styles: [`
    .head { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 240px), 1fr)); gap: 16px; }
    .theme { border: 1px solid var(--al-line); border-radius: 14px; overflow: hidden; background: var(--al-surface); display: flex; flex-direction: column; }
    .theme.active { border-color: var(--al-brand); box-shadow: 0 0 0 2px var(--al-brand); }
    .meta { padding: 10px 12px; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; flex: 1; align-content: flex-start; }
    .meta small { width: 100%; color: var(--al-muted); }
    .chip { font-size: 0.7rem; background: var(--al-good-s); color: var(--al-good); border-radius: var(--al-r-card); padding: 2px 8px; }
    .swatches { margin-inline-start: auto; display: flex; gap: 4px; }
    .swatches i { width: 16px; height: 16px; border-radius: 50%; border: 1px solid #cbd5e1; }
    .actions { display: flex; gap: 8px; padding: 0 12px 12px; }
    .actions button { flex: 1; }
    .btn-ghost { border: 1px solid var(--al-line-2); background: var(--al-surface); border-radius: var(--al-r-btn); padding: 7px 12px; }
  `]
})
export class ThemeLibraryComponent {
  private readonly confirm = inject(ConfirmService);
  private readonly api = inject(ApiService);
  private readonly notice = inject(NotificationService);
  /** Settings changed on the server; the page should reload them. */
  @Output() applied = new EventEmitter<void>();
  readonly library = signal<Library | null>(null);
  readonly busy = signal(false);
  readonly failed = signal(false);

  constructor() { this.load(); }

  private load() {
    this.api.get<Library>('admin/themes').subscribe({
      next: data => this.library.set(data),
      error: () => this.failed.set(true)
    });
  }

  preview(theme: StoreTheme) {
    const url = new URL('/', window.location.origin);
    const tenant = new URLSearchParams(window.location.search).get('tenant');
    if (tenant) url.searchParams.set('tenant', tenant);
    url.searchParams.set('previewTheme', theme.slug);
    window.open(url.toString(), '_blank');
  }

  async apply(theme: StoreTheme, fresh: boolean): Promise<void> {
    if (!(await this.confirm.ask({ title: fresh ? 'ترجع لإعدادات الثيم الأصلية؟' : `تطبيق ثيم «${theme.nameAr}»؟`, message: fresh ? 'تعديلاتك عليه هتتمسح.' : 'شكل المتجر هيتغير فوراً، وتصميمك الحالي هيتحفظ.', confirmText: fresh ? 'ارجع للأصل' : 'طبّق الثيم', danger: fresh }))) return;
    this.send(`admin/themes/${theme.id}/apply?fresh=${fresh}`, 'تم تطبيق الثيم');
  }

  restore() {
    this.send('admin/themes/original', 'رجعنا لتصميمك');
  }

  private send(endpoint: string, done: string) {
    this.busy.set(true);
    this.api.post(endpoint, {}).subscribe({
      next: () => {
        this.busy.set(false);
        this.notice.success(done);
        this.load();
        this.applied.emit();
      },
      error: err => {
        this.busy.set(false);
        this.notice.error(err?.error?.message || 'تعذر تنفيذ العملية');
      }
    });
  }
}
