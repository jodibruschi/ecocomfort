import { describe, expect, it } from 'vitest';
import * as P from './protocol';

const arr = (b: Uint8Array) => Array.from(b);

describe('protocollo Ecocomfort', () => {
  it('codifica il modo operativo', () => {
    expect(arr(P.encodeOperation(P.Mode.InOut, P.Speed.Vel2))).toEqual([3, 3]);
    expect(arr(P.encodeOperation(P.Mode.Out, P.Speed.Vel3))).toEqual([2, 4]);
    expect(arr(P.encodeOperation(P.Mode.Auto))).toEqual([4, 0x10]);
    expect(arr(P.encodeOperation(P.Mode.Off))).toEqual([0, 0]);
  });

  it('decodifica modo, boost e notte', () => {
    expect(P.decodeOperation(new Uint8Array([4, 0x10])).mode).toBe(P.Mode.Auto);
    const b = P.decodeOperation(new Uint8Array([4, 0x42]));
    expect(b.mode).toBe(P.Mode.Sensor);
    expect(P.effectiveSpeed(b)).toBe(P.Speed.Vel3);
    expect(P.effectiveSpeed(P.decodeOperation(new Uint8Array([3, 0x84])))).toBe(P.Speed.Sleep);
  });

  it('decodifica i sensori (anche da DataView)', () => {
    const raw = new Uint8Array([0, 0, 1, 0x08, 0x59, 0x12, 0xf2, 0x01, 0x38]);
    const s = P.decodeState(new DataView(raw.buffer));
    expect(s).toEqual({ direction: 1, temperature: 21.37, humidity: 48.5, voc: 312 });
    expect(P.decodeState(new Uint8Array([0, 0, 0, 0xff, 0x6a, 0, 0, 0, 0])).temperature).toBe(-1.5);
  });

  it('decodifica il firmware', () => {
    expect(P.decodeFirmware(new Uint8Array([0x01, 0x88]))).toBe('0.6.8');
  });

  it('configurazione: lettura e scritture con maschera 0x7F', () => {
    const c = P.decodeConfiguration(new Uint8Array([1, 0x82, 1, 3, 0x0a, 0, 0, 0, 0, 0, 0, 0]));
    expect(c.role).toBe(P.Role.Master);
    expect([c.humidityThreshold, c.humidityAdvanced, c.vocThreshold, c.vocAdvanced]).toEqual([2, true, 3, false]);
    expect([c.season, c.freeCooling]).toEqual([P.Season.Summer, P.FreeCooling.Medium]);

    expect(P.encodeSeason(P.Season.Summer)[4]).toBe(0x1f);
    expect(P.encodeSeason(P.Season.Winter)[4]).toBe(0x00);
    expect(P.encodeFreeCooling(P.FreeCooling.High)[4]).toBe(0x73);
    const t = P.encodeThresholds({ humidity: 2, luminosity: 1, voc: 3, humidityAdvanced: true, vocAdvanced: false });
    expect(arr(t)).toEqual([0x7f, 0x82, 1, 3, 0x7f, 0x7f, 0, 0, 0, 0, 0, 0]);
    expect(() => P.encodeThresholds({ humidity: 4, luminosity: 0, voc: 0, humidityAdvanced: false, vocAdvanced: false })).toThrow();
  });

  it('offset: andata e ritorno', () => {
    const raw = P.encodeOffsets({ temperature: -0.8, humidity: 2.5 });
    expect(arr(raw)).toEqual([0xff, 0xb0, 0x00, 0xfa]);
    expect(P.decodeOffsets(raw)).toEqual({ temperature: -0.8, humidity: 2.5 });
  });

  it('orologio: lunedì = 0, domenica = 6', () => {
    expect(arr(P.encodeClock(new Date(2026, 11, 21, 13, 37, 5)))).toEqual([26, 12, 21, 0, 13, 37, 5, 0]);
    expect(P.encodeClock(new Date(2026, 11, 27))[3]).toBe(6);
  });
});
