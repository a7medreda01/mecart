import { LanguageService } from '../../../../../core/services/language.service';
import { HomeSkeletonComponent } from '../../home-skeleton.component';
import { Subscription } from 'rxjs';
import { NotificationService } from '../../../../../core/services/notification.service';
import { Component, signal, computed , ViewEncapsulation } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink, Router } from '@angular/router';
import { ApiService } from '../../../../../core/services/api.service';
import { SettingsService } from '../../../../../core/services/settings.service';
import { CatalogService } from '../../../../../core/services/catalog.service';
import { HomeSection } from '../../../../../core/models/store-layout';
import { Product } from '../../../../../core/models/models';
import { ProductDetailModalComponent } from '../../../../../shared/components/product-detail-modal/product-detail-modal.component';
import { HomeSectionsComponent } from '../../home-sections.component';
import { SectionRendererComponent } from '../../sections/section-renderer.component';

@Component({
  selector: 'app-discovery-home-theme',
  encapsulation: ViewEncapsulation.None,
  standalone: true,
  imports: [
    CommonModule, FormsModule, RouterLink, ProductDetailModalComponent,
    HomeSkeletonComponent,
    SectionRendererComponent
  ],
  templateUrl: './discovery-home-theme.component.html',
  styleUrls: ['../../home-sections.component.scss', './discovery-home-theme.component.scss']
})
export class DiscoveryHomeThemeComponent extends HomeSectionsComponent {}
