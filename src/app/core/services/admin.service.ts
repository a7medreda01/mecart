import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ApiService } from './api.service';
import { environment } from '../../../environments/environment';
import { adminSessionKey } from './tenant-session';
import {
  DashboardStats,
  DeliveryZone,
  MenuCategory,
  Order,
  OrderStatus,
  PagedResult,
  PreparationOption,
  PreparationOptionGroup,
  ModifierGroup,
  ModifierOption,
  Product,
  ProductImage,
  SalesReport,
  StorefrontSettings,
  WeightVarianceReport,
  WhatsAppGatewaySettings,
  VisitAnalytics
} from '../models/models';
import { Observable, map } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class AdminService {
  private readonly api = inject(ApiService);
  private readonly http = inject(HttpClient);

  // Settings
  getSettings() {
    return this.api.get<StorefrontSettings>('admin/settings');
  }

  updateSettings(dto: Partial<StorefrontSettings>) {
    return this.api.put<StorefrontSettings>('admin/settings', dto);
  }

  // Catalog Categories
  getCategories() {
    return this.api.get<MenuCategory[]>('admin/catalog/categories');
  }

  createCategory(dto: any) {
    return this.api.post<MenuCategory>('admin/catalog/categories', dto);
  }

  updateCategory(id: number, dto: any) {
    return this.api.put<MenuCategory>(`admin/catalog/categories/${id}`, dto);
  }

  deleteCategory(id: number) {
    return this.api.delete<boolean>(`admin/catalog/categories/${id}`);
  }

  // Catalog Products
  getProducts(params?: { categoryId?: number | null; search?: string; page?: number; pageSize?: number; activeOnly?: boolean; sortBy?: string }) {
    const queryParams: any = {};
    if (params?.categoryId) queryParams.categoryId = params.categoryId;
    if (params?.search) queryParams.search = params.search;
    if (params?.page) queryParams.page = params.page;
    if (params?.pageSize) queryParams.pageSize = params.pageSize;
    if (params?.activeOnly !== undefined) queryParams.activeOnly = params.activeOnly;
    if (params?.sortBy) queryParams.sortBy = params.sortBy;
    return this.api.get<PagedResult<Product>>('admin/catalog/products', queryParams);
  }

  getProductById(id: number) {
    return this.api.get<Product>(`admin/catalog/products/${id}`);
  }

  createProduct(dto: any) {
    return this.api.post<Product>('admin/catalog/products', dto);
  }

  updateProduct(id: number, dto: any) {
    return this.api.put<Product>(`admin/catalog/products/${id}`, dto);
  }

  toggleProductAvailability(id: number, isAvailable: boolean) {
    return this.api.patch<boolean>(`admin/catalog/products/${id}/availability`, isAvailable);
  }

  deleteProduct(id: number) {
    return this.api.delete<boolean>(`admin/catalog/products/${id}`);
  }

  addProductImage(productId: number, imageUrl: string, isPrimary = false) {
    return this.api.post<ProductImage>(`admin/catalog/products/${productId}/images`, { imageUrl, isPrimary });
  }

  deleteProductImage(productId: number, imageId: number) {
    return this.api.delete<boolean>(`admin/catalog/products/${productId}/images/${imageId}`);
  }

  setPrimaryProductImage(productId: number, imageId: number) {
    return this.api.put<boolean>(`admin/catalog/products/${productId}/images/${imageId}/primary`, {});
  }

  getPreparationGroups() {
    return this.api.get<PreparationOptionGroup[]>('admin/catalog/preparation-groups');
  }

  createPreparationOption(groupId: number, dto: { nameAr: string; nameEn?: string; price: number; displayOrder?: number }) {
    return this.api.post<PreparationOption>(`admin/catalog/preparation-groups/${groupId}/options`, dto);
  }

  updatePreparationOption(id: number, dto: { nameAr: string; nameEn?: string; price: number; isAvailable?: boolean; displayOrder?: number }) {
    return this.api.put<PreparationOption>(`admin/catalog/preparation-options/${id}`, dto);
  }

  deletePreparationOption(id: number) {
    return this.api.delete<boolean>(`admin/catalog/preparation-options/${id}`);
  }

  getModifierGroups() {
    return this.api.get<ModifierGroup[]>('admin/catalog/modifier-groups');
  }

  createModifierGroup(dto: any) {
    return this.api.post<ModifierGroup>('admin/catalog/modifier-groups', dto);
  }

  updateModifierGroup(id: number, dto: any) {
    return this.api.put<ModifierGroup>(`admin/catalog/modifier-groups/${id}`, dto);
  }

  deleteModifierGroup(id: number) {
    return this.api.delete<boolean>(`admin/catalog/modifier-groups/${id}`);
  }

  createModifierOption(groupId: number, dto: any) {
    return this.api.post<ModifierOption>(`admin/catalog/modifier-groups/${groupId}/options`, dto);
  }

  updateModifierOption(id: number, dto: any) {
    return this.api.put<ModifierOption>(`admin/catalog/modifier-options/${id}`, dto);
  }

  deleteModifierOption(id: number) {
    return this.api.delete<boolean>(`admin/catalog/modifier-options/${id}`);
  }

  // Delivery Zones
  getDeliveryZones() {
    return this.api.get<DeliveryZone[]>('admin/delivery-zones');
  }

  addEgyptGovernorates(payload?: { package?: 'EG' | 'SA'; deliveryFee?: number; isActive?: boolean; updateExisting?: boolean }) {
    return this.api.post<number>('admin/delivery-zones/presets/egypt', payload ?? {});
  }

  createDeliveryZone(dto: any) {
    return this.api.post<DeliveryZone>('admin/delivery-zones', dto);
  }

  updateDeliveryZone(id: number, dto: any) {
    return this.api.put<DeliveryZone>(`admin/delivery-zones/${id}`, dto);
  }

  deleteDeliveryZone(id: number) {
    return this.api.delete<boolean>(`admin/delivery-zones/${id}`);
  }

  // Orders
  getOrders(status?: OrderStatus, fromDate?: string, toDate?: string, searchTerm?: string, pageIndex = 1, pageSize = 20) {
    return this.api.get<PagedResult<Order>>('admin/orders', {
      status,
      fromDate,
      toDate,
      searchTerm,
      pageIndex,
      pageSize
    });
  }

  getOrderById(id: number) {
    return this.api.get<Order>(`admin/orders/${id}`);
  }

  getKitchenOrders() {
    return this.api.get<Order[]>('admin/orders/kitchen');
  }

  updateOrderStatus(orderId: number, newStatus: OrderStatus, note?: string, changedBy = 'المسؤول') {
    return this.api.put<Order>(`admin/orders/${orderId}/status`, { newStatus, note, changedBy });
  }

  updateActualWeights(orderId: number, items: { orderLineId: number; actualWeightGrams: number; quantityUnits?: number }[], updatedBy = 'المستودع', reasonOrNotes?: string) {
    return this.api.put<Order>(`admin/orders/${orderId}/actual-weights`, { items, updatedBy, reasonOrNotes });
  }

  resendNotification(orderId: number) {
    return this.api.post<boolean>(`admin/orders/${orderId}/resend-notification`, {});
  }

  // Reports
  getDashboardStats() {
    return this.api.get<DashboardStats>('admin/reports/dashboard');
  }

  getSalesReport(fromDate?: string, toDate?: string) {
    return this.api.get<SalesReport>('admin/reports/sales', { fromDate, toDate });
  }

  getWeightVarianceReport(fromDate?: string, toDate?: string) {
    return this.api.get<WeightVarianceReport[]>('admin/reports/weight-variance', { fromDate, toDate });
  }

  // Local WhatsApp Gateway Settings
  getGatewaySettings() {
    return this.api.get<WhatsAppGatewaySettings>('admin/notifications/gateway-settings');
  }

  updateGatewaySettings(dto: WhatsAppGatewaySettings) {
    return this.api.put<WhatsAppGatewaySettings>('admin/notifications/gateway-settings', dto);
  }

  sendTestNotification(recipientPhone: string, messageText: string) {
    return this.api.post<boolean>('admin/notifications/test', { recipientPhone, messageText });
  }

  // Local WhatsApp Gateway & Multi-Session Accounts
  getWhatsAppAccounts(): Observable<any> {
    return this.api.get<any>('admin/whatsapp/accounts');
  }

  createWhatsAppAccount(data: { displayName: string; sessionId?: string }): Observable<any> {
    return this.api.post<any>('admin/whatsapp/accounts', data);
  }

  getWhatsAppAccountQr(sessionId: string): Observable<any> {
    return this.api.get<any>(`admin/whatsapp/accounts/${sessionId}/qr`);
  }

  requestWhatsAppAccountPairCode(sessionId: string, phoneNumber: string): Observable<any> {
    return this.api.post<any>(`admin/whatsapp/accounts/${sessionId}/pair-code`, { phoneNumber });
  }

  setDefaultWhatsAppAccount(sessionId: string): Observable<any> {
    return this.api.post<any>(`admin/whatsapp/accounts/${sessionId}/set-default`, {});
  }

  logoutWhatsAppAccount(sessionId: string): Observable<any> {
    return this.api.post<any>(`admin/whatsapp/accounts/${sessionId}/logout`, {});
  }

  restartWhatsAppAccount(sessionId: string): Observable<any> {
    return this.api.post<any>(`admin/whatsapp/accounts/${sessionId}/restart`, {});
  }

  deleteWhatsAppAccount(sessionId: string): Observable<any> {
    return this.api.delete<any>(`admin/whatsapp/accounts/${sessionId}`);
  }

  getWhatsAppStatus(sessionId?: string) {
    const url = sessionId ? `admin/whatsapp/status?sessionId=${encodeURIComponent(sessionId)}` : 'admin/whatsapp/status';
    return this.api.get<any>(url);
  }

  getWhatsAppQr(sessionId?: string) {
    const url = sessionId ? `admin/whatsapp/qr?sessionId=${encodeURIComponent(sessionId)}` : 'admin/whatsapp/qr';
    return this.api.get<any>(url);
  }

  requestWhatsAppPairCode(phoneNumber: string, sessionId?: string) {
    const url = sessionId ? `admin/whatsapp/pair-code?sessionId=${encodeURIComponent(sessionId)}` : 'admin/whatsapp/pair-code';
    return this.api.post<any>(url, { phoneNumber });
  }

  logoutWhatsApp(sessionId?: string) {
    const url = sessionId ? `admin/whatsapp/logout?sessionId=${encodeURIComponent(sessionId)}` : 'admin/whatsapp/logout';
    return this.api.post<any>(url, {});
  }

  restartWhatsApp(sessionId?: string) {
    const url = sessionId ? `admin/whatsapp/restart?sessionId=${encodeURIComponent(sessionId)}` : 'admin/whatsapp/restart';
    return this.api.post<any>(url, {});
  }

  sendWhatsAppTestMessage(recipientPhone: string, messageText: string, sessionId?: string) {
    return this.api.post<any>('admin/whatsapp/test-send', { recipientPhone, messageText, sessionId });
  }

  // WhatsApp Marketing Campaigns & Sheets
  previewContactsSheet(file: File): Observable<any> {
    const formData = new FormData();
    formData.append('file', file);
    return this.http.post<{ success: boolean; data: any; message: string }>(`${this.api.baseUrl}/admin/whatsapp-campaigns/preview-sheet`, formData)
      .pipe(map(res => res.data));
  }

  importContactsSheet(file: File): Observable<any> {
    const formData = new FormData();
    formData.append('file', file);
    return this.http.post<{ success: boolean; data: any; message: string }>(`${this.api.baseUrl}/admin/whatsapp-campaigns/import-sheet`, formData)
      .pipe(map(res => res.data));
  }

  getMarketingContacts(page = 1, pageSize = 50, search = ''): Observable<any> {
    return this.api.get<any>(`admin/whatsapp-campaigns/contacts?page=${page}&pageSize=${pageSize}&search=${encodeURIComponent(search)}`);
  }

  getContactsStats(): Observable<any> {
    return this.api.get<any>('admin/whatsapp-campaigns/contacts/stats');
  }

  createWhatsAppCampaign(req: any): Observable<any> {
    return this.api.post<any>('admin/whatsapp-campaigns', req);
  }

  getWhatsAppCampaigns(): Observable<any[]> {
    return this.api.get<any[]>('admin/whatsapp-campaigns');
  }

  getWhatsAppCampaignDetails(campaignId: number): Observable<any> {
    return this.api.get<any>(`admin/whatsapp-campaigns/${campaignId}`);
  }

  getWhatsAppDashboardStats(): Observable<any> {
    return this.api.get<any>('admin/whatsapp-campaigns/dashboard');
  }

  syncWebCustomers(): Observable<any> {
    return this.api.post<any>('admin/whatsapp-campaigns/sync-web-customers', {});
  }

  updateWhatsAppCampaign(campaignId: number, req: any): Observable<any> {
    return this.api.put<any>(`admin/whatsapp-campaigns/${campaignId}`, req);
  }

  pauseWhatsAppCampaign(campaignId: number): Observable<boolean> {
    return this.api.put<boolean>(`admin/whatsapp-campaigns/${campaignId}/pause`, {});
  }

  resumeWhatsAppCampaign(campaignId: number): Observable<boolean> {
    return this.api.put<boolean>(`admin/whatsapp-campaigns/${campaignId}/resume`, {});
  }

  cancelWhatsAppCampaign(campaignId: number): Observable<boolean> {
    return this.api.delete<boolean>(`admin/whatsapp-campaigns/${campaignId}`);
  }

  getPostDeliverySettings(): Observable<any> {
    return this.api.get<any>('admin/whatsapp-campaigns/post-delivery-settings');
  }

  updatePostDeliverySettings(settings: any): Observable<any> {
    return this.api.put<any>('admin/whatsapp-campaigns/post-delivery-settings', settings);
  }

  // Traffic & Visits Analytics
  getVisitAnalytics(timeRange = 'week'): Observable<VisitAnalytics> {
    return this.api.get<VisitAnalytics>('admin/analytics/visits', { timeRange });
  }

  clearSimulatedVisits(): Observable<boolean> {
    return this.api.post<boolean>('admin/analytics/clear-simulated', {});
  }

  // Upload Media
  uploadImage(file: File, folder = 'general', replaceUrl?: string): Observable<string> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('folder', folder);
    if (replaceUrl) formData.append('replaceUrl', replaceUrl);

    return this.http.post<{ success: boolean; data: string; message: string }>(`${this.api.baseUrl}/admin/media/upload`, formData)
      .pipe(map((res: { success: boolean; data: string; message: string }) => res.data));
  }

  uploadVideo(file: File, replaceUrl?: string): Observable<string> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('folder', 'videos');
    if (replaceUrl) formData.append('replaceUrl', replaceUrl);
    return this.http.post<{ success: boolean; data: string; message: string }>(`${this.api.baseUrl}/admin/media/upload-video`, formData)
      .pipe(map(res => res.data));
  }

  deleteImageIfUnused(path: string): Observable<boolean> {
    return this.http.delete<{ success: boolean; data: boolean; message: string }>(`${this.api.baseUrl}/admin/media`, { params: { path } })
      .pipe(map(res => res.data));
  }

  // Mecart Store Package Engine (Seed & Export/Import)
  getPackageStats(): Observable<any> {
    return this.api.get<any>('admin/store-package/stats');
  }

  exportStorePackage(tenantId?: string, includeOrders = false): Observable<Blob> {
    const base = tenantId
      ? `${this.api.baseUrl}/admin/tenants/${tenantId}/export`
      : `${this.api.baseUrl}/admin/store-package/export`;
    const url = includeOrders ? `${base}?includeOrders=true` : base;
    return this.http.get(url, {
      responseType: 'blob'
    });
  }

  importStorePackage(file: File, cleanFirst = false, tenantId?: string): Observable<any> {
    const formData = new FormData();
    formData.append('packageFile', file);
    const url = tenantId
      ? `${this.api.baseUrl}/admin/tenants/${tenantId}/import?cleanFirst=${cleanFirst}`
      : `${this.api.baseUrl}/admin/store-package/import?cleanFirst=${cleanFirst}`;
    return this.http.post<any>(url, formData);
  }

  importStorePackageWithProgress(file: File, cleanFirst = false, tenantId?: string): Observable<
    | { type: 'progress'; loaded: number; total: number; percent: number }
    | { type: 'processing' }
    | { type: 'done'; body: any }
  > {
    const formData = new FormData();
    formData.append('packageFile', file);
    const url = tenantId
      ? `${this.api.baseUrl}/admin/tenants/${tenantId}/import?cleanFirst=${cleanFirst}`
      : `${this.api.baseUrl}/admin/store-package/import?cleanFirst=${cleanFirst}`;

    return new Observable(observer => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', url, true);

      if (typeof window !== 'undefined') {
        const query = new URLSearchParams(window.location.search).get('tenant');
        const host = window.location.hostname;
        const slug = environment.standalone ? null : host.endsWith('.mecart.app') && host !== 'www.mecart.app'
          ? host.slice(0, -'.mecart.app'.length) : query;
        if (slug) xhr.setRequestHeader('X-Tenant-Slug', slug);

        const customHost = !['localhost', '127.0.0.1', 'mecart.app', 'www.mecart.app', 'supermarket1.runasp.net'].includes(host)
          && !host.endsWith('.mecart.app') && !host.endsWith('.vercel.app') && !host.includes('vercel.app');
        if (customHost) xhr.setRequestHeader('X-Store-Host', host);

        try {
          const stored = sessionStorage.getItem(adminSessionKey()) || localStorage.getItem(adminSessionKey());
          const session = JSON.parse(stored || 'null');
          if (session?.token) xhr.setRequestHeader('Authorization', `Bearer ${session.token}`);
        } catch { /* ignore */ }
      }

      xhr.upload.onprogress = (e: ProgressEvent) => {
        const total = e.lengthComputable && e.total > 0 ? e.total : file.size || 1;
        const percent = Math.min(100, Math.round((e.loaded * 100) / total));
        observer.next({ type: 'progress', loaded: e.loaded, total, percent });
      };

      xhr.upload.onload = () => {
        observer.next({ type: 'progress', loaded: file.size, total: file.size || 1, percent: 100 });
        observer.next({ type: 'processing' });
      };

      xhr.onload = () => {
        let parsed: any = null;
        try {
          parsed = xhr.responseText ? JSON.parse(xhr.responseText) : null;
        } catch {
          parsed = { success: false, message: xhr.responseText || 'استجابة غير صالحة من الخادم.' };
        }
        if (xhr.status >= 200 && xhr.status < 300) {
          observer.next({ type: 'done', body: parsed });
          observer.complete();
        } else {
          observer.error({ status: xhr.status, error: parsed, message: parsed?.message || xhr.statusText });
        }
      };

      xhr.onerror = () => observer.error({ message: 'تعذر الاتصال بالخادم أثناء رفع الحزمة.' });
      xhr.ontimeout = () => observer.error({ message: 'انتهت مهلة الاتصال أثناء رفع الحزمة.' });

      xhr.send(formData);
      return () => {
        if (xhr.readyState !== XMLHttpRequest.DONE) xhr.abort();
      };
    });
  }

  reseedSampleData(): Observable<boolean> {
    return this.api.post<boolean>('admin/settings/reset-and-reseed', {});
  }
}

