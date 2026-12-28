import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { THEMES } from '../../../themes/registry.generated';
import type { ThemeAssets, ThemeEntry } from '../../../themes/_sdk/theme.types';

const STYLE_ID = 'mc-theme';

/**
 * Loads packaged themes on demand and applies the active one to the document.
 * Theme CSS is scoped under `[data-theme] .storefront-wrapper`, so admin and POS are never affected.
 */
@Injectable({ providedIn: 'root' })
export class ThemeRuntimeService {
  private readonly document = inject(DOCUMENT);
  private readonly assets = new Map<string, Promise<ThemeAssets>>();
  private requested = '';

  readonly themes: readonly ThemeEntry[] = THEMES;

  find(id: string | undefined): ThemeEntry | undefined {
    return this.themes.find(t => t.manifest.id === id);
  }

  load(id: string): Promise<ThemeAssets> {
    let pending = this.assets.get(id);
    if (!pending) {
      const entry = this.find(id);
      if (!entry) return Promise.reject(new Error(`Unknown theme "${id}".`));
      pending = entry.load();
      // A failed chunk (offline, new deployment) must be retried on the next call.
      pending.catch(() => this.assets.delete(id));
      this.assets.set(id, pending);
    }
    return pending;
  }

  async activate(id: string | undefined): Promise<void> {
    const theme = this.find(id)?.manifest.id ?? '';
    this.requested = theme;
    if (!theme) return this.clear();
    try {
      const { css } = await this.load(theme);
      if (this.requested !== theme) return;
      let style = this.document.getElementById(STYLE_ID);
      if (!style) {
        style = this.document.createElement('style');
        style.id = STYLE_ID;
        this.document.head.appendChild(style);
      }
      style.textContent = css;
      this.document.documentElement.setAttribute('data-theme', theme);
    } catch (error) {
      console.warn('Could not load the store theme.', error);
    }
  }

  clear(): void {
    this.requested = '';
    this.document.getElementById(STYLE_ID)?.remove();
    this.document.documentElement.removeAttribute('data-theme');
  }
}
