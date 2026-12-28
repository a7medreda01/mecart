type PopStateHandler = (event: PopStateEvent) => void;

let handler: PopStateHandler | null = null;

export function setPopStateHandler(next: PopStateHandler): void {
  handler = next;
}

/**
 * المتصفح بينادي مستمعين popstate بترتيب تسجيلهم، فلازم ده يتسجّل قبل ما Angular يعمل Location.
 * من غيره الـRouter بيعتبر قفل النافذة تنقّل ويرجّع الصفحة لفوق.
 */
export function installPopStateGuard(): void {
  if (typeof window === 'undefined') return;
  window.addEventListener('popstate', event => handler?.(event));
}
