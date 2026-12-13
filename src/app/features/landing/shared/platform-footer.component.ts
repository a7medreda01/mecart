import { Component, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { LanguageService } from '../../../core/services/language.service';
import { buildWhatsAppUrl } from './platform-content';

@Component({
  selector: 'app-platform-footer',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './platform-footer.component.html',
  styleUrl: './platform-footer.component.scss'
})
export class PlatformFooterComponent {
  readonly language = inject(LanguageService);
  readonly runxLogo = '/assets/images/runx-logo.png';
  readonly whatsappUrl = computed(() => buildWhatsAppUrl(this.language.currentLang()));
  readonly currentYear = new Date().getFullYear();

  scrollToTop(): void {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }
}
