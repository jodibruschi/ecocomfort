import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import mqtt, { MqttClient } from 'mqtt';
import { APP_VERSION } from '../version';
import { BackgroundService } from './background.service';
import { EcocomfortService } from './ecocomfort.service';
import { HaCommand, HaTopics, discoveryPayload, parseCommand, statePayload, topicsFor } from './ha-discovery';

export interface HaSettings {
  enabled: boolean;
  /** es. ws://homeassistant.local:1884 (add-on Mosquitto) o wss://…:8884 */
  url: string;
  username: string;
  password: string;
  /** unità da esporre a Home Assistant (indirizzo BLE) */
  deviceId: string;
  topicPrefix: string;
  discoveryPrefix: string;
}

export type HaStatus = 'disabled' | 'connecting' | 'connected' | 'error';

const STORAGE_KEY = 'ecocomfort.ha';
const BLE_WATCHDOG_MS = 30_000;

export const DEFAULT_HA_SETTINGS: HaSettings = {
  enabled: false,
  url: 'ws://homeassistant.local:1884',
  username: '',
  password: '',
  deviceId: '',
  topicPrefix: 'ecocomfort',
  discoveryPrefix: 'homeassistant',
};

@Injectable({ providedIn: 'root' })
export class HomeAssistantService {
  private readonly vmc = inject(EcocomfortService);
  private readonly background = inject(BackgroundService);

  readonly settings = signal<HaSettings>(this.load());
  readonly status = signal<HaStatus>('disabled');
  readonly lastError = signal<string | null>(null);
  readonly lastPublish = signal<Date | null>(null);
  readonly commandsReceived = signal(0);

  /** Unità esposta: quella scelta nelle impostazioni, se è tra quelle salvate. */
  readonly bridgedDevice = computed(() => {
    const id = this.settings().deviceId;
    return this.vmc.saved().find((d) => d.id === id) ?? null;
  });
  /** true se l'unità esposta è quella attualmente connessa via BLE. */
  readonly bridgeLive = computed(
    () => this.vmc.status() === 'connected' && this.vmc.deviceId() === this.settings().deviceId,
  );

  private client: MqttClient | null = null;
  private topics: HaTopics | null = null;
  private lastStateJson = '';
  private lastAvailability = '';
  private watchdog?: ReturnType<typeof setInterval>;

  constructor() {
    // pubblica stato e disponibilità ogni volta che cambiano i dati dell'unità
    effect(() => {
      const live = this.bridgeLive();
      const connected = this.status() === 'connected';
      const state = statePayload(this.vmc.operation(), this.vmc.sensors(), this.vmc.config(), this.vmc.firmware());
      if (!connected) return;
      untracked(() => {
        this.publishAvailability(live && !!this.vmc.operation());
        if (live && this.vmc.operation()) this.publishState(JSON.stringify(state));
      });
    });

    // ripubblica la discovery quando si conosce il firmware o cambia il nome
    effect(() => {
      this.vmc.firmware();
      this.bridgedDevice()?.name;
      if (this.status() === 'connected') untracked(() => this.publishDiscovery());
    });

    // aggiorna la notifica del servizio in background
    effect(() => {
      const s = this.status();
      const live = this.bridgeLive();
      const name = this.bridgedDevice()?.name ?? 'unità';
      if (!this.settings().enabled) return;
      untracked(() =>
        this.background.update(
          s === 'connected'
            ? `${name}: ${live ? 'collegata' : 'in attesa del Bluetooth'} · Home Assistant connesso`
            : `${name}: Home Assistant ${s === 'error' ? 'non raggiungibile' : 'in connessione…'}`,
        ),
      );
    });

    if (this.settings().enabled) this.start();
  }

