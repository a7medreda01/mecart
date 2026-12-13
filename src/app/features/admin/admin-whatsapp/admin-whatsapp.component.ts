import { Component, OnInit, OnDestroy, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AdminService } from '../../../core/services/admin.service';
import { NotificationService } from '../../../core/services/notification.service';
import {
  WhatsAppAccount,
  WhatsAppGatewaySettings,
  PostDeliverySettings
} from '../../../core/models/models';

@Component({
  selector: 'app-admin-whatsapp',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './admin-whatsapp.component.html',
  styleUrl: './admin-whatsapp.component.scss'
})
export class AdminWhatsAppComponent implements OnInit, OnDestroy {
  private readonly adminService = inject(AdminService);
  private readonly toast = inject(NotificationService);

  activeTab = signal<'gateway' | 'accounts' | 'post_delivery'>('accounts');

  // Single-session Store WhatsApp Account State
  accounts = signal<WhatsAppAccount[]>([]);
  accountsError = signal(false);
  isLoadingAccounts = signal<boolean>(false);

  // Account Connect / QR Modal
  selectedAccountForConnect = signal<WhatsAppAccount | null>(null);
  selectedAccountQrUrl = signal<string | null>(null);
  isLoadingAccountQr = signal<boolean>(false);
  accountPairPhone = '';
  accountPairingCode = signal<string | null>(null);
  isRequestingAccountPairCode = signal<boolean>(false);
  accountConnectionError = signal<string | null>(null);

  // Live Status State
  connectionStatus = signal<'connected' | 'qr_ready' | 'connecting' | 'disconnected' | 'offline'>('connecting');
  connectedPhone = signal<string | null>(null);
  isLoading = signal<boolean>(false);

  // Notification Triggers Settings
  gatewaySettings = signal<WhatsAppGatewaySettings>({
    isEnabled: true,
    baseUrl: 'https://whatsapp.mecart.cloud',
    hasApiKeyConfigured: false,
    sendOnOrderPlaced: true,
    sendOnOrderConfirmed: true,
    sendOnKitchenWeighed: true,
    sendOnOutForDelivery: true,
    sendOnOrderCompleted: true,
    sendOnOrderCancelled: true,
    notifyCashierOnNewOrder: true,
    cashierWhatsAppNumber: '01000000000',
    cashierNotificationDelaySeconds: 3,
    defaultNotificationSessionId: 'default'
  });
  isSavingSettings = signal<boolean>(false);

  // Test Message
  testPhone = '';
  testSessionId = 'default';
  testMessage = 'تجربة إرسال رسالة من منصة المتجر الإلكتروني 🔥 - بوابة الواتساب الذاتية تعمل بنجاح!';
  isSendingTest = signal<boolean>(false);

  // Post Delivery Follow-up Settings
  postDeliverySettings = signal<PostDeliverySettings>({
    isEnabled: true,
    delayHours: 24,
    messageTemplate: 'أهلاً بك يا {اسم_العميل} 🔥، نسعد بخدمتك في متجرنا لطلبك #{رقم_الطلب}. نأمل أن تكون راضياً عن جودة المنتجات وسرعة التوصيل! لأي استفسار: {هاتف_المتجر}'
  });
  isSavingPostDelivery = signal<boolean>(false);

  private pollInterval: ReturnType<typeof setInterval> | null = null;
  private accountsRequestPending = false;

  ngOnInit() {
    this.loadAccounts();
    this.loadGatewaySettings();
    this.loadPostDeliverySettings();

    this.pollInterval = setInterval(() => {
      this.refreshStatusSilently();
      if (this.activeTab() === 'accounts' || this.activeTab() === 'gateway' || this.selectedAccountForConnect()) {
        this.refreshAccountsSilently();
      }
    }, 6000);
  }

  ngOnDestroy() {
    if (this.pollInterval) {
      clearInterval(this.pollInterval);
    }
  }

  setTab(tab: 'accounts' | 'gateway' | 'post_delivery') {
    this.activeTab.set(tab);
    if (tab === 'accounts') {
      this.loadAccounts();
    } else if (tab === 'post_delivery') {
      this.loadPostDeliverySettings();
    }
  }

  loadAccounts() {
    this.accountsError.set(false);
    this.isLoadingAccounts.set(true);
    this.adminService.getWhatsAppAccounts().subscribe({
      next: (res: any) => {
        this.isLoadingAccounts.set(false);
        const list = res?.data || res || [];
        this.applyAccounts(list);
      },
      error: () => {
        this.isLoadingAccounts.set(false);
        this.accountsError.set(true);
      }
    });
  }

