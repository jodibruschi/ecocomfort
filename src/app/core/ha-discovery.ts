/**
 * Home Assistant MQTT: discovery (formato "device", HA 2024.11+), stato e comandi.
 * Funzioni pure, senza dipendenze da MQTT o BLE: facili da testare.
 */
import * as P from './protocol';

export interface HaTopics {
  base: string;
  availability: string;
  state: string;
  discovery: string;
  /** prefisso dei comandi: `${base}/set/<comando>` */
  set: string;
}

export const PRESETS: Record<string, P.Mode> = {
  In: P.Mode.In,
  Out: P.Mode.Out,
  'In/Out': P.Mode.InOut,
  Sensori: P.Mode.Sensor,
  Auto: P.Mode.Auto,
};
export const SEASONS: Record<string, P.Season> = { Inverno: P.Season.Winter, Estate: P.Season.Summer };
export const FREE_COOLING: Record<string, P.FreeCooling> = {
  Off: P.FreeCooling.Off,
  Bassa: P.FreeCooling.Low,
  Media: P.FreeCooling.Medium,
  Alta: P.FreeCooling.High,
};
export const THRESHOLDS = ['Off', 'Bassa', 'Media', 'Alta'];

const keyOf = <T>(map: Record<string, T>, v: T | undefined) => Object.keys(map).find((k) => map[k] === v);

/** Identificativo stabile derivato dall'indirizzo BLE, es. "ecocomfort_a1b2c3d4e5f6". */
export function uniqueId(deviceId: string): string {
  return 'ecocomfort_' + deviceId.toLowerCase().replace(/[^0-9a-z]/g, '');
}

export function topicsFor(deviceId: string, prefix = 'ecocomfort', discoveryPrefix = 'homeassistant'): HaTopics {
  const uid = uniqueId(deviceId);
  const base = `${prefix.replace(/\/+$/, '')}/${uid}`;
  return {
    base,
    availability: `${base}/availability`,
    state: `${base}/state`,
    set: `${base}/set`,
    discovery: `${discoveryPrefix.replace(/\/+$/, '')}/device/${uid}/config`,
  };
}

export interface DiscoveryInput {
  deviceId: string;
  name: string;
  firmware?: string | null;
  appVersion: string;
  topics: HaTopics;
}

/** Messaggio di discovery unico per il dispositivo con tutte le sue entità. */
export function discoveryPayload(d: DiscoveryInput): object {
  const uid = uniqueId(d.deviceId);
  const t = d.topics;
  const json = (k: string) => `{{ value_json.${k} }}`;
  const sensor = (key: string, extra: object) => ({
    p: 'sensor',
    unique_id: `${uid}_${key}`,
    object_id: `${uid}_${key}`,
    state_topic: t.state,
    value_template: json(key),
    ...extra,
  });
  const select = (key: string, name: string, options: string[], icon: string, extra: object = {}) => ({
    p: 'select',
    name,
    unique_id: `${uid}_${key}`,
    object_id: `${uid}_${key}`,
    state_topic: t.state,
    value_template: json(key),
    command_topic: `${t.set}/${key}`,
    options,
    icon,
    ...extra,
  });

  return {
    dev: {
      ids: [uid],
      name: d.name,
      mf: 'Intelliclima / Fantini Cosmi',
      mdl: 'Ecocomfort 2.0 Smart',
      sw: d.firmware ?? undefined,
      cns: [['bluetooth', d.deviceId.toLowerCase()]],
    },
    o: { name: 'Ecocomfort Android', sw: d.appVersion },
    avty_t: t.availability,
    cmps: {
      [`${uid}_fan`]: {
        p: 'fan',
        name: null, // usa il nome del dispositivo
        unique_id: `${uid}_fan`,
        object_id: uid,
        icon: 'mdi:hvac',
        state_topic: t.state,
        state_value_template: json('power'),
        command_topic: `${t.set}/power`,
        percentage_state_topic: t.state,
        percentage_value_template: json('speed'),
        percentage_command_topic: `${t.set}/speed`,
        speed_range_min: 1,
        speed_range_max: 4,
        preset_mode_state_topic: t.state,
        preset_mode_value_template: json('preset'),
        preset_mode_command_topic: `${t.set}/preset`,
        preset_modes: Object.keys(PRESETS),
      },
      [`${uid}_temperature`]: sensor('temperature', {
        name: 'Temperatura',
        device_class: 'temperature',
        unit_of_measurement: '°C',
        state_class: 'measurement',
        suggested_display_precision: 1,
      }),
      [`${uid}_humidity`]: sensor('humidity', {
        name: 'Umidità',
        device_class: 'humidity',
        unit_of_measurement: '%',
        state_class: 'measurement',
        suggested_display_precision: 0,
      }),
      [`${uid}_voc`]: sensor('voc', {
        name: 'VOC',
        device_class: 'volatile_organic_compounds_parts',
        unit_of_measurement: 'ppb',
        state_class: 'measurement',
      }),
      [`${uid}_boost`]: {
        p: 'binary_sensor',
        name: 'Boost',
        unique_id: `${uid}_boost`,
        object_id: `${uid}_boost`,
        state_topic: t.state,
        value_template: json('boost'),
        icon: 'mdi:fan-plus',
      },
      [`${uid}_season`]: select('season', 'Stagione', Object.keys(SEASONS), 'mdi:sun-snowflake-variant'),
      [`${uid}_free_cooling`]: select('free_cooling', 'Free cooling', Object.keys(FREE_COOLING), 'mdi:snowflake-thermometer'),
      [`${uid}_humidity_threshold`]: select('humidity_threshold', 'Soglia umidità', THRESHOLDS, 'mdi:water-percent-alert', {
        entity_category: 'config',
      }),
      [`${uid}_voc_threshold`]: select('voc_threshold', 'Soglia VOC', THRESHOLDS, 'mdi:air-filter', {
        entity_category: 'config',
      }),
      [`${uid}_sync_clock`]: {
        p: 'button',
        name: 'Sincronizza orologio',
        unique_id: `${uid}_sync_clock`,
        object_id: `${uid}_sync_clock`,
        command_topic: `${t.set}/sync_clock`,
        payload_press: 'PRESS',
        icon: 'mdi:clock-check-outline',
        entity_category: 'config',
      },
      [`${uid}_firmware`]: sensor('firmware', {
        name: 'Firmware',
        icon: 'mdi:chip',
        entity_category: 'diagnostic',
      }),
    },
    qos: 1,
  };
}

