import { ActivatedRoute } from '@angular/router';
import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../../core/services/api.service';
import { AdminService } from '../../../core/services/admin.service';
import { NotificationService } from '../../../core/services/notification.service';

@Component({
  selector: 'app-admin-packages',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './admin-packages.component.html',
  styleUrl: './admin-packages.component.scss'
})
export class AdminPackagesComponent implements OnInit {
  private readonly adminService = inject(AdminService);
  private readonly toast = inject(NotificationService);

  private readonly api = inject(ApiService);
  stores = signal<any[]>([]);
  selectedTenantId = '1';
  packageStats = signal<any>(null);
  isLoading = signal<boolean>(false);
  isExporting = signal<boolean>(false);
  isImporting = signal<boolean>(false);
  importProgress = signal<number>(0);
  importStage = signal<'idle' | 'uploading' | 'processing' | 'done' | 'error'>('idle');
  importFileName = signal<string>('');
  importLoadedMb = signal<string>('0.0');
  importTotalMb = signal<string>('0.0');
  importSummary = signal<any>(null);
  importErrorMsg = signal<string>('');
  isReseeding = signal<boolean>(false);
  cleanBeforeImport = signal<boolean>(false);
  includeOrdersInExport = signal<boolean>(false);
  showGuideModal = signal<boolean>(false);

  private readonly route = inject(ActivatedRoute);
  ngOnInit(): void {
    const id = this.route.snapshot.queryParamMap.get('store');
    if (id && /^\d+$/.test(id)) this.selectedTenantId = id;
    this.api.get<any[]>('admin/tenants').subscribe({ next: stores => this.stores.set(stores) });
    this.loadStats();
  }

  loadStats(): void {
    this.isLoading.set(true);
    this.api.get<any>('admin/tenants/' + this.selectedTenantId + '/stats').subscribe({
      next: res => {
        this.isLoading.set(false);
        if (res) { this.packageStats.set(res);
        }
      },
      error: () => {
        this.isLoading.set(false);
      }
    });
  }

  onExportPackage(): void {
    if (this.isExporting()) return;
    this.isExporting.set(true);
    this.toast.info(
      this.includeOrdersInExport()
        ? 'جاري تجهيز وتحزيم ملفات المتجر والوسائط والطلبات... يرجى الانتظار'
        : 'جاري تجهيز وتحزيم ملفات المتجر والوسائط الكاملة... يرجى الانتظار'
    );

    this.adminService.exportStorePackage(this.selectedTenantId, this.includeOrdersInExport()).subscribe({
      next: (blob: Blob) => {
        this.isExporting.set(false);
        const store = this.stores().find(s => String(s.id) === String(this.selectedTenantId));
        const slug = store?.slug || this.selectedTenantId;
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `mecart_${slug}_package.zip`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.URL.revokeObjectURL(url);
        this.toast.success('تم تنزيل حزمة المتجر بنجاح! احتفظ بها كنسخة احتياطية أو قالب للزرع.');
      },
      error: err => {
        this.isExporting.set(false);
        this.toast.error('حدث خطأ أثناء تصدير حزمة المتجر.');
        console.error(err);
      }
    });
  }

  onImportPackage(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.zip')) {
      this.toast.error('يرجى اختيار ملف مضغوط بصيغة ZIP (.zip).');
      return;
    }

    const clean = this.cleanBeforeImport();
    const confirmMsg = clean
      ? 'تحذير: لقد اخترت تنظيف ومسح البيانات السابقة! سيتم حذف جميع المنتجات والأقسام والصور والبانرات والتصميم والطلبات السابقة وتطبيق الحزمة الجديدة بالكامل مع الاحتفاظ ببيانات الحساب واسم الموقع ومجاله فقط. هل تريد المتابعة؟'
      : 'سيتم استيراد الحزمة إلى المتجر المحدد: زرع كامل إذا كان فارغًا، أو دمج وتحديث ذكي إذا كان يحتوي على بيانات بدون حذف الطلبات. هل تريد المتابعة؟';

    if (!confirm(confirmMsg)) {
      input.value = '';
      return;
    }

    this.isImporting.set(true);
    this.importProgress.set(0);
    this.importStage.set('uploading');
    this.importFileName.set(file.name);
    this.importLoadedMb.set('0.0');
    this.importTotalMb.set((file.size / (1024 * 1024)).toFixed(1));
    this.importSummary.set(null);
    this.importErrorMsg.set('');
    this.toast.info('جاري رفع واستيراد حزمة المتجر وتوزيع الصور في قاعدة البيانات...');

    this.adminService.importStorePackageWithProgress(file, clean, this.selectedTenantId).subscribe({
      next: event => {
        if (event.type === 'progress') {
          this.importProgress.set(event.percent);
          this.importLoadedMb.set((event.loaded / (1024 * 1024)).toFixed(1));
          this.importTotalMb.set((event.total / (1024 * 1024)).toFixed(1));
          return;
        }
        if (event.type === 'processing') {
          this.importProgress.set(100);
          this.importStage.set('processing');
          return;
        }
        if (event.type === 'done') {
          const res = event.body;
          this.isImporting.set(false);
          input.value = '';
          if (res && res.success) {
            this.importStage.set('done');
            this.importSummary.set(res.data || res);
            this.toast.success(res.message || 'تم استيراد حزمة المتجر وتطبيقها بنجاح!');
            this.loadStats();
          } else {
            this.importStage.set('error');
            this.importErrorMsg.set(res?.message || 'فشل استيراد الحزمة.');
            this.toast.error(res?.message || 'فشل استيراد الحزمة.');
          }
        }
      },
      error: err => {
        this.isImporting.set(false);
        this.importStage.set('error');
        const msg = err?.error?.message || err?.message || 'حدث خطأ أثناء استيراد الحزمة.';
        this.importErrorMsg.set(msg);
        input.value = '';
        this.toast.error('حدث خطأ أثناء استيراد الحزمة: ' + msg);
        console.error(err);
      }
    });
  }

  onResetAndReseed(): void {
    if (!confirm('تحذير: هل تريد إعادة تهيئة وحقن قاعدة البيانات بقالب السوبرماركت الافتراضي النظيف؟')) {
      return;
    }

    this.isReseeding.set(true);
    this.toast.info('جاري إعادة تهيئة البيانات وحقن قالب التجزئة النظيف...');

    this.adminService.reseedSampleData().subscribe({
      next: () => {
        this.isReseeding.set(false);
        this.toast.success('تمت إعادة تهيئة البيانات الافتراضية بنجاح!');
        this.loadStats();
      },
      error: err => {
        this.isReseeding.set(false);
        this.toast.error('فشلت عملية إعادة التهيئة.');
        console.error(err);
      }
    });
  }

  toggleGuide(): void {
    this.showGuideModal.set(!this.showGuideModal());
  }
}

