import { BleTransport, ScannedDevice } from './ble-transport';
import * as P from './protocol';

/**
 * Unità simulata: si attiva aprendo l'app con ?demo=1.
 * Serve a provare l'interfaccia senza hardware.
 */
export class MockBleTransport implements BleTransport {
  private oper = new Uint8Array([0x03, 0x03]);
  private config = new Uint8Array([0, 0x01, 0, 0x02, 0x08 | 0x01, 0, 0, 0, 0, 0, 0, 0]);
  private offsets = new Uint8Array([0xff, 0xb0, 0, 0]);
  private dir = 0;
  private wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

  async initialize() {}

  async startScan(onFound: (d: ScannedDevice) => void) {
    setTimeout(() => onFound({ id: 'AA:BB:CC:00:11:22', name: 'Comfort_1A2B', rssi: -58, isEcocomfort: true }), 400);
    setTimeout(() => onFound({ id: '11:22:33:44:55:66', name: 'Mi Band 8', rssi: -70, isEcocomfort: false }), 600);
    setTimeout(() => onFound({ id: 'AA:BB:CC:33:44:55', name: 'Comfort_9F0C', rssi: -77, isEcocomfort: true }), 900);
  }
  async stopScan() {}
  async isLocationEnabled() {
    return true;
  }
  async connect() {
    await this.wait(600);
  }
  async ensureBond() {}
  async disconnect() {}

  async read(_id: string, c: string): Promise<DataView> {
    await this.wait(60);
    const dv = (b: Uint8Array) => new DataView(b.buffer.slice(0) as ArrayBuffer);
    switch (c) {
      case P.C_INFO:
        return dv(new Uint8Array([0x01, 0x88]));
      case P.C_STATE: {
        this.dir ^= 1;
        const t = 2140 + Math.round(Math.random() * 30);
        const h = 4850 + Math.round(Math.random() * 120);
        const v = 180 + Math.round(Math.random() * 40);
        return dv(new Uint8Array([0, 0, this.dir + 1, t >> 8, t & 255, h >> 8, h & 255, v >> 8, v & 255]));
      }
      case P.C_SETTING_OPER:
        return dv(this.oper);
      case P.C_CONFIGURATION:
        return dv(this.config);
      case P.C_ADVANCED:
        return dv(this.offsets);
    }
    throw new Error('caratteristica sconosciuta');
  }

  async write(_id: string, c: string, d: Uint8Array) {
    await this.wait(80);
    if (c === P.C_SETTING_OPER) this.oper = new Uint8Array(d);
    if (c === P.C_ADVANCED) this.offsets = new Uint8Array(d);
    if (c === P.C_CONFIGURATION) {
      const cur = this.config;
      for (let i = 0; i < 6; i++) {
        if (i === 4) continue;
        if (d[i] !== 0x7f) cur[i] = d[i];
      }
      if (d[4] === 0x7f) return; // 0x7F = non modificare
      if (d[4] === 0x1f) cur[4] |= 0x08;
      else if (d[4] === 0x00) cur[4] &= ~0x08;
      else if ((d[4] & 0xf0) === 0x70) cur[4] = (cur[4] & ~0x03) | (d[4] & 0x03);
    }
  }
}
