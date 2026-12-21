import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'it.ecocomfort.app',
  appName: 'Ecocomfort',
  webDir: 'dist/ecocomfort-app/browser',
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
