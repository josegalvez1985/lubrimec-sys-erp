# Guía del frontend (TanStack Start)

Patrón establecido para consumir los endpoints ORDS desde el front. Tomar `marcas`
como referencia viva. Acompaña a `db/GUIA_ENDPOINTS.md` (lado backend).

## Arquitectura

```
Componente (React + @tanstack/react-query)
  → funciones de src/lib/api.ts
  → fetch a /api/ords/<ruta>                    (mismo origen → SIN CORS)
  → proxy server-side (src/routes/api/ords.$.ts)
  → ORDS_TARGET + /ords/josegalvez/lubrimec/<ruta>
```

**Regla de oro:** el front **nunca** llama a `oracleapex.com` directo. Siempre pasa por
`/api/ords/`. Eso evita CORS y mantiene el token fuera de la URL.

## El proxy server-side (`src/routes/api/ords.$.ts`)

Reenvía la petición a ORDS server-side. Detalles que costó descubrir:

- **Métodos:** declara handlers `GET, POST, PUT, DELETE`. Si falta uno, ese método del
  CRUD falla silenciosamente (cae al SPA / 404). Al agregar un verbo nuevo, agregarlo aquí.
- **Body solo si existe:** únicamente setea `body` + `content-type` cuando hay payload.
  Un DELETE (o cualquier request sin cuerpo) con `content-type: application/json` y body
  vacío hace que ORDS devuelva **400** `Expected one of <<{,[>> but got EOF`.
- **Body como `arrayBuffer` (ida y vuelta):** tanto el request body como la respuesta se
  reenvían como bytes crudos (`arrayBuffer()`), nunca `text()` — decodificar como UTF-8
  corrompe binarios (uploads de fotos, imágenes servidas). Para JSON da igual; no regresionarlo.
- **Headers:** reenvía solo `authorization` (Bearer) y `content-type`. No propaga otros.
- **Query string:** se preserva (`incoming.search`), así llegan `?cod_empresa=...` etc.

## El proxy de imágenes (`src/routes/api/img.$.ts`)

Proxy aparte para imágenes **binarias** del módulo ORDS `paginaweb` (no `lubrimec`): reenvía
el binario tal cual, sin forzar JSON. Es **público** (sin token). Endpoint:
`GET /api/img/<ruta>` → `.../ords/josegalvez/paginaweb/<ruta>`. Uso vivo:
`imgArticuloUrl(id)` en `articulo-img-modal.tsx` → `/api/img/articulosimg/:id`.

- **ORDS es inestable:** el mismo endpoint responde 200 y al rato 404/timeout para una imagen
  que SÍ existe. Por eso el proxy tiene **timeout de 15s** (`AbortController`) y **hasta 3
  reintentos** ante fallo transitorio: timeout, error de red, `5xx` y **también 404** (el 404 de
  este endpoint es mayormente espurio bajo carga). Si tras los reintentos sigue 404, se asume que
  el artículo no tiene imagen y se devuelve tal cual; si es timeout/red, responde **504** para que
  el `<img>` falle rápido y muestre "Sin imagen disponible" en vez de girar para siempre.
- **`cache-control: no-store`** en la respuesta (regla sin caché) y el SW no intercepta `/api/img/`.
- **`<img>` en dev:** un `<img>` manda `Sec-Fetch-Dest: image` y la capa de desarrollo de Nitro lo
  toma por un archivo estático: no llega a los proxies `/api/` y da 404 al instante, aunque con
  `curl` o `fetch` responda 200. Lo resuelve el plugin `imagenesPorProxyEnDev` de `vite.config.ts`,
  que saca ese encabezado solo en `/api/` y solo con `npm run dev`. En Pages las imágenes van
  directo a ORDS y en el server Node no hay Vite: no los afecta. Para probar un proxy de imágenes,
  mandar ese encabezado: `curl -H 'Sec-Fetch-Dest: image' <url>`.

## `VITE_API_URL` por entorno

`src/lib/api.ts` lee `import.meta.env.VITE_API_URL` como base. Su valor depende de si el
entorno tiene servidor Node (y por lo tanto proxy) o no:

- **Dev y prod con Nitro** → `VITE_API_URL=/api/ords/` (pasa por el proxy: sin CORS y el
  token no viaja en la URL).
  - `.env.development` (dev, **versionado**, Vite lo lee solo) → `VITE_API_URL=/api/ords/`.
    `ORDS_TARGET` tiene su valor por defecto en el proxy.
  - `.env.production` (no versionado) → lo mismo, para `node .output/server/index.mjs`.
- **GitHub Pages** (el deploy que se usa hoy, SPA estático **sin** servidor Node) →
  `VITE_API_URL=https://oracleapex.com/ords/josegalvez/lubrimec/`, es decir el navegador
  llama a ORDS **directo**. Funciona porque los handlers emiten
  `Access-Control-Allow-Origin: *`. Lo fija el workflow `.github/workflows/deploy-pages.yml`;
  si esos headers CORS se sacaran del backend, Pages dejaría de andar y habría que mover el
  deploy a un host con Node.

> **Después de clonar no hay que configurar nada:** `.env.development` está versionado. `.env` y
> `.env.*` siguen en `.gitignore`, con excepción de ese archivo y de `.env.example`. Prioridad de
> Vite en dev: `.env.development.local` > `.env.development` > `.env`.
>
> **Sin datos sensibles:** `.env.development` y `.env.example` (versionados) llevan solo valores
> públicos (URLs, app id); las `VITE_*` quedan embebidas en el bundle, así que nunca deben llevar
> secretos. Claves y contraseñas viven en Oracle (p. ej. `PKG_IA_LUBRIMEC.fijar_clave`), no en el
> repo. Un secreto server-side futuro va solo en el `.env` local y en `.env.example` con el valor
> vacío.
>
> **Síntoma de que falta `VITE_API_URL` en dev:** el login dice **"Usuario o contraseña
> incorrectos"** con credenciales válidas. La llamada va a `/auth/login` del propio dev server,
> que responde el HTML del SPA; `res.json()` falla, el parser recibe `{}` y como no hay `token`
> tira ese mensaje. No es el backend ni la contraseña.

## `src/lib/api.ts` — el cliente

Centraliza sesión + fetch. Piezas:

- **Sesión:** `getSesion()` / `guardarSesion()` / `cerrarSesion()`. Token **siempre** en
  `localStorage` (clave `sesion`). Tipo `Sesion`: `{ token, usuario, app_user, app_id }`.
  **No usar `sessionStorage`:** es por pestaña, así que abrir una página en otra pestaña
  (Ctrl+click en el menú) arrancaba sin token y rebotaba al login.
  `recordar` ya no decide dónde se guarda sino **cuánto dura**: sin recordar la sesión se
  marca `efimera` y un latido (`iniciarLatidoSesion()`, arrancado en `__root.tsx`, escribe
  `sesion_latido` cada 30 s) la mantiene viva mientras haya alguna pestaña abierta; si al
  arrancar nadie latió en los últimos 2 min (navegador cerrado), se descarta sola.
- **`escucharSesion()`:** listener del evento `storage` montado en `home.tsx`. Cerrar sesión
  (o un 401) en **cualquier** pestaña echa a todas las demás; sin esto quedaban con un token
  muerto hasta su próximo 401.
- **`login(usuario, password, recordar)`:** POST a `auth/login` con `{ usuario, password }`.
  El back responde plano `{ success, token, usuario, ... }` (sin envoltura `data`); el
  parser usa `json?.data ?? json` para soportar ambas formas.
- **`authFetch(path, init)`:** inyecta `Authorization: Bearer <token>`, y en **401**
  llama `handleUnauthorized()` (cierra sesión + redirige a login). Usarla en TODA llamada
  protegida; nunca `fetch` directo.

## Una URL por página (varias pestañas a la vez)

La app sigue siendo una SPA, pero **la página activa vive en la URL**, no en estado de React:
`/home?p=<page_id>` (sin `?p=` → dashboard). Eso es lo que permite tener varias pantallas del
ERP abiertas en pestañas distintas, recargar sin volver al dashboard y pasar un enlace a otro
usuario. Piezas:

- **`validateSearch` en la ruta `/home`** (`home.tsx`): valida `p` como entero > 0 y lo
  descarta si no lo es (`/home?p=abc` = dashboard, no pantalla rota).
- **`active` sale de `Route.useSearch()`**, nunca de un `useState`. `handleNav` (buscador
  global, botones del dashboard, botón Home) hace `navigate({ to: "/home", search })`.
- **Las entradas del menú y los accesos rápidos son `<Link>` (un `<a>` real), no `<button>`.**
  Ahí está el punto: el `href` es lo que le da al navegador "Abrir en pestaña nueva",
  Ctrl+click y click del medio. Un `onClick` que navega a mano NO ofrece nada de eso.
  Componente: `EnlacePagina` en `home.tsx`. Su prop `onAbrir` es **solo para efectos**
  (cerrar el menú móvil, contar el uso del acceso): no debe navegar, o el Ctrl+click movería
  también la pestaña actual. Al agregar un lanzador nuevo, usar `EnlacePagina`.
- **Excepción:** el cotizador (`page_id` 98) es un modal con un iframe, no una página con URL
  propia: sigue siendo botón.
- **`basepath` del router:** lo deriva TanStack Start del `base` de Vite, así que en GitHub
  Pages los `href` salen con `/lubrimec-sys-erp/` solos. No hardcodear el prefijo.
- **Deep link en Pages:** funciona porque el workflow publica `404.html` = shell de la SPA.
  Si se cambiara ese paso, `/home?p=58` pegado en la barra devolvería el 404 de GitHub.
- **Cada pestaña arranca de cero:** baja el chunk de su vista y repite `menu/paginas`. Es lo
  correcto con la regla "sin caché"; solo tener presente que N pestañas = N consultas de menú.

### Botón atrás

- **Web: no se toca.** Cada página es una URL, así que el historial del navegador ya es el
  historial de la app. **No volver a interceptar `popstate` con `pushState`** (había una pila
  propia `historial` + `pushState(null, "")`): con URLs reales eso impide volver atrás.
- **APK:** ahí no hay barra de direcciones, así que el botón físico de Android se mapea a mano
  con `App.addListener("backButton")`: cierra modales → `router.history.back()` → en el
  dashboard `App.exitApp()`.
- **Login fuera del historial:** tras `login()` se navega con `replace: true`, y si el login se
  abre con sesión activa redirige a `/home`. Si no, el atrás del dashboard mostraba el
  formulario con la sesión ya abierta.
- **Hooks después del guard de sesión:** en `HomePage` el `return null` por falta de sesión va
  **después de todos los hooks** (la redirección, en un `useEffect`). Cortar el render antes
  deja los hooks de abajo en una rama condicional, que es justo lo que React prohíbe.

### Agregar una tabla nueva (lado front)

1. Tipos `Tabla` (campos exactos) y `TablaInput` (sin PK).
2. Funciones que usan `authFetch`:
   - `listarTablas(codEmpresa)` → `GET tabla?cod_empresa=:n`, devuelve `data.data`.
   - `obtenerTabla(id, codEmpresa)` → `GET tabla/:id?cod_empresa=:n`.
   - `crearTabla(input)` → `POST tabla`, body JSON, devuelve la PK nueva.
   - `actualizarTabla(id, input)` → `PUT tabla/:id`, body JSON.
   - `eliminarTabla(id, codEmpresa)` → `DELETE tabla/:id?cod_empresa=:n` (sin body).
3. `cod_empresa` se pasa explícito (no está en `Sesion`). Hoy fijo en el componente
   (`COD_EMPRESA`); si se necesita global, agregarlo a `Sesion` en el login.

## Menú dinámico y páginas (`src/routes/home.tsx`)

El menú lateral y los "Accesos rápidos" **no son estáticos**: se construyen desde el
endpoint `menu/paginas` (`getMenuPaginas`), que devuelve las páginas del usuario según
sus permisos. Cada usuario ve un menú distinto.

- **Carga única:** `HomePage` hace el `useQuery(["menu-paginas"])` una sola vez y pasa
  `paginas` al sidebar y a `QuickActions` (no duplicar el query).
