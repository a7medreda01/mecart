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

    const rules: [RegExp, string | ((m: RegExpMatchArray) => string)][] = [
      [/أدخل اسمك لإتمام الطلب|يرجى إدخال الاسم بالكامل/i, 'Please enter your name to complete the order.'],
      [/أدخل رقم هاتف صحيح|يرجى إدخال رقم الهاتف/i, 'Please enter a valid phone / WhatsApp number.'],
      [/يرجى إدخال العنوان بالتفصيل/i, 'Please enter your detailed delivery address.'],
      [/يرجى اختيار منطقة التوصيل/i, 'Please select a delivery zone.'],
      [/ارفع الروشتة/i, 'Please upload the prescription first.'],
      [/تعذر رفع الروشتة/i, 'Could not upload prescription.'],
      [/تم رفع الروشتة/i, 'Prescription uploaded privately.'],
      [/لا توجد وسيلة دفع متاحة/i, 'No payment method is currently available. Please contact the store.'],
      [/وسيلة الدفع المختارة غير متاحة/i, 'Selected payment method is unavailable.'],
      [/قيمة الطلب أقل من الحد الأدنى\s*\(([^)]+)\)/i, (m) => `Order amount is below the minimum (${m[1]}).`],
      [/الحد الأدنى للطلب/i, 'Minimum order amount not met.'],
      [/انتظر حساب الإجمالي/i, 'Please wait while the total is calculated.'],
      [/تم تسجيل الدخول وتأكيد الحساب بنجاح/i, 'Signed in and account verified successfully.'],
      [/تم تسجيل الدخول بنجاح/i, 'Signed in successfully.'],
      [/تعذر تسجيل الدخول/i, 'Could not sign in. Please try again.'],
      [/تم توفير كود تأكيد مباشر/i, 'Instant verification code provided to complete your order.'],
      [/تم إرسال رمز التحقق|تم إرسال كود التحقق|تم إرسال الرمز/i, 'Verification code sent successfully.'],
      [/يرجى كتابة الكود|يرجى إدخال رمز التحقق/i, 'Please enter the verification code.'],
      [/تم لصق الكود بنجاح/i, 'Code pasted successfully.'],
      [/يرجى تحديد وقت التجهيز المطلوب/i, 'Please select the required preparation time.'],
      [/يرجى اختيار التاريخ المحدد/i, 'Please select a specific date.'],
      [/يرجى اختيار موعد يبدأ بعد/i, 'Please select a time slot at least 15 minutes from now.'],
      [/تم ضبط موعد التوريد/i, 'Delivery schedule set successfully.'],
      [/تم استلام طلبك بنجاح/i, 'Your order has been received! Keep your tracking link.'],
      [/جاري تحميل نموذج البطاقة/i, 'Loading card form, please try again in a moment.'],
      [/يرجى التحقق من بيانات البطاقة/i, 'Please check your card details.'],
      [/تعذر فتح نافذة الدفع الإلكتروني|تعذر بدء عملية الدفع الإلكتروني/i, 'Could not start online payment. Please try again.'],
      [/لم تكتمل عملية الدفع/i, 'Payment was not completed. No order was created.'],
      [/تمت إضافة.*السلة|تمت الإضافة للسلة/i, 'Added to cart'],
      [/تم (?:حفظ|تحديث) الإعدادات/i, 'Settings saved successfully'],
      [/تم الحفظ بنجاح/i, 'Saved successfully'],
      [/تم التحديث بنجاح/i, 'Updated successfully'],
      [/تم الحذف بنجاح/i, 'Deleted successfully'],
      [/تم إلغاء الطلب/i, 'Order cancelled'],
      [/تم (?:إرسال|تأكيد|إنشاء) الطلب/i, 'Order placed successfully'],
      [/تم التحقق بنجاح/i, 'Verified successfully'],
      [/تم نسخ/i, 'Copied to clipboard'],
      [/المتجر مغلق|استقبال الطلبات متوقف/i, 'Store is currently closed for orders'],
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
      const match = text.match(pattern);
      if (match) {
        return typeof translation === 'function' ? translation(match) : translation;
      }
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
