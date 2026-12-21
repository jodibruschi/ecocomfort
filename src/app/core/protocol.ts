/**
 * Protocollo BLE Intelliclima Ecocomfort 2.0: codifica e decodifica pura, senza dipendenze BLE.
 * Ricavato da https://github.com/gledian/esphome-ecocomfort2
 */

export const SERVICE_UUID = 'f4b827c3-e660-4bc8-bdf6-3c8e9b845e0d';
export const C_INFO = 'f5f56229-dd4f-480f-a829-9189269d8b37';
export const C_STATE = '438d3433-7e5a-459a-a8e4-66343fad2bb0';
export const C_SETTING_OPER = 'b9d6f678-bc0d-4a73-90c8-60b0f07301f1';
export const C_CONFIGURATION = 'd3dac48e-b4e1-4f3a-8715-326ddf1da89a';
export const C_SETTING_CLOCK = '82788997-49e4-4533-b949-7ed433678044';
export const C_ADVANCED = 'f8b2284e-61dd-44e3-a782-a93c9503ab2d';

export const DEVICE_NAME_PREFIX = 'Comfort_';
const PRESERVE = 0x7f;

export enum Mode {
  Off = 0x00,
  In = 0x01,
  Out = 0x02,
  InOut = 0x03,
  Sensor = 0x04,
  /** virtuale: byte modo 0x04 + flag 0x10 nel byte velocità */
  Auto = 0x14,
}

export enum Speed {
  Off = 0,
  Sleep = 1,
  Vel1 = 2,
  Vel2 = 3,
  Vel3 = 4,
}

export enum Season {
  Winter = 0,
  Summer = 1,
}

export enum FreeCooling {
  Off = 0,
  Low = 1,
  Medium = 2,
  High = 3,
}

export enum Role {
  Unconfigured = 0,
  Master = 1,
  Slave = 2,
}

const FLAG_AUTO = 0x10;
const FLAG_ADVANCED = 0x20;
const FLAG_BOOST = 0x40;
const FLAG_NIGHT = 0x80;
const THRESHOLD_ADVANCED = 0x80;

export interface Operation {
  mode: Mode;
  speed: Speed;
  boost: boolean;
  nightForced: boolean;
  advanced: boolean;
}

export interface SensorState {
  temperature: number;
  humidity: number;
  voc: number;
  direction: number;
}

export interface Configuration {
  role: Role;
  humidityThreshold: number;
  humidityAdvanced: boolean;
  luminosityThreshold: number;
  vocThreshold: number;
  vocAdvanced: boolean;
  season: Season;
  freeCooling: FreeCooling;
  rotation: number;
}

export interface Offsets {
  temperature: number;
  humidity: number;
}

export interface Thresholds {
  humidity: number;
  luminosity: number;
  voc: number;
  humidityAdvanced: boolean;
  vocAdvanced: boolean;
}

type Bytes = Uint8Array;

const toBytes = (d: DataView | Uint8Array): Bytes =>
  d instanceof Uint8Array ? d : new Uint8Array(d.buffer, d.byteOffset, d.byteLength);

const need = (b: Bytes, n: number, what: string) => {
  if (b.length < n) throw new Error(`${what} troppo corto (${b.length} byte)`);
};

const s16 = (b: Bytes, i: number) => {
  const v = (b[i] << 8) | b[i + 1];
  return v & 0x8000 ? v - 0x10000 : v;
};
const u16 = (b: Bytes, i: number) => (b[i] << 8) | b[i + 1];
const be16 = (v: number) => [(v >> 8) & 0xff, v & 0xff];

export function effectiveSpeed(o: Operation): Speed {
  if (o.nightForced) return Speed.Sleep;
  if (o.boost) return Speed.Vel3;
  return o.speed;
}

// ---------------------------------------------------------------- operazione
export function decodeOperation(data: DataView | Uint8Array): Operation {
  const b = toBytes(data);
  need(b, 2, 'C_SETTING_OPER');
  const [m, s] = [b[0], b[1]];
  const base = s & 0x0f;
  let mode: Mode;
  if (m === 0x04 && s & FLAG_AUTO) mode = Mode.Auto;
  else mode = m <= 4 ? (m as Mode) : Mode.InOut;
  return {
    mode,
    speed: (base <= 4 ? base : 4) as Speed,
    boost: !!(s & FLAG_BOOST),
    nightForced: !!(s & FLAG_NIGHT),
    advanced: !!(s & FLAG_ADVANCED),
  };
}

