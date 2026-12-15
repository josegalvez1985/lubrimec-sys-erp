---
name: android-nativo
description: Convenciones de la capa Android de Lubrimesys — APK Capacitor que es una WebView remota de la app en GitHub Pages; capacitor.config.ts, android/ (MainActivity, build.gradle, AndroidManifest, file_paths.xml), plugins (@capacitor/app, filesystem, file-opener, capacitor-native-biometric) y su uso en src/lib/biometric.ts, apk-install.ts y el banner de actualización. Usar al tocar algo nativo, agregar un plugin, cambiar permisos o diagnosticar biometría, descarga o actualización del APK.
---

# Capa nativa Android

El APK **no empaqueta la web**: abre `server.url` (Pages). Un cambio en `src/` le llega con el push;
un cambio nativo necesita APK nuevo (skill `build-apk`).

## Mapa

| Qué | Dónde |
| --- | --- |
| Config Capacitor | `capacitor.config.ts` (`appId com.lubrimec.sys`, `appName Lubrimesys`, `webDir capacitor-www` solo para `cap sync`, `server.url` = Pages) |
| Actividad | `android/app/src/main/java/com/lubrimec/sys/MainActivity.java` (sin plugins propios) |
| Versión | `android/app/build.gradle` (`versionCode`, `versionName`) = `public/apk-version.json` |
| Permisos | `android/app/src/main/AndroidManifest.xml` (`INTERNET`, `REQUEST_INSTALL_PACKAGES`, `USE_BIOMETRIC`, `USE_FINGERPRINT`) |
| FileProvider para instalar el APK descargado | `android/app/src/main/res/xml/file_paths.xml` (`cache-path`) |
| Botón atrás de Android | `App.addListener("backButton")`: cierra modales → `router.history.back()` → en el dashboard `App.exitApp()` |
| Biometría | `src/lib/biometric.ts` (`capacitor-native-biometric`), se activa desde `perfil-modal.tsx` |
| Aviso y descarga de versión nueva | `src/hooks/use-apk-update.ts`, `src/components/apk-update-banner.tsx`, `src/lib/apk-install.ts` |
| Guía de instalación (descarga web) | `src/components/apk-install-guide.tsx` |
| Ícono | `assets/icon.png` + `npx @capacitor/assets generate --android …` (comando en `GENERAR_APK.md`) |

`npx cap sync android` regenera los archivos de plugins de `android/`: no editarlos a mano.

## Reglas

- Todo lo nativo se usa solo dentro del APK: chequear la plataforma (en el navegador no hay
  biometría ni banner de actualización).
- Biometría: pide la contraseña, la valida con `login()` y recién ahí guarda las credenciales en el
  Keystore. El login solo ofrece "Ingresar con biometría" si ya está activa.
- Actualización: descarga a `Directory.Cache` y abre el instalador con `file-opener`; si falla, cae
  al navegador + guía. Android siempre pide confirmar.
- No cambiar `appId`, `server.url` ni la firma sin aprobación: un APK con otra firma no se instala
  encima del anterior y uno con otra URL deja de ver la app publicada.
- Permisos nuevos, justificados. Ningún secreto en `build.gradle` ni en el código.

## Al terminar

- [ ] Decir si hace falta APK nuevo (cambio nativo, plugin, ícono, nombre, URL o versión) o basta el
      push.
- [ ] Indicar qué probar en el teléfono (biometría activar/entrar/cancelar, botón atrás, banner de
      versión, descarga e instalación).
