import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../../core/services/api.service';
import { AuthService } from '../../../core/services/auth.service';
import { NotificationService } from '../../../core/services/notification.service';
import { AdminUserItem } from '../../../core/models/models';
import { isPlatformContext } from '../../../core/services/store-context';
import { hasPosModule } from '../../../core/constants/store-modules';

@Component({
  selector: 'app-admin-users',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './admin-users.component.html',
  styleUrls: ['./admin-users.component.scss']
})
export class AdminUsersComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly auth = inject(AuthService);
  private readonly toast = inject(NotificationService);

  activeTab = signal<'server' | 'users'>('server');
  workspaceStatus = signal<any>(null);
  isLoadingWorkspace = signal<boolean>(false);
  users = signal<AdminUserItem[]>([]);
  isLoading = signal<boolean>(true);
  isSaving = signal<boolean>(false);

  // Modals
  showAddModal = signal<boolean>(false);
  showInviteSuccessModal = signal<boolean>(false);
  showDeleteModal = signal<boolean>(false);
  showPinModal = signal<boolean>(false);
  pinTargetUser = signal<AdminUserItem | null>(null);
  pinValue = '';

  createdUser = signal<{
    fullName: string;
    username: string;
    email: string;
    roleName: string;
    inviteLink: string;
    generatedPassword?: string;
  } | null>(null);

  userToDelete = signal<AdminUserItem | null>(null);

  // Add Form Model
  newUser = {
    fullName: '',
    email: '',
    username: '',
    role: 'Staff',
    password: '',
    pin: ''
  };

  isPlatform = isPlatformContext();

  /** الكاشير والويتر بيظهروا بس لو المتجر عنده موديول بيع من الكاشير */
  get hasPos(): boolean { return !this.isPlatform && hasPosModule(this.auth.currentAdmin()?.modules); }
  isPosRole(role: string): boolean { return role === 'Cashier' || role === 'Waiter'; }

  ngOnInit(): void {
    this.loadUsers();
    if (!this.isPlatform) {
      this.loadWorkspaceStatus();
    }
  }

  loadWorkspaceStatus(): void {
    this.isLoadingWorkspace.set(true);
    this.api.get<any>('admin/workspace-status').subscribe({
      next: (data) => {
        this.workspaceStatus.set(data);
        this.isLoadingWorkspace.set(false);
      },
      error: () => {
        this.isLoadingWorkspace.set(false);
      }
    });
  }

  loadUsers(): void {
    this.isLoading.set(true);
    this.auth.getAdminUsers().subscribe({
      next: (data) => {
        this.users.set(data || []);
        this.isLoading.set(false);
      },
      error: (err) => {
        this.isLoading.set(false);
        this.toast.error(err?.error?.message || 'تعذر تحميل قائمة المستخدمين.');
      }
    });
  }

  openAddModal(): void {
    this.newUser = {
      fullName: '',
      email: '',
      username: '',
      role: 'Staff',
      password: '',
      pin: ''
    };
    this.showAddModal.set(true);
  }

  closeAddModal(): void {
    this.showAddModal.set(false);
  }

  submitAddUser(): void {
    const posRole = this.isPosRole(this.newUser.role);
    if (!this.newUser.fullName.trim() || (!posRole && !this.newUser.email.trim())) {
      this.toast.error(posRole ? 'اكتب الاسم.' : 'يرجى ملء الاسم الكامل والبريد الإلكتروني.');
      return;
    }
    if (posRole && !/^[0-9]{4,6}$/.test(this.newUser.pin)) {
      this.toast.error('الـ PIN لازم يكون من 4 لـ 6 أرقام.');
      return;
    }

    this.isSaving.set(true);
    this.auth.createAdminUser(this.newUser).subscribe({
      next: (res) => {
        this.isSaving.set(false);
        this.showAddModal.set(false);

        // Build absolute invite link
        const origin = typeof window !== 'undefined' ? window.location.origin : '';
        const fullInviteLink = origin + (res.inviteLink.startsWith('/') ? res.inviteLink : '/' + res.inviteLink);

        this.createdUser.set({
          fullName: res.fullName,
          username: res.username,
          email: res.email,
          roleName: res.roleName,
          inviteLink: fullInviteLink,
          generatedPassword: res.generatedPassword
        });

        this.showInviteSuccessModal.set(true);
        this.toast.success('تمت إضافة المستخدم بنجاح.');
        this.loadUsers();
      },
      error: (err) => {
        this.isSaving.set(false);
        this.toast.error(err?.error?.message || 'حدث خطأ أثناء إضافة المستخدم.');
      }
    });
  }

  toggleUserStatus(user: AdminUserItem): void {
    if (user.id === this.auth.currentAdmin()?.userId) {
      this.toast.warning('لا يمكنك تعطيل حسابك الحالي.');
      return;
    }

    const newStatus = !user.isActive;
    this.auth.updateAdminUser(user.id, {
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      isActive: newStatus
    }).subscribe({
      next: () => {
        this.toast.success(newStatus ? 'تم تفعيل الحساب.' : 'تم تعطيل الحساب.');
        this.loadUsers();
      },
      error: (err) => {
        this.toast.error(err?.error?.message || 'تعذر تغيير حالة الحساب.');
      }
    });
  }

  changeRole(user: AdminUserItem, newRole: string): void {
    if (user.id === this.auth.currentAdmin()?.userId) {
      this.toast.warning('لا يمكنك تغيير صلاحية حسابك الحالي.');
      return;
    }

    this.auth.updateAdminUser(user.id, {
      fullName: user.fullName,
      email: user.email,
      role: newRole,
      isActive: user.isActive
    }).subscribe({
      next: () => {
        this.toast.success('تم تحديث الرتبة والصلاحية بنجاح.');
        this.loadUsers();
      },
      error: (err) => {
        this.toast.error(err?.error?.message || 'تعذر تحديث الصلاحية.');
      }
    });
  }

  resendInvite(user: AdminUserItem): void {
    this.auth.resendUserInvite(user.id).subscribe({
      next: (res) => {
        const origin = typeof window !== 'undefined' ? window.location.origin : '';
        const fullLink = origin + (res.inviteLink.startsWith('/') ? res.inviteLink : '/' + res.inviteLink);

        this.createdUser.set({
          fullName: user.fullName,
          username: user.username,
          email: user.email || '',
          roleName: user.roleName,
          inviteLink: fullLink
        });
        this.showInviteSuccessModal.set(true);
        this.toast.success('تم تجديد رابط الدعوة.');
      },
      error: (err) => {
        this.toast.error(err?.error?.message || 'تعذر تجديد رابط الدعوة.');
      }
    });
  }

  openPinModal(user: AdminUserItem): void {
    this.pinTargetUser.set(user);
    this.pinValue = '';
    this.showPinModal.set(true);
  }

  closePinModal(): void {
    this.showPinModal.set(false);
    this.pinTargetUser.set(null);
    this.pinValue = '';
  }

  saveUserPin(): void {
    const user = this.pinTargetUser();
    if (!user) return;
    const pin = (this.pinValue || '').trim();
    if (!/^[0-9]{4,6}$/.test(pin)) {
      this.toast.error('PIN البيع لازم يكون من 4 لـ 6 أرقام.');
      return;
    }
    this.isSaving.set(true);
    this.api.put<any>(`admin/users/${user.id}/pin`, { pin }).subscribe({
      next: () => {
        this.isSaving.set(false);
        this.toast.success(`تم تحديث PIN البيع لـ ${user.fullName} بنجاح.`);
        this.closePinModal();
        this.loadUsers();
      },
      error: (err) => {
        this.isSaving.set(false);
        this.toast.error(err?.error?.message || 'تعذر تحديث PIN البيع.');
      }
    });
  }

  promptDelete(user: AdminUserItem): void {
    if (user.id === this.auth.currentAdmin()?.userId) {
      this.toast.warning('لا يمكنك حذف حسابك الحالي.');
      return;
    }
    this.userToDelete.set(user);
    this.showDeleteModal.set(true);
  }

  confirmDelete(): void {
    const user = this.userToDelete();
    if (!user) return;

    this.isSaving.set(true);
    this.auth.deleteAdminUser(user.id).subscribe({
      next: () => {
        this.isSaving.set(false);
        this.showDeleteModal.set(false);
        this.userToDelete.set(null);
        this.toast.success('تم حذف المستخدم بنجاح.');
        this.loadUsers();
      },
      error: (err) => {
        this.isSaving.set(false);
        this.toast.error(err?.error?.message || 'تعذر حذف المستخدم.');
      }
    });
  }

  copyToClipboard(text: string): void {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text).then(() => {
        this.toast.success('تم نسخ الرابط إلى الحافظة.');
      }).catch(() => {
        this.fallbackCopy(text);
      });
    } else {
      this.fallbackCopy(text);
    }
  }

  private fallbackCopy(text: string): void {
    const textArea = document.createElement('textarea');
    textArea.value = text;
    document.body.appendChild(textArea);
    textArea.select();
    try {
      document.execCommand('copy');
      this.toast.success('تم نسخ الرابط بنجاح.');
    } catch {
      this.toast.error('تعذر النسخ التلقائي، يرجى نسخه يدوياً.');
    }
    document.body.removeChild(textArea);
  }

  supportWhatsAppUrl(ws: any): string {
    const storeName = ws?.server?.storeName || '';
    const subdomain = ws?.server?.subdomain || '';
    const text = `السلام عليكم، أرغب في تجديد/ترقية باقة متجر ${storeName} (${subdomain}).`;
    return `https://wa.me/201080225502?text=${encodeURIComponent(text)}`;
  }

  shareViaWhatsApp(link: string, name: string): void {
    const msg = `مرحباً ${name}، تم إنشاء حساب لك في لوحة تحكم المتجر. يمكنك تفعيل حسابك وتعيين كلمة المرور عبر الرابط التالي:\n${link}`;
    const url = `https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank');
  }
}