  refreshAccountsSilently() {
    if (this.accountsRequestPending) return;
    this.accountsRequestPending = true;
    this.adminService.getWhatsAppAccounts().subscribe({
      next: (res: any) => {
        this.accountsRequestPending = false;
        this.accountConnectionError.set(null);
        const list = res?.data || res || [];
        this.applyAccounts(list);
      },
      error: () => {
        this.accountsRequestPending = false;
        this.accountConnectionError.set('تعذر تحديث حالة الربط من الخادم. نجاح المسح على الهاتف لا يؤكد اكتمال الاتصال؛ أعد المحاولة بعد قليل.');
      }
    });
  }

  private applyAccounts(list: WhatsAppAccount[]) {
    const normalized = Array.isArray(list) ? list : [];
    this.accounts.set(normalized);
    const main = normalized.find(a => a.isDefaultNotifications) || normalized[0];
    if (main) {
      this.connectionStatus.set(main.connectionStatus as any);
      this.connectedPhone.set(main.phoneNumber || null);
      this.testSessionId = main.sessionId;
    }
    const current = this.selectedAccountForConnect();
    const updated = current && this.accounts().find(a => a.sessionId === current.sessionId);
    if (updated) {
      this.selectedAccountForConnect.set(updated);
      if (updated.connectionStatus === 'connected') {
        this.selectedAccountQrUrl.set(null);
        this.accountPairingCode.set(null);
        if (current.connectionStatus !== 'connected') {
          this.toast.success('تم ربط الرقم بنجاح، ويمكن اختياره لإشعارات المتجر.');
        }
      } else if (updated.hasQr) {
        this.refreshAccountQr(updated.sessionId);
      }
    }
  }

  hasConnectedAccount(): boolean {
    return this.accounts().some(a => a.connectionStatus === 'connected');
  }

  openConnectAccountModal(account: WhatsAppAccount) {
    this.accountConnectionError.set(null);
    this.selectedAccountForConnect.set(account);
    this.accountPairPhone = '';
    this.accountPairingCode.set(null);
    this.selectedAccountQrUrl.set(null);
    this.refreshAccountQr(account.sessionId);
    this.refreshAccountsSilently();
  }

  closeConnectAccountModal() {
    this.selectedAccountForConnect.set(null);
    this.selectedAccountQrUrl.set(null);
    this.accountPairingCode.set(null);
    this.loadAccounts();
  }

  refreshAccountQr(sessionId: string) {
    this.isLoadingAccountQr.set(true);
    this.adminService.getWhatsAppAccountQr(sessionId).subscribe({
      next: (res: any) => {
        this.isLoadingAccountQr.set(false);
        const data = res?.data || res;
        if (this.selectedAccountForConnect()?.sessionId !== sessionId) return;
        this.selectedAccountQrUrl.set(data?.status === 'connected' ? null : data?.qrDataUrl || null);
        if (data?.status === 'connected') this.refreshAccountsSilently();
      },
      error: () => {
        this.isLoadingAccountQr.set(false);
      }
    });
  }

  requestAccountPairCode() {
    const acc = this.selectedAccountForConnect();
    if (!acc) return;

    const phone = this.accountPairPhone.trim().replace(/[^\d]/g, '');
    if (!phone) {
      this.toast.error('يرجى إدخال رقم الهاتف لطلب كود الاقتران.');
      return;
    }

    this.isRequestingAccountPairCode.set(true);
    this.adminService.requestWhatsAppAccountPairCode(acc.sessionId, phone).subscribe({
      next: (res: any) => {
        this.isRequestingAccountPairCode.set(false);
        const data = res?.data || res;
        if (data?.pairingCode) {
          this.accountPairingCode.set(data.pairingCode);
          this.toast.success('تم استخراج كود الاقتران بنجاح! أدخله في تطبيق واتساب بالهاتف.');
        } else {
          this.toast.error(data?.message || 'تعذر جلب كود الاقتران.');
        }
      },
      error: (err: any) => {
        this.isRequestingAccountPairCode.set(false);
        this.toast.error(err?.error?.message || 'حدث خطأ أثناء طلب كود الاقتران.');
      }
    });
  }

  logoutAccount(account: WhatsAppAccount) {
    if (!confirm(`هل أنت متأكد من رغبتك في تسجيل خروج وفصل رقم "${account.displayName}"؟`)) return;

    this.adminService.logoutWhatsAppAccount(account.sessionId).subscribe({
      next: () => {
        this.toast.success(`تم تسجيل خروج رقم "${account.displayName}" بنجاح.`);
        this.loadAccounts();
      },
      error: (err: any) => {
        this.toast.error(err?.error?.message || 'فشل تسجيل الخروج.');
      }
    });
  }

  restartAccount(account: WhatsAppAccount) {
    this.adminService.restartWhatsAppAccount(account.sessionId).subscribe({
      next: () => {
        this.toast.success(`جاري إعادة تشغيل جلسة "${account.displayName}"...`);
        setTimeout(() => this.loadAccounts(), 1500);
      },
      error: (err: any) => {
        this.toast.error(err?.error?.message || 'فشل إعادة التشغيل.');
      }
    });
  }