- **Agrupación:** el sidebar agrupa por `parent_entry_text` (el menú padre en APEX) en
  secciones colapsables (`NavGrupo`). Dashboard es una entrada fija aparte.
- **Navegación por page_id:** el estado `active` es `"dashboard" | number` (el `page_id`).
  Click en una entrada → `onNav(page_id)`.
- **Resolver la vista:** el mapa `VISTAS: Record<number, ComponentType>` (en
  **`src/lib/vistas.tsx`**, no en `home.tsx`) relaciona `page_id` → componente. Si la
  página activa está en `VISTAS`, se renderiza dentro de un `<Suspense>`; si no, muestra
  `PlaceholderView` con su `page_title`.
- **Las vistas se cargan con `React.lazy` (obligatorio).** Cada entrada del mapa es
  `vista(() => import("@/components/x-view"), "XView")`. El helper `vista()` existe porque
  las vistas son *named exports* y `lazy()` espera `{ default }`.
  **Por qué:** con imports estáticos el bundler mete las 61 vistas en el chunk de `/home`
  (eran ~1,5 MB / 371 KB gzip) y abrir el dashboard obligaba a bajar y parsear todo el ERP.
  Con `lazy` el arranque quedó en ~62 KB (17,6 KB gzip) —21× menos— y cada pantalla baja al
  abrirse. De paso saca del arranque `jspdf`, `html2canvas` y `recharts`, que solo usan
  algunas vistas. **Al agregar una página nueva: anotarla en `vistas.tsx` con `vista(...)`,
  nunca con un import estático en `home.tsx`.**
