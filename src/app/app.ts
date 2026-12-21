import { Component, effect, inject } from '@angular/core';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule, MatIconRegistry } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { EcocomfortService } from './core/ecocomfort.service';
import { DeviceControl } from './device-control/device-control';
import { DeviceList } from './device-list/device-list';

@Component({
  selector: 'app-root',
  imports: [MatToolbarModule, MatButtonModule, MatIconModule, MatTooltipModule, DeviceList, DeviceControl],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly vmc = inject(EcocomfortService);
  private readonly snack = inject(MatSnackBar);

  constructor() {
    inject(MatIconRegistry).setDefaultFontSetClass('material-symbols-outlined');

    effect(() => {
      const err = this.vmc.lastError();
      if (err) this.snack.open(err, 'OK', { duration: 6000 });
    });

    // Tasto Indietro di Android: dalla scheda dell'unità torna all'elenco, altrimenti esce
    if (Capacitor.isNativePlatform()) {
      CapApp.addListener('backButton', () => {
        if (this.vmc.deviceId()) this.back();
        else CapApp.exitApp();
      });
    }
  }

  back() {
    this.vmc.disconnect();
  }
}
