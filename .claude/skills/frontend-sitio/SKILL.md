---
name: frontend-sitio
description: Convenciones del front de Lubrimesys (src/) — TanStack Start (React 19 + Router + Query sin caché), vistas por page_id cargadas con lazy, src/lib/api.ts, shadcn/ui (DataTable, Faceta, InputMonto, buscadores y selectores), responsive con variables CSS, permisos por usuario, exports Excel/PDF y gráficos recharts. Usar al diseñar, crear, modificar o revisar cualquier vista, componente o función de src/lib.
---

# Front: convenciones

Fuente de verdad: `src/GUIA_FRONT.md` (larga: leer la sección que toca). Modelo vivo: `marcas`.

## Estructura

| Qué | Dónde |
| --- | --- |
| Login, descarga del APK | `src/routes/index.tsx`, `components/apk-install-guide.tsx` |
| Shell: menú dinámico, topbar, dashboard, `ICONO_PAGINA`, `EnlacePagina` | `src/routes/home.tsx` |
| Mapa `page_id` → vista (lazy, `vista(...)`) | `src/lib/vistas.tsx` |
| Una vista por página | `src/components/<x>-view.tsx`; pestañas extra con envoltorio `<x>-pagina.tsx` |
| Cliente HTTP, sesión, tipos y funciones por página | `src/lib/api.ts` (`authFetch`, `getSesion`, sección `// ─── Nombre (pág N) ───`) |
| Proxies | `src/routes/api/ords.$.ts` (ORDS), `api/img.$.ts` (imágenes públicas) |
| Query client sin caché, `onError` de respaldo | `src/router.tsx` |
| Grilla con búsqueda, filtros, totales y tarjetas en móvil | `src/components/ui/data-table.tsx` |
| Facetas | `ui/faceta.tsx` (+ `etiquetaSiNo` de `src/lib/utils.ts`) |
| Montos editables | `ui/input-monto.tsx` |
| LOVs | `ui/buscador-select.tsx`, `ui/buscador-modal.tsx`, `ui/selector-modal.tsx` (cuál usar: GUIA_FRONT → *Cuál de los tres selectores usar*) |
| Exports y PDF | `src/lib/export.ts` |
| Búsqueda global, asistente | `components/busqueda-global.tsx`, `components/asistente.tsx` |
| Escala, tokens, paleta de gráficos | `src/styles.css` |

`src/routeTree.gen.ts` es generado. Nada que no sea ruta en `src/routes/`.

## Reglas

- **Página nueva**: `vista(...)` en `vistas.tsx`, nunca import estático en `home.tsx`; ícono en
  `ICONO_PAGINA` solo si no existe. Si no viene del APEX, alta en `PAGINAS_FRONT` (pág 122).
- **Página activa en la URL** (`/home?p=<page_id>`); lanzadores con `EnlacePagina` (`<a>` real).
- **Sin caché**: no agregar `staleTime`/`gcTime`/caché en el SW (excepción documentada: widgets del
  dashboard con `GC_DASHBOARD`).
- **Nada tipeado en una `queryKey`**: catálogo una vez y filtrar en el front.
- **LOVs**: lista completa del backend + filtrado flexible en el front. Sin excepciones.
- **`onError` en toda mutación** con `toast.error` y el mensaje del backend.
- **Montos** con separador de miles: `InputMonto` al editar, `Intl.NumberFormat("es-PY")` al mostrar;
  nunca `type="number"` para montos.
- **Fechas** `dd/mm/yyyy` en pantalla (`fmtFecha` sobre el ISO del backend).
- **`S`/`N`** se muestra Sí/No; `es_activo` se rotula **«Bienes de uso»** (nunca "Activo").
- **«Limpiar»** (ícono `X`) en toda vista con filtros propios, visible solo con alguno activo.
- **Permisos**: `getSesion().app_user` (MAYÚSCULAS) solo para UX; decide el backend. Columnas
  restringidas con `restringida: true` y la lista filtrada en grilla, totales, tarjetas y exports;
  campos restringidos opcionales en el `type`.
- **Campo nuevo del backend**: opcional en el `type` y la UI que depende de él se oculta si no llega.
- **Ningún dato de la cabecera invisible**: lo no editable va como solo lectura (modal "Ver").
- **Maestro-detalle**: el alta de una línea no cierra el modal (`onSavedKeepOpen`).
- **Exports**: columnas definidas una vez (`COLUMNAS`), PDF con logo + título, `compress: true`,
  abierto con `window.open(doc.output("bloburl"))`.
- **Gráficos**: recharts lazy, colores `--viz-*`; ningún campo de datos llamado `ref` o `key`.
- No agregar dependencias sin aprobación. Nada secreto en `VITE_*`.

## Responsive

- Sin `zoom` global: escala con las variables de `styles.css` (`--control-h`, `--ui-font`…).
- Escritorio 1366 y 1920; `<1024px` compacto; `<640px` móvil propio (44 px táctiles, campos de 16 px).
- `DataTable` ya pasa a tarjetas en móvil; tablas propias anchas: tarjetas `md:hidden` + grilla
  `hidden md:block`. `min-w-0` en hijos flex. Modales largos `max-h-[90dvh] overflow-y-auto`.
- Colores solo con tokens (claro y oscuro).
