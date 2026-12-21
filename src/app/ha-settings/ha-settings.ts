import { DatePipe } from '@angular/common';
import { Component, computed, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { BackgroundService } from '../core/background.service';
import { EcocomfortService } from '../core/ecocomfort.service';
import { topicsFor } from '../core/ha-discovery';
import { HaSettings, HomeAssistantService } from '../core/home-assistant.service';
import { APP_VERSION } from '../version';

@Component({
  selector: 'app-ha-settings',
  imports: [
    DatePipe,
    FormsModule,
    MatButtonModule,
    MatCardModule,
    MatExpansionModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    MatSlideToggleModule,
  ],
  templateUrl: './ha-settings.html',
  styleUrl: './ha-settings.scss',
})
export class HaSettingsPage {
  protected readonly ha = inject(HomeAssistantService);
  protected readonly vmc = inject(EcocomfortService);
  protected readonly bg = inject(BackgroundService);
  private readonly snack = inject(MatSnackBar);
  readonly done = output<void>();

  protected readonly version = APP_VERSION;
  protected form: HaSettings = this.initialForm();
  protected readonly showPassword = signal(false);
  protected readonly saving = signal(false);

  protected readonly statusInfo = computed(() => {
    switch (this.ha.status()) {
      case 'connected':
        return { icon: 'check_circle', cls: 'ok', text: 'Connesso a Home Assistant' };
      case 'connecting':
        return { icon: 'sync', cls: 'wait', text: 'Connessione al broker MQTT…' };
      case 'error':
        return { icon: 'error', cls: 'err', text: this.ha.lastError() ?? 'Errore' };
      default:
        return { icon: 'power_settings_new', cls: 'off', text: 'Integrazione disattivata' };
    }
  });

  constructor() {
    this.bg.refreshBatteryStatus();
  }

  private initialForm(): HaSettings {
    const s = { ...this.ha.settings() };
    // propone l'unità aperta (o l'unica salvata) se non ne è stata scelta una
    if (!s.deviceId) s.deviceId = this.vmc.deviceId() ?? (this.vmc.saved().length === 1 ? this.vmc.saved()[0].id : '');
    return s;
  }

  protected topicBase() {
    return this.form.deviceId ? topicsFor(this.form.deviceId, this.form.topicPrefix || 'ecocomfort').base : '—';
  }

  protected valid() {
    const f = this.form;
    return !f.enabled || (!!f.deviceId && /^wss?:\/\/[^\s/]+/.test(f.url.trim()));
  }

  async save() {
    if (!this.valid()) return;
    this.saving.set(true);
    try {
      await this.ha.save(this.form);
      this.snack.open(this.form.enabled ? 'Integrazione attivata' : 'Impostazioni salvate', undefined, {
        duration: 2500,
      });
    } finally {
      this.saving.set(false);
    }
  }

  async remove() {
    await this.ha.removeFromHomeAssistant();
    this.form = { ...this.ha.settings() };
    this.snack.open('Entità rimosse da Home Assistant', undefined, { duration: 3000 });
  }
}
