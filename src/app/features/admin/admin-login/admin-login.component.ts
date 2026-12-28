import { isPlatformContext } from '../../../core/services/store-context';
import { SettingsService } from '../../../core/services/settings.service';
import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { NotificationService } from '../../../core/services/notification.service';
import { SheetDirective } from '../../../shared/directives/sheet.directive';

@Component({
  selector: 'app-admin-login',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, SheetDirective],
  templateUrl: './admin-login.component.html',
  styleUrl: './admin-login.component.scss'
})
export class AdminLoginComponent implements OnInit {
  readonly platformLogin = isPlatformContext();
  readonly settingsService = inject(SettingsService);
  private readonly authService = inject(AuthService);
  private readonly toast = inject(NotificationService);
  private readonly router = inject(Router);

  ngOnInit() {
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const xdt = urlParams.get('xdt');
      if (xdt) {
        this.isLoading.set(true);
        this.authService.exchangeCrossDomainTicket(xdt).subscribe({
          next: res => {
            this.isLoading.set(false);
            if (res && res.token) {
              this.authService.setAdminSession(res);
              urlParams.delete('xdt');
              const newSearch = urlParams.toString() ? '?' + urlParams.toString() : '';
              history.replaceState(null, '', window.location.pathname + newSearch + window.location.hash);
              this.toast.success(`مرحباً بك مجدداً ${res.fullName || res.usernameOrPhone || ''}`);
              this.router.navigateByUrl('/admin/orders');
            }
          },
          error: err => {
            this.isLoading.set(false);
            console.warn('Cross-domain ticket exchange failed', err);
          }
        });
      }
    }
  }

  username: string = '';
  password: string = '';
  showPassword = signal<boolean>(false);
  isLoading = signal<boolean>(false);
  errorMessage = signal<string | null>(null);

  // Forgot password
  showForgotModal = signal<boolean>(false);
  forgotInput = signal<string>('');
  isForgotSubmitting = signal<boolean>(false);
  forgotResult = signal<{ sent: boolean; resetLink?: string; maskedEmail?: string; message?: string } | null>(null);

  toggleShowPassword() {
    this.showPassword.update(v => !v);
  }

  openForgotModal() {
    this.forgotInput.set(this.username || '');
    this.forgotResult.set(null);
    this.showForgotModal.set(true);
  }

  closeForgotModal() {
    this.showForgotModal.set(false);
  }

  submitForgotPassword() {
    const val = this.forgotInput().trim();
    if (!val) {
      this.toast.error('أدخل اسم المستخدم أو البريد الإلكتروني.');
      return;
    }

    this.isForgotSubmitting.set(true);
    this.authService.forgotPassword(val).subscribe({
      next: (res: any) => {
        this.isForgotSubmitting.set(false);
        this.forgotResult.set({
          sent: true,
          maskedEmail: res?.data?.maskedEmail || res?.maskedEmail,
          message: 'تم إرسال رابط استعادة كلمة المرور إلى بريدك الإلكتروني بنجاح.'
        });
        this.toast.success('تم إرسال رابط الاستعادة إلى بريدك الإلكتروني.');
      },
      error: (err) => {
        this.isForgotSubmitting.set(false);
        this.toast.error(err?.error?.message || 'تعذر معالجة الطلب.');
      }
    });
  }

  copyLink(link: string) {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(link).then(() => this.toast.success('تم نسخ الرابط.')).catch(() => {});
    }
  }

  login() {
    if (!this.username.trim() || !this.password.trim()) {
      this.toast.error('يرجى إدخال اسم المستخدم وكلمة المرور.');
      return;
    }

    this.errorMessage.set(null);
    this.isLoading.set(true);
    this.authService.adminLogin(this.username.trim(), this.password).subscribe({
      next: res => {
        this.isLoading.set(false);
        this.toast.success('تم تسجيل الدخول بنجاح إلى لوحة الإدارة.');
        if (res.isPlatformAdmin) {
          this.router.navigate(['/admin/stores']);
        } else {
          const host = window.location.hostname.toLowerCase();
          const targetSlug = res.tenantSlug;
          if ((host === 'mecart.app' || host === 'www.mecart.app' || host.endsWith('.vercel.app')) && targetSlug) {
            this.authService.createCrossDomainTicket(targetSlug).subscribe({
              next: tRes => {
                const ticket = (tRes as any)?.data?.ticket || (tRes as any)?.ticket;
                window.location.href = `https://${targetSlug}.mecart.app/admin/orders?xdt=${ticket}`;
              },
              error: () => {
                window.location.href = `https://${targetSlug}.mecart.app/admin/login`;
              }
            });
          } else if (targetSlug && !host.includes(targetSlug) && (host === 'localhost' || host === '127.0.0.1')) {
            this.router.navigate(['/admin/orders'], { queryParams: { tenant: targetSlug } });
          } else {
            this.router.navigate(['/admin/orders']);
          }
        }
      },
      error: (err) => {
        this.isLoading.set(false);
        const msg = err?.error?.message || err?.message || 'اسم المستخدم أو كلمة المرور غير صحيحة.';
        this.errorMessage.set(msg);
        this.toast.error(msg);
      }
    });
  }
}
