import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnDestroy,
  Output,
  ViewChild,
  inject,
  signal
} from '@angular/core';
import { SheetRef, SheetStackService } from '../../../core/services/sheet-stack.service';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import * as L from 'leaflet';
import { LanguageService } from '../../../core/services/language.service';
import { NotificationService } from '../../../core/services/notification.service';

export interface PickedLocationResult {
  latitude: number;
  longitude: number;
  addressText?: string;
}

@Component({
  selector: 'app-location-picker-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="lp-backdrop" (click)="close.emit()">
      <div class="lp-dialog" (click)="$event.stopPropagation()" role="dialog" aria-modal="true">
        <div class="lp-header">
          <div class="lp-title-wrap">
            <i class="bi bi-geo-alt-fill text-danger"></i>
            <h4>{{ languageService.text('حدد موقع التوصيل على الخريطة', 'Select Delivery Location on Map') }}</h4>
          </div>
          <button type="button" class="lp-close" (click)="close.emit()" [attr.aria-label]="languageService.text('إغلاق', 'Close')">
            <i class="bi bi-x-lg"></i>
          </button>
        </div>

        <div class="lp-search-bar">
          <div class="lp-search-input-wrap">
            <i class="bi bi-search"></i>
            <input
              type="text"
              [(ngModel)]="searchQuery"
              (keydown.enter)="searchPlace()"
              [placeholder]="languageService.text('ابحث عن شارع، حي، أو معلم قريب...', 'Search street, area, or landmark...')"
            />
            @if (searchQuery.trim()) {
              <button type="button" class="lp-search-btn" (click)="searchPlace()" [disabled]="isSearching()">
                {{ isSearching() ? '...' : languageService.text('بحث', 'Find') }}
              </button>
            }
          </div>
          <button type="button" class="lp-gps-btn" (click)="locateMe()" [disabled]="isLocating()">
            @if (isLocating()) {
              <span class="spinner-border spinner-border-sm"></span>
            } @else {
              <i class="bi bi-crosshair"></i>
            }
            <span>{{ languageService.text('موقعي الحالي', 'Current GPS') }}</span>
          </button>
        </div>

        @if (searchResults().length > 0) {
          <div class="lp-results-list">
            @for (item of searchResults(); track $index) {
              <button type="button" class="lp-result-item" (click)="selectSearchResult(item)">
                <i class="bi bi-pin-map-fill"></i>
                <span>{{ item.display_name }}</span>
              </button>
            }
          </div>
        }

        <div class="lp-map-wrap">
          <div #mapContainer class="lp-map"></div>
          <div class="lp-hint">
            <i class="bi bi-hand-index-thumb"></i>
            <span>{{ languageService.text('اضغط على الخريطة أو اسحب الدبوس لتحديد موقعك بدقة', 'Tap on the map or drag the pin to set your exact spot') }}</span>
          </div>
        </div>

        <div class="lp-footer">
          <div class="lp-coords" dir="ltr">
            <i class="bi bi-compass"></i>
            <span>{{ selectedLat().toFixed(5) }}, {{ selectedLng().toFixed(5) }}</span>
          </div>
          <div class="lp-footer-actions">
            <button type="button" class="btn-lp-cancel" (click)="close.emit()">
              {{ languageService.text('إلغاء', 'Cancel') }}
            </button>
            <button type="button" class="btn-lp-confirm" (click)="confirmSelection()" [disabled]="isConfirming()">
              @if (isConfirming()) {
                <span class="spinner-border spinner-border-sm"></span>
              } @else {
                <i class="bi bi-check2-circle"></i>
              }
              <span>{{ languageService.text('تأكيد الموقع', 'Confirm Location') }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .lp-backdrop {
      position: fixed;
      inset: 0;
      z-index: 1050;
      background: rgba(15, 23, 42, 0.62);
      backdrop-filter: blur(4px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 12px;
    }
    .lp-dialog {
      width: 100%;
      max-width: 680px;
      background: var(--card-bg, #ffffff);
      border-radius: var(--radius-modal, 20px);
      overflow: hidden;
      box-shadow: 0 24px 60px rgba(15, 23, 42, 0.25);
      display: flex;
      flex-direction: column;
      max-height: 92vh;
    }
    .lp-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 14px 18px;
      border-bottom: 1px solid var(--border-color, #e2e8f0);
    }
    .lp-title-wrap {
      display: flex;
      align-items: center;
      gap: 8px;
      h4 { margin: 0; font-size: 1rem; font-weight: 800; color: var(--text-main, #0f172a); }
    }
    .lp-close {
      width: 34px; height: 34px; border-radius: 50%; border: 1px solid var(--border-color, #e2e8f0);
      background: var(--surface-color, #f8fafc); color: var(--text-main, #334155); display: inline-flex; align-items: center; justify-content: center;
      cursor: pointer;
    }
    .lp-search-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      padding: 10px 16px;
      background: var(--surface-color, #f8fafc);
      border-bottom: 1px solid var(--border-color, #e2e8f0);
    }
    .lp-search-input-wrap {
      flex: 1;
      min-width: 210px;
      display: flex;
      align-items: center;
      gap: 8px;
      background: var(--card-bg, #ffffff);
      border: 1px solid var(--border-color, #cbd5e1);
      border-radius: var(--radius-control, 11px);
      padding: 4px 10px;
      i { color: var(--text-muted, #64748b); }
      input {
        flex: 1; border: none; outline: none; font-size: 0.85rem; background: transparent; color: var(--text-main, #0f172a); min-width: 0;
      }
    }
    .lp-search-btn {
      border: none; border-radius: 8px; padding: 4px 12px; font-size: 0.78rem; font-weight: 700;
      background: var(--btn-primary-bg, var(--primary-color)); color: var(--btn-primary-text, #ffffff); cursor: pointer;
    }
    .lp-gps-btn {
      display: inline-flex; align-items: center; gap: 6px; padding: 7px 14px; border-radius: var(--radius-control, 11px);
      border: 1px solid var(--primary-color); background: var(--card-bg, #ffffff); color: var(--primary-color);
      font-size: 0.82rem; font-weight: 700; cursor: pointer; white-space: nowrap;
      &:disabled { opacity: 0.6; cursor: not-allowed; }
    }
    .lp-results-list {
      max-height: 150px;
      overflow-y: auto;
      background: var(--dark-card, #ffffff);
      border-bottom: 1px solid var(--dark-line, #e2e8f0);
    }
    .lp-result-item {
      width: 100%; display: flex; align-items: center; gap: 8px; padding: 8px 16px;
      border: none; border-bottom: 1px solid var(--dark-line, #f1f5f9); background: var(--dark-card, #ffffff); text-align: start;
      font-size: 0.8rem; color: var(--dark-ink, #1e293b); cursor: pointer;
      i { color: var(--primary-color, #0f172a); flex-shrink: 0; }
      &:hover { background: var(--dark-soft, #f8fafc); }
    }
    .lp-map-wrap {
      position: relative;
      height: 360px;
      width: 100%;
      background: var(--dark-soft, #e2e8f0);
    }
    .lp-map {
      height: 100%;
      width: 100%;
    }
    .lp-hint {
      position: absolute;
      bottom: 12px;
      left: 50%;
      transform: translateX(-50%);
      z-index: 450;
      background: rgba(15, 23, 42, 0.82);
      color: #ffffff;
      padding: 6px 14px;
      border-radius: 999px;
      font-size: 0.76rem;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      white-space: nowrap;
      pointer-events: none;
      max-width: calc(100% - 24px);
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .lp-footer {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 12px 18px;
      border-top: 1px solid var(--dark-line, #e2e8f0);
      background: var(--dark-card, #ffffff);
    }
    .lp-coords {
      display: inline-flex; align-items: center; gap: 5px; font-size: 0.76rem; font-weight: 700; color: var(--dark-muted, #64748b);
    }
    .lp-footer-actions {
      display: flex; align-items: center; gap: 8px;
    }
    .btn-lp-cancel {
      padding: 8px 16px; border-radius: 10px; border: 1px solid var(--dark-line, #cbd5e1); background: var(--dark-card, #ffffff);
      color: var(--dark-ink, #334155); font-size: 0.85rem; font-weight: 700; cursor: pointer;
    }
    .btn-lp-confirm {
      display: inline-flex; align-items: center; gap: 6px; padding: 8px 18px; border-radius: 10px;
      border: none; background: var(--btn-primary-bg, var(--primary-color, #0f172a));
      color: var(--btn-primary-text, #ffffff); font-size: 0.86rem; font-weight: 800; cursor: pointer;
      &:disabled { opacity: 0.65; cursor: not-allowed; }
    }
  `]
})
export class LocationPickerModalComponent implements AfterViewInit, OnDestroy {
  @ViewChild('mapContainer', { static: true }) mapContainer!: ElementRef<HTMLDivElement>;

  @Input() initialLat?: number | null;
  @Input() initialLng?: number | null;
  @Input() defaultLat = 30.0444;
  @Input() defaultLng = 31.2357;

  @Output() confirmed = new EventEmitter<PickedLocationResult>();
  @Output() close = new EventEmitter<void>();

  readonly languageService = inject(LanguageService);
  private readonly toast = inject(NotificationService);
  private readonly stack = inject(SheetStackService);
  private readonly sheet: SheetRef = { dismiss: () => this.close.emit(), trapTab: () => {} };

  selectedLat = signal<number>(30.0444);
  selectedLng = signal<number>(31.2357);
  isLocating = signal<boolean>(false);
  isSearching = signal<boolean>(false);
  isConfirming = signal<boolean>(false);
  searchQuery = '';
  searchResults = signal<Array<{ display_name: string; lat: string; lon: string }>>([]);

  private map?: L.Map;
  private marker?: L.Marker;

  private readonly pinIcon = L.divIcon({
    className: 'custom-map-pin',
    html: `<div style="width:34px;height:34px;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 4px 8px rgba(0,0,0,0.35));">
      <svg viewBox="0 0 24 24" width="34" height="34" fill="#dc2626" stroke="#ffffff" stroke-width="1.8">
        <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/>
      </svg>
    </div>`,
    iconSize: [34, 34],
    iconAnchor: [17, 34]
  });

  ngAfterViewInit(): void {
    this.stack.add(this.sheet);
    const lat = this.initialLat ?? this.defaultLat;
    const lng = this.initialLng ?? this.defaultLng;
    this.selectedLat.set(lat);
    this.selectedLng.set(lng);

    this.map = L.map(this.mapContainer.nativeElement, {
      center: [lat, lng],
      zoom: this.initialLat && this.initialLng ? 16 : 13
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19
    }).addTo(this.map);

    this.marker = L.marker([lat, lng], {
      draggable: true,
      icon: this.pinIcon
    }).addTo(this.map);

    this.marker.on('dragend', () => {
      const pos = this.marker?.getLatLng();
      if (pos) {
        this.selectedLat.set(pos.lat);
        this.selectedLng.set(pos.lng);
      }
    });

    this.map.on('click', (e: L.LeafletMouseEvent) => {
      this.setPin(e.latlng.lat, e.latlng.lng, false);
    });

    setTimeout(() => this.map?.invalidateSize(), 150);
  }

  ngOnDestroy(): void {
    this.stack.remove(this.sheet);
    this.map?.remove();
  }

  private setPin(lat: number, lng: number, panMap = true, zoom?: number): void {
    this.selectedLat.set(lat);
    this.selectedLng.set(lng);
    this.marker?.setLatLng([lat, lng]);
    if (panMap && this.map) {
      this.map.setView([lat, lng], zoom ?? Math.max(this.map.getZoom(), 16));
    }
  }

  locateMe(silent = false): void {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      if (!silent) {
        this.toast.error(this.languageService.text('المتصفح لا يدعم تحديد الموقع تلقائياً.', 'Geolocation is not supported by your browser.'));
      }
      return;
    }

    this.isLocating.set(true);
    navigator.geolocation.getCurrentPosition(
      pos => {
        this.isLocating.set(false);
        this.setPin(pos.coords.latitude, pos.coords.longitude, true, 16);
      },
      err => {
        this.isLocating.set(false);
        if (!silent) {
          const msg = err?.code === 1
            ? this.languageService.text('إذن الموقع مرفوض في المتصفح/إعدادات الهاتف — يمكنك تحريك الدبوس يدوياً على الخريطة.', 'Location permission is blocked in browser/device settings — you can drag the pin on the map.')
            : this.languageService.text('تعذر التقاط الإشارة، حرك الدبوس يدوياً على الخريطة.', 'Could not get GPS signal; drag the pin on the map.');
          this.toast.info(msg);
        }
      },
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 }
    );
  }

  async searchPlace(): Promise<void> {
    const q = this.searchQuery.trim();
    if (!q) return;

    this.isSearching.set(true);
    try {
      const lang = this.languageService.currentLang() === 'en' ? 'en' : 'ar';
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&limit=5&accept-language=${lang}`);
      if (res.ok) {
        const data = await res.json();
        this.searchResults.set(Array.isArray(data) ? data : []);
      }
    } catch {
      // Ignore network errors on search
    } finally {
      this.isSearching.set(false);
    }
  }

  selectSearchResult(item: { display_name: string; lat: string; lon: string }): void {
    const lat = Number(item.lat);
    const lng = Number(item.lon);
    if (!Number.isNaN(lat) && !Number.isNaN(lng)) {
      this.setPin(lat, lng, true, 16);
      this.searchResults.set([]);
    }
  }

  async confirmSelection(): Promise<void> {
    const lat = this.selectedLat();
    const lng = this.selectedLng();
    this.isConfirming.set(true);

    let addressText = '';
    try {
      const lang = this.languageService.currentLang() === 'en' ? 'en' : 'ar';
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&accept-language=${lang}`,
        { signal: controller.signal }
      );
      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        const addr = data?.address;
        if (addr) {
          const parts = [addr.road || addr.neighbourhood || addr.suburb, addr.city || addr.town || addr.state].filter(Boolean);
          addressText = parts.join(' - ') || (data.display_name ? String(data.display_name).split(',').slice(0, 3).join('، ') : '');
        }
      }
    } catch {
      // Reverse geocoding is optional
    } finally {
      this.isConfirming.set(false);
      this.confirmed.emit({ latitude: lat, longitude: lng, addressText });
    }
  }
}
