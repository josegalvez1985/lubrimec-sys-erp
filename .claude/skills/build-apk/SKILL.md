---
name: build-apk
description: Genera el APK de Lubrimesys (Capacitor, WebView remota que carga la app de GitHub Pages) y lo deja publicado como public/lubrimesys.apk con su versión en public/apk-version.json. Usar cuando el usuario pida "genera el apk", "compila el apk", "nueva versión del apk" o cuando cambie algo nativo. Cubre cuándo hace falta, precondiciones, build local en PowerShell, versión y entrega.
---

# Generar el APK de Lubrimesys

Guía completa: `GENERAR_APK.md`. El APK **no empaqueta la web**: abre la URL de Pages
(`server.url` en `capacitor.config.ts`).

## 0. ¿Hace falta?

- **No**: páginas nuevas, lógica, estilos, endpoints, bugfixes. Basta el push a `main` (Pages).
- **Sí**: cambia el ícono, `appName`, `appId`, `server.url`, un plugin nativo o un permiso, o se
  publica una versión nueva.

Si no hace falta, decirlo y no compilar. No hay workflow de CI para el APK: se compila a mano.

## 1. Precondiciones

Comprobar antes, **sin instalar ni descargar nada sin preguntar**:

```powershell
Test-Path "C:\Program Files\Java\jdk-21.0.10"   # JDK 21 (AGP 8 no compila con 17)
Test-Path android\local.properties             # sdk.dir del Android SDK (no se commitea)
```

## 2. Versión

Subir `versionCode` y `versionName` en `android/app/build.gradle` y poner la **misma** versión en
`public/apk-version.json` (`version`; `notas` con el cambio). Si no coinciden, el banner de
actualización ofrece una versión que no es la descargada.

## 3. Build (PowerShell, raíz del proyecto, en primer plano y con timeout amplio)

```powershell
$env:JAVA_HOME = "C:\Program Files\Java\jdk-21.0.10"; $env:Path = "$env:JAVA_HOME\bin;$env:Path"
npx cap sync android
cd android; .\gradlew --stop; .\gradlew clean; .\gradlew assembleDebug --stacktrace; cd ..
Copy-Item android\app\build\outputs\apk\debug\app-debug.apk public\lubrimesys.apk -Force
```

- Se publica el **debug** (firmado con la clave debug de la máquina). El `assembleRelease` sale sin
  firmar y no se instala; firmarlo es una etapa aparte (`GENERAR_APK.md` → *Firmar*), con keystore
  fuera del repo.
- Compilar en otra PC usa otra clave debug: ese APK no se instala encima del anterior (hay que
  desinstalar). Avisarlo si se cambió de máquina.
- `.\gradlew` siempre con `.\` en PowerShell.

## 4. Antes de darlo por bueno

- Existe `android\app\build\outputs\apk\debug\app-debug.apk` y `public\lubrimesys.apk` tiene la
  fecha de hoy.
- Si Gradle falla, leer el error real y reportar la causa. Nunca "listo" con un build en rojo.

## 5. Entregar

Ruta de `public\lubrimesys.apk`, versión y qué archivos quedaron para commitear
(`public/lubrimesys.apk`, `public/apk-version.json`, `android/app/build.gradle`). El commit y el push
los hace el usuario; al publicarse, los APK instalados muestran el banner "Nueva versión disponible".
