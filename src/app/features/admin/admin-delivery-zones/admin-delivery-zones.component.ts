import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AdminService } from '../../../core/services/admin.service';
import { SettingsService } from '../../../core/services/settings.service';
import { NotificationService } from '../../../core/services/notification.service';
import { DeliveryZone } from '../../../core/models/models';

import { LoadingStateComponent } from '../../../shared/components/loading-state/loading-state.component';
import { CustomSelectComponent, CustomSelectOption } from '../../../shared/components/custom-select/custom-select.component';
import { SheetDirective } from '../../../shared/directives/sheet.directive';
import { TapOpenDirective } from '../../../shared/directives/tap-open.directive';
import { ConfirmService } from '../../../core/services/confirm.service';

@Component({
  selector: 'app-admin-delivery-zones',
  standalone: true,
  imports: [CommonModule, FormsModule, LoadingStateComponent, CustomSelectComponent, SheetDirective, TapOpenDirective],
  templateUrl: './admin-delivery-zones.component.html',
  styleUrl: './admin-delivery-zones.component.scss'
})
export class AdminDeliveryZonesComponent implements OnInit {
  private readonly confirm = inject(ConfirmService);
  private readonly adminService = inject(AdminService);
  private readonly toast = inject(NotificationService);
  readonly settingsService = inject(SettingsService);

  get currencySymbol(): string {
    return this.settingsService.settings().currencySymbol || 'ج.م';
  }

  zones = signal<DeliveryZone[]>([]);
  branches = signal<{ id: number; name: string; isActive: boolean }[]>([]);
  readonly branchFilterOptions = computed<CustomSelectOption[]>(() => [
    { value: null, label: 'كل الفروع' },
    ...this.branches().map(b => ({ value: b.id, label: b.name }))
  ]);
  readonly bulkBranchOptions = computed<CustomSelectOption[]>(() =>
    this.branches().map(b => ({ value: b.id, label: b.name }))
  );
  isLoading = signal<boolean>(false);
  searchQuery = signal<string>('');
  selectedBranchFilter = signal<number | null>(null);
  selectedIds = signal<number[]>([]);
  bulkBusy = signal<boolean>(false);
  bulkBranchId = signal<number | null>(null);
  bulkFee = signal<number | null>(null);

  allFilteredSelected = computed(() => {
    const list = this.filteredZones();
    const sel = this.selectedIds();
    return list.length > 0 && list.every(z => sel.includes(z.id));
  });

