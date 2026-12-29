import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { StoreTheme } from '../../../core/models/store-theme';
import { ApiService } from '../../../core/services/api.service';
import { LanguageService } from '../../../core/services/language.service';
import { ThemeCoverComponent } from '../../../shared/components/theme-cover/theme-cover.component';
import { buildWhatsAppUrl } from '../shared/platform-content';
import { PlatformFooterComponent } from '../shared/platform-footer.component';
import { PlatformNavComponent } from '../shared/platform-nav.component';

@Component({
  selector: 'app-mecart-themes',
  standalone: true,
  imports: [PlatformNavComponent, PlatformFooterComponent, ThemeCoverComponent],
  templateUrl: './mecart-themes.component.html',
  styleUrl: './mecart-themes.component.scss'
})
export class MecartThemesComponent implements OnInit {
  readonly language = inject(LanguageService);
  private readonly api = inject(ApiService);
  readonly themes = signal<StoreTheme[]>([]);
  readonly loading = signal(true);
  readonly whatsappUrl = computed(() => buildWhatsAppUrl(this.language.currentLang()));

  ngOnInit(): void {
    this.api.get<StoreTheme[]>('storefront/themes').subscribe({
      next: list => { this.themes.set(list ?? []); this.loading.set(false); },
      error: () => this.loading.set(false)
    });
  }
}
