import { Component, computed, input } from '@angular/core';
import { StorePreview } from '../../../core/services/projects.service';
import { ImageUrlPipe } from '../../pipes/image-url.pipe';

const HEX = /^#[0-9a-f]{3,8}$/i;

/** معاينة خفيفة للمتجر: لوجو وبانر وصور منتجات بألوانه، من غير ما المتجر نفسه يتحمّل. */
@Component({
  selector: 'app-project-preview',
  standalone: true,
  imports: [ImageUrlPipe],
  template: `
    <div class="pv" aria-hidden="true" [style.--pv-main]="color(preview()?.primaryColor, '#0b0f19')" [style.--pv-bg]="color(preview()?.surfaceColor, '#f7f9fc')">
      <div class="pv-bar">
        @if (preview()?.logoUrl; as logo) {
          <img [src]="logo | imageUrl:'logo'" alt="" loading="lazy" decoding="async" (error)="hide($event)">
        }
        <span>{{ name() }}</span>
        <i class="bi bi-bag"></i>
      </div>
      <div class="pv-banner">
        @if (preview()?.bannerUrl; as banner) {
          <img [src]="banner | imageUrl:'banner'" alt="" loading="lazy" decoding="async" (error)="hide($event)">
        }
      </div>
      <div class="pv-products">
        @for (slot of [0, 1, 2, 3]; track slot) {
          <div>
            @if (preview()?.images?.[slot]; as image) {
              <img [src]="image | imageUrl:'product'" alt="" loading="lazy" decoding="async" (error)="hide($event)">
            }
          </div>
        }
      </div>
    </div>
  `,
  styles: [`
    :host { display: block; width: 100%; min-width: 0; }
    .pv { aspect-ratio: 16 / 10; display: grid; grid-template-rows: 34px minmax(0, 1.4fr) minmax(0, 1fr); overflow: hidden; border: 1px solid #e2e8f0; border-radius: 14px; background: var(--pv-bg); }
    .pv-bar { display: flex; align-items: center; gap: 8px; padding-inline: 10px; background: #fff; color: var(--pv-main); font-size: 12px; font-weight: 800; }
    .pv-bar img { width: 22px; height: 22px; object-fit: contain; }
    .pv-bar span { flex: 1; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
    .pv-banner { min-height: 0; background: var(--pv-main); }
    .pv-banner img, .pv-products img { display: block; width: 100%; height: 100%; object-fit: cover; }
    .pv-products { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; padding: 8px; min-height: 0; }
    .pv-products div { min-height: 0; overflow: hidden; border-radius: 8px; background: #fff; box-shadow: 0 2px 8px rgba(15, 23, 42, .06); }
  `]
})
export class ProjectPreviewComponent {
  name = input('المتجر');
  preview = input<StorePreview | undefined>();

  color(value: string | undefined, fallback: string): string {
    return value && HEX.test(value) ? value : fallback;
  }

  hide(event: Event): void {
    (event.target as HTMLImageElement).style.visibility = 'hidden';
  }
}