export interface HaState {
  power: 'ON' | 'OFF';
  speed: number;
  preset: string | null;
  temperature: number | null;
  humidity: number | null;
  voc: number | null;
  boost: 'ON' | 'OFF';
  season: string | null;
  free_cooling: string | null;
  humidity_threshold: string | null;
  voc_threshold: string | null;
  firmware: string | null;
}

export function statePayload(
  op: P.Operation | null,
  s: P.SensorState | null,
  c: P.Configuration | null,
  firmware: string | null,
): HaState {
  const on = !!op && op.mode !== P.Mode.Off;
  return {
    power: on ? 'ON' : 'OFF',
    speed: on && op ? P.effectiveSpeed(op) : 0,
    preset: on ? (keyOf(PRESETS, op!.mode) ?? null) : null,
    temperature: s?.temperature ?? null,
    humidity: s?.humidity ?? null,
    voc: s?.voc ?? null,
    boost: op?.boost ? 'ON' : 'OFF',
    season: keyOf(SEASONS, c?.season) ?? null,
    free_cooling: keyOf(FREE_COOLING, c?.freeCooling) ?? null,
    humidity_threshold: c ? THRESHOLDS[c.humidityThreshold] : null,
    voc_threshold: c ? THRESHOLDS[c.vocThreshold] : null,
    firmware,
  };
}

/** Comando ricevuto da Home Assistant, già validato. */
export type HaCommand =
  | { kind: 'power'; on: boolean }
  | { kind: 'speed'; speed: P.Speed | null } // null = spegni
  | { kind: 'preset'; mode: P.Mode }
  | { kind: 'season'; season: P.Season }
  | { kind: 'free_cooling'; level: P.FreeCooling }
  | { kind: 'humidity_threshold'; value: number }
  | { kind: 'voc_threshold'; value: number }
  | { kind: 'sync_clock' };

export function parseCommand(topics: HaTopics, topic: string, payload: string): HaCommand | null {
  if (!topic.startsWith(topics.set + '/')) return null;
  const cmd = topic.slice(topics.set.length + 1);
  const v = payload.trim();
  switch (cmd) {
    case 'power':
      if (v === 'ON' || v === 'OFF') return { kind: 'power', on: v === 'ON' };
      return null;
    case 'speed': {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 0 || n > 4) return null;
      return { kind: 'speed', speed: n === 0 ? null : (n as P.Speed) };
    }
    case 'preset':
      return v in PRESETS ? { kind: 'preset', mode: PRESETS[v] } : null;
    case 'season':
      return v in SEASONS ? { kind: 'season', season: SEASONS[v] } : null;
    case 'free_cooling':
      return v in FREE_COOLING ? { kind: 'free_cooling', level: FREE_COOLING[v] } : null;
    case 'humidity_threshold':
    case 'voc_threshold': {
      const i = THRESHOLDS.indexOf(v);
      return i >= 0 ? { kind: cmd, value: i } : null;
    }
    case 'sync_clock':
      return { kind: 'sync_clock' };
  }
  return null;
}