  filteredZones = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const branchFilter = this.selectedBranchFilter();
    const defaultBranchId = this.branches()[0]?.id ?? null;
    let list = this.zones();
    if (branchFilter != null) {
      list = list.filter(z => (z.branchId ?? defaultBranchId) === branchFilter);
    }
    if (!q) return list;
    return list.filter(z =>
      (z.name && z.name.toLowerCase().includes(q)) ||
      (z.nameEn && z.nameEn.toLowerCase().includes(q)) ||
      (z.city && z.city.toLowerCase().includes(q)) ||
      (z.parentZoneName && z.parentZoneName.toLowerCase().includes(q)) ||
      (this.branchNameOf(z).toLowerCase().includes(q)) ||
      (z.neighborhoodKeywords && z.neighborhoodKeywords.toLowerCase().includes(q))
    );
  });

  showZoneModal = signal<boolean>(false);
  isEditing = signal<boolean>(false);

  zoneForm = {
    id: 0,
    name: '',
    nameEn: '',
    city: '',
    parentZoneId: null as number | null,
    branchId: null as number | null,
    level: 'Sub' as 'Macro' | 'Sub' | 'Micro',
    neighborhoodKeywords: '',
    deliveryFee: 25,
    minimumOrder: 50,
    estimatedDeliveryTimeMinutes: 45,
    isActive: true,
    displayOrder: 1
  };

  ngOnInit() {
    this.loadZones();
    this.loadBranches();
  }

  loadBranches() {
    this.adminService.getBranches().subscribe({
      next: res => {
        const items = res?.items || [];
        this.branches.set(items);
        if (this.bulkBranchId() == null && items.length > 0) {
          this.bulkBranchId.set(items[0].id);
        }
      },
      error: () => this.branches.set([])
    });
  }

  isSelected(id: number): boolean {
    return this.selectedIds().includes(id);
  }

  toggleSelect(id: number): void {
    this.selectedIds.update(ids => ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]);
  }

  toggleSelectAll(): void {
    const list = this.filteredZones();
    if (this.allFilteredSelected()) {
      const removeSet = new Set(list.map(z => z.id));
      this.selectedIds.update(ids => ids.filter(id => !removeSet.has(id)));
    } else {
      const next = new Set(this.selectedIds());
      for (const z of list) next.add(z.id);
      this.selectedIds.set(Array.from(next));
    }
  }

  clearSelection(): void {
    this.selectedIds.set([]);
  }

  applyBulkBranch(): void {
    const branchId = this.bulkBranchId();
    if (!branchId || !this.selectedIds().length || this.bulkBusy()) return;
    this.runBulkUpdate({ zoneIds: this.selectedIds(), branchId }, 'تم تعيين الفرع للمناطق المحددة.');
  }

  applyBulkStatus(isActive: boolean): void {
    if (!this.selectedIds().length || this.bulkBusy()) return;
    this.runBulkUpdate(
      { zoneIds: this.selectedIds(), isActive },
      isActive ? 'تم تفعيل المناطق المحددة.' : 'تم إيقاف المناطق المحددة.'
    );
  }

  applyBulkFee(): void {
    const fee = this.bulkFee();
    if (fee == null || fee < 0 || !this.selectedIds().length || this.bulkBusy()) {
      this.toast.error('أدخل رسوم توصيل صحيحة.');
      return;
    }
    this.runBulkUpdate({ zoneIds: this.selectedIds(), deliveryFee: fee }, 'تم تحديث رسوم التوصيل للمناطق المحددة.');
  }

  private runBulkUpdate(
    payload: { zoneIds: number[]; branchId?: number; isActive?: boolean; deliveryFee?: number },
    okMsg: string
  ): void {
    this.bulkBusy.set(true);
    this.adminService.bulkUpdateDeliveryZones(payload).subscribe({
      next: () => {
        this.bulkBusy.set(false);
        this.toast.success(okMsg);
        this.clearSelection();
        this.bulkFee.set(null);
        this.loadZones();
      },
      error: err => {
        this.bulkBusy.set(false);
        this.toast.error(err?.error?.message || 'تعذر تنفيذ الإجراء الجماعي.');
      }
    });
  }

  branchNameOf(zone: DeliveryZone): string {
    return zone.branchName || this.branches().find(b => b.id === zone.branchId)?.name || this.branches()[0]?.name || '';
  }

  readonly importingGovernorates = signal(false);
  readonly showEgyptModal = signal(false);
  readonly isReadyZonesMenuOpen = signal(false);
  readonly selectedPresetPackage = signal<'EG' | 'SA'>('EG');
  egyptUnifiedFee: number = 50;
  egyptSetActive: boolean = true;
  egyptUpdateExisting: boolean = true;

  toggleReadyZonesMenu() {
    this.isReadyZonesMenuOpen.update(v => !v);
  }

  openEgyptPresetModal(pkg: 'EG' | 'SA' = 'EG') {
    this.selectedPresetPackage.set(pkg);
    this.isReadyZonesMenuOpen.set(false);
    this.showEgyptModal.set(true);
  }

  closeEgyptPresetModal() {
    this.showEgyptModal.set(false);
  }

  confirmAddEgyptGovernorates() {
    if (this.importingGovernorates()) return;
    this.importingGovernorates.set(true);
    const pkg = this.selectedPresetPackage();
    const fee = Math.max(0, Number(this.egyptUnifiedFee) || 0);
    this.adminService.addEgyptGovernorates({
      package: pkg,
      deliveryFee: fee,
      isActive: this.egyptSetActive,
      updateExisting: this.egyptUpdateExisting
    }).subscribe({
      next: count => {
        this.importingGovernorates.set(false);
        this.showEgyptModal.set(false);
        const pkgLabel = pkg === 'SA' ? 'مناطق السعودية' : 'محافظات مصر';
        const statusText = this.egyptSetActive ? `وتفعيلها بنجاح بسعر شحن ${fee} ${this.currencySymbol}` : '';
        this.toast.success(count ? `تم بنجاح إضافة وتحديث ${count} من ${pkgLabel} ${statusText}!` : `${pkgLabel} موجودة وتم تحديث بياناتها بنجاح!`);
        this.loadZones();
      },
      error: error => {
        this.importingGovernorates.set(false);
        this.toast.error(error?.error?.message || 'تعذرت إضافة وتفعيل المحافظات. حاول مرة أخرى.');
      }
    });
  }

  addEgyptGovernorates() {
    this.openEgyptPresetModal();
  }

  loadZones() {
    this.isLoading.set(true);
    this.adminService.getDeliveryZones().subscribe(z => {
      this.zones.set(z || []);
      this.isLoading.set(false);
    });
  }

  openNewZoneModal() {
    this.isEditing.set(false);
    this.zoneForm = {
      id: 0,
      name: '',
      nameEn: '',
      city: this.settingsService.settings().city || '',
      parentZoneId: null,
      branchId: this.branches()[0]?.id ?? null,
      level: 'Micro',
      neighborhoodKeywords: '',
      deliveryFee: 25,
      minimumOrder: 50,
      estimatedDeliveryTimeMinutes: 45,
      isActive: true,
      displayOrder: this.zones().length + 1
    };
    this.showZoneModal.set(true);
  }

  openEditZoneModal(zone: DeliveryZone) {
    this.isEditing.set(true);
    this.zoneForm = {
      id: zone.id,
      name: zone.name,
      nameEn: zone.nameEn || '',
      city: zone.city,
      parentZoneId: zone.parentZoneId || null,
      branchId: zone.branchId ?? this.branches()[0]?.id ?? null,
      level: zone.level || 'Sub',
      neighborhoodKeywords: zone.neighborhoodKeywords,
      deliveryFee: zone.deliveryFee,
      minimumOrder: zone.minimumOrder,
      estimatedDeliveryTimeMinutes: zone.estimatedDeliveryTimeMinutes,
      isActive: zone.isActive,
      displayOrder: zone.displayOrder
    };
    this.showZoneModal.set(true);
  }

  saveZone() {
    if (!this.zoneForm.name.trim()) {
      this.toast.error('يرجى إدخال اسم المنطقة.');
      return;
    }

    if (this.isEditing()) {
      this.adminService.updateDeliveryZone(this.zoneForm.id, this.zoneForm).subscribe({
        next: () => {
          this.toast.success('تم تعديل منطقة التوصيل بنجاح.');
          this.showZoneModal.set(false);
          this.loadZones();
        }
      });
    } else {
      this.adminService.createDeliveryZone(this.zoneForm).subscribe({
        next: () => {
          this.toast.success('تم إضافة منطقة التوصيل بنجاح.');
          this.showZoneModal.set(false);
          this.loadZones();
        }
      });
    }
  }

  async deleteZone(zone: DeliveryZone): Promise<void> {
    if (!(await this.confirm.ask({ title: `حذف منطقة «${zone.name}»؟`, message: 'العملاء مش هيقدروا يطلبوا توصيل ليها.', confirmText: 'احذف المنطقة', danger: true }))) return;
    this.adminService.deleteDeliveryZone(zone.id).subscribe({
      next: () => {
        this.toast.success('تم حذف المنطقة.');
        this.loadZones();
      }
    });
  }
}
