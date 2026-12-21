import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'it.ecocomfort.app',
  appName: 'Ecocomfort',
  webDir: 'dist/ecocomfort-app/browser',
  server: {
    // L'app gira su http://localhost: così può aprire WebSocket non cifrati (ws://) verso il broker MQTT
    // di Home Assistant in rete locale. Da https sarebbero bloccati come "mixed content".
    androidScheme: 'http',
    cleartext: true,
  },
  plugins: {
    BluetoothLe: {
      displayStrings: {
        scanning: 'Ricerca in corso…',
        cancel: 'Annulla',
        availableDevices: 'Dispositivi disponibili',
        noDeviceFound: 'Nessun dispositivo trovato',
      },
    },
  },
};

export default config;
