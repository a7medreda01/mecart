import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from './api.service';

export interface PaymentGatewayAdminStatus {
  providerCode: string;
  displayNameAr: string;
  displayNameEn: string;
  supportedCountries: string[];
  mode: 'Sandbox' | 'Live';
  isConfigured: boolean;
  isEnabled: boolean;
  publicKey?: string;
  maskedSecretKey?: string;
  hasHmacSecret: boolean;
  integrationIds?: string;
  updatedAt?: string;
}

export interface UpdatePaymentGatewayConfig {
  providerCode: string;
  mode: 'Sandbox' | 'Live';
  publicKey?: string;
  secretKey?: string;
  hmacSecret?: string;
  integrationIds?: string;
  isEnabled?: boolean;
}

export interface StorefrontPaymentGatewayInfo {
  isOnlinePaymentAvailable: boolean;
  providerCode?: string;
  mode?: 'Sandbox' | 'Live';
  publicKey?: string;
}

export interface InitiateGatewayCheckoutResponse {
  sessionToken: string;
  providerCode: string;
  publicKey?: string;
  clientSecret?: string;
  checkoutUrl?: string;
  requires3ds: boolean;
  amount: number;
  currency: string;
  status: string;
  order?: any;
}

export interface PaymentSessionStatus {
  sessionToken: string;
  status: string;
  orderId?: number;
  orderNumber?: string;
  failureReason?: string;
  order?: any;
}

@Injectable({ providedIn: 'root' })
export class PaymentGatewayService {
  private readonly api = inject(ApiService);

  getAdminGateways(): Observable<PaymentGatewayAdminStatus[]> {
    return this.api.get<PaymentGatewayAdminStatus[]>('admin/payment-gateways');
  }

  upsertConfig(dto: UpdatePaymentGatewayConfig): Observable<PaymentGatewayAdminStatus> {
    return this.api.put<PaymentGatewayAdminStatus>('admin/payment-gateways', dto);
  }

  toggleGateway(providerCode: string, isEnabled: boolean): Observable<PaymentGatewayAdminStatus> {
    return this.api.post<PaymentGatewayAdminStatus>('admin/payment-gateways/toggle', { providerCode, isEnabled });
  }

  deleteConfig(providerCode: string): Observable<PaymentGatewayAdminStatus> {
    return this.api.delete<PaymentGatewayAdminStatus>(`admin/payment-gateways/${encodeURIComponent(providerCode)}`);
  }

  getStorefrontGateway(): Observable<StorefrontPaymentGatewayInfo> {
    return this.api.get<StorefrontPaymentGatewayInfo>('payments/gateway');
  }

  initiateCheckout(orderRequest: any, clientToken?: string): Observable<InitiateGatewayCheckoutResponse> {
    return this.api.post<InitiateGatewayCheckoutResponse>('payments/checkout/initiate', {
      orderRequest,
      clientToken
    });
  }

  getSessionStatus(sessionToken: string): Observable<PaymentSessionStatus> {
    return this.api.get<PaymentSessionStatus>(`payments/checkout/session/${encodeURIComponent(sessionToken)}`);
  }

  verifySessionReturn(sessionToken: string, queryParams: Record<string, string>): Observable<PaymentSessionStatus> {
    return this.api.get<PaymentSessionStatus>(`payments/checkout/session/${encodeURIComponent(sessionToken)}/verify`, queryParams);
  }

  cancelSession(sessionToken: string): Observable<PaymentSessionStatus> {
    return this.api.post<PaymentSessionStatus>(`payments/checkout/session/${encodeURIComponent(sessionToken)}/cancel`, {});
  }
}
