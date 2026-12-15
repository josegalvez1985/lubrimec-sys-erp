---
name: modulo-apex
description: Proceso de punta a punta para sumar una página a Lubrimesys — portar una página del ERP APEX (app 86972) o crear una nueva que no existe en el APEX — con db/<tabla>_sql.sql, la sección en src/lib/api.ts, la vista, el registro en vistas.tsx / menú, documentación y orden de publicación. Usar cuando se pida "portar la página N", "una página nueva", "un endpoint nuevo" o un reporte nuevo.
---

# Página nueva o portada (ORDS + front)

Modelos: `marcas` (CRUD), y para cada patrón los de *Convención de archivos SQL* en
`db/GUIA_ENDPOINTS.md`. Página nueva sin APEX: Agenda de Citas (pág 121).

## 1. Preguntas antes de empezar

Resolver con lo que ya hay en el repo; preguntar al usuario solo lo que no se pueda deducir:

- ¿Ya existe? `page_id` en `src/lib/vistas.tsx`, sección en `src/lib/api.ts`, `.sql` en `db/`.
- **¿Viene del APEX?** Entonces su SQL (Interactive Report, LOVs, procesos) es la referencia: pedir
  o leer la query y **verificarla** (ya vinieron rotas: columna en 0 en todas las filas, `AJS`
  sumado, fan-out). Usar las mismas funciones del esquema que el APEX.
- **¿Es nueva?** Número y categoría los decide el usuario; alta en `PAGINAS_FRONT` desde la pág 122,
  no en el APEX.
- ¿Qué tablas, columnas y PK? El esquema no está en el repo: confirmar. Tabla nueva → la crea el
  usuario o un DDL idempotente aprobado.
- ¿Permisos? Quién consulta, quién modifica (usuario del token), columnas por `ver_campos`.
- ¿Reutiliza un endpoint existente (p. ej. clientes del POS) en vez de uno nuevo?

## 2. Equipo sugerido

| Paso | Agente |
| --- | --- |
| Modelo de datos (tabla nueva, dudas de grano o PK) | `database-architect` |
| Contrato de endpoints | `api-specialist` |
| `db/<tabla>_sql.sql` | `backend-developer` |
| Propuesta de pantalla (si no hay pantalla APEX que copiar) | `ux-ui-designer` |
| Sección en `api.ts` + vista + registro | `frontend-developer` |
| Validación | `qa-engineer` |
| Revisión del diff | `code-reviewer` (y `security-engineer` si toca permisos, costos o login) |
| Documentación | `technical-writer` |

Una página CRUD simple no necesita todo el equipo.

## 3. Checklist

Backend (skill `backend-ords`):
- [ ] `db/<tabla>_sql.sql`: paquete `PKG_<TABLA>_LUBRIMEC` + endpoints, cabecera con `page_id`.

Front (skill `frontend-sitio`):
- [ ] Tipos `X` / `XInput` y funciones con `authFetch` en `api.ts`, en su sección.
- [ ] `src/components/<x>-view.tsx` con carga, error, vacío, `onError` y móvil.
- [ ] `vista(...)` en `vistas.tsx`; ícono en `ICONO_PAGINA` si hace falta.

Documentación (skill `documentar-cambios`):
- [ ] `README.md` → *Páginas implementadas*; guías si hubo patrón o gotcha nuevo.

## 4. Orden de publicación

1. El usuario ejecuta `db/<tabla>_sql.sql` completo como `JOSEGALVEZ` (y sus dependencias, en orden).
2. Si es página nueva: alta en Páginas del Menú (pág 122) y permisos en Roles de Páginas (pág 37).
3. Recién entonces, y solo si el usuario lo pide, commit + push a `main` (publica en Pages).
4. Verificar la página publicada (skill `deploy-web`).
