import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../../core/services/api.service';
import { AuthService } from '../../../core/services/auth.service';
import { NotificationService } from '../../../core/services/notification.service';
import { AdminUserItem } from '../../../core/models/models';
import { isPlatformContext } from '../../../core/services/store-context';
import { hasPosModule } from '../../../core/constants/store-modules';
import {
  ADMIN_PERMISSION_GROUPS,
  ADMIN_PERMISSION_PRESETS,
  DEFAULT_STAFF_PERMISSIONS,
  POS_CASHIER_DEFAULTS,
  POS_CUSTOM_MARKER,
  POS_PERMISSION_GROUPS,
  POS_PERMISSION_PRESETS,
  isPosOnlyPermissions
} from '../../../core/constants/admin-permissions';
import {
  CustomSelectComponent,
  CustomSelectOption
} from '../../../shared/components/custom-select/custom-select.component';
import { SheetDirective } from '../../../shared/directives/sheet.directive';
import { TapOpenDirective } from '../../../shared/directives/tap-open.directive';

@Component({
  selector: 'app-admin-users',
  standalone: true,
  imports: [CommonModule, FormsModule, CustomSelectComponent, SheetDirective, TapOpenDirective],
  templateUrl: './admin-users.component.html',
  styleUrls: ['./admin-users.component.scss']
})
export class AdminUsersComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly auth = inject(AuthService);
  private readonly toast = inject(NotificationService);

  activeTab = signal<'server' | 'users'>('users');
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
  showEditModal = signal<boolean>(false);
  editTargetUser = signal<AdminUserItem | null>(null);
  branches = signal<{ id: number; name: string }[]>([]);
  pinTargetUser = signal<AdminUserItem | null>(null);
  pinValue = '';

  readonly permissionGroups = ADMIN_PERMISSION_GROUPS;
  readonly permissionPresets = ADMIN_PERMISSION_PRESETS;
  readonly posPermissionGroups = POS_PERMISSION_GROUPS;
  readonly posPermissionPresets = POS_PERMISSION_PRESETS;

  editForm = {
    fullName: '',
    email: '',
    role: 'Staff',
    isActive: true,
    branchId: null as number | null,
    consoleAccess: true,
    posAccess: false,
    pin: '',
    password: '',
    showPin: false,
    permissions: [] as string[],
    posPermissions: [] as string[]
  };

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
    pin: '',
    showPin: false,
    consoleAccess: true,
    posAccess: false,
    branchId: null as number | null,
    permissions: [...DEFAULT_STAFF_PERMISSIONS] as string[],
    posPermissions: [...POS_CASHIER_DEFAULTS]
  };

  isPlatform = isPlatformContext();

  readonly modalRoleOptions: CustomSelectOption[] = [
    { value: 'Staff', label: 'موظف', sub: 'صلاحيات مخصصة' },
    { value: 'Manager', label: 'مدير', sub: 'كامل الصلاحيات' }
  ];

  readonly tableRoleOptions = computed<CustomSelectOption[]>(() => {
    const opts: CustomSelectOption[] = [];
    if (this.isPlatform && this.auth.currentAdmin()?.role === 'SuperAdmin') {
      opts.push({ value: 'SuperAdmin', label: 'مدير المنصة' });
    }
    opts.push({ value: 'Manager', label: 'مدير' });
    opts.push({ value: 'Staff', label: 'موظف' });
    return opts;
  });

  readonly branchOptions = computed<CustomSelectOption[]>(() => [
    { value: null, label: 'كل الفروع' },
    ...this.branches().map(b => ({ value: b.id, label: b.name }))
  ]);

  userInitial(name: string): string {
    const trimmed = (name || '').trim();
    return trimmed ? trimmed.charAt(0).toUpperCase() : '؟';
  }

  userContactLine(user: AdminUserItem): string {
    const email = (user.email || '').trim();
    const username = (user.username || '').trim();
    if (email && username && username.toLowerCase() !== email.toLowerCase()) {
      return `${email} · @${username}`;
    }
    if (email) return email;
    if (username) return `@${username}`;
    return '';
  }

  /** يظهر خيار POS وPIN فقط إذا كان المتجر يفعّل موديول شاشة البيع */
  get hasPos(): boolean { return !this.isPlatform && hasPosModule(this.auth.currentAdmin()?.modules); }
  get visiblePermissionGroups() {
    return this.permissionGroups
      .map(g => ({ ...g, items: g.items.filter(i => !i.posOnly || this.hasPos) }))
      .filter(g => g.items.length > 0);
  }
  get visibleConsolePermissionGroups() {
    return this.visiblePermissionGroups
      .map(g => ({ ...g, items: g.items.filter(i => i.key !== 'pos.sell') }))
      .filter(g => g.items.length > 0);
  }
  get visiblePermissionPresets() {
    return this.permissionPresets.filter(p => !p.posOnly || this.hasPos);
  }
  get visibleConsolePresets() {
    return this.visiblePermissionPresets.filter(p => p.id !== 'pos-cashier');
  }
  isPosRole(role: string): boolean { return role === 'Cashier' || role === 'Waiter'; }
  get newUserNeedsPin(): boolean {
    return this.hasPos && this.newUser.posAccess;
  }

  generatePin(target: 'new' | 'edit'): void {
    const pin = String(Math.floor(1000 + Math.random() * 9000));
    if (target === 'new') {
      this.newUser.pin = pin;
      this.newUser.showPin = true;
    } else {
      this.editForm.pin = pin;
      this.editForm.showPin = true;
    }
  }

  hasPerm(list: string[], key: string): boolean {
    return list.includes(key);
  }

  togglePerm(target: 'new' | 'edit', key: string): void {
    const arr = target === 'new' ? this.newUser.permissions : this.editForm.permissions;
    const next = arr.includes(key) ? arr.filter(p => p !== key) : [...arr, key];
    if (target === 'new') this.newUser.permissions = next;
    else this.editForm.permissions = next;
  }

  applyPreset(target: 'new' | 'edit', perms: string[]): void {
    const allowed = new Set(this.visibleConsolePermissionGroups.flatMap(g => g.items.map(i => i.key)));
    const next = perms.filter(p => allowed.has(p));
    if (target === 'new') {
      this.newUser.role = 'Staff';
      this.newUser.permissions = next;
      if (perms.includes('pos.sell') && this.hasPos) this.newUser.posAccess = true;
    } else {
      this.editForm.role = 'Staff';
      this.editForm.permissions = next;
      if (perms.includes('pos.sell') && this.hasPos) this.editForm.posAccess = true;
    }
  }

  selectAllPerms(target: 'new' | 'edit', select: boolean): void {
    const next = select ? this.visibleConsolePermissionGroups.flatMap(g => g.items.map(i => i.key)) : [];
    if (target === 'new') this.newUser.permissions = next;
    else this.editForm.permissions = next;
  }

  togglePosPerm(target: 'new' | 'edit', key: string): void {
    const form = target === 'new' ? this.newUser : this.editForm;
    form.posPermissions = form.posPermissions.includes(key)
      ? form.posPermissions.filter(p => p !== key)
      : [...form.posPermissions, key];
  }

  setPosPerms(target: 'new' | 'edit', perms: string[]): void {
    (target === 'new' ? this.newUser : this.editForm).posPermissions = [...perms];
  }

  selectAllPosPerms(target: 'new' | 'edit'): void {
    this.setPosPerms(target, this.posPermissionGroups.flatMap(g => g.items.map(i => i.key)));
  }

  permCount(user: AdminUserItem): number {
    return (user.permissions || []).filter(p => p !== POS_CUSTOM_MARKER).length;
  }

  roleDisplay(user: AdminUserItem): string {
    if (user.role === 'SuperAdmin') return this.isPlatform ? 'مدير المنصة' : 'مدير';
    if (user.role === 'Manager') return 'مدير';
    if (user.role === 'Cashier' || user.role === 'Waiter') return 'موظف (POS)';
    return 'موظف';
  }

  ngOnInit(): void {
    this.loadUsers();
    if (!this.isPlatform) {
      this.loadWorkspaceStatus();
      this.loadBranches();
    }
  }

  loadBranches(): void {
    this.api.get<any[]>('admin/restaurant/branches').subscribe({
      next: (list) => this.branches.set((list || []).map(b => ({ id: b.id, name: b.name }))),
      error: () => this.branches.set([])
    });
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
      pin: '',
      showPin: false,
      consoleAccess: true,
      posAccess: false,
      branchId: null,
      permissions: [...DEFAULT_STAFF_PERMISSIONS],
      posPermissions: [...POS_CASHIER_DEFAULTS]
    };
    this.showAddModal.set(true);
  }

  closeAddModal(): void {
    this.showAddModal.set(false);
  }

  submitAddUser(): void {
    if (!this.newUser.fullName.trim()) {
      this.toast.error('يرجى إدخال الاسم الكامل.');
      return;
    }
    const useConsole = this.isPlatform ? true : this.newUser.consoleAccess;
    const usePos = this.hasPos && this.newUser.posAccess;

    if (!useConsole && !usePos) {
      this.toast.error('يرجى تفعيل دخول لوحة التحكم أو دخول شاشة البيع (POS) على الأقل.');
      return;
    }
    if (useConsole && !this.newUser.email.trim()) {
      this.toast.error('يرجى إدخال البريد الإلكتروني لدخول لوحة التحكم.');
      return;
    }
    if (!this.isPlatform && useConsole && this.newUser.role === 'Staff' && this.newUser.permissions.length === 0) {
      this.toast.error('يرجى تحديد صلاحية واحدة على الأقل للوحة التحكم.');
      return;
    }
    if (usePos && !/^[0-9]{4,6}$/.test((this.newUser.pin || '').trim())) {
      this.toast.error('رمز PIN يجب أن يتكون من 4 إلى 6 أرقام.');
      return;
    }

    const effectiveRole = useConsole ? this.newUser.role : 'Staff';
    let finalPermissions: string[] | undefined;
    if (effectiveRole === 'Staff') {
      const list = new Set<string>(useConsole ? this.newUser.permissions.filter(p => !p.startsWith('pos.')) : []);
      if (usePos) ['pos.sell', POS_CUSTOM_MARKER, ...this.newUser.posPermissions].forEach(p => list.add(p));
      finalPermissions = Array.from(list);
    }

    const payload = {
      fullName: this.newUser.fullName.trim(),
      email: useConsole ? this.newUser.email.trim() : '',
      username: useConsole ? (this.newUser.username.trim() || undefined) : undefined,
      role: effectiveRole,
      password: useConsole ? (this.newUser.password || undefined) : undefined,
      pin: usePos ? this.newUser.pin.trim() : undefined,
      branchId: this.newUser.branchId,
      permissions: finalPermissions
    };

    this.isSaving.set(true);
    this.auth.createAdminUser(payload).subscribe({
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
      isActive: newStatus,
      branchId: user.branchId ?? null,
      permissions: user.role === 'Staff' ? (user.permissions || []) : undefined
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
      isActive: user.isActive,
      branchId: user.branchId ?? null,
      permissions: newRole === 'Staff' ? (user.permissions && user.permissions.length ? user.permissions : [...DEFAULT_STAFF_PERMISSIONS]) : undefined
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

  openEditModal(user: AdminUserItem): void {
    this.editTargetUser.set(user);
    const existingPerms = user.permissions && user.permissions.length ? user.permissions : [...DEFAULT_STAFF_PERMISSIONS];
    const isMgr = user.role === 'Manager' || user.role === 'SuperAdmin';
    const hasPosPerm = isMgr || user.role === 'Cashier' || user.role === 'Waiter' || existingPerms.includes('pos.sell');
    const hasConsolePerm = user.role !== 'Cashier' && user.role !== 'Waiter' && !isPosOnlyPermissions(existingPerms);
    this.editForm = {
      fullName: user.fullName,
      email: user.email || '',
      role: isMgr ? user.role : 'Staff',
      isActive: user.isActive,
      branchId: user.branchId ?? null,
      consoleAccess: hasConsolePerm,
      posAccess: this.hasPos && hasPosPerm,
      pin: '',
      password: '',
      showPin: false,
      permissions: existingPerms.filter(p => !p.startsWith('pos.')),
      posPermissions: hasPosPerm
        ? existingPerms.filter(p => p.startsWith('pos.') && p !== 'pos.sell' && p !== POS_CUSTOM_MARKER)
        : [...POS_CASHIER_DEFAULTS]
    };
    this.showEditModal.set(true);
  }

  closeEditModal(): void {
    this.showEditModal.set(false);
    this.editTargetUser.set(null);
  }

  saveEditUser(): void {
    const target = this.editTargetUser();
    if (!target) return;
    if (!this.editForm.fullName.trim()) {
      this.toast.error('يرجى إدخال الاسم الكامل.');
      return;
    }
    const useConsole = this.editForm.consoleAccess;
    const usePos = this.hasPos && this.editForm.posAccess;
    if (!useConsole && !usePos) {
      this.toast.error('يرجى تفعيل دخول لوحة التحكم أو دخول شاشة البيع (POS) على الأقل.');
      return;
    }
    if (useConsole && this.editForm.role === 'Staff' && this.editForm.permissions.length === 0) {
      this.toast.error('يرجى تحديد صلاحية واحدة على الأقل للوحة التحكم.');
      return;
    }
    const trimmedPin = (this.editForm.pin || '').trim();
    if (trimmedPin.length > 0 && !/^[0-9]{4,6}$/.test(trimmedPin)) {
      this.toast.error('رمز PIN يجب أن يتكون من 4 إلى 6 أرقام.');
      return;
    }
    if (usePos && !target.hasPin && trimmedPin.length === 0) {
      this.toast.error('يرجى تعيين رمز PIN لهذا المستخدم لتفعيل شاشة البيع.');
      return;
    }

    const trimmedPassword = (this.editForm.password || '').trim();
    if (!target.hasPassword && useConsole && trimmedPassword.length > 0 && trimmedPassword.length < 6) {
      this.toast.error('يجب ألا تقل كلمة المرور الجديدة عن 6 أحرف.');
      return;
    }

    const effectiveRole = useConsole ? this.editForm.role : 'Staff';
    let finalPermissions: string[] | undefined;
    if (effectiveRole === 'Staff') {
      const list = new Set<string>(useConsole ? this.editForm.permissions.filter(p => !p.startsWith('pos.')) : []);
      if (usePos) ['pos.sell', POS_CUSTOM_MARKER, ...this.editForm.posPermissions].forEach(p => list.add(p));
      finalPermissions = Array.from(list);
    }

    this.isSaving.set(true);
    this.auth.updateAdminUser(target.id, {
      fullName: this.editForm.fullName.trim(),
      email: useConsole ? (this.editForm.email.trim() || undefined) : undefined,
      role: effectiveRole,
      isActive: this.editForm.isActive,
      branchId: this.editForm.branchId,
      pin: usePos && trimmedPin.length > 0 ? trimmedPin : undefined,
      password: !target.hasPassword && useConsole && trimmedPassword.length > 0 ? this.editForm.password : undefined,
      permissions: finalPermissions
    }).subscribe({
      next: () => {
        this.isSaving.set(false);
        this.toast.success('تم تحديث بيانات وصلاحيات المستخدم بنجاح.');
        this.closeEditModal();
        this.loadUsers();
      },
      error: (err) => {
        this.isSaving.set(false);
        this.toast.error(err?.error?.message || 'تعذر تحديث صلاحيات المستخدم.');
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
      this.toast.error('رمز PIN يجب أن يتكون من 4 إلى 6 أرقام.');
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

