import { ChangeDetectionStrategy, Component, EventEmitter, Output, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../../core/services/api.service';
import { NotificationService } from '../../../core/services/notification.service';

interface ChannelSettings {
  whatsApp: boolean;
  email: boolean;
  onPlaced: boolean;
  onCancelled: boolean;
  notifyAdmin: boolean;
  followUp: boolean;
  followUpDelayHours: number;
  followUpTemplate: string;
}

interface ChannelsSettings {
  hasPosDelivery: boolean;
  adminPhone: string;
  adminDelaySeconds: number;
  /** New chats allowed per 24 hours, 0 = no limit. Missing on servers without this feature. */
  dailyNewChatLimit?: number | null;
  newChatsLast24h?: number;
  skippedLast24h?: number;
  online: ChannelSettings;
  posDelivery: ChannelSettings;
}

/** Notification settings per order type: website orders, and cashier (POS) delivery when enabled. */
@Component({
  selector: 'app-notification-channels',
  standalone: true,
  imports: [FormsModule, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (data(); as d) {
      <form (ngSubmit)="save()">
        <div class="channels" [class.single]="!d.hasPosDelivery">
          <ng-container *ngTemplateOutlet="channel; context: { c: d.online, key: 'online', title: 'طلبات الموقع (أونلاين)', icon: 'bi-globe2', email: true }" />
          @if (d.hasPosDelivery) {
            <ng-container *ngTemplateOutlet="channel; context: { c: d.posDelivery, key: 'pos', title: 'دليفري الكاشير (POS)', icon: 'bi-bicycle', email: false }" />
          }
        </div>

        @if (d.newChatsLast24h !== undefined) {
          <section class="card admin-card">
            <h4><i class="bi bi-shield-check"></i> الحد اليومي للشاتات الجديدة</h4>
            <p class="hint">أول رسالة لرقم عمرك ما بعتله بتفتح شات جديد، وكترتها في اليوم ممكن تحظر رقمك. لما الحد يخلص، إشعارات الأرقام الجديدة بتقف، والعملاء اللي ليهم شات قبل كده بيوصلهم عادي.</p>
            <label class="switch main"><input type="checkbox" name="limitOn" [ngModel]="limitOn()" (ngModelChange)="limitOn.set($event)"><span>تفعيل الحد اليومي</span></label>
            @if (limitOn()) {
              <div class="row2">
                <label>أقصى عدد شاتات جديدة خلال 24 ساعة
                  <input type="number" name="chatLimit" [(ngModel)]="d.dailyNewChatLimit" min="1" max="1000" step="1" inputmode="numeric" dir="ltr">
                </label>
              </div>
            }
            <div class="usage">
              <span>اتفتح في آخر 24 ساعة</span>
              <b>{{ d.newChatsLast24h }}@if (limitOn() && d.dailyNewChatLimit) { من {{ d.dailyNewChatLimit }}}</b>
            </div>
            @if (limitOn() && d.dailyNewChatLimit) {
              <div class="bar" [class.full]="d.newChatsLast24h >= d.dailyNewChatLimit"><i [style.width.%]="usedPercent(d)"></i></div>
            }
            @if (d.skippedLast24h) {
              <p class="hint skipped"><i class="bi bi-slash-circle"></i> إشعارات ماتبعتتش بسبب الحد: {{ d.skippedLast24h }}</p>
            }
          </section>
        }

        <section class="card admin-card">
          <h4><i class="bi bi-person-badge"></i> رقم واتساب الإدارة</h4>
          <p class="hint">بيستقبل «تنبيه الإدارة» للأنواع اللي مفعّل فيها.</p>
          <div class="row2">
            <label>الرقم
              <input type="tel" name="adminPhone" [(ngModel)]="d.adminPhone" maxlength="50" dir="ltr" placeholder="010XXXXXXXX">
            </label>
            <label>تأخير الإرسال (ثواني)
              <input type="number" name="adminDelay" [(ngModel)]="d.adminDelaySeconds" min="1" max="60" dir="ltr">
            </label>
          </div>
        </section>

        <div class="save-row">
          <button type="submit" class="save" [disabled]="saving()"><i class="bi bi-check2-circle"></i> {{ saving() ? 'جاري الحفظ...' : 'حفظ إعدادات الإشعارات' }}</button>
        </div>
      </form>

      <ng-template #channel let-c="c" let-key="key" let-title="title" let-icon="icon" let-email="email">
        <section class="card">
          <h4><i class="bi" [class]="'bi ' + icon"></i> {{ title }}</h4>

          <label class="switch main"><input type="checkbox" [name]="key + 'Wa'" [(ngModel)]="c.whatsApp"><span><i class="bi bi-whatsapp"></i> تفعيل إشعارات الواتساب</span></label>
          @if (email) {
            <label class="switch main"><input type="checkbox" [name]="key + 'Email'" [(ngModel)]="c.email"><span><i class="bi bi-envelope"></i> تفعيل الإيميل (لفريق المتجر عند طلب جديد)</span></label>
          }

          <fieldset [disabled]="!c.whatsApp">
            <legend>رسائل العميل</legend>
            <label class="switch"><input type="checkbox" [name]="key + 'Placed'" [(ngModel)]="c.onPlaced"><span>{{ key === 'pos' ? 'لما الطلب يدخل التجهيز' : 'عند إنشاء الطلب' }}</span></label>
            <label class="switch"><input type="checkbox" [name]="key + 'Cancelled'" [(ngModel)]="c.onCancelled"><span>عند إلغاء الطلب</span></label>
          </fieldset>

          <fieldset [disabled]="!c.whatsApp">
            <legend>الإدارة</legend>
            <label class="switch"><input type="checkbox" [name]="key + 'Admin'" [(ngModel)]="c.notifyAdmin"><span>تنبيه الإدارة على الواتساب بالطلب الجديد</span></label>
          </fieldset>

          <fieldset [disabled]="!c.whatsApp">
            <legend>رسالة المتابعة بعد الاستلام</legend>
            <label class="switch"><input type="checkbox" [name]="key + 'Follow'" [(ngModel)]="c.followUp"><span>إرسال رسالة متابعة</span></label>
            @if (c.followUp) {
              <label>بعد كام ساعة من التسليم
                <input type="number" [name]="key + 'Delay'" [(ngModel)]="c.followUpDelayHours" min="1" max="720" dir="ltr">
              </label>
              <label>نص الرسالة
                <textarea [name]="key + 'Template'" [(ngModel)]="c.followUpTemplate" rows="4" maxlength="2000"></textarea>
              </label>
              <div class="tags">
                @for (tag of tags; track tag) {
                  <button type="button" (click)="insert(c, tag)">{{ tag }}</button>
                }
              </div>
            }
            @if (key === 'online' && d.hasPosDelivery) {
              <small class="hint">بتشمل كمان طلبات التيكاواي والصالة اللي فيها رقم عميل.</small>
            }
          </fieldset>
        </section>
      </ng-template>
    } @else {
      <p class="hint">{{ failed() ? 'تعذر تحميل الإعدادات.' : 'جاري التحميل...' }}</p>
      @if (failed()) { <button type="button" class="save" (click)="load()">إعادة المحاولة</button> }
    }
  `,
  styles: [`
    :host { display: block; margin-bottom: 16px; }
    .channels { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr)); gap: 16px; align-items: start; }
    .channels.single { grid-template-columns: minmax(0, 720px); }
    .card { background: var(--al-surface); border: 1px solid var(--al-line); border-radius: var(--al-r-card); padding: 18px; }
    .admin-card { margin-top: 16px; }
    h4 { font-size: 1.05rem; font-weight: 600; margin: 0 0 12px; display: flex; gap: 8px; align-items: center; }
    fieldset { border: 0; border-top: 1px solid var(--al-line); padding: 12px 0 0; margin: 12px 0 0; min-width: 0; }
    fieldset:disabled { opacity: 0.45; }
    legend { float: none; width: auto; font-size: 0.82rem; font-weight: 600; color: var(--al-muted); margin-bottom: 8px; padding: 0; }
    label { display: block; font-size: 0.9rem; margin-bottom: 8px; }
    .switch { display: flex; align-items: center; gap: 10px; cursor: pointer; }
    .switch input { width: 18px; height: 18px; flex-shrink: 0; }
    .main { font-weight: 600; }
    input:not([type=checkbox]), textarea { display: block; width: 100%; margin-top: 4px; border: 1px solid var(--al-line-2); border-radius: 10px; padding: 8px 10px; font: inherit; }
    .row2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; max-width: 560px; }
    .tags { display: flex; gap: 6px; flex-wrap: wrap; }
    .tags button { border: 1px dashed var(--al-subtle); background: var(--al-surface-2); border-radius: 8px; padding: 3px 8px; font-size: 0.8rem; }
    .hint { color: var(--al-muted); font-size: 0.85rem; }
    .usage { display: flex; justify-content: space-between; gap: 12px; max-width: 560px; margin-top: 12px; font-size: 0.9rem; }
    .bar { max-width: 560px; height: 8px; margin-top: 6px; border-radius: 99px; background: var(--al-line); overflow: hidden; }
    .bar i { display: block; height: 100%; border-radius: inherit; background: var(--al-brand); }
    .bar.full i { background: #d92d20; }
    .skipped { margin: 10px 0 0; }
    .save-row { margin-top: 16px; }
    .save { border: 0; border-radius: 10px; padding: 10px 22px; background: var(--al-grad); color: var(--al-on-brand); font-weight: 600; }
    .save:disabled { opacity: 0.6; }
  `]
})
export class NotificationChannelsComponent {
  private readonly api = inject(ApiService);
  private readonly notice = inject(NotificationService);
  /** The server settings changed; other copies on the page should reload. */
  @Output() saved = new EventEmitter<void>();
  readonly data = signal<ChannelsSettings | null>(null);
  readonly saving = signal(false);
  readonly failed = signal(false);
  readonly limitOn = signal(false);
  readonly tags = ['{اسم_العميل}', '{رقم_الطلب}', '{اسم_المتجر}'];
  private readonly url = 'admin/notifications/channels';

  constructor() { this.load(); }

  load() {
    this.failed.set(false);
    this.api.get<ChannelsSettings>(this.url).subscribe({
      next: data => this.show(data),
      error: () => this.failed.set(true)
    });
  }

  private show(data: ChannelsSettings) {
    this.limitOn.set(!!data.dailyNewChatLimit);
    data.dailyNewChatLimit ||= 35;
    this.data.set(data);
  }

  usedPercent(data: ChannelsSettings): number {
    return Math.min(100, ((data.newChatsLast24h ?? 0) / (data.dailyNewChatLimit || 1)) * 100);
  }

  insert(channel: ChannelSettings, tag: string) {
    channel.followUpTemplate = `${channel.followUpTemplate.trimEnd()} ${tag}`.trim();
  }

  save() {
    const data = this.data();
    if (!data || this.saving()) return;
    const limit = this.limitOn() ? Number(data.dailyNewChatLimit) : 0;
    if (this.limitOn() && (!Number.isInteger(limit) || limit < 1 || limit > 1000)) {
      this.notice.error('اكتب الحد اليومي رقم من 1 إلى 1000');
      return;
    }
    this.saving.set(true);
    this.api.put<ChannelsSettings>(this.url, { ...data, dailyNewChatLimit: limit }).subscribe({
      next: updated => {
        this.saving.set(false);
        this.show(updated);
        this.notice.success('تم حفظ إعدادات الإشعارات');
        this.saved.emit();
      },
      error: err => {
        this.saving.set(false);
        this.notice.error(err?.error?.message || 'تعذر حفظ الإعدادات');
      }
    });
  }
}
