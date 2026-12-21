import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { BLE_TRANSPORT, CapacitorBleTransport } from './core/ble-transport';
import { MockBleTransport } from './core/mock-transport';

/** Apri l'app con ?demo=1 per usare un'unità simulata (utile per provare la UI senza hardware). */
const demo = new URLSearchParams(location.search).has('demo');

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: BLE_TRANSPORT, useFactory: () => (demo ? new MockBleTransport() : new CapacitorBleTransport()) },
  ],
};
