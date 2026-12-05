import { ActivatedRouteSnapshot, DetachedRouteHandle, RouteReuseStrategy } from '@angular/router';

interface CachedRouteEntry {
  handle: DetachedRouteHandle;
  scrollY: number;
}

/**
 * Preserves storefront list/home routes (Home, Menu, Wishlist) in memory when
 * navigating into a product detail page so returning back is instant with zero
 * API reload and preserved scroll position.
 */
export class StorefrontRouteReuseStrategy implements RouteReuseStrategy {
  private readonly cache = new Map<string, CachedRouteEntry>();
  private readonly cacheablePaths = new Set(['', 'menu', 'wishlist']);
  private lastRoutePath = '';

  private getKey(route: ActivatedRouteSnapshot): string | null {
    const path = route.routeConfig?.path;
    if (path === undefined || route.children.length > 0) return null;
    if (!this.cacheablePaths.has(path)) return null;
    const query = route.queryParams ? JSON.stringify(route.queryParams) : '';
    return `${path}::${query}`;
  }

  shouldDetach(route: ActivatedRouteSnapshot): boolean {
    const path = route.routeConfig?.path;
    if (path !== undefined) {
      this.lastRoutePath = path;
    }
    return this.getKey(route) !== null;
  }

  store(route: ActivatedRouteSnapshot, handle: DetachedRouteHandle | null): void {
    const key = this.getKey(route);
    if (!key || !handle) return;
    const scrollY = typeof window !== 'undefined' ? window.scrollY : 0;
    this.cache.set(key, { handle, scrollY });
  }

  shouldAttach(route: ActivatedRouteSnapshot): boolean {
    const key = this.getKey(route);
    if (!key) return false;
    // Clear cache if entering admin area
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/admin')) {
      this.cache.clear();
      return false;
    }
    return this.cache.has(key);
  }

  retrieve(route: ActivatedRouteSnapshot): DetachedRouteHandle | null {
    const key = this.getKey(route);
    if (!key) return null;
    const entry = this.cache.get(key);
    if (!entry) return null;

    if (typeof window !== 'undefined') {
      const targetY = entry.scrollY;
      requestAnimationFrame(() => {
        window.scrollTo({ top: targetY, behavior: 'instant' as ScrollBehavior });
      });
    }
    return entry.handle;
  }

  shouldReuseRoute(future: ActivatedRouteSnapshot, curr: ActivatedRouteSnapshot): boolean {
    const futurePath = future.routeConfig?.path || '';
    if (futurePath.startsWith('admin')) {
      this.cache.clear();
    }
    return future.routeConfig === curr.routeConfig;
  }
}
