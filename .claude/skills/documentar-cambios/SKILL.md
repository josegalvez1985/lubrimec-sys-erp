---
name: documentar-cambios
description: Dónde y cómo se documenta cada tipo de cambio en Lubrimesys (README.md, src/GUIA_FRONT.md, db/GUIA_ENDPOINTS.md, GENERAR_APK.md, guías portables, cabeceras de los .sql, .claude/CLAUDE.md), con fechas y el porqué. Usar al terminar una página, funcionalidad o decisión.
---

# Documentar cambios

## Dónde va cada cosa

| Cambio | Dónde |
| --- | --- |
| Página nueva o funcionalidad visible | `README.md` → *Páginas implementadas* (sección de la página) |
| Regla que no se discute más | `README.md` → *Reglas que no se reabren* + la guía que la detalla |
| Patrón o gotcha del front (componentes, queries, responsive, exports) | `src/GUIA_FRONT.md` |
| Patrón o gotcha del backend (endpoint, SQL, permisos, datos) | `db/GUIA_ENDPOINTS.md` (y *Convención de archivos SQL* si es un modelo nuevo) |
| Tablas, endpoints y notas de un `.sql` | Cabecera del propio `db/<tabla>_sql.sql` |
| Variables de entorno o setup | `README.md` → *Desarrollo* y `src/GUIA_FRONT.md` → *`VITE_API_URL` por entorno* (sin valores secretos) |
| APK, versión, ícono, firma | `GENERAR_APK.md` (y `README.md` → *APK Android*) |
| Asistente con IA | `README.md` → *Asistente: puesta en marcha*; si cambia algo portable, `GUIA_ASISTENTE_IA.md` |
| Backup | `README.md` → *Backup por correo*; si cambia `db/backup_sql.sql`, su copia en el anexo de `GUIA_BACKUP.md` |
| Login | `GUIA_LOGIN.md` |
| Regla de cómo trabaja Claude | `.claude/CLAUDE.md` (skill `registrar-decision`) |

No crear archivos ni carpetas de documentación nuevos sin pedido.

## Estilo

- Español, directo; el porqué de cada decisión y el caso real que la motivó (qué se rompía).
- Fechas absolutas `aaaa-mm-dd`. `page_id` entre paréntesis: "Existencia de Artículos (pág 70)".
- Comentarios en los `.sql` en ASCII, sin tildes, como el resto de `db/`.
- Enlaces relativos; código y archivos entre backticks.
- Si un `.sql` todavía no se ejecutó en la BD, decirlo ("a re-ejecutar a mano").
- Nada que delate IA o la plantilla original.

## Verificación

- Cada ruta, comando, archivo y `page_id` mencionado existe (`Glob`/`Grep`).
- Nada de valores secretos: solo el nombre de la variable o procedimiento y para qué sirve.
- Si cambia una convención resumida en una skill de `.claude/skills/`, actualizar también la skill.
