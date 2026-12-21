import { Injectable, computed, inject, signal } from '@angular/core';
import { BLE_TRANSPORT, ScannedDevice } from './ble-transport';
import * as P from './protocol';

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected';

export interface SavedDevice {
  id: string;
  name: string;
  advertisedName?: string;
}

const STORAGE_KEY = 'ecocomfort.devices';
const POLL_MS = 10_000;

@Injectable({ providedIn: 'root' })
export class EcocomfortService {
  private readonly ble = inject(BLE_TRANSPORT);

  // ------------------------------------------------------------ stato pubblico
  readonly saved = signal<SavedDevice[]>(this.loadSaved());
  readonly scanned = signal<ScannedDevice[]>([]);
  readonly scanning = signal(false);
  /** Mostra anche i dispositivi BLE non riconosciuti come Ecocomfort (diagnostica). */
  readonly showAll = signal(false);
  readonly visibleScanned = computed(() =>
    this.showAll() ? this.scanned() : this.scanned().filter((d) => d.isEcocomfort),
  );
  /** Numero di dispositivi BLE visti nell'ultima scansione, riconosciuti o no. */
  readonly totalSeen = computed(() => this.scanned().length);
  readonly scanDone = signal(false);

  readonly deviceId = signal<string | null>(null);
  readonly status = signal<ConnectionStatus>('disconnected');
  readonly busy = signal(false);
  readonly lastError = signal<string | null>(null);

  readonly firmware = signal<string | null>(null);
  readonly operation = signal<P.Operation | null>(null);
  readonly sensors = signal<P.SensorState | null>(null);
  readonly config = signal<P.Configuration | null>(null);
  readonly offsets = signal<P.Offsets | null>(null);
  readonly lastUpdate = signal<Date | null>(null);

  readonly currentDevice = computed(() => {
    const id = this.deviceId();
    return id ? (this.saved().find((d) => d.id === id) ?? { id, name: id }) : null;
  });
  readonly isOn = computed(() => (this.operation()?.mode ?? P.Mode.Off) !== P.Mode.Off);

  private pollTimer?: ReturnType<typeof setInterval>;
  private queue: Promise<unknown> = Promise.resolve();
  private scanTimer?: ReturnType<typeof setTimeout>;

