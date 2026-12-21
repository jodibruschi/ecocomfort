import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject, linkedSignal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCardModule } from '@angular/material/card';
import { MatChipsModule } from '@angular/material/chips';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSliderModule } from '@angular/material/slider';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { EcocomfortService } from '../core/ecocomfort.service';
import { APP_VERSION } from '../version';
import { FreeCooling, Mode, Offsets, Role, Season, Speed, Thresholds, effectiveSpeed } from '../core/protocol';

const sameJson = <T>(a: T, b: T) => JSON.stringify(a) === JSON.stringify(b);

@Component({
  selector: 'app-device-control',
  imports: [
    DatePipe,
    DecimalPipe,
    FormsModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatCardModule,
    MatChipsModule,
    MatExpansionModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    MatProgressSpinnerModule,
    MatSliderModule,
    MatSlideToggleModule,
  ],
  templateUrl: './device-control.html',
  styleUrl: './device-control.scss',
})
export class DeviceControl {
  protected readonly vmc = inject(EcocomfortService);
  protected readonly appVersion = APP_VERSION;

  protected readonly Mode = Mode;
  protected readonly Speed = Speed;
  protected readonly Season = Season;
  protected readonly FreeCooling = FreeCooling;
  protected readonly Role = Role;

  protected readonly modes = [
    { value: Mode.In, label: 'In', icon: 'login' },
    { value: Mode.Out, label: 'Out', icon: 'logout' },
    { value: Mode.InOut, label: 'In/Out', icon: 'sync_alt' },
    { value: Mode.Sensor, label: 'Sensori', icon: 'sensors' },
    { value: Mode.Auto, label: 'Auto', icon: 'schedule' },
  ];
  protected readonly speeds = [
    { value: Speed.Sleep, label: 'Notte', icon: 'bedtime' },
    { value: Speed.Vel1, label: '1', icon: '' },
    { value: Speed.Vel2, label: '2', icon: '' },
    { value: Speed.Vel3, label: '3', icon: '' },
  ];
  protected readonly freeCoolingLevels = [
    { value: FreeCooling.Off, label: 'Off' },
    { value: FreeCooling.Low, label: '2 °C' },
    { value: FreeCooling.Medium, label: '4 °C' },
    { value: FreeCooling.High, label: '6 °C' },
  ];
  protected readonly thresholdLabels = ['Off', 'Bassa', 'Media', 'Alta'];

  protected readonly op = this.vmc.operation;
  protected readonly cfg = this.vmc.config;
  protected readonly connected = computed(() => this.vmc.status() === 'connected');
  protected readonly speed = computed(() => {
    const o = this.op();
    return o ? effectiveSpeed(o) : null;
  });
  protected readonly speedEditable = computed(
    () => this.connected() && this.vmc.isOn() && this.op()?.mode !== Mode.Auto,
  );
  protected readonly vocLevel = computed(() => {
    const v = this.vmc.sensors()?.voc ?? 0;
    return v < 250 ? 'buona' : v < 350 ? 'discreta' : 'scarsa';
  });

  // ---- form "Avanzate": seguono il dispositivo finché l'utente non modifica
  private readonly deviceThresholds = computed<Thresholds | null>(
    () => {
      const c = this.cfg();
      return c
        ? {
            humidity: c.humidityThreshold,
            luminosity: c.luminosityThreshold,
            voc: c.vocThreshold,
            humidityAdvanced: c.humidityAdvanced,
            vocAdvanced: c.vocAdvanced,
          }
        : null;
    },
    { equal: sameJson },
  );
  protected readonly thresholds = linkedSignal(() => this.deviceThresholds());
  protected readonly thresholdsDirty = computed(() => !sameJson(this.thresholds(), this.deviceThresholds()));

  private readonly deviceOffsets = computed<Offsets | null>(
    () => {
      const o = this.vmc.offsets();
      return o ? { ...o } : null;
    },
    { equal: sameJson },
  );
  protected readonly offsets = linkedSignal(() => this.deviceOffsets());
  protected readonly offsetsDirty = computed(() => !sameJson(this.offsets(), this.deviceOffsets()));

  protected patchThresholds(p: Partial<Thresholds>) {
    this.thresholds.update((t) => (t ? { ...t, ...p } : t));
  }

  protected resetThresholds() {
    this.thresholds.set(this.deviceThresholds());
  }

  protected readonly fmtThreshold = (v: number) => this.thresholdLabels[v] ?? String(v);

  protected patchOffsets(p: Partial<Offsets>) {
    this.offsets.update((o) => (o ? { ...o, ...p } : o));
  }

  protected togglePower(on: boolean) {
    if (on) this.vmc.turnOn();
    else this.vmc.turnOff();
  }

  protected applyThresholds() {
    const t = this.thresholds();
    if (t) this.vmc.setThresholds(t);
  }

  protected applyOffsets() {
    const o = this.offsets();
    if (o && Number.isFinite(o.temperature) && Number.isFinite(o.humidity)) this.vmc.setOffsets(o);
  }

  protected roleLabel(r?: Role) {
    return r === Role.Master ? 'Master' : r === Role.Slave ? 'Slave' : 'Singola';
  }
}