export function encodeOperation(mode: Mode, speed: Speed = Speed.Vel2): Bytes {
  if (mode === Mode.Off || speed === Speed.Off) return new Uint8Array([0, 0]);
  if (mode === Mode.Auto) return new Uint8Array([0x04, FLAG_AUTO]);
  return new Uint8Array([mode, speed]);
}

// ---------------------------------------------------------------- sensori
export function decodeState(data: DataView | Uint8Array): SensorState {
  const b = toBytes(data);
  need(b, 9, 'C_STATE');
  return {
    direction: b[2],
    temperature: s16(b, 3) / 100,
    humidity: u16(b, 5) / 100,
    voc: u16(b, 7),
  };
}

// ---------------------------------------------------------------- info
export function decodeFirmware(data: DataView | Uint8Array): string {
  const b = toBytes(data);
  if (b.length < 2) return '?';
  const major = (b[0] >> 4) & 0x0f;
  const rest = ((b[0] & 0x0f) << 8) | b[1];
  return `${major}.${(rest >> 6) & 0x3f}.${rest & 0x3f}`;
}

// ---------------------------------------------------------------- configurazione
export function decodeConfiguration(data: DataView | Uint8Array): Configuration {
  const b = toBytes(data);
  need(b, 6, 'C_CONFIGURATION');
  return {
    role: (b[0] <= 2 ? b[0] : 0) as Role,
    humidityThreshold: b[1] & 0x7f,
    humidityAdvanced: !!(b[1] & THRESHOLD_ADVANCED),
    luminosityThreshold: b[2],
    vocThreshold: b[3] & 0x7f,
    vocAdvanced: !!(b[3] & THRESHOLD_ADVANCED),
    season: (b[4] >> 3) & 1 ? Season.Summer : Season.Winter,
    freeCooling: (b[4] & 0x03) as FreeCooling,
    rotation: b[5],
  };
}

function configFrame(b1 = PRESERVE, b2 = PRESERVE, b3 = PRESERVE, b4 = PRESERVE): Bytes {
  // byte 0 ruolo e 5 rotazione preservati; 6-11 indirizzo master = 0
  return new Uint8Array([PRESERVE, b1, b2, b3, b4, PRESERVE, 0, 0, 0, 0, 0, 0]);
}

export const encodeSeason = (s: Season): Bytes =>
  configFrame(undefined, undefined, undefined, s === Season.Summer ? 0x1f : 0x00);

export const encodeFreeCooling = (f: FreeCooling): Bytes =>
  configFrame(undefined, undefined, undefined, 0x70 + f);

export function encodeThresholds(t: Thresholds): Bytes {
  for (const [n, v] of [
    ['umidità', t.humidity],
    ['luminosità', t.luminosity],
    ['VOC', t.voc],
  ] as const) {
    if (!Number.isInteger(v) || v < 0 || v > 3) throw new Error(`Soglia ${n} deve essere 0-3`);
  }
  return configFrame(
    t.humidity + (t.humidityAdvanced ? THRESHOLD_ADVANCED : 0),
    t.luminosity,
    t.voc + (t.vocAdvanced ? THRESHOLD_ADVANCED : 0),
  );
}

// ---------------------------------------------------------------- offset
export function decodeOffsets(data: DataView | Uint8Array): Offsets {
  const b = toBytes(data);
  need(b, 4, 'C_ADVANCED');
  return { temperature: s16(b, 0) / 100, humidity: s16(b, 2) / 100 };
}

export function encodeOffsets(o: Offsets): Bytes {
  const t = Math.round(o.temperature * 100);
  const h = Math.round(o.humidity * 100);
  return new Uint8Array([...be16(t), ...be16(h)]);
}

// ---------------------------------------------------------------- orologio
export function encodeClock(now = new Date()): Bytes {
  const dow = (now.getDay() + 6) % 7; // 0 = lunedì ... 6 = domenica
  return new Uint8Array([
    now.getFullYear() % 100,
    now.getMonth() + 1,
    now.getDate(),
    dow,
    now.getHours(),
    now.getMinutes(),
    now.getSeconds(),
    0,
  ]);
}

export const toHex = (d: DataView | Uint8Array) =>
  Array.from(toBytes(d), (x) => x.toString(16).padStart(2, '0')).join(' ');
