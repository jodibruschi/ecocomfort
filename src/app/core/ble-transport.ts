import { InjectionToken } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { BleClient, ScanMode } from '@capacitor-community/bluetooth-le';
import { DEVICE_NAME_PREFIX, SERVICE_UUID } from './protocol';

export interface ScannedDevice {
  id: string;
  name: string;
  rssi?: number;
  /** true se nome o servizi annunciati corrispondono a un'unità Ecocomfort */
  isEcocomfort?: boolean;
}

export function looksLikeEcocomfort(name: string | undefined, uuids: string[] = []): boolean {
  const n = (name ?? '').toLowerCase();
  return n.startsWith(DEVICE_NAME_PREFIX.toLowerCase()) || n.includes('ecocomfort') ||
    uuids.some((u) => u.toLowerCase() === SERVICE_UUID);
}

/** Strato minimo di trasporto BLE: permette di sostituire il Bluetooth reale con una simulazione. */
export interface BleTransport {
  initialize(): Promise<void>;
  startScan(onFound: (d: ScannedDevice) => void): Promise<void>;
  stopScan(): Promise<void>;
  /** false se la Localizzazione di Android è spenta (serve per la scansione su Android 11 e precedenti). */
  isLocationEnabled(): Promise<boolean>;
  connect(id: string, onDisconnect: () => void): Promise<void>;
  ensureBond(id: string): Promise<void>;
  read(id: string, characteristic: string): Promise<DataView>;
  write(id: string, characteristic: string, data: Uint8Array): Promise<void>;
  disconnect(id: string): Promise<void>;
}

export const BLE_TRANSPORT = new InjectionToken<BleTransport>('BLE_TRANSPORT');

const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** Implementazione reale con @capacitor-community/bluetooth-le (Android, iOS e Web Bluetooth). */
export class CapacitorBleTransport implements BleTransport {
  private initialized = false;

  async initialize() {
    if (this.initialized) return;
    await BleClient.initialize({ androidNeverForLocation: true });
    if (!(await BleClient.isEnabled())) {
      try {
        await BleClient.requestEnable(); // solo Android
      } catch {
        throw new Error('Il Bluetooth è spento: attivalo e riprova.');
      }
    }
    this.initialized = true;
  }

  async startScan(onFound: (d: ScannedDevice) => void) {
    await this.initialize();
    if (Capacitor.getPlatform() === 'web') {
      // Web Bluetooth: niente scansione continua, il browser mostra il suo selettore
      const d = await BleClient.requestDevice({ namePrefix: DEVICE_NAME_PREFIX, optionalServices: [SERVICE_UUID] });
      onFound({ id: d.deviceId, name: d.name ?? 'Ecocomfort', isEcocomfort: true });
      return;
    }
    // Nessun filtro nativo: il filtro per nome del plugin usa il nome in cache di Android,
    // spesso vuoto per dispositivi mai associati. Filtriamo qui sul nome letto dall'annuncio.
    await BleClient.requestLEScan(
      { scanMode: ScanMode.SCAN_MODE_LOW_LATENCY, allowDuplicates: false },
      (r) => {
        const name = r.localName || r.device.name || '';
        onFound({
          id: r.device.deviceId,
          name: name || '(senza nome)',
          rssi: r.rssi,
          isEcocomfort: looksLikeEcocomfort(name, r.uuids ?? []),
        });
      },
    );
  }

  async isLocationEnabled() {
    if (Capacitor.getPlatform() !== 'android') return true;
    try {
      return await BleClient.isLocationEnabled();
    } catch {
      return true;
    }
  }

  async stopScan() {
    try {
      await BleClient.stopLEScan();
    } catch {
      /* scansione già ferma */
    }
  }

  async connect(id: string, onDisconnect: () => void) {
    await this.initialize();
    await BleClient.connect(id, () => onDisconnect(), { timeout: 15000 });
  }

  /** Pairing/bonding (solo Android). L'unità deve essere in modalità pairing la prima volta. */
  async ensureBond(id: string) {
    try {
      if (await BleClient.isBonded(id)) return;
      await BleClient.createBond(id, { timeout: 30000 });
    } catch (e) {
      // su web/iOS isBonded/createBond non sono disponibili: il sistema gestisce il pairing da sé
      const msg = String((e as Error)?.message ?? e);
      if (!/not (implemented|available|supported)/i.test(msg)) throw e;
    }
  }

  read(id: string, characteristic: string) {
    return BleClient.read(id, SERVICE_UUID, characteristic);
  }

  async write(id: string, characteristic: string, data: Uint8Array) {
    try {
      await BleClient.write(id, SERVICE_UUID, characteristic, view(data));
    } catch {
      await BleClient.writeWithoutResponse(id, SERVICE_UUID, characteristic, view(data));
    }
  }

  async disconnect(id: string) {
    try {
      await BleClient.disconnect(id);
    } catch {
      /* già disconnesso */
    }
  }
}
