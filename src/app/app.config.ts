import { ApplicationConfig, provideBrowserGlobalErrorListeners, provideZonelessChangeDetection, LOCALE_ID } from '@angular/core';
import { provideRouter, RouteReuseStrategy, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';
import { StorefrontRouteReuseStrategy } from './core/strategies/storefront-route-reuse.strategy';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { tenantInterceptor } from './core/services/tenant.interceptor';
import { DATE_PIPE_DEFAULT_OPTIONS, registerLocaleData } from '@angular/common';
import localeArEg from '@angular/common/locales/ar-EG';

import { routes } from './app.routes';
import { getEgyptUtcOffset } from './shared/utils/date-utils';
import { installPopStateGuard } from './core/utils/popstate-guard.util';

registerLocaleData(localeArEg, 'ar-EG');
installPopStateGuard();

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideZonelessChangeDetection(),
    provideHttpClient(withFetch(), withInterceptors([tenantInterceptor])),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled' })
    ),
    {
      provide: RouteReuseStrategy,
      useClass: StorefrontRouteReuseStrategy
    },
    {
      provide: DATE_PIPE_DEFAULT_OPTIONS,
      useFactory: () => ({ timezone: getEgyptUtcOffset() }) // Africa/Cairo (auto DST: +0200 winter / +0300 summer)
    },
    {
      provide: LOCALE_ID,
      useValue: 'ar-EG'
    }
  ]
};