  // ------------------------------------------------------------ impostazioni
  private load(): HaSettings {
    try {
      return { ...DEFAULT_HA_SETTINGS, ...JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') };
    } catch {
      return { ...DEFAULT_HA_SETTINGS };
    }
  }

  async save(s: HaSettings) {
    this.settings.set({ ...s, url: s.url.trim(), topicPrefix: s.topicPrefix.trim() || 'ecocomfort' });
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings()));
    await this.stop();
    if (this.settings().enabled) await this.start();
  }

  // ------------------------------------------------------------ ciclo di vita
  async start() {
    const s = this.settings();
    if (!s.enabled) return;
    if (!s.deviceId) {
      this.fail('Scegli quale unità esporre a Home Assistant.');
      return;
    }
    await this.background.start(`${this.bridgedDevice()?.name ?? 'Ecocomfort'}: avvio…`);
    this.startWatchdog();
    this.connectMqtt();
  }

  async stop() {
    clearInterval(this.watchdog);
    if (this.client) {
      const c = this.client;
      this.client = null;
      try {
        if (c.connected && this.topics) await c.publishAsync(this.topics.availability, 'offline', { retain: true, qos: 1 });
      } catch {
        /* ignora */
      }
      c.end(true);
    }
    this.topics = null;
    this.lastStateJson = '';
    this.lastAvailability = '';
    this.status.set('disabled');
    await this.background.stop();
  }

  /** Rimuove le entità da Home Assistant (discovery vuota) e disattiva l'integrazione. */
  async removeFromHomeAssistant() {
    if (this.client?.connected && this.topics) {
      await this.client.publishAsync(this.topics.discovery, '', { retain: true, qos: 1 });
      await this.client.publishAsync(this.topics.state, '', { retain: true, qos: 1 });
    }
    await this.save({ ...this.settings(), enabled: false });
  }

  // ------------------------------------------------------------ BLE: tieni l'unità collegata
  private startWatchdog() {
    clearInterval(this.watchdog);
    const tick = () => {
      const dev = this.bridgedDevice();
      if (!this.settings().enabled || !dev) return;
      const otherOpen = this.vmc.deviceId() !== null && this.vmc.deviceId() !== dev.id;
      if (this.vmc.status() === 'disconnected' && !otherOpen) {
        this.vmc.connect(dev, { quiet: true }).catch(() => undefined);
      }
    };
    setTimeout(tick, 1500);
    this.watchdog = setInterval(tick, BLE_WATCHDOG_MS);
  }

  // ------------------------------------------------------------ MQTT
  private connectMqtt() {
    const s = this.settings();
    const topics = topicsFor(s.deviceId, s.topicPrefix, s.discoveryPrefix);
    this.topics = topics;
    this.status.set('connecting');
    this.lastError.set(null);

    let client: MqttClient;
    try {
      client = mqtt.connect(s.url, {
        clientId: `ecocomfort-android-${Math.random().toString(16).slice(2, 10)}`,
        username: s.username || undefined,
        password: s.password || undefined,
        keepalive: 120, // in background i timer della WebView possono rallentare
        reconnectPeriod: 5000,
        connectTimeout: 15000,
        clean: true,
        will: { topic: topics.availability, payload: 'offline', retain: true, qos: 1 },
      });
    } catch (e) {
      this.fail(`Indirizzo non valido: ${(e as Error).message}`);
      return;
    }
    this.client = client;

    client.on('connect', () => {
      if (this.client !== client) return;
      this.status.set('connected');
      this.lastError.set(null);
      this.lastStateJson = '';
      this.lastAvailability = '';
      client.subscribe([`${topics.set}/#`, `${s.discoveryPrefix}/status`], { qos: 1 });
      this.publishDiscovery();
      this.republishAll();
    });
    client.on('reconnect', () => this.client === client && this.status.set('connecting'));
    client.on('close', () => {
      if (this.client === client && this.status() === 'connected') this.status.set('connecting');
    });
    client.on('error', (e) => this.client === client && this.fail(this.describe(e)));
    client.on('message', (topic, buf) => this.client === client && this.onMessage(topic, buf.toString()));
  }

  private describe(e: Error & { code?: number }) {
    if ([4, 5, 134, 135].includes(e.code ?? -1)) return 'Utente o password MQTT errati';
    if (/ECONNREFUSED|WebSocket|ENOTFOUND|timeout/i.test(e.message)) return `Broker non raggiungibile (${e.message})`;
    return e.message || String(e);
  }

  private fail(msg: string) {
    this.status.set('error');
    this.lastError.set(msg);
  }

  private onMessage(topic: string, payload: string) {
    const s = this.settings();
    if (topic === `${s.discoveryPrefix}/status`) {
      // Home Assistant riavviato: ripubblica tutto
      if (payload === 'online') {
        this.publishDiscovery();
        this.republishAll();
      }
      return;
    }
    if (!this.topics) return;
    const cmd = parseCommand(this.topics, topic, payload);
    if (!cmd) return;
    this.commandsReceived.update((n) => n + 1);
    if (!this.bridgeLive()) return; // unità non collegata: il comando non può essere eseguito
    this.execute(cmd);
  }

  private execute(c: HaCommand) {
    const v = this.vmc;
    switch (c.kind) {
      case 'power':
        if (c.on && !v.isOn()) v.turnOn();
        if (!c.on && v.isOn()) v.turnOff();
        return;
      case 'speed':
        if (c.speed === null) v.turnOff();
        else v.setSpeed(c.speed);
        return;
      case 'preset':
        v.setOperation(c.mode);
        return;
      case 'season':
        v.setSeason(c.season);
        return;
      case 'free_cooling':
        v.setFreeCooling(c.level);
        return;
      case 'humidity_threshold':
      case 'voc_threshold': {
        const cfg = v.config();
        if (!cfg) return;
        v.setThresholds({
          humidity: c.kind === 'humidity_threshold' ? c.value : cfg.humidityThreshold,
          luminosity: cfg.luminosityThreshold,
          voc: c.kind === 'voc_threshold' ? c.value : cfg.vocThreshold,
          humidityAdvanced: cfg.humidityAdvanced,
          vocAdvanced: cfg.vocAdvanced,
        });
        return;
      }
      case 'sync_clock':
        v.syncClock();
        return;
    }
  }

  private publishDiscovery() {
    const dev = this.bridgedDevice();
    if (!this.client?.connected || !this.topics || !dev) return;
    const payload = discoveryPayload({
      deviceId: dev.id,
      name: dev.name,
      firmware: this.vmc.deviceId() === dev.id ? this.vmc.firmware() : null,
      appVersion: APP_VERSION,
      topics: this.topics,
    });
    this.client.publish(this.topics.discovery, JSON.stringify(payload), { retain: true, qos: 1 });
  }

  private republishAll() {
    const live = this.bridgeLive() && !!this.vmc.operation();
    this.publishAvailability(live);
    if (live) {
      const st = statePayload(this.vmc.operation(), this.vmc.sensors(), this.vmc.config(), this.vmc.firmware());
      this.publishState(JSON.stringify(st));
    }
  }

  private publishAvailability(online: boolean) {
    const p = online ? 'online' : 'offline';
    if (!this.client?.connected || !this.topics || p === this.lastAvailability) return;
    this.lastAvailability = p;
    this.client.publish(this.topics.availability, p, { retain: true, qos: 1 });
  }

  private publishState(json: string) {
    if (!this.client?.connected || !this.topics || json === this.lastStateJson) return;
    this.lastStateJson = json;
    this.client.publish(this.topics.state, json, { retain: true, qos: 1 });
    this.lastPublish.set(new Date());
  }
}
