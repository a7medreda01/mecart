import { Injectable } from '@angular/core';
import { customerSessionKey } from './tenant-session';

@Injectable({ providedIn: 'root' })
export class GuestOrdersService {
  private memory: Record<string, { token: string; createdAt: number }[]> = {};
  private phoneMemory: Record<string, string[]> = {};

  private key() {
    return customerSessionKey('guest_orders_v1');
  }

  private phoneKey() {
    return customerSessionKey('guest_phones_v1');
  }

  list() {
    const key = this.key();
    try {
      const rows = JSON.parse(localStorage.getItem(key) || '[]');
      return this.clean(rows);
    } catch {
      return this.memory[key] || [];
    }
  }

  private clean(rows: any): { token: string; createdAt: number }[] {
    return Array.isArray(rows)
      ? rows
          .filter(
            (r) =>
              /^[a-f0-9]{32}$/i.test(r?.token) &&
              Number.isFinite(r.createdAt) &&
              r.createdAt > Date.now() - 90 * 86400000
          )
          .slice(0, 50)
      : [];
  }

  listPhones(): string[] {
    const key = this.phoneKey();
    try {
      const rows = JSON.parse(localStorage.getItem(key) || '[]');
      return this.cleanPhones(rows);
    } catch {
      return this.phoneMemory[key] || [];
    }
  }

  private cleanPhones(rows: any): string[] {
    if (!Array.isArray(rows)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const r of rows) {
      if (typeof r !== 'string') continue;
      const trimmed = r.trim();
      const digits = trimmed.replace(/\D/g, '');
      if (digits.length < 6 || seen.has(digits)) continue;
      seen.add(digits);
      out.push(trimmed);
      if (out.length >= 10) break;
    }
    return out;
  }

  rememberPhone(phone?: string | null) {
    const trimmed = (phone || '').trim();
    const digits = trimmed.replace(/\D/g, '');
    if (digits.length < 6) return;

    const existing = this.listPhones().filter((p) => p.replace(/\D/g, '') !== digits);
    const next = [trimmed, ...existing].slice(0, 10);
    const key = this.phoneKey();
    this.phoneMemory[key] = next;
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch { /* ignore storage errors */ }
  }

  remember(token: string, phone?: string | null) {
    if (phone) {
      this.rememberPhone(phone);
    }
    if (!/^[a-f0-9]{32}$/i.test(token || '')) return;
    const rows = [{ token, createdAt: Date.now() }, ...this.list().filter((r) => r.token !== token)].slice(0, 50);
    const key = this.key();
    this.memory[key] = rows;
    try {
      localStorage.setItem(key, JSON.stringify(rows));
    } catch { /* ignore storage errors */ }
  }
}
