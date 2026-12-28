import { Directive, input, output } from '@angular/core';

const CONTROLS = 'button, a, input, select, textarea, label, app-custom-select, [role="switch"]';

/** الضغط في أي مكان فاضي في الكارت أو الصف بيفتحه، والأزرار اللي جواه بتفضل شغالة لوحدها. */
@Directive({
  selector: '[appTapOpen]',
  standalone: true,
  host: { '[class.tap-open]': '!tapOff()', '(click)': 'onClick($event)' }
})
export class TapOpenDirective {
  readonly appTapOpen = output<void>();
  readonly tapOff = input(false);

  protected onClick(event: MouseEvent): void {
    if (this.tapOff() || (event.target as Element).closest(CONTROLS)) return;
    if (window.getSelection()?.toString()) return;
    this.appTapOpen.emit();
  }
}
