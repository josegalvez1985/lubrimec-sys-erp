---
name: diagnosticar-error
description: Diagnóstico sistemático de un error en Lubrimesys — ubicar si está en el front, el proxy, el handler ORDS, el paquete PL/SQL, una BD desactualizada respecto del repo, los datos, el deploy de Pages o el APK — antes de corregir. Usar cuando el usuario diga "no funciona", "da error", "no carga", "los números no cierran", "el botón no hace nada" o pegue un mensaje de error.
---

# Diagnosticar un error

Primero ubicar la capa; después corregir. Sin evidencia de la causa no se propone arreglo. Ante una
discrepancia de datos, pedir el ejemplo concreto (artículo, fecha, empresa, usuario) y comparar las
variantes lado a lado **antes** de cambiar código; cambiar una página por vez.

## 0. ¿Qué versión corre?

- ¿`npm run dev` (proxy `/api/ords/`), GitHub Pages (ORDS directo) o el APK (WebView de Pages)?
- ¿El push ya se publicó? `gh run list --workflow deploy-pages.yml --limit 3`.
- **¿La BD tiene la versión del `.sql` del repo?** Los `.sql` se ejecutan a mano: es la primera causa
  a descartar en un error de endpoint. Y al revés: el repo puede estar más viejo que la BD.

## 1. Reproducir

Pasos exactos, `page_id`, usuario (JOSEG u otro), filtros, mensaje en pantalla. En el navegador,
pestaña Red: status y cuerpo de la respuesta. En el APK, `chrome://inspect`. En la BD, `USER_ERRORS`.

## 2. Mapa de síntomas

| Síntoma | Capa probable | Dónde mirar |
| --- | --- | --- |
| Login "Usuario o contraseña incorrectos" con credenciales válidas (dev) | Config / router | Falta `VITE_API_URL` (`.env.development`), o un archivo en `src/routes/` sin `Route` rompió el route tree (p. ej. `vistas.tsx` movido ahí) |
| "Token invalido o expirado" en un endpoint y en los demás no | Backend | Falta el `DEFINE_PARAMETER` de `Authorization` en ese handler |
| Vuelve al login solo | Sesión | 401: token vencido (6 h), usuario bloqueado en APEX (`ACCOUNT_LOCKED`) o cierre de sesión en otra pestaña |
| "La cuenta expiró" a usuarios sanos | Backend | Alguien sumó `ACCOUNT_EXPIRY` al chequeo de bloqueo (`GUIA_LOGIN.md`) |
| Endpoint 404, o parámetro que el handler lee pero se ignora | BD desactualizada | Re-ejecutar el `db/<tabla>_sql.sql` completo como `JOSEGALVEZ` |
| Respuesta HTML "Service Unavailable" / 500 | Handler | Error en el bloque PL/SQL; paquete `INVALID` (`USER_ERRORS`); patrón anidado que redefine handlers |
| 400 `Expected one of <<{,[>> but got EOF` | Front / proxy | GET o DELETE con `content-type` JSON y cuerpo vacío |
| 400 en `tabla/resumen` (u otra sub-ruta) | Backend | Cae en `tabla/:id` → `TO_NUMBER('resumen')`; falta `p_priority => 1` |
| PUT/DELETE "no hace nada" o cae al SPA | Proxy | Verbo no declarado en `src/routes/api/ords.$.ts` |
| 0 filas al filtrar por un query param | Backend | Bind NULL: leerlo con `get_qs` del `QUERY_STRING` |
| 0 filas de `APEX_APPLICATION_*` / `WWV_FLOW_USERS` desde ORDS | Backend | Falta fijar el workspace (`p_set_workspace`) |
| Menú todo en "General" | BD | `ORDS_MENU_PAGINAS.sql` re-ejecutado desde una versión vieja (campo `parent_entry_text`) |
| Página abre "en construcción" | Front | `page_id` sin entrada en `src/lib/vistas.tsx` |
| CORS en GitHub Pages | Backend | Handler sin `Access-Control-Allow-Origin: *` |
| Totales al doble en algunas filas y bien en otras | SQL | Fan-out: un join no es 1:1 con el grano (p. ej. `articulos_proveedores`) |
| Una columna en 0 en **todas** las filas | SQL | Query del APEX rota: `cod_persona` de cliente vs proveedor, o un `JOIN` que convierte un `LEFT` en `INNER` |
| Compras o ventas con ajustes adentro | SQL | Falta `tip_comprobante NOT IN ('AJS')` (o sobra en una existencia) |
| Costos de 1 Gs. o "todos con costo" | SQL | `costo_ultimo` de `V_FICHA_EXISTENCIA` (1 = sin costo) |
| Stock distinto entre Artículos y Ventas por Artículos | SQL | `fn_existencia` (por artículo) vs `fn_existencia_oem` (por OEM, otra fuente): a propósito |
| Proveedor que no aparece en un reporte | Datos | `ind_cliente_proveedor` no está en (P, A) |
| ORA-00904 en un join con viscosidad | SQL | `VISCOSIDAD_LUBRICANTES` no tiene `cod_empresa` |
| ORA-12899 al guardar texto | Datos | La columna cuenta bytes (tildes = 2); debería salir como 400 |
| "El botón no hace nada" | Front | Mutación sin `onError`: el 409/500 quedó mudo |
| Cada tecla relanza una consulta lenta | Front | Algo tipeado en una `queryKey` |
| Pestaña en blanco, "Expected ref to be a function" | Front | Un campo `ref` o `key` en los datos de recharts |
| Dato restringido que aparece en el Excel/PDF o celdas corridas | Front | Export o totales recorriendo `COLUMNAS` sin filtrar |
| Modal que se ensancha con un texto largo | Front | `grid-cols-[minmax(0,1fr)]` de `ui/dialog.tsx` quitado |
| PDF de varios MB | Front | `new jsPDF` sin `compress: true` |
| "Sin imagen disponible" intermitente | ORDS | Módulo `paginaweb` inestable; proxy `img.$.ts` con reintentos. En dev, `<img>` con 404: plugin `imagenesPorProxyEnDev` |
| Abrir en otra pestaña rebota al login | Front | Sesión en `sessionStorage` en vez de `localStorage` |
| `/home?p=N` pegado en Pages da 404 de GitHub | Deploy | Falta el `404.html` del workflow |
| APK no muestra un cambio | APK | Cerrar y abrir; confirmar que Pages publicó |
| Android: "conflicto con el paquete" al actualizar | Firma | APK compilado en otra PC (otra clave debug) |
| Banner de versión que no aparece o no se va | APK | `public/apk-version.json` distinto del `versionName` del APK |
| `npm run dev` no arranca | Local | Puerto 8080 ocupado (`strictPort`) |
| TS1117 al compilar | Front | `page_id` duplicado en `ICONO_PAGINA` |
| `npm run lint` con miles de "Delete ␍" | Local | Finales CRLF (`core.autocrlf`); lintear solo los archivos tocados |
| Backup en `EN CURSO` | BD | `README.md` → *Backup por correo* (ORA-02393, tramos) |

## 3. Hipótesis

Ordenadas por probabilidad, con evidencia a favor/en contra y la prueba de solo lectura que la
descarta (consulta que el usuario puede correr, `git show`, pestaña Red).

## 4. Entregar

Causa raíz (o la más probable, marcada como tal), evidencia, corrección mínima y cómo verificarla.
Si la falla es nueva, sumar su fila al mapa (y a la guía que corresponda).
