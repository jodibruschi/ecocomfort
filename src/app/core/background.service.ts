import { Injectable, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { BatteryOptimization } from '@capawesome-team/capacitor-android-battery-optimization';
import { ForegroundService, Importance } from '@capawesome-team/capacitor-android-foreground-service';

const NOTIFICATION_ID = 4711;
const CHANNEL_ID = 'ecocomfort-bridge';
/** FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE (Android): il servizio mantiene una connessione Bluetooth. */
const SERVICE_TYPE_CONNECTED_DEVICE = 16;

/**
 * Tiene viva l'app quando è in background (es. sul tablet c'è in primo piano Home Assistant):
 * servizio in primo piano con notifica permanente + esenzione dall'ottimizzazione batteria.
 */
@Injectable({ providedIn: 'root' })
export class BackgroundService {
  readonly supported = Capacitor.getPlatform() === 'android';
  readonly running = signal(false);
  readonly batteryOptimized = signal<boolean | null>(null);

  private lastBody = '';

  async start(body: string) {
    if (!this.supported || this.running()) return;
    try {
      const perm = await ForegroundService.checkPermissions();
      if (perm.display !== 'granted') await ForegroundService.requestPermissions();
      await ForegroundService.createNotificationChannel({
        id: CHANNEL_ID,
        name: 'Collegamento Home Assistant',
        description: 'Mantiene attivo il collegamento tra la VMC e Home Assistant',
        importance: Importance.Low, // nessun suono
      });
      await ForegroundService.startForegroundService({
        id: NOTIFICATION_ID,
        title: 'Ecocomfort',
        body,
        smallIcon: 'ic_stat_ecocomfort',
        notificationChannelId: CHANNEL_ID,
        silent: true,
        serviceType: SERVICE_TYPE_CONNECTED_DEVICE as never,
      });
      this.lastBody = body;
      this.running.set(true);
    } catch (e) {
      console.error('Servizio in background non avviato', e);
    }
    await this.refreshBatteryStatus();
  }

  async update(body: string) {
    if (!this.running() || body === this.lastBody) return;
    this.lastBody = body;
    try {
      await ForegroundService.updateForegroundService({
        id: NOTIFICATION_ID,
        title: 'Ecocomfort',
        body,
        smallIcon: 'ic_stat_ecocomfort',
        notificationChannelId: CHANNEL_ID,
        silent: true,
        serviceType: SERVICE_TYPE_CONNECTED_DEVICE as never,
      });
    } catch {
      /* ignora */
    }
  }

  async stop() {
    if (!this.running()) return;
    try {
      await ForegroundService.stopForegroundService();
    } finally {
      this.running.set(false);
    }
  }

  async refreshBatteryStatus() {
    if (!this.supported) return;
    try {
      const r = await BatteryOptimization.isBatteryOptimizationEnabled();
      this.batteryOptimized.set(r.enabled);
    } catch {
      this.batteryOptimized.set(null);
    }
  }

  async requestIgnoreBatteryOptimization() {
    if (!this.supported) return;
    try {
      await BatteryOptimization.requestIgnoreBatteryOptimization();
    } catch {
      await BatteryOptimization.openBatteryOptimizationSettings();
    }
    setTimeout(() => this.refreshBatteryStatus(), 1500);
  }
}
