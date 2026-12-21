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
- **Integrazione con Home Assistant** via MQTT, con discovery automatica: vedi sotto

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

Il workflow `.github/workflows/android-apk.yml` compila l'APK a ogni push su `main` e lo pubblica come **Release**
`v<versione>`, scaricabile senza account. Link fisso all'ultima versione, comodo da aprire dal tablet:

https://github.com/jodibruschi/ecocomfort/releases/latest/download/ecocomfort.apk

Per installarlo devi consentire l'installazione da origini sconosciute.

## Primo collegamento

1. Chiudi l'app Intelliclima, perché l'unità accetta una sola connessione alla volta.
2. Nell'app premi **Cerca unità**. Al primo avvio Android chiede il permesso "Dispositivi nelle vicinanze".
3. Tieni premuto il tasto dell'unità per 5 secondi (LED lampeggiante), poi tocca l'unità nell'elenco.
   Android chiede di confermare l'associazione: accetta. Dalle volte successive non serve più.

## Home Assistant

L'app può fare da ponte tra la VMC (Bluetooth) e Home Assistant (MQTT sulla rete locale). Pensata per un tablet
acceso 24 ore su 24 vicino all'unità, anche con l'app di Home Assistant in primo piano.

### In Home Assistant
1. Installa l'add-on **Mosquitto broker** e avvialo. Ascolta i WebSocket sulla porta **1884**.
2. Crea un utente dedicato in *Impostazioni › Persone › Utenti*, ad esempio `ecocomfort`.
3. Aggiungi l'integrazione **MQTT**, se Home Assistant non l'ha già proposta.

### Nell'app
1. Collegati almeno una volta all'unità, così risulta tra quelle salvate.
2. Tocca l'icona della casa in alto a destra.
3. Inserisci `ws://IP-di-Home-Assistant:1884`, l'utente e la password, scegli l'unità, attiva e salva.
4. Tocca **Disattiva ottimizzazione batteria**.

In *Impostazioni › Dispositivi › MQTT* compare il dispositivo con:

| Entità | Tipo | Note |
|---|---|---|
| Ventilazione | `fan` | acceso/spento, velocità 1-4 (Notte, 1, 2, 3), preset In / Out / In/Out / Sensori / Auto |
| Temperatura, Umidità, VOC | `sensor` | aggiornati ogni 10 s, o meno spesso con l'app in background |
| Boost | `binary_sensor` | |
| Stagione, Free cooling | `select` | |
| Soglia umidità, Soglia VOC | `select` | categoria *configurazione* |
| Sincronizza orologio | `button` | |
| Firmware | `sensor` | categoria *diagnostica* |

Topic: `ecocomfort/ecocomfort_<mac>/state` (JSON), `…/availability`, comandi su `…/set/<nome>`.
Discovery: `homeassistant/device/ecocomfort_<mac>/config` (richiede Home Assistant 2024.11 o successivo).

Note:
- Con l'integrazione attiva l'app avvia un servizio in primo piano, con notifica permanente, e si ricollega da sola all'unità
  se il Bluetooth cade (controllo ogni 30 s). Se l'unità non è collegata, in Home Assistant risulta *non disponibile*.
- L'unità accetta una sola connessione Bluetooth: mentre è collegata al tablet, l'app Intelliclima non può usarla.
- Le credenziali MQTT sono salvate in chiaro sul tablet: usa un utente dedicato.
- Dopo un riavvio del tablet l'app va aperta una volta.
- Il tasto Indietro, con l'integrazione attiva, riduce l'app a icona invece di chiuderla.

## Aggiornare l'app

Dalla versione 0.2.0 l'APK è firmato con una chiave di debug fissa (`android/app/debug.keystore`): le versioni successive
si installano sopra senza disinstallare. Il passaggio dalla 0.1.x alla 0.2.0 richiede **una** disinstallazione, perché
cambiano sia la firma sia l'origine interna dell'app: le unità salvate vanno ricercate.

Per pubblicare una nuova versione aggiorna `version` in `package.json` e `versionCode` / `versionName` in
`android/app/build.gradle`.

## Struttura

```
src/app/core/protocol.ts          codifica e decodifica dei messaggi BLE (+ protocol.spec.ts)
src/app/core/ble-transport.ts     accesso al Bluetooth (Capacitor)
src/app/core/mock-transport.ts    unità simulata per ?demo=1
src/app/core/ecocomfort.service.ts  stato (signals), connessione, polling, comandi
src/app/core/ha-discovery.ts      messaggi MQTT per Home Assistant (+ ha-discovery.spec.ts)
src/app/core/home-assistant.service.ts  client MQTT, comandi da HA, riconnessione BLE
src/app/core/background.service.ts  servizio in primo piano e batteria (Android)
src/app/ha-settings/              schermata impostazioni Home Assistant
src/app/device-list/              schermata elenco e ricerca
src/app/device-control/           schermata di controllo
android/                          progetto Android generato da Capacitor
```

Test: `npx ng test --watch=false`.

## Note

- Non ancora provata su un'unità reale: il protocollo viene dal progetto ESPHome.
- Le scritture di configurazione usano il valore 0x7F ("non modificare"), quindi cambiare stagione o free cooling non tocca le altre impostazioni.
- Il programma settimanale non è gestito dall'app (modalità *Auto*: l'unità usa quello già impostato con l'app Intelliclima).
