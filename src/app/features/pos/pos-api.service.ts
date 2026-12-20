import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from '../../../environments/environment';

/** مفتاح تخزين خاص بكل متجر (عشان لو نفس المتصفح فيه أكتر من متجر). */
function storeKey(name: string): string {
  if (typeof window === 'undefined') return name;
  const host = window.location.hostname.toLowerCase();
  const tenant = new URLSearchParams(window.location.search).get('tenant') || '';
  return `mecart_pos_${name}:${host}${tenant ? ':' + tenant : ''}`;
}

export function posStorageKey(name: string): string {
  return storeKey(name);
}

export interface PosApiError {
  /** مفيش نت أو السيرفر مش بيرد */
  offline: boolean;
  status: number;
  message: string;
  code?: string;
}

/** كل طلبات شاشة البيع. الجهاز بيتعرف بمفتاحه، والموظف بالتوكن بتاع الـ PIN. */
@Injectable({ providedIn: 'root' })
export class PosApiService {
  private readonly http = inject(HttpClient);
  private readonly base = (environment.apiUrl || '').replace(/\/+$/, '') + '/pos/';

  get deviceKey(): string | null {
    try { return localStorage.getItem(storeKey('device')); } catch { return null; }
  }
  set deviceKey(value: string | null) {
    try { value ? localStorage.setItem(storeKey('device'), value) : localStorage.removeItem(storeKey('device')); } catch { /* التخزين مقفول */ }
  }

  get token(): string | null {
    try { return localStorage.getItem(storeKey('token')); } catch { return null; }
  }
  set token(value: string | null) {
    try { value ? localStorage.setItem(storeKey('token'), value) : localStorage.removeItem(storeKey('token')); } catch { /* التخزين مقفول */ }
  }

  get joinedShiftId(): number | null {
    try {
      const raw = localStorage.getItem(storeKey('shift'));
      const n = raw ? Number(raw) : NaN;
      return Number.isFinite(n) && n > 0 ? n : null;
    } catch { return null; }
  }
  set joinedShiftId(value: number | null) {
    try { value ? localStorage.setItem(storeKey('shift'), String(value)) : localStorage.removeItem(storeKey('shift')); } catch { /* التخزين مقفول */ }
  }

  private headers(bearer?: string | null): HttpHeaders {
    let h = new HttpHeaders();
    const device = this.deviceKey;
    if (device) h = h.set('X-Pos-Device', device);
    const shift = this.joinedShiftId;
    if (shift) h = h.set('X-Pos-Shift', String(shift));
    const token = bearer ?? this.token;
    if (token) h = h.set('Authorization', `Bearer ${token}`);
    return h;
  }

  get<T>(path: string, params?: Record<string, string | number | undefined | null>, bearer?: string | null): Observable<T> {
    const clean: Record<string, string> = {};
    Object.entries(params || {}).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') clean[k] = String(v); });
    return this.http.get<{ data: T }>(this.base + path, { headers: this.headers(bearer), params: clean }).pipe(map(r => r.data));
  }

  post<T>(path: string, body: unknown, bearer?: string | null): Observable<T> {
    return this.http.post<{ data: T }>(this.base + path, body ?? {}, { headers: this.headers(bearer) }).pipe(map(r => r.data));
  }

  put<T>(path: string, body: unknown, bearer?: string | null): Observable<T> {
    return this.http.put<{ data: T }>(this.base + path, body ?? {}, { headers: this.headers(bearer) }).pipe(map(r => r.data));
  }

  /** دخول المدير بالباسورد لتسجيل الجهاز (مش بيأثر على جلسة لوحة التحكم). */
  managerLogin(username: string, password: string): Observable<string> {
    const url = (environment.apiUrl || '').replace(/\/+$/, '') + '/auth/admin/login';
    return this.http.post<{ data: { token: string; role: string } }>(url, { username, password }, { headers: new HttpHeaders({ Authorization: 'Bearer -' }) })
      .pipe(map(r => {
        if (!r?.data?.token) throw new Error('البيانات غلط أو الحساب مش حساب مدير.');
        return r.data.token;
      }));
  }

  static error(err: unknown): PosApiError {
    if (err instanceof HttpErrorResponse) {
      const offline = err.status === 0 || err.status === 502 || err.status === 503 || err.status === 504;
      return {
        offline,
        status: err.status,
        message: offline ? 'مفيش اتصال بالسيرفر.' : (err.error?.message || 'حصلت مشكلة. جرّب تاني.'),
        code: Array.isArray(err.error?.errors) ? err.error.errors[0] : undefined
      };
    }
    return { offline: false, status: 0, message: err instanceof Error && err.message ? err.message : 'حصلت مشكلة. جرّب تاني.' };
  }
}
