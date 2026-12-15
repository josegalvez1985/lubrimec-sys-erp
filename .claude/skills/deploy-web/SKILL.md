---
name: deploy-web
description: Cómo se publica Lubrimesys (push a main → GitHub Pages con deploy-pages.yml; backend db/*_sql.sql corrido a mano como JOSEGALVEZ; APK solo si cambia algo nativo), qué revisar antes de pushear, cómo verificar que llegó y cómo volver atrás. Usar antes de pushear, cuando el deploy falla o al tocar deploy-pages.yml, vite.config.ts, las variables de entorno o un .sql.
---

# Publicación

## Lo esencial

- **Web**: cada push a `main` dispara `.github/workflows/deploy-pages.yml`, que construye el SPA
  estático y lo publica en `https://josegalvez1985.github.io/lubrimec-sys-erp/`. Llega en el acto a
  la web **y al APK** (WebView remota).
- **Backend**: los `db/*_sql.sql` no los publica ningún workflow; el usuario los ejecuta completos
  como `JOSEGALVEZ` y cambian producción en el acto.
- **APK**: solo si cambia algo nativo o la versión (skill `build-apk`).
- **Server Node** (alternativa sin uso hoy): `npm run build` + `node .output/server/index.mjs` con
  `VITE_API_URL=/api/ords/`, `VITE_APP_ID`, `ORDS_TARGET`.
- **Claude nunca hace commit ni push**: los hace el usuario a mano.

## Orden cuando hay `.sql`

- Si el front **necesita** un campo o endpoint nuevo: primero el `.sql` en la BD, después el push.
- Si el front lo toma **opcional** (la UI se oculta sin el dato), el orden da igual.
- Varios `.sql` relacionados: en el orden de la guía (p. ej. `paginas_front_sql.sql` →
  `ORDS_MENU_PAGINAS.sql` → `roles_paginas_sql.sql`).

## Antes de pushear

- [ ] Validación verde (skill `validar-cambios`), incluido `npm run build`.
- [ ] `git status` sin archivos ajenos a la tarea; nada de `.env`, keystores, bancos de prueba fuera de
      `.tanstack/` ni `.apk` salvo `public/lubrimesys.apk`.
- [ ] `.sql` nuevos o cambiados: ya ejecutados en la BD, o el front tolera que falten.
- [ ] Qué se va a publicar: `git log origin/main..HEAD --oneline`.
- [ ] Resumen corto para el usuario: qué cambia y riesgos.

## Verificar que llegó

1. `gh run list --workflow deploy-pages.yml --limit 5`: la corrida del commit en verde
   (`gh run view <id> --log-failed` si falló).
2. Abrir la página en Pages (recargar sin caché). Deep link `/lubrimec-sys-erp/home?p=<page_id>`
   tiene que abrir la vista (lo sostiene el `404.html`).
3. En el APK: cerrar y abrir la app.

## Volver atrás

- Web: `git revert <commit>` + push (lo hace el usuario): Pages publica el estado anterior.
- Backend: re-ejecutar la versión anterior del script (`git show <commit>:db/<archivo>.sql`), que
  redefine entero su paquete y sus handlers. Ojo si la BD tenía algo no versionado.

## Prohibido sin aprobación explícita

Push, `gh workflow run`, `gh run rerun`, cambiar Settings de GitHub (Pages, permisos), borrar
deployments, cambiar `server.url`/`appId` o la firma del APK.
