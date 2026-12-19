import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AdminService } from '../../../core/services/admin.service';
import { SettingsService } from '../../../core/services/settings.service';
import { SalesReport } from '../../../core/models/models';

import { LoadingStateComponent } from '../../../shared/components/loading-state/loading-state.component';

@Component({
  selector: 'app-admin-reports',
  standalone: true,
  imports: [CommonModule, LoadingStateComponent],
  templateUrl: './admin-reports.component.html',
  styleUrl: './admin-reports.component.scss'
})
export class AdminReportsComponent implements OnInit {
  private readonly adminService = inject(AdminService);
  readonly settingsService = inject(SettingsService);

  get currencySymbol(): string {
    return this.settingsService.settings().currencySymbol || 'ج.م';
  }

  salesReport = signal<SalesReport | null>(null);
  isLoading = signal<boolean>(false);

  getMaxSoldQuantity(): number {
    const list = this.salesReport()?.topSellingProducts;
    if (!list || list.length === 0) return 1;
    return Math.max(...list.map(p => p.quantitySold), 1);
  }

  ngOnInit() {
    this.loadData();
  }

  loadData() {
    this.isLoading.set(true);
    this.adminService.getSalesReport().subscribe({
      next: s => {
        this.salesReport.set(s);
        this.isLoading.set(false);
      },
      error: () => this.isLoading.set(false)
    });
  }
}
