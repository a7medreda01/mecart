/** 1 بوصة = 96px في المتصفح = 25.4 مم. */
const PX_PER_MM = 96 / 25.4;

/** توقيع الشركة في آخر كل فاتورة. */
export const INVOICE_CREDIT = 'Designed & Developed by RunX Tech - www.runxtech.com';

/** هوامش جانبية جوه الإيصال نفسه، عشان الكلام مايلزقش في حافة الورق مهما كان تعريف الطابعة. */
export const RECEIPT_SIDE_MARGIN_MM = { 80: 3, 58: 2 } as const;

/**
 * يظبط مقاس صفحة الطباعة على طول كل إيصال بالظبط.
 * `size: 80mm auto` مش قيمة صالحة في CSS، فالمتصفح بيتجاهلها ويطبع على مقاس الورق الافتراضي
 * (A4 مثلاً) وده سبب المساحة الفاضية فوق وتحت.
 */
export function fitReceiptPages(doc: Document, paperWidthMm: number, selector = '.rc'): void {
  const receipts = Array.from(doc.querySelectorAll<HTMLElement>(selector));
  if (!receipts.length) return;
  const rules = receipts.map((el, i) => {
    // مم زيادة ضد التقريب، وأقل طول أكبر من العرض عشان التعريف مايقلبش الصفحة بالعرض
    const height = Math.max(paperWidthMm + 1, Math.ceil(el.getBoundingClientRect().height / PX_PER_MM) + 1);
    el.style.setProperty('page', `receipt${i}`);
    return `@page receipt${i}{size:${paperWidthMm}mm ${height}mm;margin:0}`;
  });
  const style = doc.createElement('style');
  style.textContent = rules.join('\n');
  doc.head.appendChild(style);
}

/** يطبع مستند إيصالات من iframe مخفي بعد ما الخطوط والصور تتحمل ويتقاس طوله. */
export function printReceiptHtml(html: string, paperWidthMm: number, selector = '.rc'): void {
  if (typeof document === 'undefined') return;
  const frame = document.createElement('iframe');
  frame.style.cssText = `position:fixed;width:${paperWidthMm}mm;height:0;border:0;left:-9999px;top:0`;
  frame.setAttribute('aria-hidden', 'true');
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open();
  doc.write(html);
  doc.close();

  const imagesReady = Promise.all(Array.from(doc.images).filter(img => !img.complete).map(img =>
    new Promise<void>(resolve => { img.onload = img.onerror = () => resolve(); })
  ));
  // الخط بيبدأ يتحمل مع أول رسم، فبنطلبه بنفسنا عشان الورقة ماتطلعش بالخط البديل
  const fontsReady = Promise.all(Array.from(doc.fonts ?? []).map(font => font.load().catch(() => undefined)));
  const ready = Promise.all([imagesReady, fontsReady]).then(() => doc.fonts?.ready);
  // مانستناش أكتر من ثانيتين لو صورة الـ QR اتأخرت
  const timeout = new Promise<void>(resolve => setTimeout(resolve, 2000));
  const settle = new Promise<void>(resolve => setTimeout(resolve, 150));
  void Promise.all([Promise.race([ready, timeout]), settle]).then(() => {
    try {
      fitReceiptPages(doc, paperWidthMm, selector);
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
    } catch (e) {
      console.error('Receipt print error:', e);
    } finally {
      setTimeout(() => frame.remove(), 60_000);
    }
  });
}
