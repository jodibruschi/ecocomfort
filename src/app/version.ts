import pkg from '../../package.json';

/** Versione dell'app, letta da package.json (aggiornare anche versionCode/versionName in android/app/build.gradle). */
export const APP_VERSION: string = pkg.version;
