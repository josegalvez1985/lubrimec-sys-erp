---
name: backend-ords
description: Convenciones para escribir o revisar el backend Oracle de Lubrimesys — db/<tabla>_sql.sql con PKG_<TABLA>_LUBRIMEC y sus endpoints ORDS del módulo lubrimec (esquema JOSEGALVEZ), ejecutados a mano y enteros. Usar al crear o modificar endpoints, paquetes PL/SQL, LOVs, reportes o el contrato con src/lib/api.ts.
---

# Backend Oracle APEX / ORDS

La fuente de verdad es `db/GUIA_ENDPOINTS.md`. Esta skill es el checklist; ante la duda, leer la
sección citada (con `offset`/`limit`: es larga).

## Antes de escribir

- [ ] Modelo: `db/marcas_sql.sql` (CRUD). Para otros casos, *Convención de archivos SQL* de la guía
      lista el modelo de cada patrón (selector FK, BLOB, reporte facetado, maestro-detalle, proceso
      atómico, DDL + paquete, job).
- [ ] Leer el `.sql` completo y cruzar lo que escribe con el `type` de `src/lib/api.ts`: el repo puede
      estar **más viejo** que la BD (pasó con `ORDS_MENU_PAGINAS.sql`: re-ejecutarlo pisó el bueno).
- [ ] Confirmar columnas y PK reales (`USER_TAB_COLUMNS`, `USER_CONSTRAINTS`): el esquema no está en
      el repo.

## Reglas del script

- Un archivo por página: `db/<tabla>_sql.sql`, minúsculas, sin prefijo `ORDS_` (los `ORDS_*.sql`
  viejos se renombran con `git mv` al tocarlos). Cabecera: tabla, `page_id`, PK, endpoints, notas.
- Se ejecuta **entero, de una vez**, como `JOSEGALVEZ`: 1) `CREATE OR REPLACE PACKAGE` + `BODY`
  `PKG_<TABLA>_LUBRIMEC`, 2) bloque ORDS con limpieza idempotente (`DELETE_HANDLER` en
  `BEGIN … EXCEPTION WHEN OTHERS THEN NULL; END;`) + `DEFINE_TEMPLATE`/`HANDLER`/`PARAMETER` +
  `COMMIT`. Requiere `PKG_AUTH_LUBRIMEC` compilado.
- DDL solo con pedido explícito e idempotente (`EXECUTE IMMEDIATE` si no está en `USER_TABLES`,
  `INSERT … WHERE NOT EXISTS`). Modelo: `paginas_front_sql.sql`.
- Comentarios en ASCII, sin tildes.

## Reglas de cada endpoint

1. Rutas: `<tabla>` (GET listar, POST) y `<tabla>/:id` (GET, PUT, DELETE). Sub-ruta fija junto a
   `/:id` con `p_priority => 1`.
2. Handler **plano** con `q'~ … ~'` que llama al paquete. Nunca el patrón anidado que redefine
   handlers (dejó `menu/paginas` en 500).
3. `ORDS.DEFINE_PARAMETER` de `Authorization` (`HEADER`, bind `authorization`) en **cada** handler.
   Token → `PKG_AUTH_LUBRIMEC.VALIDAR_TOKEN`; NULL → 401.
4. Query params con `get_qs(OWA_UTIL.GET_CGI_ENV('QUERY_STRING'), 'clave')`: no se auto-bindean.
   `TO_NUMBER` para los numéricos. `cod_empresa` explícito.
5. JSON `{ "success", "message", "data" }` con `APEX_JSON` (omite nulos). Errores de datos → 400 con
   mensaje para el usuario (también ORA-12899: las columnas cuentan bytes).
6. CORS `Access-Control-Allow-Origin: *` con `HTP.P`: GitHub Pages llama a ORDS directo.
7. Permisos: con el usuario **del token** (403). Columnas ocultas con
   `PKG_APEX_ADMIN.FN_VERIFICA_CAMPO` fail-closed, **sin escribir** la clave y con flag
   `ver_campos`. Comparar contra `'JOSEG'` es la aproximación vieja.
8. Vistas APEX (`APEX_APPLICATION_*`, `WWV_FLOW_USERS`) desde ORDS: fijar antes el workspace
   (`p_set_workspace` en `roles_paginas_sql.sql`), si no devuelven 0 filas.
9. LOVs: lista **completa**, sin `q` ni `FETCH FIRST`; el front filtra. Si la LOV del APEX llama a
   una función del esquema, usar la misma función.

## Datos (gotchas que ya costaron)

- `tip_comprobante = 'AJS'` fuera de listas y totales de compras y ventas; **dentro** de existencias.
- Proveedor: `NVL(ind_cliente_proveedor,'-') IN ('P','A')`. `cod_persona` es cliente en ventas y
  proveedor en compras.
- Cada join 1:1 con el grano antes de un `SUM`; si hace falta el dato, CTE con `GROUP BY` antes.
- `V_FICHA_EXISTENCIA.costo_ultimo` = 1 significa sin costo. `es_activo = 'S'` = bien de uso.
- Stock por artículo: `PKG_STOCK.fn_existencia`. No tocar el `fn_existencia_oem` de Ventas por
  Artículos sin pedido explícito.
- Proceso del APEX con varios `COMMIT`: un procedimiento con un `COMMIT` al final y `ROLLBACK` en el
  `EXCEPTION`.
- Nada de `DROP`/`TRUNCATE`/`DELETE` masivos ni DDL sin aprobación explícita.

## Al terminar

- [ ] `src/lib/api.ts` coincide con lo que devuelve el handler; campos nuevos opcionales.
- [ ] Si hay patrón o gotcha nuevo: `db/GUIA_ENDPOINTS.md`.
- [ ] Avisar: **"re-ejecutar `db/<archivo>.sql` completo como JOSEGALVEZ"** (y el orden, si son varios).
- [ ] Nadie ejecuta el `.sql` desde aquí: no hay conexión ni base de prueba.
