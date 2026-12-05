import { Injectable, inject, signal } from '@angular/core';
import { LanguageService } from './language.service';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  text: string;
  actionText?: string;
  actionCallback?: () => void;
}

@Injectable({
  providedIn: 'root'
})
export class NotificationService {
  private readonly languageService = inject(LanguageService);
  toasts = signal<ToastMessage[]>([]);

  private localizeApiMessage(rawText: string, type: 'success' | 'error' | 'info' | 'warning'): string {
    const text = (rawText || '').trim();
    if (!text || this.languageService.currentLang() !== 'en') return text;
    if (!/[\u0600-\u06FF]/.test(text)) return text;

    const rules: [RegExp, string][] = [
      [/تمت إضافة.*السلة|تمت الإضافة للسلة/i, 'Added to cart'],
      [/تم (?:حفظ|تحديث) الإعدادات/i, 'Settings saved successfully'],
      [/تم الحفظ بنجاح/i, 'Saved successfully'],
      [/تم التحديث بنجاح/i, 'Updated successfully'],
      [/تم الحذف بنجاح/i, 'Deleted successfully'],
      [/تم إلغاء الطلب/i, 'Order cancelled'],
      [/تم (?:إرسال|تأكيد|إنشاء) الطلب/i, 'Order placed successfully'],
      [/تم إرسال كود التحقق|تم إرسال الرمز/i, 'Verification code sent'],
      [/تم التحقق بنجاح/i, 'Verified successfully'],
      [/تم نسخ/i, 'Copied to clipboard'],
      [/المتجر مغلق|استقبال الطلبات متوقف/i, 'Store is currently closed for orders'],
      [/الحد الأدنى للطلب/i, 'Minimum order amount not met'],
      [/الكمية المطلوبة غير متوفرة|نفذت الكمية|المخزون غير كاف/i, 'Requested quantity is out of stock'],
      [/كود الخصم غير صحيح|الكوبون غير صالح|انتهت صلاحية/i, 'Invalid or expired promo code'],
      [/غير مصرح|يرجى تسجيل الدخول|انتهت الجلسة/i, 'Please sign in to continue'],
      [/رقم الهاتف غير صحيح|رقم الموبايل غير صحيح/i, 'Invalid phone number'],
      [/كود التحقق غير صحيح|الرمز غير صحيح/i, 'Invalid verification code'],
      [/لم يتم العثور على/i, 'Requested item not found'],
      [/تعذر الاتصال|فشل الاتصال|خطأ في الشبكة/i, 'Connection error, please try again'],
      [/تمت إزالة.*المفضلة/i, 'Removed from wishlist'],
      [/تمت إضافة.*المفضلة/i, 'Added to wishlist']
    ];

    for (const [pattern, translation] of rules) {
      if (pattern.test(text)) return translation;
    }

    if (type === 'success') return 'Operation completed successfully';
    if (type === 'error') return 'Something went wrong. Please try again.';
    if (type === 'warning') return 'Please check your input and try again.';
    return text;
  }

  show(
    text: any,
    type: 'success' | 'error' | 'info' | 'warning' = 'info',
    durationMs = 4000,
    actionText?: string,
    actionCallback?: () => void
  ) {
    let cleanText = text;
    if (cleanText && typeof cleanText === 'object') {
      cleanText = cleanText.message || (Array.isArray(cleanText.errors) ? cleanText.errors.join(' - ') : '') || cleanText.title || '';
    }
    if (typeof cleanText === 'string' && cleanText.trim().startsWith('{')) {
      try {
        const parsed = JSON.parse(cleanText.trim());
        if (parsed.message) cleanText = parsed.message;
        else if (Array.isArray(parsed.errors) && parsed.errors.length) cleanText = parsed.errors.join(' - ');
        else if (parsed.title) cleanText = parsed.title;
      } catch {}
    }

    const id = 'toast_' + Math.random().toString(36).substring(2, 8);
    const localized = this.localizeApiMessage(String(cleanText || ''), type);
    const msg: ToastMessage = { id, type, text: localized, actionText, actionCallback };

    this.toasts.update(list => [...list, msg]);

    setTimeout(() => {
      this.remove(id);
    }, durationMs);
  }

  success(text: string, actionText?: string, actionCallback?: () => void) {
    this.show(text, 'success', 4000, actionText, actionCallback);
  }

  error(text: string) {
    this.show(text, 'error');
  }

  info(text: string) {
    this.show(text, 'info');
  }

  warning(text: string) {
    this.show(text, 'warning');
  }

  remove(id: string) {
    this.toasts.update(list => list.filter(t => t.id !== id));
  }
}
