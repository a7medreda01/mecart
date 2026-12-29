import { AfterViewInit, Component, ElementRef, OnDestroy, computed, inject, input, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { StorePreview } from '../../../core/services/projects.service';
import { LanguageService } from '../../../core/services/language.service';
import { ImageUrlPipe } from '../../pipes/image-url.pipe';

const HEX = /^#[0-9a-f]{3,8}$/i;

/** معاينة خفيفة للمتجر على تابلت وموبايل: رسمة بصور المتجر وألوانه، من غير ما المتجر نفسه يتحمّل. */
@Component({
  selector: 'app-project-preview',
  standalone: true,
  imports: [ImageUrlPipe, NgTemplateOutlet],
  templateUrl: './project-preview.component.html',
  styleUrl: './project-preview.component.scss'
})
export class ProjectPreviewComponent implements AfterViewInit, OnDestroy {
  name = input('المتجر');
  preview = input<StorePreview | undefined>();

  readonly language = inject(LanguageService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private observer?: IntersectionObserver;
  /** الأنيميشن بيشتغل بس والكارت ظاهر على الشاشة. */
  readonly seen = signal(false);

  readonly banner = computed(() => {
    const b = this.preview()?.banner;
    if (!b) return null;
    return {
      title: this.language.text(b.title || '', b.titleEn || b.title || ''),
      subtitle: this.language.text(b.subtitle || '', b.subtitleEn || b.subtitle || ''),
      button: this.language.text(b.button || '', b.buttonEn || b.button || ''),
      color: this.color(b.color, '#ffffff')
    };
  });

  ngAfterViewInit(): void {
    if (typeof IntersectionObserver === 'undefined') { this.seen.set(true); return; }
    this.observer = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return;
      this.seen.set(true);
      this.observer?.disconnect();
    }, { threshold: 0.2 });
    this.observer.observe(this.host.nativeElement);
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
  }

  color(value: string | undefined, fallback: string): string {
    return value && HEX.test(value) ? value : fallback;
  }

  hide(event: Event): void {
    (event.target as HTMLImageElement).style.visibility = 'hidden';
  }
}
