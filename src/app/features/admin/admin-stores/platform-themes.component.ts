import { ChangeDetectionStrategy, Component, Input, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../../core/services/api.service';
import { NotificationService } from '../../../core/services/notification.service';
import { StoreTheme } from '../../../core/models/store-theme';
import { ThemeCoverComponent } from '../../../shared/components/theme-cover/theme-cover.component';
import { ConfirmService } from '../../../core/services/confirm.service';

/** Platform panel: publish a store's current look as a theme, and manage the library. */
@Component({
  selector: 'app-platform-themes',
  standalone: true,
  imports: [FormsModule, ThemeCoverComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <details class="box" (toggle)="open($event)">
      <summary><i class="bi bi-brush me-2"></i>مكتبة الثيمات (لكل المتاجر)</summary>
      <p class="hint">ظبط شكل المتجر ده من إعداداته، وبعدين احفظه كثيم جاهز لكل المتاجر. بيتاخد الشكل بس من غير الاسم واللوجو والصور والمنتجات.</p>
      <form class="form" (ngSubmit)="save()">
        <input name="nameAr" [(ngModel)]="nameAr" maxlength="80" placeholder="اسم الثيم" required>
        <input name="slug" [(ngModel)]="slug" maxlength="59" placeholder="معرف بالإنجليزي (مثال: fresh-market)" dir="ltr" required>
        <input name="description" [(ngModel)]="description" maxlength="300" placeholder="وصف قصير">
        <input name="coverUrl" [(ngModel)]="coverUrl" maxlength="500" placeholder="رابط صورة غلاف (اختياري)" dir="ltr">
        <button type="submit" class="btn btn-primary btn-sm" [disabled]="busy() || !nameAr.trim() || !slug.trim()">حفظ شكل المتجر كثيم</button>
      </form>
      <div class="grid">
        @for (theme of themes(); track theme.id) {
          <article [class.hidden-theme]="!theme.isPublished">
            <app-theme-cover [theme]="theme" />
            <div class="meta">
              <strong>{{ theme.nameAr }}</strong>
              <button type="button" class="btn btn-sm btn-outline-primary" [disabled]="busy()" (click)="toggle(theme)">{{ theme.isPublished ? 'إخفاء' : 'نشر' }}</button>
              <button type="button" class="btn btn-sm btn-outline-danger" [disabled]="busy()" (click)="remove(theme)">حذف</button>
            </div>
          </article>
        }
      </div>
    </details>
  `,
  styles: [`
    .box { border: 1px solid var(--al-line); border-radius: 12px; padding: 14px; background: var(--al-surface); margin-block: 14px; }
    summary { cursor: pointer; font-weight: 600; }
    .hint { color: var(--al-muted); margin-block: 10px; }
    .form { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 8px; margin-bottom: 14px; }
    .form input { border: 1px solid var(--al-line-2); border-radius: 8px; padding: 7px 10px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr)); gap: 12px; }
    article { border: 1px solid var(--al-line); border-radius: 12px; overflow: hidden; }
    .hidden-theme { opacity: 0.55; }
    .meta { display: flex; align-items: center; gap: 6px; padding: 8px; }
    .meta strong { flex: 1; }
  `]
})
export class PlatformThemesComponent {
  private readonly confirm = inject(ConfirmService);
  private readonly api = inject(ApiService);
  private readonly notice = inject(NotificationService);
  @Input({ required: true }) storeId!: number;
  readonly themes = signal<StoreTheme[]>([]);
  readonly busy = signal(false);
  nameAr = '';
  slug = '';
  description = '';
  coverUrl = '';
  private readonly url = 'admin/tenants/themes';

  open(event: Event) {
    if ((event.target as HTMLDetailsElement).open) this.load();
  }

  private load() {
    this.api.get<StoreTheme[]>(this.url).subscribe({
      next: list => this.themes.set(list),
      error: () => this.notice.error('تعذر تحميل الثيمات')
    });
  }

  save() {
    this.run(this.api.post(this.url, {
      slug: this.slug, nameAr: this.nameAr, descriptionAr: this.description, coverUrl: this.coverUrl,
      sortOrder: this.themes().length + 1, fromStoreId: this.storeId
    }), 'تم حفظ الثيم', () => { this.nameAr = this.slug = this.description = this.coverUrl = ''; });
  }

  toggle(theme: StoreTheme) {
    const { look, ...meta } = theme;
    this.run(this.api.put(`${this.url}/${theme.id}`, { ...meta, isPublished: !theme.isPublished }), 'تم التحديث');
  }

  async remove(theme: StoreTheme): Promise<void> {
    if (!(await this.confirm.ask({ title: `حذف ثيم «${theme.nameAr}»؟`, message: 'المتاجر اللي طبقته محتفظة بإعداداتها.', confirmText: 'احذف الثيم', danger: true }))) return;
    this.run(this.api.delete(`${this.url}/${theme.id}`), 'تم الحذف');
  }

  private run(request: ReturnType<ApiService['post']>, done: string, after?: () => void) {
    this.busy.set(true);
    request.subscribe({
      next: () => { this.busy.set(false); this.notice.success(done); after?.(); this.load(); },
      error: err => { this.busy.set(false); this.notice.error(err?.error?.message || 'تعذر تنفيذ العملية'); }
    });
  }
}
