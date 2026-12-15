---
name: seguridad-app
description: Checklist de seguridad defensiva de Lubrimesys (login y token PKG_AUTH_LUBRIMEC, permisos por usuario del token y ver_campos, endpoints ORDS y CORS, proxies, asistente con IA, backup por correo, secretos y VITE_*, workflow de Pages, APK). Usar al revisar cambios sensibles o pedir una auditoría. Complementa a la skill integrada security-review.
---

# Seguridad de la aplicación

Solo análisis defensivo sobre el repo. Nunca copiar un secreto a un informe ni leer keystores.

## Login y sesión (`db/PKG_AUTH_LUBRIMEC.sql`, `src/lib/api.ts`, `GUIA_LOGIN.md`)

- [ ] Credenciales validadas por APEX; bloqueo por `ACCOUNT_LOCKED` en el login **y** en
      `VALIDAR_TOKEN` (no sumar `ACCOUNT_EXPIRY`).
- [ ] Token con vencimiento (6 h) y una sesión por dispositivo; logout lo invalida.
- [ ] 401 cierra la sesión en todas las pestañas (`escucharSesion`).

## Autorización y datos sensibles

- [ ] Cada handler valida el token (`DEFINE_PARAMETER` de `Authorization` presente).
- [ ] Permisos de modificar con el usuario **del token** (403), no con un `app_user` del query
      string (que el cliente controla). Señalar los endpoints que todavía deciden con el parámetro.
- [ ] Costos, márgenes, comisiones y sueldos: sin permiso el backend **no los manda**
      (`FN_VERIFICA_CAMPO` fail-closed); ocultar la columna en el front no alcanza.
- [ ] `cod_empresa` validado: un usuario no lee ni escribe otra empresa por cambiar el parámetro.

## Endpoints ORDS y proxies

- [ ] SQL con binds, nunca concatenando valores del request.
- [ ] Errores sin detalle técnico hacia el usuario cuando revelan estructura.
- [ ] CORS `*` (necesario para Pages): evaluar junto con el token en `Authorization`, no en cookies.
- [ ] `ords.$.ts` reenvía solo `authorization` y `content-type`; `img.$.ts` es público: solo imágenes.

## Asistente con IA (`db/ia_asistente_sql.sql`, `src/components/asistente.tsx`)

- [ ] Solo lectura: lista negra de DML/DDL + transacción `READ ONLY`.
- [ ] No expone nombres de tablas, columnas ni objetos (`ocultar_nombres`, errores genéricos, respuesta
      sin `consultas`, manual saneado por `src/lib/manual-asistente.ts`). Nada que muestre el SQL.
- [ ] Costos y sueldos solo JOSEG, con el usuario del token en cada pregunta; `c_sensible` al día
      (una vista con un costo bajo otro nombre pasa si no está listada).
- [ ] La clave de la API vive en Oracle (`fijar_clave`), nunca en el repo.

## Secretos

- [ ] `.env` fuera de git; `.env.development` y `.env.example` sin secretos; nada secreto en `VITE_*`.
- [ ] `git ls-files` sin keystores, `.jks` ni claves en `.sql` (las tablas `LUBRIMEC_*` con claves no
      viajan en el backup).
- [ ] Backup por correo (`db/backup_sql.sql`): filtro de tablas con secretos al día.

## CI y APK

- [ ] `deploy-pages.yml` con permisos mínimos y acciones con versión fija; sin `${{ }}` de datos
      controlables dentro de `run`.
- [ ] APK: `server.url` HTTPS a Pages, `cleartext: false`; permisos justificados
      (`REQUEST_INSTALL_PACKAGES` para la autoactualización); el APK descargado sale de Pages.
- [ ] Biometría: credenciales solo en el Keystore tras validar la contraseña.

## Front

- [ ] `dangerouslySetInnerHTML` solo con contenido constante (hoy, solo en `src/routes/__root.tsx`);
      la respuesta del asistente se dibuja con `markdown.tsx`, sin HTML crudo.
- [ ] Links externos con `rel="noopener noreferrer"`.

## Claude Code

- [ ] `.claude/settings*.json` sin reglas `allow` que permitan comandos destructivos; las `deny` de
      keystores siguen presentes.

## Dependencias

`npm audit --omit=dev` (solo lectura); reportar, no actualizar sin aprobación.

## Formato del hallazgo

Severidad · archivo:línea · qué controla el atacante · qué obtiene · mitigación · ¿nuevo o preexistente?
