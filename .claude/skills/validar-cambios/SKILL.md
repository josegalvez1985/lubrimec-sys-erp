---
name: validar-cambios
description: Qué validaciones existen en Lubrimesys y cómo correrlas (type-check, ESLint de lo tocado, build), qué no se puede verificar desde aquí (los .sql contra la BD, datos reales, el APK en un teléfono) y cómo reportarlo con honestidad. Usar al terminar cualquier cambio de código, antes de entregar.
---

# Validar un cambio

**No hay pruebas automatizadas.** Agregar un framework se propone, no se instala sin aprobación.

## Validación automática

Correr **en primer plano**, sin pipes que oculten la salida, y reportar el resultado real:

| Paso | Comando |
| --- | --- |
| Type-check | `npx tsc --noEmit` |
| Lint de lo cambiado | `npx eslint <archivos .ts/.tsx cambiados>` |
| Build | `npm run build` (el workflow de Pages corre esto con `GITHUB_PAGES=true`) |

`npm run lint` y `npx eslint` marcan "Delete ␍" en esta máquina por `core.autocrlf`: no es el código.
Separar esos errores de los reales. No correr `eslint --fix` ni `prettier --write` sobre todo el
proyecto.

Archivos cambiados: `git diff --name-only` y `git ls-files --others --exclude-standard`.

Si algo falla, distinguir **nuevo** (en archivos tocados) de **preexistente**. Nunca
`git stash`/`git checkout` para comparar: usar `git show HEAD:<archivo>`.

## Ver la pantalla

- `npm run dev` (http://localhost:8080) usa el ORDS de **producción**: mirar consultas sí; altas,
  bajas o procesos para probar, no.
- Sin backend: banco de prueba con `mock-api.ts` en `.tanstack/` (ignorada por git), ver
  `src/GUIA_FRONT.md` → *Probar una vista sin backend*. Revisar 1366, 1920 y móvil, claro y oscuro.

## Lo que NO se puede verificar desde aquí — decirlo siempre

- **Los `.sql`**: no hay conexión ni base de prueba; el usuario los ejecuta como `JOSEGALVEZ`.
- **Datos reales**: totales, permisos de otros usuarios, comportamiento con la BD vieja o nueva.
- **El APK en un teléfono**: biometría, botón atrás, banner de actualización, toques reales.

## Pruebas manuales para la entrega

Lista corta para el usuario: qué `.sql` ejecutar, pasos y resultado esperado en la página
(`/home?p=<page_id>`), con JOSEG y con otro usuario si hay permisos, y en el celular si cambia lo móvil.

## Formato del reporte

| Verificación | Resultado |
| --- | --- |
| `npx tsc --noEmit` | ✅ / ❌ N errores (nuevos: …) |
| ESLint (archivos) | … (sin contar "Delete ␍") |
| `npm run build` | … |
| BD / datos reales / APK | no verificable aquí: ejecutar … y probar … |

"Pasó" solo si se corrió y se vio la salida.