  deleteAccount(account: WhatsAppAccount) {
    if (!confirm('هل تريد حذف الجلسة الحالية وتوليد جلسة واتساب جديدة عشوائية لهذا المتجر؟ سيتم فصل أي ربط حالي.')) return;

    this.adminService.deleteWhatsAppAccount(account.sessionId).subscribe({
      next: () => {
        this.toast.success('تم إعادة تعيين جلسة الواتساب وتوليد معرّف جديد.');
        this.loadAccounts();
      },
      error: (err: any) => {
        this.toast.error(err?.error?.message || 'فشل إعادة تعيين الجلسة.');
      }
    });
  }

  insertPostDeliveryPlaceholder(placeholder: string) {
    const current = this.postDeliverySettings();
    this.postDeliverySettings.set({
      ...current,
      messageTemplate: current.messageTemplate + ' ' + placeholder + ' '
    });
  }

  loadPostDeliverySettings() {
    this.adminService.getPostDeliverySettings().subscribe({
      next: (res: any) => {
        const data = res?.data || res;
        if (data) {
          this.postDeliverySettings.set(data);
        }
      }
    });
  }

  savePostDeliverySettings() {
    if (!this.postDeliverySettings().messageTemplate.trim()) {
      this.toast.error('يرجى كتابة نص رسالة المتابعة');
      return;
    }

    this.isSavingPostDelivery.set(true);
    this.adminService.updatePostDeliverySettings(this.postDeliverySettings()).subscribe({
      next: () => {
        this.isSavingPostDelivery.set(false);
        this.toast.success('تم حفظ إعدادات رسائل ما بعد استلام الطلب بنجاح! 💾');
      },
      error: (err: any) => {
        this.isSavingPostDelivery.set(false);
        this.toast.error(err?.error?.message || 'فشل حفظ الإعدادات');
      }
    });
  }

  loadGatewaySettings() {
    this.adminService.getGatewaySettings().subscribe({
      next: (settings) => {
        if (settings) {
          this.gatewaySettings.set({
            ...this.gatewaySettings(),
            ...settings
          });
        }
      },
      error: () => {}
    });
  }

  saveGatewayUrl() {
    if (!this.gatewaySettings().baseUrl.trim()) {
      this.toast.error('يرجى إدخال رابط خادم الواتساب.');
      return;
    }
    this.isSavingSettings.set(true);
    this.adminService.updateGatewaySettings(this.gatewaySettings()).subscribe({
      next: (updated) => {
        this.isSavingSettings.set(false);
        this.gatewaySettings.set(updated);
        this.toast.success('تم تحديث رابط خادم الواتساب! جاري فحص الاتصال...');
        setTimeout(() => this.refreshAccountsSilently(), 1000);
      },
      error: () => {
        this.isSavingSettings.set(false);
        this.toast.error('فشل حفظ رابط الخادم.');
      }
    });
  }

  saveNotificationTriggers() {
    this.isSavingSettings.set(true);
    this.adminService.updateGatewaySettings(this.gatewaySettings()).subscribe({
      next: (updated) => {
        this.isSavingSettings.set(false);
        this.gatewaySettings.set(updated);
        this.toast.success('تم حفظ إعدادات إرسال إشعارات الواتساب بنجاح! 💾');
      },
      error: () => {
        this.isSavingSettings.set(false);
        this.toast.error('حدث خطأ أثناء حفظ إعدادات الإشعارات.');
      }
    });
  }

  getMainSessionId(): string {
    const defaultAcc = this.accounts().find(a => a.isDefaultNotifications) || this.accounts()[0];
    return defaultAcc?.sessionId || 'default';
  }

  refreshStatusSilently() {
    const sessId = this.getMainSessionId();
    this.adminService.getWhatsAppStatus(sessId).subscribe({
      next: (res: any) => {
        const data = res?.data || res;
        this.connectionStatus.set(data?.status || 'disconnected');
        this.connectedPhone.set(data?.connectedPhone || null);
      },
      error: () => {
        this.connectionStatus.set('offline');
      }
    });
  }

  sendTest() {
    if (!this.testPhone.trim() || !this.testMessage.trim()) {
      this.toast.error('يرجى إدخال رقم المستلم ونص الرسالة.');
      return;
    }

    this.isSendingTest.set(true);
    this.adminService.sendWhatsAppTestMessage(this.testPhone.trim(), this.testMessage.trim(), this.testSessionId).subscribe({
      next: () => {
        this.isSendingTest.set(false);
        this.toast.success('تم إرسال الرسالة التجريبية بنجاح عبر بوابة الواتساب الذاتية! 📲');
      },
      error: (err: any) => {
        this.isSendingTest.set(false);
        this.toast.error(err?.error?.message || 'فشل إرسال الرسالة التجريبية.');
      }
    });
  }
}