  // ------------------------------------------------------------ dispositivi salvati
  private loadSaved(): SavedDevice[] {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    } catch {
      return [];
    }
  }

  private persist(list: SavedDevice[]) {
    this.saved.set(list);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  }

  rename(id: string, name: string) {
    this.persist(this.saved().map((d) => (d.id === id ? { ...d, name: name.trim() || d.name } : d)));
  }

  forget(id: string) {
    this.persist(this.saved().filter((d) => d.id !== id));
  }

  private remember(d: ScannedDevice | SavedDevice) {
    if (this.saved().some((s) => s.id === d.id)) return;
    this.persist([...this.saved(), { id: d.id, name: d.name, advertisedName: d.name }]);
  }

  // ------------------------------------------------------------ scansione
  async scan(durationMs = 10_000) {
    this.lastError.set(null);
    this.scanned.set([]);
    this.scanDone.set(false);
    this.scanning.set(true);
    try {
      await this.ble.startScan((d) =>
        this.scanned.update((list) => {
          const i = list.findIndex((x) => x.id === d.id);
          if (i < 0) return [...list, d];
          const copy = [...list];
          // un annuncio successivo può portare il nome mancante: tieni le informazioni migliori
          const prev = list[i];
          copy[i] = {
            ...d,
            name: d.name === '(senza nome)' ? prev.name : d.name,
            isEcocomfort: d.isEcocomfort || prev.isEcocomfort,
          };
          return copy;
        }),
      );
      this.scanTimer = setTimeout(() => this.stopScan(), durationMs);
    } catch (e) {
      this.fail(e);
      this.scanning.set(false);
    }
  }

  async stopScan() {
    clearTimeout(this.scanTimer);
    await this.ble.stopScan();
    const wasScanning = this.scanning();
    this.scanning.set(false);
    if (!wasScanning) return;
    this.scanDone.set(true);
    if (this.totalSeen() === 0 && !(await this.ble.isLocationEnabled())) {
      this.lastError.set('Nessun dispositivo Bluetooth trovato: attiva la Localizzazione del telefono e riprova.');
    }
  }

  // ------------------------------------------------------------ connessione
  /** quiet: non mostrare errori all'utente (riconnessioni automatiche). */
  async connect(device: ScannedDevice | SavedDevice, opts: { quiet?: boolean } = {}) {
    if (this.scanning()) await this.stopScan();
    if (this.deviceId() && this.deviceId() !== device.id) await this.disconnect();
    this.resetData();
    this.deviceId.set(device.id);
    this.status.set('connecting');
    this.lastError.set(null);
    try {
      await this.ble.disconnect(device.id); // pulisce eventuali connessioni rimaste a metà
      await this.ble.connect(device.id, () => this.onDisconnected());
      await this.ble.ensureBond(device.id);
      this.remember(device);
      this.status.set('connected');
      await this.run(() => this.ble.write(device.id, P.C_SETTING_CLOCK, P.encodeClock())).catch(() => undefined);
      await this.refresh(true);
      this.startPolling();
    } catch (e) {
      this.status.set('disconnected');
      if (!opts.quiet) this.fail(e, 'Connessione non riuscita');
      throw e;
    }
  }

  async disconnect() {
    this.stopPolling();
    const id = this.deviceId();
    if (id) await this.ble.disconnect(id);
    this.status.set('disconnected');
    this.deviceId.set(null);
    this.resetData();
  }

  private onDisconnected() {
    this.stopPolling();
    this.status.set('disconnected');
  }

  async reconnect() {
    const d = this.currentDevice();
    if (d) await this.connect(d);
  }

  private resetData() {
    this.firmware.set(null);
    this.operation.set(null);
    this.sensors.set(null);
    this.config.set(null);
    this.offsets.set(null);
    this.lastUpdate.set(null);
  }

  private startPolling() {
    this.stopPolling();
    this.pollTimer = setInterval(() => {
      if (this.status() === 'connected' && !this.busy()) this.refresh().catch(() => undefined);
    }, POLL_MS);
  }

  private stopPolling() {
    clearInterval(this.pollTimer);
  }

  // ------------------------------------------------------------ I/O serializzato
  private run<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.queue.then(fn, fn);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private id(): string {
    const id = this.deviceId();
    if (!id || this.status() !== 'connected') throw new Error('Unità non connessa');
    return id;
  }

  private read(c: string) {
    return this.run(() => this.ble.read(this.id(), c));
  }

  private write(c: string, data: Uint8Array) {
    return this.run(() => this.ble.write(this.id(), c, data));
  }

  async refresh(includeInfo = false) {
    try {
      if (includeInfo) this.firmware.set(P.decodeFirmware(await this.read(P.C_INFO)));
      this.operation.set(P.decodeOperation(await this.read(P.C_SETTING_OPER)));
      this.sensors.set(P.decodeState(await this.read(P.C_STATE)));
      this.config.set(P.decodeConfiguration(await this.read(P.C_CONFIGURATION)));
      this.offsets.set(P.decodeOffsets(await this.read(P.C_ADVANCED)));
      this.lastUpdate.set(new Date());
    } catch (e) {
      this.fail(e, 'Lettura non riuscita');
    }
  }

  /** Esegue un comando, poi rilegge lo stato. */
  private async command(what: string, fn: () => Promise<void>) {
    this.busy.set(true);
    this.lastError.set(null);
    try {
      await fn();
      await new Promise((r) => setTimeout(r, 300));
      await this.refresh();
    } catch (e) {
      this.fail(e, what);
    } finally {
      this.busy.set(false);
    }
  }

  private fail(e: unknown, prefix?: string) {
    const msg = (e as Error)?.message ?? String(e);
    this.lastError.set(prefix ? `${prefix}: ${msg}` : msg);
    console.error(prefix, e);
  }

  // ------------------------------------------------------------ comandi
  setOperation(mode: P.Mode, speed?: P.Speed) {
    const cur = this.operation();
    const s = speed ?? (cur && cur.speed !== P.Speed.Off ? cur.speed : P.Speed.Vel2);
    // aggiornamento ottimistico per una UI reattiva
    this.operation.set({ mode, speed: mode === P.Mode.Off ? P.Speed.Off : s, boost: false, nightForced: false, advanced: false });
    return this.command('Comando non inviato', () => this.write(P.C_SETTING_OPER, P.encodeOperation(mode, s)));
  }

  setSpeed(speed: P.Speed) {
    let mode = this.operation()?.mode ?? P.Mode.InOut;
    if (mode === P.Mode.Off || mode === P.Mode.Auto) mode = P.Mode.InOut;
    return this.setOperation(mode, speed);
  }

  turnOn() {
    return this.setOperation(P.Mode.InOut);
  }

  turnOff() {
    return this.setOperation(P.Mode.Off);
  }

  setSeason(s: P.Season) {
    return this.command('Stagione non impostata', () => this.write(P.C_CONFIGURATION, P.encodeSeason(s)));
  }

  setFreeCooling(f: P.FreeCooling) {
    return this.command('Free cooling non impostato', () => this.write(P.C_CONFIGURATION, P.encodeFreeCooling(f)));
  }

  setThresholds(t: P.Thresholds) {
    return this.command('Soglie non impostate', () => this.write(P.C_CONFIGURATION, P.encodeThresholds(t)));
  }

  setOffsets(o: P.Offsets) {
    return this.command('Offset non impostati', () => this.write(P.C_ADVANCED, P.encodeOffsets(o)));
  }

  syncClock() {
    return this.command('Orologio non sincronizzato', () => this.write(P.C_SETTING_CLOCK, P.encodeClock()));
  }
}
