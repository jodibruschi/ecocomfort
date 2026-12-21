# Ecocomfort: app Android

App Angular 22 con Angular Material per controllare via Bluetooth LE le VMC **Intelliclima Ecocomfort 2.0 Smart**.
Diventa un'app Android nativa grazie a [Capacitor](https://capacitorjs.com) e al plugin
[`@capacitor-community/bluetooth-le`](https://github.com/capacitor-community/bluetooth-le).
Il protocollo viene da [gledian/esphome-ecocomfort2](https://github.com/gledian/esphome-ecocomfort2) ed è lo stesso dell'app Python per PC.

## Funzioni

- Ricerca delle unità (`Comfort_XXXX`), elenco delle unità salvate con nome personalizzabile
- Accensione e spegnimento, modalità (In, Out, In/Out, Sensori, Auto) e velocità (Notte, 1, 2, 3)
- Temperatura, umidità e VOC aggiornati ogni 10 s, indicatori di boost e notte
- Stagione (Inverno/Estate) e free cooling
- Soglie della modalità Sensori, offset di calibrazione, sincronizzazione dell'orologio (automatica alla connessione)
- Tema chiaro e scuro, che segue il telefono

## Requisiti

- Node.js **24** o successivo (lo richiede la CLI di Capacitor 9)
- Per compilare l'APK: [Android Studio](https://developer.android.com/studio), che include JDK 21 e Android SDK
- Telefono con Android 8 o successivo e Bluetooth LE

## Provare l'interfaccia nel browser

```
npm install
npm run start:demo
```
Con `?demo=1` l'app usa un'unità simulata e non serve hardware.
Senza `?demo=1`, in Chrome desktop o Android funziona anche con il Bluetooth vero (Web Bluetooth),
ma in quel caso la ricerca apre il selettore di dispositivi del browser.

## Compilare e installare su Android

### Opzione 1: Android Studio (consigliata)

```
npm install
npm run android:sync      # build Angular e copia nel progetto Android
npm run android:open      # apre Android Studio
```
In Android Studio collega il telefono con il debug USB attivo e premi ▶ Run.
In alternativa usa *Build > Build APK(s)* e copia l'APK sul telefono.

### Opzione 2: riga di comando

Con l'Android SDK installato e `ANDROID_HOME` impostato:
```
npm run android:apk
```
L'APK viene creato in `android/app/build/outputs/apk/debug/app-debug.apk`.

### Opzione 3: GitHub Actions, senza installare nulla

Carica il progetto in un repository GitHub. Il workflow `.github/workflows/android-apk.yml` compila l'APK a ogni push su `main`.
Lo trovi da scaricare in *Actions > ultimo run > Artifacts*. Per installarlo sul telefono devi consentire l'installazione da origini sconosciute.

## Primo collegamento

1. Chiudi l'app Intelliclima, perché l'unità accetta una sola connessione alla volta.
2. Nell'app premi **Cerca unità**. Al primo avvio Android chiede il permesso "Dispositivi nelle vicinanze".
3. Tieni premuto il tasto dell'unità per 5 secondi (LED lampeggiante), poi tocca l'unità nell'elenco.
   Android chiede di confermare l'associazione: accetta. Dalle volte successive non serve più.

## Struttura

```
src/app/core/protocol.ts          codifica e decodifica dei messaggi BLE (+ protocol.spec.ts)
src/app/core/ble-transport.ts     accesso al Bluetooth (Capacitor)
src/app/core/mock-transport.ts    unità simulata per ?demo=1
src/app/core/ecocomfort.service.ts  stato (signals), connessione, polling, comandi
src/app/device-list/              schermata elenco e ricerca
src/app/device-control/           schermata di controllo
android/                          progetto Android generato da Capacitor
```

Test: `npx ng test --watch=false`.

## Note

- Non ancora provata su un'unità reale: il protocollo viene dal progetto ESPHome.
- Le scritture di configurazione usano il valore 0x7F ("non modificare"), quindi cambiare stagione o free cooling non tocca le altre impostazioni.
- Il programma settimanale non è gestito dall'app (modalità *Auto*: l'unità usa quello già impostato con l'app Intelliclima).