- **`vistas.tsx` va en `src/lib/`, NO en `src/routes/`.** TanStack Start trata todo archivo
  bajo `routes/` como una ruta: si no exporta un `Route` rompe el route tree (y con él el
  proxy `/api/ords/`, con lo que el login empieza a fallar con "usuario o contraseña
  incorrectos"). Costó descubrirlo; no mover el archivo ahí.
- **Los 2 gráficos del dashboard también son `lazy`** (`CobrosHoyChart`,
  `VentasDashboardChart`): son los únicos que usan `recharts` (~300 KB). Cada uno con su
  propio `<Suspense>` para que uno no bloquee al otro ni al resto del dashboard.
- **El sidebar arranca SIEMPRE oculto** (`menuColapsado` inicia en `true`): la preferencia **no** se
  recuerda entre recargas (se quitó la clave `menu_colapsado` de `localStorage`). El botón de la
  topbar lo muestra/oculta mientras dure la pantalla. Pedido explícito del usuario.
- **Botón Home en la topbar:** ícono de casa a la izquierda del usuario, visible **solo** cuando
  `active !== "dashboard"`. Usa el mismo `handleNav("dashboard")` que el menú: navega a `/home`
  sin `?p=`, así queda como una entrada más del historial del navegador.
- **Paneles del dashboard que se ocultan sin datos:** un panel sin registros devuelve `null` en vez
  de dibujar un estado vacío (`if (query.isSuccess && filas.length === 0) return null`). Condicionar
  por `isSuccess`, **no** por `!isLoading`: si el endpoint falla hay que seguir mostrando el error,
  no hacer desaparecer el panel en silencio. Modelos: `cobros-acreditar-card`, `cobros-tarjeta-view`,
  `cobros-hoy-chart`.
- **Orden de "Accesos rápidos" por uso local:** `QuickActions` ordena por los más usados en
  ESTE dispositivo. El conteo se guarda en `localStorage` (`src/lib/uso-accesos.ts`, clave
  `quick_actions_uso`, mapa `{ "application_id-page_id": veces }`): cada clic incrementa y
  persiste antes de navegar. Orden: uso local desc → `estadistica_user` (backend) como desempate
  → título alfabético (estable). Es por dispositivo, no se sincroniza. El conteo es histórico
  total (no decae): un acceso muy usado queda arriba aunque dejes de abrirlo.

### Botón de acción del dashboard (proceso de BD, no una página)

Modelo: `src/components/cargar-articulos-boton.tsx` — botón "Cargar artículos" en el header del
`DashboardView` (junto a "Nueva venta"), que dispara los jobs de carga vía
`POST cargar-articulos` (ver `db/GUIA_ENDPOINTS.md`, "Disparar un job de DBMS_SCHEDULER").

- No va en `VISTAS` (no es una página del menú): se renderiza directo en `DashboardView`.
- **El propio componente decide si se muestra:** `getSesion()?.app_user === "JOSEG"` → si no,
  devuelve `null`. El backend igual valida (403); el chequeo del front es solo UX.
- Confirmación con `AlertDialog` + `e.preventDefault()` en el `AlertDialogAction`, para que el
  diálogo **no se cierre al click** sino cuando la mutación termina (el proceso es síncrono y
  puede tardar minutos; el botón queda en "Cargando..." con spinner).
- Segundo `AlertDialog` con el **detalle por job** (ok/error/segundos) del array `data` de la
  respuesta. `onError` obligatorio con `toast.error` (regla del proyecto).

### Registrar una página nueva en el menú

1. Implementar el componente (ej. `src/components/<tabla>-view.tsx`).
2. Conocer el `page_id` de esa página en APEX (app 86972).
3. Agregar una línea al mapa `VISTAS` en **`src/lib/vistas.tsx`** (lazy, ver arriba):
   ```tsx
   export const VISTAS: Record<number, ComponentType> = {
     6: vista(() => import("@/components/marcas-view"), "MarcasView"), // Marcas
     // <page_id>: vista(() => import("@/components/nueva-view"), "NuevaView"),
   };
   ```
   Con eso la entrada del menú y su acceso rápido abren el componente automáticamente.
   No hay que tocar el sidebar ni el endpoint: el menú se arma solo desde la respuesta.
4. **Ícono:** antes de agregar el `page_id` a `ICONO_PAGINA` (`home.tsx`), verificar que no
   exista ya (muchos están precargados); una key duplicada rompe la compilación (TS1117 — pasó
   con la 81).

**Página que no existe en el APEX** (modelo: Agenda de Citas, pág 121). El menú es **híbrido**:
`menu/paginas` devuelve las páginas del APEX (página + entrada en la lista de navegación + permiso)
**más** las de la tabla `PAGINAS_FRONT`, con el mismo permiso de `ROLES_PAGINAS`
(`puede_consultar = 'S'`). Una página nueva **no se crea en el APEX**:

1. Darla de alta en **Páginas del Menú (pág 122)**, solo JOSEG: número (propone el primero
   libre después del mayor del APEX o de las propias, y rechaza uno del APEX), título, texto en el
   menú, categoría (combo con las del menú o una nueva; si no coincide sale como grupo propio) y
   quién la ve (solo yo / todos). Los permisos después se ajustan en Roles de Páginas (pág 37),
   donde la página ya aparece en el combo.
2. Implementar el componente y registrarlo en `vistas.tsx` y, si hace falta, en `ICONO_PAGINA`
   (pasos de arriba). Hasta entonces la página abre el placeholder "en construcción"; la columna
   "Pantalla" de la 122 lo muestra como **Pendiente** (lee `VISTAS` de `vistas.tsx`).

Las dos primeras (121 Agenda de Citas, categoría Ventas; 122 Páginas del Menú, categoría
Informática) se siembran en `db/paginas_front_sql.sql`, porque la 122 no puede crearse a sí misma.
Esos bloques solo insertan si no existen: para cambiarlas después, desde la 122 o con UPDATE.

- **Categoría:** se compara **sin mayúsculas, espacios ni acentos** con las del menú, igual en
  el backend (`TRANSLATE(UPPER(TRIM(x)), 'ÁÉÍÓÚÜ', 'AEIOUU')`) y en el front (`normalizar` de
  `paginas-front-view.tsx`: `normalize("NFD")` + quitar `̀-ͯ`). Si coincide, el
  formulario guarda el nombre exacto del menú. El sidebar agrupa por texto exacto, así que una
  categoría escrita distinto sin esta normalización abriría un grupo duplicado.
- **Gana el APEX:** si una página está en las dos fuentes, la fila de `PAGINAS_FRONT` se ignora,
  así que lo que ya andaba no cambia. Para sacarla del menú sin borrar nada: interruptor "En el
  menú" (`activa = 'N'`).
- **Permisos de la 122:** `puede_editar` viene del GET (el backend decide con el usuario del
  token); el front solo esconde los botones. Detalle del backend en `db/GUIA_ENDPOINTS.md`,
  sección "Menú híbrido".

### CRUD con FK: selector con buscador (modelos: `codigos-barras-view`, `articulos-proveedores-view`)

Cuando un campo es una FK (elegir un artículo, un proveedor…), **no** cargar toda la tabla en un
`<select>`: usar un buscador con debounce (`BuscadorSelect`). El endpoint `*/buscar` devuelve la
**lista completa** y el front filtra (ver la REGLA abajo); los endpoints viejos con ≤30 filas en
la BD son legado — no copiarlos en páginas nuevas.

- El backend expone `articulos/buscar?cod_empresa=&q=` y `proveedores/buscar?...` (ver
  `db/GUIA_ENDPOINTS.md`, sección "Selector de FK"). Cliente: `buscarArticulos` / `buscarProveedores`.
- Componente compartido **`src/components/ui/buscador-select.tsx`** (`BuscadorSelect`): input con
  debounce de 300ms → `useQuery({ enabled: abierto })` → dropdown de resultados; al elegir llama
  `onSelect(item)`. Usado en `articulos-proveedores-view`, `codigos-barras-view` y
  `vehiculos-repuestos-view`. **No dupliques** este componente por vista; importá el de `ui/`.
  Trae `placeholderData: (prev) => prev`: como la LOV filtra en el front, mientras llega el
  resultado del texto nuevo se sigue mostrando el anterior (sin esto parpadeaba "Sin artículos"
  en cada tecla).
- **El término tipeado NO va en la `queryKey`** (regla general del proyecto, ver más abajo). El
  componente consulta **una sola vez por apertura** (`buscar("")`) y el texto **solo filtra en
  memoria**, con el criterio flexible de siempre (multi-palabra en cualquier orden, con y sin
  separadores, sin tope) aplicado sobre `itemTitle`/`itemSub`. Antes `qDebounced` estaba en la
  `queryKey`: como las LOVs migradas ignoran su `q` al llamar al backend, **se re-descargaba el
  mismo catálogo completo en cada tecla**. Pesaba sobre todo en LOVs con subconsultas caras, como
  la de facturas de Precios de Ventas (pág 34), cuyo `BUSCAR_COMPRAS` recorre `compras_cabecera`
  con un `EXISTS` anidado de tres niveles.
  - Por eso lo que se muestra en `itemTitle`/`itemSub` **es** lo que se puede buscar: si un campo
    tiene que ser filtrable (OEM, ID, RUC), tiene que aparecer en la etiqueta.
  - Prop **`filtraEnServidor`**: solo para las LOVs **legado** cuyo endpoint filtra por `q` y
    recorta a 30 filas (`personas/buscar`, `proveedores/buscar`, `ventas/buscar`). Ahí el catálogo
    no se puede traer entero, así que se sigue consultando por término. Una LOV nueva (que sigue la
    REGLA de lista completa) **no** debe declararla.
- **Gotcha:** no pongas un `<Input>` de "fallback manual" con el mismo valor **debajo** del
  `BuscadorSelect` — su dropdown es `absolute` y el input siguiente compite/lo tapa, y parecía "no
  funcionar" (pasó en la pág 94). Si necesitás mostrar el valor elegido, usá un `<p>` de texto.
- La grilla usa `DataTable` y muestra las columnas de solo lectura del JOIN (descripción del
  artículo, nombre del proveedor).

### Cuál de los tres selectores usar

| Componente | Catálogo | Forma |
|---|---|---|
| `ui/selector-modal.tsx` (`SelectorModal`) | **corto** (monedas, bancos, vendedores) | modal con grilla de tarjetas, sin buscador |
| `ui/buscador-select.tsx` (`BuscadorSelect`) | **grande** | dropdown inline debajo del input |
| `ui/buscador-modal.tsx` (`BuscadorModal`) | **grande** | **modal aparte** con buscador arriba y lista scrolleable |

`BuscadorModal` es para cuando el dropdown inline queda incómodo: formularios chicos, móvil, o
cuando conviene ver la lista en grande. Mismo contrato que `BuscadorSelect` (prop `buscar` que
recibe el texto y devuelve el catálogo **completo** ya filtrado en el front), más `titulo` /
`placeholder` / `buscarPlaceholder` del modal. Muestra el contador de resultados al pie y limpia
la búsqueda al cerrar. Modelo vivo: el código OEM de `vehiculos-repuestos-view` (pág 94).
**Los tres respetan la regla de LOVs:** lista completa del backend + filtro en el front. Ninguno
recorta el catálogo. **No dupliques** ninguno por vista; importá el de `ui/`.

`BuscadorSelect` y `BuscadorModal` consultan el catálogo **una vez por apertura** (`buscar("")`)
y el texto filtra en memoria sobre `itemTitle` + `itemSub` (por eso esas etiquetas tienen que
incluir todo lo buscable: descripción, OEM, ID). En `BuscadorModal` el texto iba en la
`queryKey` y cada término re-descargaba el catálogo entero de Oracle. Los dos **dibujan de a 50
resultados** con "Mostrar más" (dibujar 1.100 artículos por tecla trababa); el filtro y el
contador siguen sobre todos.

### LOV corta en modal de botones (`ui/selector-modal.tsx`)

Para catálogos **cortos** (monedas, billetes, vendedores, talonarios, formas de cobro, bancos) el
`<select>` nativo se reemplaza por **`SelectorModal`**: un botón con el mismo alto/estilo que un
input, que abre un modal con una **grilla de tarjetas** (una por opción) y cierra al elegir. Pedido
explícito del usuario ("que no sea una lista de valores sino un modal con la lista en formato de
botones, con imagen para un aspecto más moderno"). **No** dupliques este componente por vista.

```tsx
<SelectorModal
  titulo="Forma de cobro"                 // título del modal
  descripcion="Elegí cómo paga el cliente."
  icono={Wallet}                          // ícono del botón y fallback sin imagen
  placeholder="Forma de cobro..."
  opciones={formas.map((f) => ({ valor: f.id_forma, titulo: f.descripcion ?? "" }))}
  value={idForma}
  onSelect={setIdForma}
  vacioLabel="No hay formas de cobro cargadas."
/>
```

- `OpcionSelector`: `{ valor, titulo, sub?, imagen?, mono? }`. `sub` = segunda línea (siglas, nro de
  timbrado, `cod_usuario`); `mono: true` para montos; `imagen` = data URL o URL.
- **Con imágenes** (si **alguna** opción trae `imagen`) las tarjetas muestran la imagen arriba en
  grilla 2/3 columnas; **sin imágenes** quedan compactas de solo texto en 1/2 columnas. Modelo con
  imagen: los billetes de `MONEDAS_DETALLE` en `conteo-efectivo-view.tsx`.
- `triggerRef` expone el botón para enfocarlo desde afuera (modelo: el modal de facturar del POS
  enfoca la forma de cobro al abrirse con `onOpenAutoFocus`).
- Al portar un formulario de APEX, **todo `<select>` nativo de catálogo corto va a
  `SelectorModal`** (modelo: la forma de pago de `compras-pagos-view`, pág 78).
- **Cuándo NO usarlo:** catálogos grandes (artículos, clientes, proveedores) → `BuscadorSelect`,
  que filtra por texto. La regla de "LOV completa + filtro en el front" (abajo) sigue rigiendo para
  esos.

#### REGLA: LOV completo + filtrado flexible en el front (TODA LOV, sin excepciones)

Para **toda** LOV (personas, proveedores, artículos, rubros, marcas…), **NO** buscar en el
backend por cada tecla: el endpoint devuelve la **lista completa** (sin `q`, sin `FETCH FIRST`)
y la función cliente filtra **localmente** de forma flexible. Pedido explícito del usuario,
repetido varias veces (Compras, Inventario); no volver a preguntarlo ni reabrir el tema:

- **Nombre sin distinguir mayúsculas/minúsculas** (`toUpperCase()` en ambos lados).
- **RUC/CI con o sin guion/espacios:** normalizar los dos lados con `.replace(/[-\s]/g, "")`
  para que `4962931` encuentre `496293-1`.
- También matchea por `cod_persona`.
- **Sin tope de resultados:** se muestran todas las coincidencias (nada de `slice(0, 30)`).
- El JSON de ORDS **omite las claves NULL** (`APEX_JSON`): tratar los campos como opcionales
  (`p.nro_ci ?? ""`).

Modelo: `buscarProveedoresCompra` en `src/lib/api.ts` (usada por el `BuscadorSelect` del modal
"Nueva compra" de `compras-view.tsx`). El componente `BuscadorSelect` no cambia: solo cambia la
implementación de su prop `buscar`. Backend: ver "Selector de FK" en `db/GUIA_ENDPOINTS.md`.
**Esta variante es LA regla para toda LOV nueva, también artículos** (pedido explícito del
usuario, repetido). El filtrado local matchea **palabras sueltas en cualquier orden** e
**ID parcial** además de descripción/OEM, sin tope de resultados. Modelos con artículos, ya todos
migrados: `buscarArticulosInventario` (Inventario, pág 58/59), **`buscarArticulos`** (el genérico:
códigos de barras, artículos-proveedores, vehículos-repuestos) y **`buscarArticulosCompra`**
(detalle de compras). NO usar `q` + `FETCH FIRST 30` salvo pedido explícito.

**NO recortar el catálogo de una LOV, ni siquiera "para ayudar".** Pasó en Vehículos-Repuestos
(pág 94): se acotó el buscador a artículos de rubros de filtros y la pantalla dejó de mostrar
"todos los de la lista de valores". Aunque el recorte se haga en el front y por un criterio
razonable, **viola la regla**: lo que no está en la lista es inalcanzable desde esa pantalla, y
nadie puede adivinar por qué falta. Si conviene destacar un atributo (el rubro, el proveedor),
va **en la etiqueta** del resultado (`itemSub`), no como filtro que esconde filas. Para acotar,
usar filtros **sobre datos ya traídos** (facetas/botones en la grilla), que el usuario ve y puede
limpiar.

- **Escapes Unicode en regex:** preferir `\p{Diacritic}` con bandera `u` al rango de marcas
  combinantes (U+0300 a U+036F). `\p{Diacritic}` es ASCII puro, así que ninguna herramienta de
  edición lo altera: ese rango se corrompió dos veces seguidas —primero quedó con los caracteres
  combinantes literales (invisibles en el editor) y después, al intentar arreglarlo con `sed`, como
  `[0300-036f]`, que en vez de tildes borraba los dígitos 0, 3 y 6—.

**LOV de documentos (no de artículos):** mismo patrón, cambiando el texto que se arma. Modelo:
`buscarCompras` (facturas del pago de compras, pág 78) — arma
`proveedor + serie + nro_comprobante + id_factura + fecha` y agrega la fecha **en los dos
formatos** (`dd/mm/yyyy` e ISO) para que se pueda tipear como se ve en pantalla o como viene del
backend. La etiqueta que se muestra replica la de la LOV del APEX
(`proveedor, dd/mm/yyyy, serie-nro`); para poder rearmarla al **editar**, el `LISTAR` del backend
tiene que devolver esos campos del JOIN, no solo el id.

**Filtro estándar de artículos** (copiar tal cual en toda LOV de artículos nueva): se arma un
texto único `descripcion + codigo_oem + id_articulo` en mayúsculas y **cada palabra** del término
debe estar contenida ahí. Además se compara una versión **sin separadores** (`-`, `/`, `.`,
espacios) de ambos lados, para que `9091503001` encuentre `90915-03001`:

```ts
const tokens = q.trim().toUpperCase().split(/\s+/).filter(Boolean);
if (tokens.length === 0) return todos;
const sinSep = (s: string) => s.replace(/[-/.\s]/g, "");
return todos.filter((a) => {
  const texto = `${a.descripcion ?? ""} ${a.codigo_oem ?? ""} ${a.id_articulo}`.toUpperCase();
  const textoSinSep = sinSep(texto);
  return tokens.every((t) => texto.includes(t) || textoSinSep.includes(sinSep(t)));
});
```

**Por qué el patrón viejo (`q` al backend) fallaba** — tres bugs a la vez, útil para no repetirlos:

1. **`URLSearchParams` codifica el espacio como `+`** y `UTL_URL.UNESCAPE` del lado Oracle **no**
   lo revierte a espacio: cualquier búsqueda con espacios llegaba con `+` incrustado y no
   matcheaba nada. Este solo gotcha ya invalida mandar texto libre por query string.
2. El `LIKE` usaba el **texto entero contra una sola columna**: pegar
   `"90915-03001 FILTRO DE ACEITE COROLLA"` no encontraba nada, porque el OEM vive en
   `codigo_oem` y el resto en `descripcion`.
3. El `FETCH FIRST 30` **escondía el resto** de las coincidencias.

**LOVs en cascada desde UN dataset:** cuando varias LOVs dependen entre sí (Rubro → Marca →
Viscosidad, pág 113), no hacer un endpoint por LOV: un solo endpoint devuelve las ternas
(`id_rubro/rubro/id_marca/marca/...`) de las filas candidatas y el front deriva cada lista con
un `uniq` filtrando por las selecciones anteriores (al cambiar un nivel se resetean los
inferiores). Modelo: `pendientesPlanilla` (api.ts) + `CrearPlanillaDialog` en
`planilla-inventarios-view.tsx`.

### Imágenes en BLOB (modelos: `articulos-view`, `monedas-view`)

Tablas con imagen (`archivo_imagen BLOB` + `mime_type`). Dos caminos según el tamaño esperado:

- **Subir / editar:** el archivo se lee a base64 en el navegador (`FileReader`/`btoa` por chunks) y
  viaja como `imagen_base64` en el JSON del POST/PUT. El backend lo convierte a BLOB. Enviar `null`
  = no tocar la imagen (patrón de `monedas_detalle` y `articulos`).
- **Mostrar en un modal (una imagen):** el `OBTENER` (`GET tabla/:id`) devuelve `imagen_base64`; el
  front la pinta con `src={`data:${mime};base64,${b64}`}`. Bien para 1 imagen a la vez.
- **Thumbnail en una grilla (muchas):** el `LISTAR` **no** trae los blobs (solo un flag
  `tiene_imagen`); cada fila apunta a un endpoint **público** que sirve el BLOB directo:
  `<img src={urlImagenArticulo(id, codEmpresa)}>` → `GET articulos/:id/imagen`. Es público porque el
  navegador no manda `Authorization` en un `<img>`. Cliente: helper `urlImagenArticulo` en `api.ts`.
- **Proxy y binarios:** `src/routes/api/ords.$.ts` reenvía el body como `arrayBuffer()` (no
  `res.text()`, que corrompe binarios decodificándolos como UTF-8). Sirve igual para JSON e imágenes.
- **Click en la miniatura → imagen ampliada:** toda grilla/lista con thumbnail debe abrir
  `ArticuloImgModal` al tocarla (pedido del usuario para Punto de Venta y Artículos). La miniatura va
  envuelta en un `<button type="button">` con `aria-label`; si la fila entera ya es un botón (POS),
  **no se puede anidar**: hay que partir la fila en dos botones hermanos (miniatura = ver imagen,
  resto = acción de la fila). El fallback sin imagen queda no clickeable.
- **Dos fuentes de imagen — no confundirlas:** `ArticuloImgModal`/`imgArticuloUrl` tiran del módulo
  ORDS `paginaweb` (`/api/img/articulosimg/:id`), que solo tiene los artículos publicados en la web;
  `urlImagenArticulo(id, codEmpresa)` (api.ts) sirve el **BLOB de la tabla `ARTICULOS`** vía
  `articulos/:id/imagen` — es lo que muestra el APEX. Si una vista replica una página APEX con
  columna Imagen y sale "Sin imagen disponible", usar `urlImagenArticulo` (el modal acepta un prop
  `src` opcional para esto). Thumbnail inline 60x60 en la grilla + click para ampliar: modelo
  `precios-mayoristas-view` (`ImgCelda`, con fallback a ícono si el artículo no tiene imagen).
- **Subir foto como binario crudo (sin base64):** para fotos que se comprimen en el front (ej. la
  foto del conteo, pág 115), el cliente manda el `Blob` directo con `authFetch(..., { method:
  "PUT", headers: { "Content-Type": "image/jpeg" }, body: blob })` a un endpoint con bind `:body`
  BLOB (ver `db/GUIA_ENDPOINTS.md`, "Upload binario"). Modelo: `subirFotoInventario` (api.ts) +
  `planilla-inventarios-view.tsx`.
- **Cámara + compresión en el front:** botón "Tomar Foto" = `<input type="file" accept="image/*"
  capture="environment">` oculto; la imagen se redimensiona con canvas a 600px de ancho, JPEG
  calidad 0.7, y se rechaza si supera 100KB (réplica del JS de la pág 115 del APEX). Preview local
  con `URL.createObjectURL(blob)`. Modelo: `procesarArchivo` en `planilla-inventarios-view.tsx`.

## Sin caché: todo dato se consulta en el momento

**Regla del proyecto:** los datos vienen de sistemas externos (se crean/modifican desde otras
apps), así que **nunca** se sirve nada cacheado. Al abrir/refrescar una vista, la consulta va al
servidor. Esto ya está configurado globalmente en 3 niveles; al crear una página nueva **no hay
que hacer nada extra**, solo respetar el patrón:

1. **react-query (global):** `src/router.tsx` fija defaults `staleTime: 0`, `gcTime: 0`,
   `refetchOnMount/WindowFocus/Reconnect: "always"`. No pongas `staleTime` en `useQuery` (rompería
   la regla). Para refrescar tras una mutación igual conviene `qc.invalidateQueries`.
2. **HTTP (global):** `authFetch` (y `login`, `getMenuPaginas`) mandan `cache: "no-store"`. Toda
   función nueva que use `authFetch` ya queda cubierta. Si hacés un `fetch` directo (raro), agregá
   `cache: "no-store"`.
3. **Service Worker (`public/sw.js`):** NO cachea la API (rutas `/api/ords/`, `/api/img/`,
   `/ords/`, `oracleapex.com` pasan directo a la red) ni `apk-version.json` ni `.apk`. Estrategia:
   **network-first para HTML/navegaciones** (imprescindible: si el HTML fuera cache-first, tras
   un deploy los usuarios seguirían con el bundle viejo para siempre — pasó) y cache-first solo
   para assets con hash. Si cambiás `sw.js`, subí la constante `CACHE` (`lubrimesys-vN`) para
   forzar la purga en los clientes.
   - **El SW NO se registra en dev** (`__root.tsx`): en desarrollo cachea módulos de Vite
     (`/src/...`, deps `?v=hash`) y el WebSocket de HMR, que cambian al reiniciar el server; un SW
     viejo intercepta todo y sirve respuestas rotas (404 espurios, "Failed to fetch dynamically
     imported module", HMR con token `400`). Por eso, si `import.meta.env.DEV`, el efecto del
     `__root.tsx` **desregistra** cualquier SW residual, borra sus cachés y, si había uno
     controlando la página, **recarga una vez** para entrar limpio. En prod se registra normal.
     Síntoma de SW viejo pegado en un dispositivo (móvil incluido): `sw.js:NN Failed to fetch`.
     Fix manual una sola vez: DevTools → Application → Clear site data (unregister SW) + cerrar
     TODAS las pestañas del origen y reabrir con Ctrl+Shift+R.

4. **Excepción acotada: widgets del dashboard.** Las consultas del home (`cobros-hoy-chart`,
   `cobros-acreditar-card`, `cobros-tarjeta-view`, `ventas-dashboard-chart`) pasan
   `gcTime: GC_DASHBOARD` (`src/lib/cache-dashboard.ts`, 30 min). Al volver al home muestran
   **al instante** el último dato en memoria y `refetchOnMount: "always"` lo vuelve a pedir por
   debajo (sin spinner: usan `isLoading`, que solo es `true` sin dato previo). El dato se
   re-consulta igual cada vez; solo se evita el parpadeo. No se persiste (un F5 arranca vacío).
   - React Query usa el **mayor** `gcTime` de quienes observan una clave: si una página comparte
     la `queryKey` con el dashboard (ej. Cierre del Día con `["cierre-dia", 24]`), también abre
     mostrando ese dato un instante mientras refresca. Es aceptable; no extender la excepción a
     otras vistas sin pedirlo.

## Qué NO poner en una `queryKey` (rendimiento)

"Sin caché" significa que **cada consulta va al servidor**: no hay red de seguridad si la
disparás de más. Por eso la `queryKey` define *cuándo se vuelve a consultar*, y meter ahí un
valor que cambia tecla a tecla convierte cada pulsación en un viaje a Oracle.

- **Nunca** metas en la `queryKey` un estado que el usuario **tipea** (texto libre, un monto,
  una fecha escrita a mano) si el endpoint es caro.
- **Sí** está bien un `<select>`, un `type="date"` o un id elegido de una LOV: cambian una vez
  por selección, no por carácter.
- Si el valor solo transforma datos que **ya tenés** (un %, un orden, un filtro de texto),
  resolvelo en el front con `useMemo`; no vuelvas a pedir el dataset.
- Si de verdad hace falta consultar con algo que se tipea, esperá a que el valor esté
  **completo** antes de disparar (`enabled`), en vez de consultar con valores a medio escribir.

**Caso real (POS, pág 39):** `descuento` estaba en la `queryKey` de `pos/articulos`, un
endpoint que recalcula el stock sumando todo el historial de compras y ventas: **12,5 s en frío**
(451 artículos, 103 KB — el tiempo es query, no datos). Cada tecla en "% Descuento" relanzaba esa
consulta entera. Se sacó de la `queryKey` y el descuento manual se aplica en el front, que es
aritmética pura sobre `precio_venta` (`precio_venta * (1 - d/100)`, redondeado: el guaraní no
tiene decimales y ese precio va a la factura). Verificado contra Oracle: 451/451 precios idénticos.
**Ojo:** con descuento 0 el backend aplica `FN_PORC_DESCUENTO` (descuento automático por precio
y rubro), que vive **solo en la base** — ahí se respeta `precio_con_descuento` tal como vino y
no se recalcula nada en el front.

**Caso real (Planilla de inventarios, pág 112):** la fecha se tipea como `dd/mm/yyyy` en un input
de texto y estaba en la `queryKey`, así que escribirla lanzaba ~10 consultas, casi todas con
fechas inválidas ("2", "25/", "25/0"…). Ahora solo consulta cuando la fecha está completa
(`enabled: open && (fechaCompleta || !fecha.trim())`).

## El componente (`src/components/marcas-view.tsx` — modelo)

- **react-query** para todo el estado servidor:
  - `useQuery({ queryKey: ["tabla", codEmpresa], queryFn, retry: false })` para listar.
  - `useMutation` + `qc.invalidateQueries({ queryKey: ["tabla"] })` en `onSuccess`.
  - **`onError` OBLIGATORIO en toda mutación.** Sin él, un 409/500/404 del backend queda mudo: el
    diálogo de confirmación sigue abierto y el usuario reporta "el botón no hace nada" (pasó con
    eliminar venta, línea y cobro en la pág 60). Mínimo:
    `onError: (e) => toast.error(e instanceof Error ? e.message : "No se pudo eliminar")`.
  - Invalidar **todas** las queries afectadas: si borrar una línea cambia el total de la cabecera,
    invalidar también la query de la grilla, no solo la del detalle.
  - **No** agregar `staleTime` (la regla global es 0; ver "Sin caché").
- **Ordenamiento en el front:** ordenar el array del query antes de render, no en el back.
  Ej. marcas: `.sort((a, b) => b.id_marca - a.id_marca)`. El `ORDER BY` del paquete es
  solo un default.
- **Filtro** local sobre los datos ya cargados (sin re-fetch).
- Modal único con estados `create | edit | view | closed`; el form sincroniza sus inputs
  al abrir comparando una `key` (`mode:id`) contra la anterior.
- Errores: `catch` → estado `error` mostrado en el modal / `isError` en la tabla.

## DataTable reutilizable (`src/components/ui/data-table.tsx`)

Grilla genérica estilo Interactive Report de APEX. **Usarla en toda grilla nueva** (modelos:
`rubros-view`, `personas-view`, `empresas-view`, `iva-view`, `unidades-medidas-view`). Da, sin
reimplementar: **ordenar por columna** (click en header, 3 estados: asc → desc → sin orden),
**search global**, **filtro por columna** (ícono embudo, "contiene"), **mostrar/ocultar columnas**,
**densidad compacta**, **export a Excel** (prop `exportName`) y un contador "N de M".

Uso:
```tsx
const COLUMNAS: Column<Fila>[] = [
  { key: "id", header: "ID", num: true, accessor: (r) => r.id,
    render: (r) => <Badge>{r.id}</Badge>, className: "w-16" },
  { key: "nombre", header: "Nombre", accessor: (r) => r.nombre, hideable: false },
];
<DataTable
  columns={COLUMNAS}
  rows={filas}                       // datos crudos; el filtrado/orden es interno
  getRowId={(r) => r.id}
  initialSort={{ key: "nombre", dir: "asc" }}
  exportName="rubros"                          // muestra botón "Excel"; sin esta prop no aparece
  actions={(r) => <BotonesAccion row={r} />}   // slot columna Acciones (ver/editar/borrar)
/>
```
Notas de `Column<T>`:
- `accessor` = valor crudo para ordenar/filtrar/search (texto o número). Sin `accessor` la columna
  no ordena ni filtra (útil para columnas de solo-render). **Dato faltante: devolver `null`, no
  `""` ni `0`.** Con `null` la celda muestra "—", el Excel queda en blanco y al ordenar va al
  final; con `?? 0` el Excel dice 0 (un costo que no existe) y con `?? ""` queda primero al
  ordenar. Modelo: Rubro y costos de `existencia-articulos-view`.
- `render` = celda a mostrar; si falta, usa el `accessor` (null/"" → "—").
- `num: true` alinea a la derecha y ordena numéricamente.
- `sortable`/`filterable`/`hideable` = `false` para desactivar por columna (la columna principal
  suele ir `hideable: false`).
- `footer: (rows) => ReactNode` = **fila de totales al pie** (el "sum on break" de APEX). Recibe las
  filas visibles ya filtradas/ordenadas. Si **ninguna** columna define `footer`, no se muestra el pie.
  Sumar sobre las filas: `footer: (rows) => fmtNum(rows.reduce((a, r) => a + (r.total ?? 0), 0))`.
  Poner `footer: () => "Total"` en la primera columna como etiqueta. Modelo: `conteo-efectivo-view.tsx`.
- El componente **no** hace fetch: recibe el array ya traído (regla "sin caché" intacta).
- **Dibuja de a 50 filas** (`PASO_FILAS`) con botones "Mostrar 50 más" / "Mostrar todos": con
  miles de filas (Inventario: 3.400) dibujarlas todas trababa la pantalla. Es solo de dibujo:
  search, filtros, orden, totales del pie y Excel usan **todas** las filas, y los endpoints no
  cambian. Cambiar búsqueda/filtro/orden vuelve a las primeras 50; un refetch no. Además dibuja
  **solo** la tabla (escritorio) **o** las tarjetas (móvil `< md`), no las dos ocultando una.
- **Búsqueda flexible** (`src/lib/busqueda.ts`: `tokensBusqueda` + `coincide`): palabras en
  cualquier orden, sin tildes ni mayúsculas, con o sin separadores. Es la misma regla para el
  search del DataTable, los buscadores de `ui/` y los buscadores propios de las vistas: usarla
  siempre en vez de `includes`. Si la vista ya tiene buscador propio, `globalSearch={false}`
  (nunca dos buscadores en la misma pantalla).
- `cargando`: pasar `isLoading` de la query; muestra esqueleto en vez de "Sin registros"
  mientras no hay datos. Sin filas por la búsqueda/filtros muestra "Nada coincide" + Limpiar.
- `principal`: key de la columna título de la tarjeta móvil (default: primera
  `hideable: false`). En móvil hay un selector "Ordenar por".
- Errores: `src/router.tsx` tiene un `MutationCache` que avisa con toast si una mutación
  **no** tiene `onError` propio (red de seguridad; la regla de `onError` sigue valiendo).
- El search/filtro reemplaza al `<Input>` manual: quitar el estado `filtro` local de la vista.
- **Export Excel** (`exportName`): exporta las columnas **visibles** con `accessor` y las filas
  **ya filtradas/ordenadas** (lo que se ve en pantalla), reusando `exportarExcel` de
  `src/lib/export.ts`. Sin `exportName` no se muestra el botón.
- **Export PDF** (prop opcional `exportPdf={{ titulo, subtitulo?, pie? }}`): botón "PDF" con las
  **mismas** filas y columnas que el Excel, vía `exportarPdf` (logo, título, `compress`, pestaña
  nueva). Se resuelve dentro del DataTable porque la búsqueda, los filtros por columna y el orden
  son internos: un PDF armado en la vista no los vería. `subtitulo` lleva los filtros propios de la
  vista (la fecha se agrega sola); `pie: (rows, cols) => string[]` arma los totales en el orden de
  `cols` (las columnas visibles, así una restringida oculta no aparece). Los números salen con
  separador de miles, salvo las columnas cuya `key` empieza con `id_`. Sin la prop no aparece.
  Modelo: `existencia-articulos-view` (2026-12-15).
- **Columna condicional** (ocultarla según un filtro): armar `columns` con un spread condicional;
  el Excel la sigue solo, sin código aparte. Si esa columna tenía orden o filtro activo, se
  ignoran mientras no está y vuelven con ella (también el `initialSort`). Modelo: en
  `existencia-articulos-view`, Rubro se oculta con exactamente un rubro incluido (con varios, o en
  modo Excluir, sirve para distinguirlos) y también si la BD todavía no manda el campo; la grilla
  arranca ordenada por Rubro y, sin esa columna, queda el orden del servidor.

## Responsive: escala fluida + Web/Mobile (regla del proyecto)

Requisito explícito del usuario: la app tiene que verse bien en **1920×1080 y 1366×768**
(el problema original era que en 1366 los campos, botones y espacios se veían enormes) y
tener una experiencia **móvil propia**, no una versión encogida del escritorio.
**Prohibido resolverlo con `zoom` global.**

### Dónde se centraliza: `src/styles.css`

Los tamaños de control y los espaciados del layout viven en **variables CSS** (un solo
lugar). Los componentes de `ui/` las consumen, así que cambiar un valor ahí reescala toda
la app sin tocar ninguna vista:

| Variable | Para qué |
|---|---|
| `--ui-font`, `--ui-font-sm`, `--ui-font-lg` | tipografía de UI |
| `--field-font` | fuente de los campos (16px en móvil: evita el zoom de iOS) |
| `--control-h`, `--control-h-sm`, `--control-h-lg`, `--control-px` | alto/padding de input, button y triggers |
| `--panel-p`, `--panel-gap` | padding y separación de paneles |
| `--cell-px`, `--cell-py` | celdas de tabla |
| `--topbar-h`, `--sidebar-w` | shell (`home.tsx`) |

Tres regímenes, no un escalado único:

1. **Escritorio (default):** `clamp()` entre 1280 y 1920px → controles ~32px en 1366 y
   ~36px en 1920.
2. **Notebook chico / tablet (`<1024px`):** valores fijos del extremo compacto.
3. **Móvil (`<640px`):** al revés de lo intuitivo, los controles **crecen** a 44px (área
   táctil) y los campos usan 16px de fuente.

Uso desde JSX con arbitrary values de Tailwind v4 (verificados en el CSS compilado):
`h-[var(--control-h)]`, `px-[var(--control-px)]`, `p-[var(--panel-p)]`,
`text-[length:var(--ui-font)]`.

- **No** vuelvas a poner `h-9`/`h-10`/`text-sm`/`p-4 sm:p-6 lg:p-8` fijos en los
  componentes de `ui/` ni en el shell: usá las variables.
- En una vista puntual sí podés usar utilidades normales; lo que no se hace es
  redefinir la escala.

### Mobile: qué ya es automático

- **`DataTable` cambia de forma solo:** tabla en `md:` y **tarjetas** en móvil (una por
  fila, columna principal como título y el resto como pares etiqueta/valor, más los
  totales al pie). Ya no hace falta el doble render manual "tarjetas + grilla" de
  `ventas-articulos-view`. La columna principal es la primera con `hideable: false`
  (marcá siempre una).
- Los botones de acción de la fila se agrandan a 40px dentro de la tarjeta móvil.
- **`DialogContent`** ya trae `max-h-[90dvh] overflow-y-auto` y deja margen lateral en
  móvil: no hace falta repetirlo en cada modal.

### Qué sigue siendo responsabilidad de la vista

- Pares de campos en un modal: `grid-cols-1 gap-3 sm:grid-cols-2` (nunca `grid-cols-2` a
  secas, que en 360px queda ilegible). Modelo: `compras-pagos-view`.
- Layouts propios: unidades relativas y `minmax(0,1fr)`, nunca anchos fijos mayores al
  viewport.
- El `<main>` del shell lleva `min-w-0` (ver "Gotchas de UI").
- Gráficos: `ResponsiveContainer` (o el `Lienzo` de `evolucion-precios` si el gráfico también
  va al PDF, ver "Reporte con gráficos").

## Reglas transversales (obligatorias en toda vista nueva)

- **Montos con separador de miles — SIEMPRE.** Todo campo de monto/importe/precio/total/cantidad
  grande lleva separador de miles (es-PY), tanto al mostrar como al editar.
  - **Mostrar** (grillas, campos readonly, reportes): `Intl.NumberFormat("es-PY", { maximumFractionDigits: 0 })`
    para guaraníes. Ver `fmtNum`/`fmtMonto` en las vistas.
  - **Editar**: NO usar `<input type="number">` (no admite separador). Usar el componente
    **`src/components/ui/input-monto.tsx`** (`InputMonto`): input de texto con miles en vivo, trabaja
    con `value: number | null` + `onValueChange`, prop `maxDecimals` (0 = guaraníes). Modelos:
    `suba-precios-view`, `compras-pagos-view`, `descuentos-escalonados-view`, `conteo-efectivo-view`.
  - Porcentajes, nro de recibo e IDs **no** son montos: pueden seguir como `type="number"`.
- **Botón "Limpiar" en toda vista con filtros.** Si la vista tiene filtros propios (facetas, checkboxes,
  fecha, search fuera de la grilla), agregar un botón **"Limpiar"** (ícono `X`) que resetee todos los
  filtros; mostrarlo solo si hay alguno activo. Etiqueta "Limpiar" (no "Restablecer" aunque el APEX
  diga eso). Modelos: `post-venta-view`, `suba-precios-view`, `conteo-efectivo-view`. (El `DataTable`
  ya trae su propio "Limpiar" para search/filtros de columna.)
- **Permisos por usuario (app_user).** Cuando el APEX restringe por usuario (ej. solo `JOSEG` ve
  ciertos datos/campos), replicarlo: el front lee `getSesion().app_user` (viene en MAYÚSCULAS) y el
  backend recibe `app_user` como query param para decidir el filtro/visibilidad. Modelo: `conteo-efectivo`
  (JOSEG filtra por fecha y ve el panel de totales; el resto solo ve el día de hoy, sin panel);
  `existencia-articulos-view` (columnas de costo solo para JOSEG).
  - **Columnas ocultas por `fn_verifica_campo` (flag `ver_campos`):** el permiso **no es "JOSEG"**,
    es el flag `ROLES_PAGINAS.ver_campos` que se administra en la pág 37 — quien lo tenga ve las
    columnas. El backend decide y **no manda los campos**; el front los declara opcionales y quita
    la columna entera. Patrón (modelo `ventas-articulos-view`, pág 54): marcar las columnas con
    `restringida: true` en el array `COLUMNAS` y derivar las visibles con
    `COLUMNAS.filter((c) => veCampos || !c.restringida)`.
  - **Al derivar las columnas, hay que recorrer la lista filtrada en TODOS lados**, no solo en el
    `<thead>`: cuerpo, **fila de totales**, tarjetas de móvil y los **exports a Excel/PDF**. Si el
    pie o el export siguen mapeando el array completo, las celdas se desalinean y el dato
    restringido reaparece en el archivo descargado. Derivar el pie de la misma lista
    (`filaTotales(t, columnas)`) hace que el total de una columna oculta desaparezca solo.
  - **Ojo con lo que se usa de `key`:** la pág 54 usaba `id_factura` como key de fila y esa
    columna es restringida (llega `undefined`): pasar a un campo siempre presente (`id_articulo`).
- **Fechas — SIEMPRE `dd/mm/yyyy`.** El backend devuelve fechas como `YYYY-MM-DD` (ISO); en el front
  convertir con un helper `fmtFecha` (`iso.split("-")` → `${d}/${m}/${y}`). NO mostrar un campo de
  fecha de texto libre de la vista Oracle sin normalizar (puede venir en cualquier formato); usar
  siempre la columna ISO + `fmtFecha`. Modelos: `compras-articulos-view`, `ficha-articulos-view`.
- **Facetas — componente compartido `src/components/ui/faceta.tsx`.** Toda vista con búsqueda
  facetada usa `<Faceta>` (look de Pedidos de Artículos: título simple, checkbox muted con hover,
  conteo `(N)`, "Mostrar todo/menos" con límite 8, sin caja). NO crear un `Faceta` local con borde.
  Props: `titulo`, `valores: {valor,n}[]`, `seleccion: Set<string>`, `onToggle` y, opcional,
  `etiqueta: (valor) => string`, que cambia **solo el texto visible** (el filtro sigue usando el
  valor crudo). Para campos `S`/`N`: `etiqueta={etiquetaSiNo}` de `@/lib/utils`; nunca mostrar la
  letra. Sidebar en `<aside className="space-y-5">`. Modelos: `existencia-articulos-view`,
  `compras-articulos-view`, `ficha-articulos-view`, `articulos-sin-barra-view`.
  - **Incluir / Excluir** (cuando hace falta sacar algunos valores en vez de elegir unos pocos): se
    resuelve en la vista, sin tocar `<Faceta>`: un estado booleano, dos `Button` con `aria-pressed`
    encima de la faceta y la condición `sel.has(valor) === excluir` en el filtro. Sin nada marcado
    no filtra; «Limpiar» vuelve a Incluir; los conteos `(N)` no cambian. Modelo: Rubro en
    `existencia-articulos-view` (2026-12-15).
- **`es_activo` no es "artículo habilitado":** `S` = bien de uso, `N` = mercadería de venta (ver
  `db/GUIA_ENDPOINTS.md`). En un filtro nuevo, titularlo **¿Bien de uso?**. Lo que dice si está
  habilitado es `estado`.
- **Ningún dato de la cabecera queda invisible.** Si el modal de edición solo permite tocar algunos
  campos (porque el back solo actualiza esos), los demás **no se omiten**: van como texto de solo
  lectura. Dos piezas, modelo `compras-view.tsx`:
  - Un **modal "Ver"** (ícono `Eye` en la columna de acciones y botón dentro del detalle) con la
    cabecera completa, armado con un helper local `CampoVer` (`label` + valor, `—` si es nulo).
  - Un bloque `bg-muted/30` **dentro del modal de edición** con esos mismos campos no editables
    (serie, timbrado, moneda, tipo de cambio, comprador).
  - Para las descripciones de FK, preferir el campo del JOIN (`desc_condicion`, `nombre_comprador`)
    y dejar la LOV como respaldo (`item.desc_condicion ?? lov.find(...)?.descripcion`): así la
    pantalla no se rompe si la BD todavía no tiene la versión nueva del paquete.
  - Cuidado con los **stubs**: tras "Nueva compra" el item solo tiene `id_factura`, no hay cabecera
    que mostrar → condicionar el botón (`item?.cod_persona != null`).
- **Alta encadenada en modales de detalle.** En un maestro-detalle se cargan varias líneas seguidas,
  así que al **dar de alta** el modal **no se cierra**: llama a `onSavedKeepOpen()` (invalida las
  queries del detalle **y las del maestro** — el total de la cabecera cambia), limpia los campos,
  resetea el `lastKey` del sync del form y devuelve el foco al primer input para el siguiente
  artículo. En **edición** sí se cierra (`onSaved()`, comportamiento de siempre). Modelo:
  `LineaDialog` en `compras-view.tsx`. Los `DialogContent` de formularios largos llevan
  `max-h-[90dvh] overflow-y-auto` para no cortarse en móvil.

## Reporte facetado con carga incremental por mes

Para reportes de solo lectura con muchos registros y fecha (modelos: `compras-articulos-view`,
`ficha-articulos-view`): el endpoint trae **todo el dataset** (ver `db/GUIA_ENDPOINTS.md`, "Reporte
facetado"); el front muestra al inicio solo el **último mes con datos** y un botón **"Mostrar más"**
que agrega un mes hacia atrás. Se deriva la lista de meses (`yyyy-mm`) del dataset, se toma una
ventana de los N más recientes (`mesesVisibles`), y las facetas/búsqueda/total operan sobre esa
ventana (no sobre todo el histórico). El botón se oculta cuando ya se muestran todos los meses.

## Filtro binario Si/No (botones)

Para un facet de dos valores (S/N, Si/No) va un par de **botones toggle horizontales** en vez de
la lista de checkboxes: `variant={sel===v ? "default":"outline"}`, single-select (reclic
deselecciona a `null`). Modelos: `compras-vs-ventas-view` (¿Activos/Gastos?),
`saldos-proveedores-view` (¿Saldo?), `consulta-inventarios-view` (¿Con diferencia?/¿Cerrado?/
¿Es activo?). Facetas con muchos valores (Rubro, Marca, Proveedor) siguen usando `ui/faceta`.

**Faceta derivada (estados calculados en el front).** Cuando la faceta no es un campo sino un
estado que se deduce de uno o más campos ("Con stock / Sin stock", "Costo subió / bajó / …"), va
una función `estadoX(r)` que devuelve la etiqueta y una constante `ESTADOS_X` con el **orden
fijo** de las opciones (lo accionable primero, no alfabético); los valores de la faceta se arman
como `ESTADOS_X.filter((e) => conteo.has(e))`. La misma `estadoX` filtra y cuenta, así que nunca
difieren. Definir en el comentario qué pasa con los bordes (en Stock, el negativo cuenta como
"Sin stock"). Modelo: `suba-precios-view` (`estadoStock`, `estadoCosto`). Si son exactamente dos
valores opuestos y en la vista no hay otras facetas con checkbox, considerar los botones toggle de arriba.

`ui/faceta` acepta `limite` (default 8) para cuántas opciones mostrar antes de "Mostrar todo", y
pone los **seleccionados primero** (así el valor elegido no se esconde al colapsar). Para ocultar
el conteo `(N)` de una faceta, pasar `n: 0` en sus valores.

**Facetas SIN conteo (regla del proyecto):** en toda vista nueva las facetas van **sin** el
conteo `(N)` — construir los valores con `.map((valor) => ({ valor, n: 0 }))` (basta un Set de
valores, no hace falta contar). Pedido explícito del usuario, varias veces. No copiar el patrón
con conteo de vistas viejas (`articulos-sin-barra-view`). Modelos: `precios-mayoristas-view`,
`articulos-no-inventariados-view`, `evolucion-precios` (ordena las opciones por actividad pero
sin mostrar el número).

## Punto de Venta (POS, pág 39) — carrito en React

El POS (`punto-venta-view.tsx`) reemplaza el flujo de 4 páginas APEX (39/40/45/47) con
`apex_collections` por **una vista con estado React**: panel de artículos (facetas Marca/Rubro +
búsqueda + lector de código de barra + % descuento + imagen con `imgArticuloUrl`) a la izquierda y
**carrito** (array en `useState`, cantidad ±, total) a la derecha. Al facturar, un modal reúne los
datos de la factura (cliente con `BuscadorSelect`, vendedor, serie/talonario) y **cobros múltiples**,
y manda **todo junto** a `pos/registrar` (un POST atómico; ver `db/GUIA_ENDPOINTS.md`, "POST con body
JSON complejo"). Descuento, rubro, marca y búsqueda se resuelven **en el front**.

- **El % de descuento NO se manda al endpoint** (`pos/articulos` se pide una sola vez, sin
  `descuento`). Recalcularlo en Oracle rehace la suma de stock sobre todo el historial de compras
  y ventas (12,5 s en frío) y, estando en la `queryKey`, cada tecla relanzaba esa consulta. El
  descuento manual (> 0) se aplica en un `useMemo`: `Math.round(precio_venta * (1 - d/100))`
  —redondeado porque el guaraní no tiene decimales y ese precio va al carrito y a la factura—.
  Con descuento **0** se respeta `precio_con_descuento` tal como vino: ahí el backend aplicó
  `FN_PORC_DESCUENTO` (descuento automático por precio y rubro), lógica que vive solo en la base
  y **no** se replica en el front. Ver "Qué NO poner en una `queryKey`".
- **Stock:** el filtro de artículos con existencia es del SQL, no del front
  (`db/punto_venta_sql.sql`, CTE `articulos_con_stock`): entran los que tienen existencia > 0
  **o** son del rubro 30, sobre artículos con `estado='A'` y `es_activo='N'`. El endpoint no
  devuelve la cantidad disponible, así que la pantalla **no** limita la cantidad que se agrega al
  carrito contra el stock.
- **Cobros y vuelto (efectivo):** en efectivo el cajero ingresa lo **recibido**; se imputa a la venta
  el `min(recibido, restante)` (el `total` del cobro nunca supera el total de la venta), y el excedente
  es el **vuelto** (`recibido − restante`). Se guardan los tres campos: `total` (imputado),
  `efectivo_recibido` y `efectivo_vuelto`. Formas bancarias usan monto + banco + nro transacción.
- **Control del total según cantidad de cobros:** con **una sola** forma de cobro NO se controla que
  cuadre el total (el efectivo puede ser mayor → vuelto). Solo cuando hay **varias** formas se valida
  que la suma de cobros iguale el total. La suma imputada **nunca** puede superar el total de la venta.
- **Validaciones (todas en el front, `onSubmit`):** cabecera (cliente, vendedor, talonario),
  detalle (≥1 artículo, cantidad y precio > 0, total > 0) y cobros (≥1 forma; suma ≤ total; con varias,
  suma == total). El backend `pos/registrar` **no valida negocio**, solo inserta.
- **Buscador de cliente (`BuscadorSelect` + `buscarPersonas`):** el endpoint `personas/buscar` da
  **400** si se le manda `q=` vacío; el cliente **omite** el param `q` cuando no hay texto (así al
  abrir trae los primeros 30). Ver "Gotcha del buscador" abajo.
- **Responsivo (móvil):** el carrito lateral se oculta (`hidden lg:flex`) y aparece un **botón flotante
  (FAB)** abajo-derecha con total + contador que abre el carrito en un modal; el contenido del carrito
  (`carritoContenido`) se comparte entre la columna desktop y el modal móvil.

> **Gotcha del buscador (`BuscadorSelect`), solo para los `*/buscar` legado que todavía reciben
> `q`:** esos endpoints rechazan `q=` vacío y la lista "no aparece" (400 en la primera llamada al
> abrir). El cliente debe construir el `URLSearchParams` **sin** `q` cuando está vacío:
> `if (q.trim()) params.set("q", q.trim())`. En LOVs nuevas el problema no existe: **no se manda
> `q` nunca** (lista completa + filtro en el front, ver la REGLA). De hecho mandarlo está roto para
> texto con espacios — `URLSearchParams` los codifica como `+` y `UTL_URL.UNESCAPE` no los
> revierte.

## Dataset con grano mixto: qué se suma y qué no

Cuando un endpoint devuelve el producto de dos granos —en Pedidos de Artículos (pág 63), una fila
por **(OEM, proveedor)**— las columnas **no** tienen todas el mismo grano, y agrupar en el front
sumando todo multiplica los números:

| Campo | Grano | Al agrupar |
|---|---|---|
| `compras` | del proveedor (distinto en cada fila) | sumar **por fila** |
| `ventas_articulo`, `existencia_articulo` | del artículo | sumar **por artículo distinto** |
| `ventas`, `existencia` | del OEM (el MISMO valor repetido en cada fila) | no sumar: solo respaldo |

Modelo: `sumaPorArticulo()` + `armarGrupo()` en `pedidos-articulos-view.tsx`.

**La regla que ordena todo esto: agregar desde el grano MÁS FINO, no desde el total.** Es tentador
tomar el valor del OEM (viene listo, repetido en cada fila) con un `max`. Funciona mientras no se
filtre; en cuanto una faceta acota el grupo, ese valor queda entero mientras las otras columnas se
acotan, y la fila deja de cerrar consigo misma. Pedir al backend el mismo cálculo un nivel más
abajo (`ventas_oem` → `ventas_art`, `existencias_totales` → `existencia_art`) lo resuelve: como
la suma sobre **todos** los artículos del OEM da exactamente el total del OEM, sin filtro no
cambia nada y con filtro queda acotado solo.

- **Sumar por clave distinta, no por fila.** Un artículo que se le compra a dos proveedores viene
  en **dos filas con el mismo `id_articulo`**: sumarlas lo cuenta dos veces. `sumaPorArticulo`
  mete los valores en un `Map` por `id_articulo` y recién después suma.
- **Marcar el grano en el tipo.** En `api.ts` cada campo lleva un comentario que dice de qué es
  y cómo se agrega: es lo único que impide que el próximo cambio lo sume mal.
- **Dejar respaldo para una BD desactualizada.** Los campos por artículo son opcionales (el
  paquete viejo no los manda): si no vino ninguno se cae al valor del OEM, así la pantalla no
  muestra ceros mientras el `.sql` no se re-ejecutó.
- **Lo que se saca de la grilla tiene que seguir siendo buscable.** Al reemplazar la columna
  Artículo por Rubro, la búsqueda pasó a mirar igual las descripciones de todos los artículos del
  grupo; si no, un artículo se vuelve inencontrable por nombre (misma idea que la regla de LOVs:
  lo que se muestra es lo que se busca, y acá lo que se muestra dejó de incluirlo).
- **Etiqueta según el grano del grupo.** La columna "Rubro / Artículo" muestra el **artículo**
  cuando el grupo tiene un solo proveedor y el **rubro** cuando tiene varios: con un proveedor no
  hay ambigüedad y el nombre dice mucho más; con varios, el rubro es la única etiqueta común.
  Cuando una columna cambia de contenido así, `valor` y `sort` tienen que salir de **la misma
  función** (`etiquetaPrincipal`), o la grilla ordena por algo distinto de lo que se ve.
- **Facetas de grupo vs. facetas de fila.** En Falta y Rubro son del OEM (un valor por grupo).
  **Proveedor y Marca son de fila**: cada línea (artículo + proveedor) tiene la suya y un OEM
  junta varias (la marca es del artículo: SAKURA y VIC del mismo filtro). Las de fila se declaran
  en `CAMPO_FILA` (clave → cómo leer el valor de una fila) y al contar opciones se pasa por un
  `Set` para no contar dos veces el mismo valor dentro del mismo grupo.
- **Las facetas de fila ACOTAN el grupo, no solo eligen cuáles se muestran.** Si el usuario ya
  dijo qué proveedor o marca mira, el grupo se re-arma con las filas que cumplen (`acotar`)
  llamando a la MISMA función que lo armó (`armarGrupo`). Por eso no hay código aparte para el
  filtrado: con un proveedor la etiqueta pasa a mostrar el artículo, desaparece el badge
  "N prov." y las tres magnitudes se recalculan sobre lo que quedó. Detalles de orden:
  - **Primero se acota, después se evalúa.** `acotar` devuelve `null` si no queda ninguna fila
    (el OEM no pasa); sobre el grupo acotado se evalúan las facetas de grupo y el texto.
  - **Con varias facetas de fila, la MISMA fila tiene que cumplir todas.** Un OEM con la marca X
    de un proveedor A y la Y de otro B no pasa con "marca X + proveedor B". Evaluar cada faceta
    con `some()` por separado sobre el grupo completo lo dejaría pasar con una fila que no existe.
  - El **texto** se evalúa sobre el grupo **ya acotado**: con un proveedor filtrado, buscar el
    artículo de otro proveedor del mismo OEM no debe traer la fila.
  - Las **opciones** de cada faceta se cuentan sobre el grupo acotado por las **otras** facetas de
    fila (`acotar(g, facetas, f.clave)`): con un proveedor tildado, Marca muestra solo las marcas
    que trae ese proveedor, y viceversa. Excluir la propia evita que la faceta se auto-reduzca a lo
    ya tildado.
  - **Acotar todo o nada.** Si una columna queda acotada y las de al lado no, los números de la
    fila se contradicen entre sí y es peor que no filtrar. Cuando el filtro cambia lo que muestran
    las columnas, **decirlo en pantalla**: acá el subtítulo avisa "existencia, ventas y compras
    acotadas a los artículos filtrados".
- **Faceta que depende de un campo nuevo del backend: ocultarla hasta que llegue.** `marca` es
  opcional en el tipo; mientras la BD tenga el endpoint viejo ningún registro la trae y la faceta
  no se muestra (`facetasVisibles`), en vez de quedar en "Sin opciones" como un filtro roto. Ojo:
  `APEX_JSON.WRITE` **omite** las claves con valor nulo, así que "no vino el campo" y "vino nulo"
  se ven igual en el front; el chequeo es "algún registro lo trae" (`some((r) => r.marca)`).

## Asistente (`src/components/asistente.tsx`, `src/lib/asistente.ts`)

Puesta en marcha y qué tocar según el cambio: README, "Asistente: puesta en marcha". Reglas fijas:
solo lectura y nunca mostrar nombres de la base.

**Manual:** `README.md?raw` no es el README entero: el plugin de `vite.config.ts` lo pasa por
`manualParaAsistente` (`src/lib/manual-asistente.ts`) y deja solo "Páginas implementadas" sin
nombres técnicos. Consecuencias al documentar una pantalla ahí:

- Los nombres técnicos van **entre comillas invertidas**, para que se borren; lo que quede tiene
  que seguir leyéndose bien sin ellos ("El rubro sale de `V_X`; mientras..." queda "sale de;
  mientras..."). Detalles técnicos que no le sirven al usuario, mejor en `db/GUIA_ENDPOINTS.md`
  o en "Reglas que no se reabren", que no llegan al manual.
- Código en línea con espacios y sin símbolos técnicos se toma como **texto de pantalla** y queda
  (`Nueva marca`).
- Para ver cómo queda: importar `manualParaAsistente` en un script de node (node 24 corre `.ts`)
  y pasarle el README.

**Botón movible:** arrastre con pointer events, para mouse y dedo con el mismo código.

- `touch-none` en el botón: sin eso el navegador toma el gesto como scroll y cancela el arrastre.
- `setPointerCapture`: el arrastre sigue aunque el puntero se adelante y salga del botón.
- Menos de 6 px de movimiento (`UMBRAL_ARRASTRE`) es un toque y abre el chat; si no, un dedo que
  tiembla no podría abrirlo nunca.
- El `click` que llega al soltar un arrastre se ignora, y esa marca se **limpia en cada
  `pointerdown`**: un arrastre con el dedo puede no disparar `click`, y sin limpiarla se comería
  el toque siguiente.
- El estado vive en `Asistente` y no en el botón: en escritorio el botón se desmonta con el chat
  abierto y al cerrarlo tiene que volver al mismo lugar.
- `limitar()` lo mantiene entero dentro de la ventana, al arrastrar, al leer lo guardado y en
  cada `resize` (girar el celular). Sin posición guardada queda en la esquina por CSS.
- La posición va a `localStorage` (`asistente_boton_pos`), por dispositivo. No es un dato del
  negocio, así que no choca con "Sin caché". Lectura y escritura con `try/catch`.
- **Al probar:** en Chrome headless los toques simulados por CDP llegan como `pointerdown` y
  `pointerup` pero no generan `click`, ni en un botón común. El arrastre se puede probar así; que
  un toque abra el chat, en un celular real.

## Reporte con gráficos (modelo: `evolucion-precios.tsx`)

Pestaña "Evolución" de Precios de Ventas (pág 34). Lo que sirve para cualquier reporte con
gráficos:

- **Calcular en el front cuando el dataset ya está.** No tiene endpoint propio: reusa
  `listarPreciosVentas` (~2000 filas) con la **misma `queryKey`** que la grilla, así cambiar de
  pestaña no vuelve a pedir nada. El `LAG()` (precio anterior, variación, días) se calcula
  **sobre el historial entero y recién después se filtra el período**: si se filtrara antes, el
  primer cambio del período quedaría sin precio anterior.
- **Precios con línea escalonada** (`type="stepAfter"`): un precio rige hasta el cambio
  siguiente; una línea inclinada inventaría subas graduales que no existieron. La serie arranca
  con el precio vigente al inicio del período y se estira hasta hoy (`serieArticulo`).
- **Un solo eje Y, nunca dos.** Si hay dos medidas de la misma unidad (precio y costo, ambos en
  Gs.) van en el mismo eje.
- **Color = entidad, trazo = medida.** Al comparar artículos, cada uno tiene su color y dentro de
  ese color la venta va con línea llena y el costo con punteada (`strokeDasharray="5 4"`). Un
  color por línea no escala: 8 artículos × 2 medidas serían 16 colores indistinguibles. La
  leyenda lleva una clave neutra del trazo ("— Precio venta · - - Costo") y un renglón por
  artículo con su color y sus valores finales.
- **Colores categóricos: orden fijo y siguen a la entidad.** `--viz-serie-1..8` es la paleta
  validada (daltonismo, contraste) de la skill dataviz, en claro y oscuro; si se cambia, volver a
  validarla con su `scripts/validate_palette.js`. Cada artículo toma el **primer slot libre al
  elegirlo** y lo guarda (`{ id, slot }`): quitar uno no repinta a los demás. Máximo 8 (uno por
  color); un 9.º color no se inventa.
- **Tooltip compartido = un solo dataset.** Para que al pasar el mouse se vean todas las series
  en la misma fecha, se arma **una** tabla con una columna por serie (`v<id>`, `k<id>`) y el valor
  vigente en cada fecha (`armarComparacion`), en vez de pasar un `data` distinto a cada `<Line>`.
- **Rótulos directos solo si entran:** valor final al lado de cada línea con hasta 4 líneas; con
  más se pisan y queda la leyenda. Nunca un número en cada punto.
- **Selector de qué se ve** ("Ambos / Precio venta / Costo"): un estado que reciben tanto el
  gráfico de pantalla como el del PDF, y que también ajusta subtítulo y leyenda.
- **Pantalla y PDF con el mismo componente:** cada gráfico recibe `pal` (`PAL_PANTALLA` con
  `var(--viz-*)` o `PAL_PDF` con hex, porque dentro de la imagen no se resuelven variables) y un
  `fijo` opcional (tamaño fijo para el PDF, `ResponsiveContainer` en pantalla), vía `Lienzo`.
  Sin animación (`isAnimationActive={false}`): el PDF no captura un cuadro a medio animar.
- **Antes de sumar KPIs o gráficos, preguntar si le sirven al usuario.** En este reporte se
  hicieron y se sacaron a pedido: KPIs, cambios por mes, ranking de aumentos y variación por rubro.

**Otro modelo: `comparacion-conteo.tsx`** (Conteo de Efectivo, pestaña Comparación). Mismas
reglas, con piezas propias de una comparación "un día contra otros":

- **Barras comparativas, una por fecha y cada una con su color** (pedido del usuario: se probó
  una franja mín–máx con un punto y la cambió por barras). El día analizado va en el acento
  (naranja) y cada fecha comparada en un color categórico (`--viz-serie-*` sin el naranja, orden
  validado con el script de la skill). Tope = colores: hasta 7 fechas + el día; con más (Últimos
  30) las barras son día contra promedio, en gris. La tendencia usa el mismo color por fecha.
- **El largo de la barra es el monto** (cantidad × valor) y el monto va escrito al final de cada
  barra (`LabelList`), también a pedido; la cantidad de billetes va en el tooltip. Dejar aire a la
  derecha para el rótulo: `domain={[0, (max) => max * 1.25]}`.
- **Imagen en el eje:** `tick` propio del `YAxis` que dibuja un `<image>` SVG con la foto del
  billete al lado del valor. En pantalla alcanza con la URL; **en el PDF no**: dentro del PNG que
  arma `graficoAPng` las imágenes externas no se cargan, así que antes se bajan como data URL
  (`fotosComoDataUrl`).
- **Números que no entran al lado de la marca → columna fija:** un segundo `YAxis`
  (`yAxisId="dif"`, `orientation="right"`) con `tick` propio que escribe la diferencia de cada
  fila.
- **Gráfico alto en el PDF:** `anchoCompleto: true` en el `GraficoPdf` (ocupa su propia fila a
  lo ancho) y una variante `compacto` con barras más finas para que entre debajo de los KPIs en
  la primera hoja.
- **La tarjeta principal responde en texto:** "+294.000 (+7,7 %) vs. el conteo del jue 24/09" y
  "lo que más explica la diferencia: billetes de 100.000 (+9)". Se entiende sin leer un gráfico.

**Tercer modelo: `comparacion-inventario.tsx`** (Inventario, pestaña Comparación). Mismo esqueleto
(tarjeta en texto + gráficos + tabla + PDF), pero el dato tiene **signo** (faltante/sobrante):

- **Escala divergente en vez de un color por fecha.** Faltante en rojo y sobrante en azul en los
  polos, exacto en **gris neutro al medio** (`--viz-faltante`, `--viz-exacto`, `--viz-sobrante`,
  validados con la skill dataviz en claro y oscuro). Lo que "no pasó" queda atrás y los problemas
  saltan. Las fechas **no** llevan color propio: la paleta categórica tiene rojo y azul y se
  confundirían con faltante/sobrante; las fechas se nombran en el eje. El gris queda bajo 3:1 a
  propósito: el número va escrito al lado (columna fija) y está la tabla.
- **Barra 100 % apilada para comparar calidad entre fechas** (proporción de artículos con
  faltante / exactos / con sobrante): inventarios de distinto tamaño se leen igual. Separación de
  2 px entre segmentos con `stroke` del color de la superficie.
- **Barra divergente con forma propia** (`shape` del `<Bar>`): color por signo, punta redondeada
  del lado del valor y el rótulo al final. Una barra negativa llega con **ancho negativo**: hay
  que normalizar `x = min(x, x + width)` y `width = |width|` antes de dibujar el `Rectangle`.
- **Racha al lado de cada fila:** segundo `YAxis` a la derecha con `tick` propio que dibuja un
  cuadrito por fecha comparada (hueco = no se contó). Responde "¿falla siempre?" sin otro gráfico.
- **Eje simétrico con números redondos:** `domain={[-lim, lim]}` con `lim` redondeado a
  1/2/3/4/5/6/8 × 10^k y `ticks` explícitos en ±lim, ±lim/2 y 0. Sin redondear, recharts ponía
  marcas como 279.800; con 1,5 en la lista, la mitad daba 7,5 y se mostraba "8".
- **Medida elegible (Gs. / unidades)** como estado que reciben gráficos, tarjeta y PDF. Si el campo
  de costo no llega (BD con el paquete anterior), el selector desaparece y se avisa.
- **Móvil:** el gráfico recibe un flag (`movil` / `anchoEtiqueta`) y achica sus columnas fijas
  (fecha corta, solo el % a la derecha, nombres recortados, montos compactos "-1,4 M", eje con
  solo el 0). Con las columnas de escritorio a la barra no le quedaban ni 30 px. El PDF siempre
  usa la versión de escritorio, también su subtítulo.

## Filtro multi-selección con chips (modelo: `evolucion-precios.tsx`)

Para elegir varios valores de un catálogo grande (ej. artículos a comparar), donde una faceta de
checkboxes no sirve:

- **Buscador para agregar + chips para quitar.** `BuscadorSelect` con `value={null}` y
  `label=""` (siempre vacío: solo agrega) y, al lado, un chip por elegido con un punto de su
  color, el nombre truncado y una ✕ (`aria-label="Quitar …"`). Con 2 o más, botón "Quitar todos".
- **El catálogo se arma ANTES de aplicar este mismo filtro,** con las filas que pasan los demás
  (período, búsqueda, facetas, switches), y sin los ya elegidos. Si se armara después, al elegir
  uno la lista quedaría solo con él.
- **Toda lista de elección sigue a los demás filtros.** Al tildar un Rubro, el buscador ofrece
  solo artículos de ese rubro. Es la misma regla de las facetas dependientes.
- **Un elegido que deja de pasar otro filtro no desaparece:** queda como chip atenuado y tachado
  (`opacity-50 line-through`, con `title` que explica por qué). El filtro usa solo los vigentes.
- **Este filtro no acota las facetas** (decisión del usuario): si lo hiciera, después de elegir
  una batería el Rubro solo ofrecería "Baterías" y sería incómodo sumar un aceite para comparar.
- Los elegidos van a la descripción de filtros del PDF (`Artículos: …`).

## Probar una vista sin backend (banco de prueba)

Para ver una vista con datos de ejemplo sin ORDS ni login (capturas en claro/oscuro/móvil, PDF):

- **Montar la vista suelta con Vite** y un `vite.config.mjs` propio que:
  - reemplaza `@/lib/api` por un `mock-api.ts` con alias (`{ find: "@/lib/api", replacement:
    ".../mock-api.ts" }` **antes** del alias `@`), con datos deterministas (PRNG con semilla);
  - usa el `public/` del proyecto (`publicDir`) para que cargue el logo.
- **Guardarlo en una carpeta que git ignore** (`.tanstack/`, ya ignorada), nunca en la raíz del
  repo: el banco `.harness-tmp/` de Evolución terminó commiteado por error y hubo que borrarlo.
- **Chrome headless por CDP, en tiempo real.** `--virtual-time-budget` **no** ejecuta
  `requestAnimationFrame`, y `graficoAPng` espera cuadros: el PDF se cuelga sin error. Hay que
  manejar Chrome con `--remote-debugging-port` y esperar con `setTimeout` reales.
  `Emulation.setFocusEmulationEnabled` hace falta para que el `onFocus` de `BuscadorSelect`
  abra la lista en headless.
- **Capturar el PDF:** en el banco, reemplazar `window.open` por una función que baje el blob y lo
  deje en el DOM como base64; el visor de PDF de Chrome se puede capturar con
  `Page.captureScreenshot` sobre `file:///…/reporte.pdf`.
- **El `index.html` del banco necesita `<meta name="viewport" content="width=device-width,
  initial-scale=1">`.** Sin él, la emulación móvil de Chrome reporta `innerWidth` 980 aunque la
  pantalla mida 400: la vista no entra en modo móvil y la captura engaña.
- **Ticks del eje Y en recharts:** con el `tick` por defecto un nombre largo se parte en dos
  renglones y se corta igual; para nombres de artículo usar un `tick` propio con un solo `<text>`
  recortado (mayúsculas ≈ 7 px por letra a 11 px de fuente) y el nombre completo en el tooltip.

## Agenda semanal (modelo: `agenda-citas-view.tsx`, pág 121)

Para datos con fecha que se trabajan **por día** (citas, visitas), en vez de una grilla:

- **Semana de lunes a domingo** derivada del día elegido (`lunesDe`), y la consulta pide solo esa
  semana (`desde`/`hasta` en la `queryKey`: cambian por clic, no por tecla). El listado completo
  va en otra pestaña con `DataTable` y se consulta recién al abrirla (`enabled`).
- **Fechas locales, nunca `toISOString()`**: en Paraguay (UTC-3) después de las 21:00 devuelve el
  día siguiente. Helpers `aIso` / `deIso` / `sumarDias` arman y leen `YYYY-MM-DD` con la fecha
  local.
- **Tira de días** (`grid-cols-7`, entra en 360 px): día elegido con `bg-gradient-primary`, hoy
  con el número en `text-primary`, puntitos por cantidad (hasta 3 y un `+`) y `aria-pressed`.
  La cantidad va en el `aria-label`, no en un número visible.
- **Línea del día:** hora a la izquierda en `font-display tabular-nums`, tarjeta a la derecha
  (botón entero, abre el detalle). Sin hora al final. Si es hoy, una marca "Ahora" (se refresca
  cada minuto) separa lo pasado, que se apaga, de lo que viene.
- **Aviso de choque, sin bloquear:** misma hora el mismo día → etiqueta "Mismo horario" en la
  tarjeta y un aviso ámbar en el formulario, calculado sobre lo ya cargado (sin consulta extra).
- **Modal con buscador como primer campo:** `onOpenAutoFocus={(e) => e.preventDefault()}` en el
  `DialogContent`; si no, Radix enfoca el `BuscadorSelect`, la lista se abre sola y en el celular
  aparece el teclado tapando el formulario.
- La LOV de clientes reusa `buscarClientesPOS`, que arma el nombre como `NOMBRE-RUC`; si el
  documento ya va en la segunda línea, sacar ese sufijo para mostrar (`nombreCliente`).

## Gotchas de UI

- **Un texto largo sin cortes ensanchaba el modal entero** (scroll horizontal y el modal
  "descuadrado"). Pasaba al elegir un artículo de nombre largo en un `BuscadorModal` dentro de
  otro modal: `DialogContent` es una grilla y su columna implícita (`auto`) crece con el
  contenido. Arreglado en `ui/dialog.tsx` con `grid-cols-[minmax(0,1fr)]`: la columna nunca
  pasa el ancho del modal y el `truncate` del botón recorta con "…". No sacarlo.
- **Layout responsivo:** el `<main>` del shell (`home.tsx`) lleva `min-w-0` — es hijo flex, y
  sin eso cualquier contenido ancho (tablas, gráficos) empuja la página entera más allá del
  viewport en móvil en lugar de scrollear dentro de su contenedor.
- **Tablas anchas en móvil:** no alcanzan `overflow-x-auto`; el patrón es doble render —
  tarjetas en `md:hidden` con los campos clave y la grilla completa en `hidden md:block`
  (modelo: `ventas-articulos-view.tsx`).
- **Gráficos:** recharts con `ResponsiveContainer` (modelo: `ventas-dashboard-chart.tsx`).
  Colores del tema vía variables CSS, que cambian solas con claro/oscuro: `--viz-acento`,
  `--viz-contexto`, `--viz-grilla`, `--viz-eje` y las 8 categóricas `--viz-serie-1..8`
  (`styles.css`). Reglas de color y ejes en "Reporte con gráficos".
- **Export Excel/PDF** (modelo: `ventas-articulos-view.tsx`): Excel = tabla HTML descargada
  como `.xls` (sin librería); PDF = `jspdf` + `jspdf-autotable`, se abre en pestaña nueva con
  `window.open(doc.output("bloburl"))`, no `doc.save()`. Definir las columnas una sola vez
  (array `COLUMNAS` con `titulo` + `valor(fila)`) y reusarlas en grilla + ambos exports; los
  totales igual (`filaTotales`). **Encabezado del PDF:** logo del proyecto + título + subtítulo
  gris — el logo se carga de `public/logo.png` con fetch → data URL (`cargarLogo()`) y se
  incrusta con `doc.addImage(...)`; si falla el fetch, el PDF sale sin logo (nunca abortar el
  export por el logo). Todo reporte PDF nuevo debe seguir este formato de encabezado.
  **`new jsPDF({ ..., compress: true })` siempre:** sin eso jsPDF guarda las imágenes crudas —
  el logo solo pesaba ~1 MB y el reporte de Evolución de Precios salía de **12 MB** (cada
  gráfico 1280×580 RGB sin comprimir); con `compress` bajó a ~0,4 MB.
- **PDF con gráficos** (modelo: `evolucion-precios.tsx`): `graficoAPng()` monta el gráfico de
  recharts fuera de pantalla a tamaño fijo y con **colores hex** (una `var(--x)` no se resuelve
  dentro de la imagen), y `exportarPdfReporte()` arma encabezado + gráficos + tabla + pie
  "Página X de Y". Un gráfico solo en su fila va a lo ancho de la hoja.
- **Un campo de datos NO puede llamarse `ref` (ni `key`) en un gráfico de recharts.** recharts
  pasa los campos de cada fila como props del `<path>` de la barra, y React toma `ref={3}` como
  una referencia: `Expected ref to be a function…` y **la pestaña entera queda en blanco** (el
  error dice solo "in the <path> component"). Pasó en `comparacion-conteo.tsx`, con la barra de
  referencia; el campo ahora es `referencia`.
- **Agregar una pestaña a una página sin tocar su vista:** un envoltorio de página con `Tabs`
  que monta la vista original tal cual y la nueva con `lazy`, y `vistas.tsx` apuntando al
  envoltorio. La vista original se oculta con `hidden` en vez de desmontarse, así no pierde su
  estado (filtros, "Mostrar más") al ir y volver. Modelo: `conteo-efectivo-pagina.tsx`.
- **Subir imágenes a wasender:** el MIME se detecta de los **magic bytes** del archivo, nunca
  de `file.type` (en Android miente: fotos `.jpg` que son WEBP/HEIC). wasender `/api/upload`
  valida contenido vs. tipo declarado y solo acepta JPEG/PNG; lo demás se recodifica a JPEG
  con canvas. Ver `mimeReal`/`recodificarJpeg` en `whatsapp-view.tsx`.

## Checklist al tocar un endpoint

- [ ] ¿El verbo está declarado en el proxy `ords.$.ts`?
- [ ] ¿El back tiene `DEFINE_PARAMETER` del header Authorization? (si no → "Token invalido")
- [ ] ¿DELETE/GET van sin body? (si mandan content-type JSON vacío → 400)
- [ ] ¿`VITE_API_URL` = `/api/ords/` en el entorno donde falla? (en dev, ¿existe el `.env`?
      si no, el login dice "Usuario o contraseña incorrectos" con credenciales válidas)
- [ ] ¿La respuesta es JSON? Si llega HTML "Service Unavailable" → error 500 en el handler
      PL/SQL (revisar el bloque del handler en ORDS).

## APK Android (Capacitor)

El proyecto tiene un APK que es una **WebView remota**: carga la app publicada en GitHub Pages
(`server.url` en `capacitor.config.ts`). El contenido web es dinámico → páginas nuevas y cambios se
ven con solo `git push` (Pages), sin regenerar el APK. Guía de build completa: `GENERAR_APK.md`.

- **Descargar APK:** botón en el login (`src/routes/index.tsx`). Sirve `public/lubrimesys.apk`
  directo desde GitHub Pages (mismo origen; ya no se usa GitHub Releases). Al tocarlo se abre
  `src/components/apk-install-guide.tsx` con los pasos de instalación: Android **no abre el
  instalador solo** tras una descarga web (no hay API para eso) — el usuario debe tocar la
  notificación de descarga y permitir "Instalar apps de fuentes desconocidas".
- **Aviso de actualización:** `src/components/apk-update-banner.tsx` + `src/hooks/use-apk-update.ts`.
  Dentro del APK compara su versión (`@capacitor/app`) contra `public/apk-version.json`; si hay una
  mayor, muestra un banner con botón que descarga el APK nuevo y abre la misma guía de instalación.
  Al publicar una versión: subir `versionName` en `android/app/build.gradle`, regenerar el APK a
  `public/lubrimesys.apk` y poner la misma versión en `public/apk-version.json` (ver GENERAR_APK.md).
- **Biometría (`src/lib/biometric.ts`):** solo dentro del APK (`capacitor-native-biometric`).
  Se **activa desde Perfil** (`perfil-modal.tsx`): pide la contraseña, la valida con `login()` y
  recién ahí guarda las credenciales en el Keystore tras verificar huella/cara. El login solo
  muestra "Ingresar con biometría" cuando ya está activa.
- Solo hay que **regenerar el APK** si cambia ícono, nombre, `appId`, `server.url`, un plugin nativo,
  o la versión. Nunca por cambios de contenido web.
