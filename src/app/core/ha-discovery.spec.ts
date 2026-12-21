import { describe, expect, it } from 'vitest';
import * as P from './protocol';
import { discoveryPayload, parseCommand, statePayload, topicsFor, uniqueId } from './ha-discovery';

const ID = 'AA:BB:CC:00:11:22';
const T = topicsFor(ID);

describe('Home Assistant MQTT', () => {
  it('topic e id stabili', () => {
    expect(uniqueId(ID)).toBe('ecocomfort_aabbcc001122');
    expect(T.state).toBe('ecocomfort/ecocomfort_aabbcc001122/state');
    expect(T.discovery).toBe('homeassistant/device/ecocomfort_aabbcc001122/config');
    expect(topicsFor(ID, 'casa/vmc/', 'ha').discovery).toBe('ha/device/ecocomfort_aabbcc001122/config');
  });

  it('discovery con tutte le entità e unique_id distinti', () => {
    const d = discoveryPayload({ deviceId: ID, name: 'Camera', firmware: '0.6.8', appVersion: '0.2.0', topics: T }) as {
      dev: { ids: string[]; sw: string };
      avty_t: string;
      cmps: Record<string, { p: string; unique_id: string; preset_modes?: string[] }>;
    };
    expect(d.dev.ids).toEqual(['ecocomfort_aabbcc001122']);
    expect(d.dev.sw).toBe('0.6.8');
    expect(d.avty_t).toBe(T.availability);
    const cmps = Object.values(d.cmps);
    expect(cmps.map((c) => c.p).sort()).toEqual(
      ['binary_sensor', 'button', 'fan', 'select', 'select', 'select', 'select', 'sensor', 'sensor', 'sensor', 'sensor'].sort(),
    );
    expect(new Set(cmps.map((c) => c.unique_id)).size).toBe(cmps.length);
    expect(cmps.find((c) => c.p === 'fan')?.preset_modes).toEqual(['In', 'Out', 'In/Out', 'Sensori', 'Auto']);
  });

  it('stato: acceso, spento, boost', () => {
    const cfg = P.decodeConfiguration(new Uint8Array([0, 2, 0, 1, 0x09, 0, 0, 0, 0, 0, 0, 0]));
    const s = statePayload({ mode: P.Mode.InOut, speed: P.Speed.Vel2, boost: false, nightForced: false, advanced: false },
      { temperature: 21.5, humidity: 48, voc: 200, direction: 1 }, cfg, '0.6.8');
    expect(s).toMatchObject({ power: 'ON', speed: 3, preset: 'In/Out', temperature: 21.5, season: 'Estate',
      free_cooling: 'Bassa', humidity_threshold: 'Media', voc_threshold: 'Bassa', boost: 'OFF' });
    const off = statePayload({ mode: P.Mode.Off, speed: P.Speed.Off, boost: false, nightForced: false, advanced: false }, null, null, null);
    expect(off).toMatchObject({ power: 'OFF', speed: 0, preset: null });
    const boost = statePayload({ mode: P.Mode.Sensor, speed: P.Speed.Vel1, boost: true, nightForced: false, advanced: false }, null, null, null);
    expect(boost).toMatchObject({ speed: 4, boost: 'ON', preset: 'Sensori' });
  });

  it('comandi validi e non validi', () => {
    const c = (cmd: string, p: string) => parseCommand(T, `${T.set}/${cmd}`, p);
    expect(c('power', 'ON')).toEqual({ kind: 'power', on: true });
    expect(c('speed', '2')).toEqual({ kind: 'speed', speed: P.Speed.Vel1 });
    expect(c('speed', '0')).toEqual({ kind: 'speed', speed: null });
    expect(c('preset', 'Auto')).toEqual({ kind: 'preset', mode: P.Mode.Auto });
    expect(c('season', 'Inverno')).toEqual({ kind: 'season', season: P.Season.Winter });
    expect(c('free_cooling', 'Alta')).toEqual({ kind: 'free_cooling', level: P.FreeCooling.High });
    expect(c('voc_threshold', 'Media')).toEqual({ kind: 'voc_threshold', value: 2 });
    expect(c('sync_clock', 'PRESS')).toEqual({ kind: 'sync_clock' });
    expect(c('speed', '9')).toBeNull();
    expect(c('preset', 'Turbo')).toBeNull();
    expect(c('power', 'maybe')).toBeNull();
    expect(parseCommand(T, 'altro/topic', 'ON')).toBeNull();
  });
});
