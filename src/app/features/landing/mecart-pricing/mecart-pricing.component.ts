import { Component } from '@angular/core';
import { PlatformFooterComponent } from '../shared/platform-footer.component';
import { PlatformNavComponent } from '../shared/platform-nav.component';
import { PlatformPricingComponent } from '../shared/platform-pricing.component';

@Component({
  selector: 'app-mecart-pricing',
  standalone: true,
  imports: [PlatformNavComponent, PlatformPricingComponent, PlatformFooterComponent],
  template: '<app-platform-nav /><main><app-platform-pricing /></main><app-platform-footer />',
  styles: ':host { display: block; background: #fff; color: #0b0f19; } main { min-height: 70vh; }'
})
export class MecartPricingComponent {}
