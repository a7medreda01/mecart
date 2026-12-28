import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink, RouterOutlet } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { SettingsService } from '../../core/services/settings.service';
import { SETTINGS_NAV_ITEMS, SettingsNavItem, SettingsStudioService, SettingsTabId } from '../../core/services/settings-studio.service';
import { SwipeAsideDirective } from '../../shared/directives/swipe-aside.directive';
import { ConfirmDialogComponent } from '../../shared/components/confirm-dialog/confirm-dialog.component';

@Component({
  selector: 'app-settings-layout',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterOutlet, RouterLink, SwipeAsideDirective, ConfirmDialogComponent],
  template: `
    <div class="studio-shell" dir="rtl">
      <!-- Dedicated Custom Toolbar -->
      <header class="studio-toolbar">
        <div class="toolbar-start">
          <button
            type="button"
            class="btn-studio-burger"
            (click)="sidebarOpen.set(!sidebarOpen())"
            aria-label="فتح قائمة أقسام الإعدادات"
          >
            <i class="bi bi-list"></i>
          </button>

          <div class="studio-brand" [title]="storeName()">
            <div class="studio-logo-mark">
              @if (storeLogo()) {
                <img [src]="storeLogo()" [alt]="storeName()" />
              } @else {
                <i class="bi bi-sliders2"></i>
              }
            </div>
            <div class="studio-brand-text">
              <div class="brand-line">
                <span class="studio-badge">الإعدادات</span>
              </div>
              <small class="active-crumb">
                <span class="crumb-current">{{ studio.getActiveMeta().label }}</span>
              </small>
            </div>
          </div>
        </div>

        <div class="toolbar-center">
          <div class="toolbar-search">
            <i class="bi bi-search"></i>
            <input
              type="search"
              [ngModel]="studio.searchQuery()"
              (ngModelChange)="studio.searchQuery.set($event)"
              placeholder="ابحث في أقسام الإعدادات (الدفع، السيو، الهوية...)"
              aria-label="بحث في أقسام الإعدادات"
            />
          </div>
        </div>

        <div class="toolbar-end">
          @if (studio.canToolbarSave() && showSaveInToolbar()) {
            <button
              type="button"
              class="btn-toolbar-save"
              [disabled]="studio.isSaving()"
              (click)="studio.triggerSave()"
            >
              @if (studio.isSaving()) {
                <span class="spinner-border spinner-border-sm"></span>
                <span>جاري الحفظ...</span>
              } @else {
                <i class="bi bi-check2-circle"></i>
                <span>حفظ</span>
              }
            </button>
          }

          <a href="/" target="_blank" rel="noopener noreferrer" class="btn-toolbar-ghost" title="عرض المتجر">
            <i class="bi bi-box-arrow-up-left"></i>
            <span class="btn-label">عرض المتجر</span>
          </a>

          <a routerLink="/admin/orders" class="btn-toolbar-ghost" title="العودة للوحة الإدارة">
            <i class="bi bi-grid-1x2"></i>
            <span class="btn-label">لوحة الإدارة</span>
          </a>
        </div>
      </header>

      <div class="studio-body">
        @if (sidebarOpen()) {
          <div class="studio-backdrop" (click)="sidebarOpen.set(false)"></div>
        }

        <!-- Dedicated Organized Settings Sidebar -->
        <aside class="studio-sidebar" [class.open]="sidebarOpen()" [appSwipeAside]="sidebarOpen()" (swipeClosed)="sidebarOpen.set(false)" aria-label="أقسام إعدادات المتجر">
          <div class="sidebar-mobile-search">
            <div class="toolbar-search w-100">
              <i class="bi bi-search"></i>
              <input
                type="search"
                [ngModel]="studio.searchQuery()"
                (ngModelChange)="studio.searchQuery.set($event)"
                placeholder="ابحث في الإعدادات..."
              />
            </div>
          </div>

          <nav class="studio-nav">
            @for (group of groupedNav(); track group.name) {
              <div class="studio-nav-group">
                <div class="studio-group-title">{{ group.name }}</div>
                @for (item of group.items; track item.id) {
                  <button
                    type="button"
                    class="studio-nav-btn"
                    [class.active]="studio.activeTab() === item.id"
                    [class.l1-item]="item.id === 'foundation'"
                    (click)="onSelectTab(item.id)"
                  >
                    <span class="nav-icon-box"><i class="bi" [ngClass]="item.icon"></i></span>
                    <span class="nav-text-col">
                      <strong>{{ item.label }}</strong>
                      <small>{{ item.description }}</small>
                    </span>
                  </button>
                }
              </div>
            }
            @if (groupedNav().length === 0) {
              <div class="studio-nav-empty">
                <i class="bi bi-search"></i>
                <span>لا توجد أقسام مطابقة</span>
              </div>
            }
          </nav>

          <div class="studio-sidebar-footer">
            <a class="studio-guide-link" href="/docs/store-seeding-guide-ar.txt" download="store-seeding-guide-ar.md">
              <i class="bi bi-file-earmark-arrow-down"></i>
              <span>إرشادات تجهيز البيانات</span>
            </a>
          </div>
        </aside>

        <!-- Main Settings Canvas -->
        <main class="studio-canvas">
          <div class="studio-canvas-inner">
            <router-outlet></router-outlet>
          </div>
        </main>
      </div>

      <app-confirm-dialog />
    </div>
  `,
  styles: [`
    .studio-shell {
      min-height: 100vh;
      min-height: 100dvh;
      display: flex;
      flex-direction: column;
      background: var(--al-bg);
      color: var(--al-ink);
    }

    .studio-toolbar {
      position: sticky;
      top: 0;
      z-index: 1030;
      height: 58px;
      padding: 0 18px;
      background: rgba(255, 255, 255, 0.96);
      backdrop-filter: blur(12px);
      border-bottom: 1px solid var(--al-line);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }

    .toolbar-start {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
    }

    .btn-studio-burger {
      display: none;
      width: 38px;
      height: 38px;
      border-radius: var(--al-r-btn);
      border: 1px solid var(--al-line);
      background: var(--al-surface);
      color: var(--al-text);
      font-size: 20px;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    }

    .studio-brand {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }

    .studio-logo-mark {
      width: 38px;
      height: 38px;
      border-radius: 11px;
      background: var(--al-brand);
      color: var(--al-on-brand);
      display: grid;
      place-items: center;
      font-size: 18px;
      overflow: hidden;
      flex-shrink: 0;

      img {
        width: 100%;
        height: 100%;
        object-fit: contain;
        background: var(--al-surface);
        padding: 3px;
      }
    }

    .studio-brand-text {
      display: flex;
      flex-direction: column;
      gap: 1px;
      min-width: 0;
    }

    .brand-line {
      display: flex;
      align-items: center;
      gap: 8px;

      strong {
        font-size: 14px;
        font-weight: 700;
        color: var(--al-ink);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        max-width: 180px;
      }
    }

    .studio-badge {
      font-size: 11px;
      font-weight: 700;
      padding: 2px 8px;
      border-radius: var(--al-r-chip);
      background: var(--al-brand-s);
      color: var(--al-brand-t);
      white-space: nowrap;
    }

    .active-crumb {
      display: flex;
      align-items: center;
      gap: 5px;
      font-size: 11.5px;
      color: var(--al-muted);
      white-space: nowrap;

      i { font-size: 10px; color: var(--al-subtle); }
      .crumb-current { color: var(--al-ink); font-weight: 600; }
    }

    .toolbar-center {
      flex: 1;
      max-width: 380px;
      display: flex;
      justify-content: center;
    }

    .toolbar-search {
      width: 100%;
      position: relative;
      display: flex;
      align-items: center;

      i {
        position: absolute;
        right: 12px;
        color: var(--al-subtle);
        font-size: 14px;
        pointer-events: none;
      }

      input {
        width: 100%;
        height: 38px;
        padding: 0 36px 0 12px;
        border-radius: 10px;
        border: 1px solid var(--al-line);
        background: var(--al-surface-2);
        font-size: 13px;
        color: var(--al-ink);
        outline: none;
        transition: border-color 0.15s ease, background 0.15s ease, box-shadow 0.15s ease;

        &:focus {
          background: var(--al-surface);
          border-color: var(--al-brand);
          box-shadow: 0 0 0 3px color-mix(in srgb, var(--al-brand) 12%, transparent);
        }
      }
    }

    .toolbar-end {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }

    .btn-toolbar-save {
      height: 38px;
      padding: 0 14px;
      border: 0;
      border-radius: var(--al-r-btn);
      background: var(--al-brand);
      color: var(--al-on-brand);
      font-size: 13px;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.15s ease, transform 0.12s ease;

      &:hover:not(:disabled) {
        background: var(--al-good);
        transform: translateY(-1px);
      }

      &:disabled {
        opacity: 0.65;
        cursor: not-allowed;
      }
    }

    .btn-toolbar-ghost {
      height: 38px;
      padding: 0 12px;
      border-radius: var(--al-r-btn);
      border: 1px solid var(--al-line);
      background: var(--al-surface);
      color: var(--al-text);
      font-size: 13px;
      font-weight: 600;
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      white-space: nowrap;
      transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;

      &:hover {
        background: var(--al-surface-2);
        border-color: var(--al-line-2);
        color: var(--al-brand-t);
      }
    }

    .studio-body {
      flex: 1;
      display: flex;
      min-height: 0;
      position: relative;
    }

    .studio-sidebar {
      width: 288px;
      flex-shrink: 0;
      background: var(--al-surface);
      border-left: 1px solid var(--al-line);
      display: flex;
      flex-direction: column;
      position: sticky;
      top: 64px;
      height: calc(100vh - 64px);
      height: calc(100dvh - 64px);
    }

    .sidebar-mobile-search {
      display: none;
      padding: 12px 14px 4px;
    }

    .studio-nav {
      flex: 1;
      overflow-y: auto;
      padding: 14px 12px 18px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .studio-nav-group {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .studio-group-title {
      font-size: 11px;
      font-weight: 700;
      color: var(--al-subtle);
      padding: 0 10px 4px;
      letter-spacing: 0.2px;
    }

    .studio-nav-btn {
      width: 100%;
      border: 1px solid transparent;
      background: transparent;
      border-radius: var(--al-r-btn);
      padding: 9px 10px;
      display: flex;
      align-items: center;
      gap: 10px;
      text-align: start;
      cursor: pointer;
      transition: background 0.15s ease, border-color 0.15s ease;

      &:hover {
        background: var(--al-surface-2);
      }

      &.active {
        background: var(--al-brand-s);
        border-color: var(--al-brand-e);

        .nav-icon-box {
          background: var(--al-brand);
          color: var(--al-on-brand);
        }

        .nav-text-col strong {
          color: var(--al-brand-t);
        }
      }

      &.l1-item.active {
        background: var(--al-warn-s);
        border-color: var(--al-warn-e);

        .nav-icon-box {
          background: var(--al-warn);
          color: #ffffff;
        }

        .nav-text-col strong {
          color: var(--al-warn);
        }
      }
    }

    .nav-icon-box {
      width: 34px;
      height: 34px;
      border-radius: 9px;
      background: var(--al-track);
      color: var(--al-text);
      display: grid;
      place-items: center;
      font-size: 15px;
      flex-shrink: 0;
      transition: background 0.15s ease, color 0.15s ease;
    }

    .nav-text-col {
      display: flex;
      flex-direction: column;
      min-width: 0;

      strong {
        font-size: 13px;
        font-weight: 600;
        color: var(--al-ink);
        line-height: 1.3;
      }

      small {
        font-size: 11px;
        color: var(--al-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
    }

    .studio-nav-empty {
      padding: 28px 12px;
      text-align: center;
      color: var(--al-subtle);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      font-size: 13px;
    }

    .studio-sidebar-footer {
      padding: 12px;
      border-top: 1px solid var(--al-line-soft);
    }

    .studio-guide-link {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      width: 100%;
      padding: 9px 12px;
      border-radius: 10px;
      background: var(--al-surface-2);
      border: 1px solid var(--al-line);
      color: var(--al-brand-t);
      font-size: 12.5px;
      font-weight: 600;
      text-decoration: none;
      transition: background 0.15s ease;

      &:hover {
        background: var(--al-brand-s);
      }
    }

    .studio-canvas {
      flex: 1;
      min-width: 0;
      padding: 16px 20px 36px;
    }

    .studio-canvas-inner {
      max-width: 980px;
      margin: 0 auto;
    }

    .studio-backdrop {
      display: none;
    }

    @media (max-width: 960px) {
      .btn-studio-burger {
        display: inline-flex;
      }

      .toolbar-center,
      .studio-badge,
      .active-crumb {
        display: none;
      }

      .studio-sidebar {
        position: fixed;
        top: 58px;
        right: 0;
        height: calc(100vh - 58px);
        height: calc(100dvh - 58px);
        z-index: 1040;
        transform: translateX(100%);
        transition: transform 0.22s ease;
        box-shadow: var(--al-shadow);

        &.open {
          transform: translateX(0);
        }
      }

      .sidebar-mobile-search {
        display: block;
      }

      .studio-backdrop {
        display: block;
        position: fixed;
        inset: 58px 0 0;
        z-index: 1035;
        background: rgba(15, 23, 42, 0.35);
      }

      .studio-canvas {
        padding: 12px 10px 28px;
      }
    }

    @media (max-width: 600px) {
      .studio-toolbar {
        padding: 0 12px;
        gap: 8px;
      }

      .btn-toolbar-ghost .btn-label {
        display: none;
      }

      .btn-toolbar-ghost {
        width: 38px;
        padding: 0;
        justify-content: center;
      }

      .btn-toolbar-save {
        padding: 0 10px;
        font-size: 12px;
      }
    }
  `]
})
export class SettingsLayoutComponent {
  readonly studio = inject(SettingsStudioService);
  private readonly settingsService = inject(SettingsService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  readonly sidebarOpen = signal(false);
  readonly storeName = computed(() => this.settingsService.settings().restaurantName || 'المتجر');
  readonly storeLogo = computed(() => this.settingsService.settings().logoUrl || '');
  readonly isPlatformAdmin = computed(() => {
    const admin = this.authService.currentAdmin();
    return admin?.isPlatformAdmin === true || admin?.isSupportSession === true;
  });

  readonly showSaveInToolbar = computed(() => {
    const tab = this.studio.activeTab();
    return tab !== 'domain' && tab !== 'integrations' && tab !== 'packages';
  });

  readonly groupedNav = computed(() => {
    const q = this.studio.searchQuery().trim().toLowerCase();
    const isPlat = this.isPlatformAdmin();
    const groups = new Map<string, SettingsNavItem[]>();

    for (const item of SETTINGS_NAV_ITEMS) {
      if (item.platformOnly && !isPlat) continue;
      if (q && !item.label.toLowerCase().includes(q) && !item.description.toLowerCase().includes(q) && !item.group.toLowerCase().includes(q)) {
        continue;
      }
      if (!groups.has(item.group)) groups.set(item.group, []);
      groups.get(item.group)!.push(item);
    }

    return Array.from(groups.entries()).map(([name, items]) => ({ name, items }));
  });

  onSelectTab(tab: SettingsTabId) {
    this.studio.selectTab(tab);
    this.sidebarOpen.set(false);
    this.router.navigate([], {
      queryParams: { tab },
      queryParamsHandling: 'merge',
      replaceUrl: true
    });
  }
}
