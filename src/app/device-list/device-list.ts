import { Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { ScannedDevice } from '../core/ble-transport';
import { EcocomfortService, SavedDevice } from '../core/ecocomfort.service';
import { RenameDialog } from './rename-dialog';

@Component({
  selector: 'app-device-list',
  imports: [MatButtonModule, MatCardModule, MatIconModule, MatListModule, MatMenuModule, MatProgressBarModule, MatSlideToggleModule],
  templateUrl: './device-list.html',
  styleUrl: './device-list.scss',
})
export class DeviceList {
  protected readonly vmc = inject(EcocomfortService);
  private readonly dialog = inject(MatDialog);

  /** Unità trovate nella scansione che non sono già tra quelle salvate. */
  protected readonly newDevices = computed(() => {
    const known = new Set(this.vmc.saved().map((d) => d.id));
    return this.vmc
      .visibleScanned()
      .filter((d) => !known.has(d.id))
      .sort((a, b) => Number(!!b.isEcocomfort) - Number(!!a.isEcocomfort) || (b.rssi ?? -999) - (a.rssi ?? -999));
  });

  protected rssiOf(id: string) {
    return this.vmc.scanned().find((d) => d.id === id)?.rssi;
  }

  protected signalIcon(rssi?: number) {
    if (rssi == null) return 'signal_cellular_null';
    if (rssi > -60) return 'signal_cellular_4_bar';
    if (rssi > -75) return 'signal_cellular_alt';
    return 'signal_cellular_alt_1_bar';
  }

  protected toggleScan() {
    if (this.vmc.scanning()) this.vmc.stopScan();
    else this.vmc.scan();
  }

  protected open(d: ScannedDevice | SavedDevice) {
    this.vmc.connect(d).catch(() => undefined);
  }

  protected rename(d: SavedDevice) {
    this.dialog
      .open(RenameDialog, { data: d.name, width: '320px' })
      .afterClosed()
      .subscribe((name?: string) => name && this.vmc.rename(d.id, name));
  }
}
