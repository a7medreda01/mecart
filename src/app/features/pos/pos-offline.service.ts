import { Injectable } from '@angular/core';
import { PosBootstrap, PosOrder, PosOrderRequest } from './pos.models';
import { posStorageKey } from './pos-api.service';

export interface QueuedOrder {
  clientRef: string;
  request: PosOrderRequest;
  /** نسخة محلية للعرض والطباعة لحد ما السيرفر يأكد */
  order: PosOrder;
  createdAt: string;
  attempts: number;
  lastError?: string;
  /** السيرفر رفضه نهائيًا (مش مشكلة نت) — محتاج مراجعة */
  rejected?: boolean;
}

/**
 * التخزين المحلي لشاشة البيع (IndexedDB):
 * - نسخة من المنيو والبيانات عشان الشاشة تفتح من غير نت.
 * - طابور الطلبات اللي لسه ماوصلتش السيرفر. مفيش طلب بيتمسح غير لما السيرفر يأكد استلامه.
 */
@Injectable({ providedIn: 'root' })
export class PosOfflineService {
  private dbPromise: Promise<IDBDatabase> | null = null;

  private db(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') { reject(new Error('no-idb')); return; }
      const req = indexedDB.open(posStorageKey('db'), 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
        if (!db.objectStoreNames.contains('queue')) db.createObjectStore('queue', { keyPath: 'clientRef' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    this.dbPromise.catch(() => { this.dbPromise = null; });
    return this.dbPromise;
  }

  private async run<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
    const db = await this.db();
    return new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(store, mode);
      const req = fn(tx.objectStore(store));
      let result: T | undefined;
      if (req) req.onsuccess = () => { result = req.result; };
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  async saveBootstrap(data: PosBootstrap): Promise<void> {
    try { await this.run('meta', 'readwrite', s => s.put(data, 'bootstrap')); } catch { /* مفيش تخزين */ }
  }

  async loadBootstrap(): Promise<PosBootstrap | null> {
    try { return (await this.run<PosBootstrap>('meta', 'readonly', s => s.get('bootstrap'))) ?? null; } catch { return null; }
  }

  async setMeta<T>(key: string, value: T): Promise<void> {
    try { await this.run('meta', 'readwrite', s => s.put(value, key)); } catch { /* مفيش تخزين */ }
  }

  async getMeta<T>(key: string): Promise<T | null> {
    try { return (await this.run<T>('meta', 'readonly', s => s.get(key))) ?? null; } catch { return null; }
  }

  async enqueue(item: QueuedOrder): Promise<void> {
    await this.run('queue', 'readwrite', s => s.put(item));
  }

  async queue(): Promise<QueuedOrder[]> {
    try {
      const all = (await this.run<QueuedOrder[]>('queue', 'readonly', s => s.getAll())) ?? [];
      return all.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    } catch { return []; }
  }

  async remove(clientRef: string): Promise<void> {
    await this.run('queue', 'readwrite', s => s.delete(clientRef));
  }
}
