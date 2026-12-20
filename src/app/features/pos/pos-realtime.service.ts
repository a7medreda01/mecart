import { Injectable, signal } from '@angular/core';
import * as signalR from '@microsoft/signalr';
import { PosApiService } from './pos-api.service';

/**
 * اتصال لحظي بشاشة البيع (SignalR). بيتصل بـ /hubs/pos ويبعت إشارة لما يحصل أي تغيير
 * في طلبات أو ترابيزات الفرع، عشان الشاشة تحدّث نفسها فورًا بدل ما تستنى البولينج.
 * التحقق بيتم من الـ query string لأن WebSocket من المتصفح مايبعتش هيدرز.
 */
@Injectable({ providedIn: 'root' })
export class PosRealtimeService {
  private conn: signalR.HubConnection | null = null;
  private onEvent: (() => void) | null = null;
  readonly connected = signal(false);

  constructor(private readonly api: PosApiService) {}

  start(onEvent: () => void): void {
    if (typeof window === 'undefined' || this.conn) return;
    const key = this.api.deviceKey;
    const token = this.api.token;
    if (!key || !token) return;
    this.onEvent = onEvent;

    const q = new URLSearchParams({ device: key, token });
    const slug = new URLSearchParams(location.search).get('tenant') || this.slugFromHost();
    if (slug) q.set('tenant', slug);
    if (location.hostname) q.set('host', location.hostname.toLowerCase());

    this.conn = new signalR.HubConnectionBuilder()
      .withUrl(`/hubs/pos?${q.toString()}`)
      .withAutomaticReconnect([0, 2000, 5000, 10000, 20000])
      .configureLogging(signalR.LogLevel.None)
      .build();

    const fire = () => { try { this.onEvent?.(); } catch { /* تجاهل */ } };
    this.conn.on('orderChanged', fire);
    this.conn.on('tableChanged', fire);
    this.conn.onreconnected(() => { this.connected.set(true); fire(); });
    this.conn.onreconnecting(() => this.connected.set(false));
    this.conn.onclose(() => this.connected.set(false));
    this.conn.start().then(() => this.connected.set(true)).catch(() => this.connected.set(false));
  }

  stop(): void {
    this.connected.set(false);
    const c = this.conn;
    this.conn = null;
    this.onEvent = null;
    if (c) c.stop().catch(() => { /* تجاهل */ });
  }

  private slugFromHost(): string | null {
    const host = location.hostname.toLowerCase();
    if (host.endsWith('.mecart.app') && host !== 'www.mecart.app') return host.slice(0, -'.mecart.app'.length);
    return null;
  }
}
