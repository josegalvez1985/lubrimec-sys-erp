import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Boxes, Search, X, ImageIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Faceta } from "@/components/ui/faceta";
import { ArticuloImgModal } from "@/components/articulo-img-modal";
import { getSesion, listarExistencia, type ExistenciaArticulo } from "@/lib/api";
import { etiquetaSiNo } from "@/lib/utils";
import { tokensBusqueda, coincide as coincideTexto } from "@/lib/busqueda";

const COD_EMPRESA = 24;

const fmtNum = (n: number | null | undefined) =>
  n == null ? "—" : new Intl.NumberFormat("es-PY", { maximumFractionDigits: 0 }).format(n);

type FiltroExistencia = "con" | "sin" | "todos";

const OPCIONES_EXISTENCIA: { v: FiltroExistencia; label: string }[] = [
  { v: "con", label: "Con" },
  { v: "sin", label: "Sin" },
  { v: "todos", label: "Todos" },
];

// Estado del artículo (ARTICULOS.estado), distinto de es_activo (bien de uso).
// Por defecto se muestran solo los Activos.
const ESTADO_DEFAULT = "A";
const etiquetaEstado = (v: string) => (v === "A" ? "Activo" : v === "I" ? "Inactivo" : v);

// Depreciación: un % que se aplica SOLO a los bienes de uso (es_activo = 'S') sobre su
// Total Costo. Es un cálculo de pantalla (no se guarda en la BD); a las mercaderías no
// se les descuenta nada, así que su Valor Neto es su Total Costo.
const esBienDeUso = (r: ExistenciaArticulo) => r.es_activo === "S";
const depreciacion = (r: ExistenciaArticulo, pct: number) =>
  r.total_costo == null || !esBienDeUso(r) ? null : Math.round((r.total_costo * pct) / 100);
const valorNeto = (r: ExistenciaArticulo, pct: number) =>
  r.total_costo == null ? null : r.total_costo - (depreciacion(r, pct) ?? 0);

export function ExistenciaArticulosView() {
  const appUser = getSesion()?.app_user ?? "";
  const [busqueda, setBusqueda] = useState("");
  const [rubroSel, setRubroSel] = useState<Set<string>>(new Set());
  // Incluir (default): quedarse solo con los rubros marcados. Excluir: ocultarlos.
  const [excluirRubro, setExcluirRubro] = useState(false);
  const [oemSel, setOemSel] = useState<Set<string>>(new Set());
  const [activoSel, setActivoSel] = useState<Set<string>>(new Set());
  const [estadoSel, setEstadoSel] = useState<Set<string>>(new Set([ESTADO_DEFAULT]));
  const [existenciaSel, setExistenciaSel] = useState<FiltroExistencia>("todos");
  const [imgArticulo, setImgArticulo] = useState<ExistenciaArticulo | null>(null);
  // Texto del input tal cual lo escribe el usuario; el % efectivo se deriva (0..100).
  const [deprecTxt, setDeprecTxt] = useState("");
  const deprecPct = Math.min(Math.max(Number(deprecTxt.replace(",", ".")) || 0, 0), 100);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["existencia", COD_EMPRESA, appUser],
    queryFn: () => listarExistencia(COD_EMPRESA, appUser),
    retry: false,
  });

  const filas = useMemo(() => data?.filas ?? [], [data]);
  const veCosto = data?.ve_costo ?? false;
  // Sin el .sql nuevo en la BD el estado no llega: no se filtra por él y la faceta no
  // aparece (se ve todo, como antes).
  const hayEstado = filas.some((r) => r.estado);

  type ClaveFaceta = "rubro" | "oem" | "activo" | "estado";

  const tokens = useMemo(() => tokensBusqueda(busqueda), [busqueda]);

  const coincide = (r: ExistenciaArticulo, ignora: ClaveFaceta | null) => {
    if (tokens.length > 0) {
      const txt = `${r.id_articulo} ${r.desc_articulo ?? ""} ${r.codigo_oem ?? ""}`;
      if (!coincideTexto(txt, tokens)) return false;
    }
    // Cantidad negativa (vendido sin compra cargada) cuenta como "Sin", igual que en Suba de Precios.
    const hayExistencia = (r.cantidad ?? 0) > 0;
    if (existenciaSel === "con" && !hayExistencia) return false;
    if (existenciaSel === "sin" && hayExistencia) return false;
    if (
      ignora !== "rubro" &&
      rubroSel.size > 0 &&
      rubroSel.has(r.desc_rubro ?? "") === excluirRubro
    )
      return false;
    if (ignora !== "oem" && oemSel.size > 0 && !oemSel.has(r.codigo_oem ?? "")) return false;
    if (ignora !== "activo" && activoSel.size > 0 && !activoSel.has(r.es_activo ?? ""))
      return false;
    if (ignora !== "estado" && hayEstado && estadoSel.size > 0 && !estadoSel.has(r.estado ?? ""))
      return false;
    return true;
  };

  const facet = (
    campo: "desc_rubro" | "codigo_oem" | "es_activo" | "estado",
    ignora: ClaveFaceta,
  ) => {
    const c = new Map<string, number>();
    for (const r of filas) {
      const v = r[campo];
      if (coincide(r, ignora) && v) c.set(String(v), (c.get(String(v)) ?? 0) + 1);
    }
    return [...c.entries()]
      .map(([valor, n]) => ({ valor, n }))
      .sort((a, b) => a.valor.localeCompare(b.valor));
  };

  const deps = [
    filas,
    busqueda,
    rubroSel,
    excluirRubro,
    oemSel,
    activoSel,
    estadoSel,
    existenciaSel,
  ];
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const facetRubro = useMemo(() => facet("desc_rubro", "rubro"), deps);
  // Sin el .sql nuevo en la BD el campo no llega: la faceta no aparece, el resto sigue igual.
  const hayRubros = filas.some((r) => r.desc_rubro);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const facetOem = useMemo(() => facet("codigo_oem", "oem"), deps);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const facetActivo = useMemo(() => facet("es_activo", "activo"), deps);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const facetEstado = useMemo(() => facet("estado", "estado"), deps);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const filasFiltradas = useMemo(() => filas.filter((r) => coincide(r, null)), deps);

  const toggle = (set: Set<string>, setter: (s: Set<string>) => void, v: string) => {
    const next = new Set(set);
    if (next.has(v)) next.delete(v);
    else next.add(v);
    setter(next);
  };

  const limpiar = () => {
    setBusqueda("");
    setRubroSel(new Set());
    setExcluirRubro(false);
    setOemSel(new Set());
    setActivoSel(new Set());
    setEstadoSel(new Set([ESTADO_DEFAULT]));
    setExistenciaSel("todos");
  };

  // Solo Activos es el estado inicial: no cuenta como filtro aplicado.
  const estadoEsDefault = estadoSel.size === 1 && estadoSel.has(ESTADO_DEFAULT);

  const hayFiltro =
    busqueda.trim() !== "" ||
    rubroSel.size > 0 ||
    oemSel.size > 0 ||
    activoSel.size > 0 ||
    (hayEstado && !estadoEsDefault) ||
    existenciaSel !== "todos";

  // Subtítulo del PDF: filtros de la vista (la búsqueda/filtros propios de la grilla
  // no se listan, pero las filas del PDF sí los respetan).
  const subtituloPdf = [
    busqueda.trim() && `Búsqueda: ${busqueda.trim()}`,
    existenciaSel !== "todos" && `Existencia: ${existenciaSel === "con" ? "con" : "sin"}`,
    hayEstado && estadoSel.size > 0 && `Estado: ${[...estadoSel].map(etiquetaEstado).join(", ")}`,
    rubroSel.size > 0 &&
      `Rubros ${excluirRubro ? "excluidos" : "incluidos"}: ${[...rubroSel].join(", ")}`,
    oemSel.size > 0 && `OEM: ${[...oemSel].join(", ")}`,
    activoSel.size > 0 && `Bien de uso: ${[...activoSel].map(etiquetaSiNo).join(", ")}`,
    deprecPct > 0 && veCosto && `Depreciación: ${deprecPct}%`,
  ]
    .filter(Boolean)
    .join(" | ");

  const COLUMNAS: Column<ExistenciaArticulo>[] = [
    {
      key: "img",
      header: "Img",
      sortable: false,
      filterable: false,
      className: "w-14",
      render: (r) => (
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-muted-foreground hover:text-primary"
          onClick={() => setImgArticulo(r)}
          aria-label="Ver imagen del artículo"
        >
          <ImageIcon className="h-4 w-4" />
        </Button>
      ),
    },
    {
      key: "id_articulo",
      header: "ID",
      num: true,
      accessor: (r) => r.id_articulo,
      render: (r) => <span className="font-mono">{r.id_articulo}</span>,
      className: "w-20",
    },
    {
      key: "codigo_oem",
      header: "Código OEM",
      accessor: (r) => r.codigo_oem ?? "",
      render: (r) => r.codigo_oem || "—",
    },
    {
      key: "desc_articulo",
      header: "Artículo",
      accessor: (r) => r.desc_articulo ?? "",
      hideable: false,
      footer: () => "Total",
    },
    // Con un solo rubro filtrado la columna sobra; con varios sigue siendo útil para
    // distinguirlos. El Excel sale de estas mismas columnas.
    ...(hayRubros && (excluirRubro || rubroSel.size !== 1)
      ? ([
          {
            key: "desc_rubro",
            header: "Rubro",
            accessor: (r) => r.desc_rubro, // null y no "": sin rubro va al final al ordenar
          },
        ] as Column<ExistenciaArticulo>[])
      : []),
    // Con un solo estado filtrado (lo normal: solo Activos) la columna sobra.
    ...(hayEstado && estadoSel.size !== 1
      ? ([
          {
            key: "estado",
            header: "Estado",
            accessor: (r) => etiquetaEstado(r.estado ?? ""),
          },
        ] as Column<ExistenciaArticulo>[])
      : []),
    {
      key: "cantidad",
      header: "Cantidad",
      num: true,
      accessor: (r) => r.cantidad ?? 0,
      render: (r) => <span className="font-mono font-semibold">{fmtNum(r.cantidad)}</span>,
      footer: (rows) => (
        <span className="font-mono">{fmtNum(rows.reduce((a, r) => a + (r.cantidad ?? 0), 0))}</span>
      ),
    },
    // Costos: solo si el usuario los ve (JOSEG).
    ...(veCosto
      ? ([
          {
            key: "costo_ultimo",
            header: "Costo Último",
            num: true,
            accessor: (r) => r.costo_ultimo, // sin costo: "—" y vacío en el Excel, no 0
            render: (r) => <span className="font-mono">{fmtNum(r.costo_ultimo)}</span>,
          },
          {
            key: "total_costo",
            header: "Total Costo",
            num: true,
            accessor: (r) => r.total_costo,
            render: (r) => <span className="font-mono font-semibold">{fmtNum(r.total_costo)}</span>,
            footer: (rows) => (
              <span className="font-mono">
                {fmtNum(rows.reduce((a, r) => a + (r.total_costo ?? 0), 0))}
              </span>
            ),
          },
        ] as Column<ExistenciaArticulo>[])
      : []),
    // Depreciación de bienes de uso: solo con costos visibles y un % cargado.
    ...(veCosto && deprecPct > 0
      ? ([
          {
            key: "depreciacion",
            header: `Depreciación ${deprecPct}%`,
            num: true,
            accessor: (r) => depreciacion(r, deprecPct), // mercadería: "—" y vacío en el Excel
            render: (r) => <span className="font-mono">{fmtNum(depreciacion(r, deprecPct))}</span>,
            footer: (rows) => (
              <span className="font-mono">
                {fmtNum(rows.reduce((a, r) => a + (depreciacion(r, deprecPct) ?? 0), 0))}
              </span>
            ),
          },
          {
            key: "valor_neto",
            header: "Valor Neto",
            num: true,
            accessor: (r) => valorNeto(r, deprecPct),
            render: (r) => (
              <span className="font-mono font-semibold">{fmtNum(valorNeto(r, deprecPct))}</span>
            ),
            footer: (rows) => (
              <span className="font-mono">
                {fmtNum(rows.reduce((a, r) => a + (valorNeto(r, deprecPct) ?? 0), 0))}
              </span>
            ),
          },
        ] as Column<ExistenciaArticulo>[])
      : []),
  ];

  return (
    <div className="rounded-2xl border border-border bg-card shadow-elegant">
      <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div>
          <h2 className="font-display text-xl font-bold">Existencia de Artículos</h2>
          <p className="text-sm text-muted-foreground">
            {filasFiltradas.length} de {filas.length} artículos
          </p>
        </div>
        {hayFiltro && (
          <Button variant="outline" size="sm" onClick={limpiar} className="shrink-0">
            <X className="mr-2 h-4 w-4" />
            Limpiar
          </Button>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-3 p-4 sm:p-5">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : isError ? (
        <p className="p-8 text-center text-sm text-destructive">
          {error instanceof Error ? error.message : "No se pudo cargar la existencia"}
        </p>
      ) : filas.length === 0 ? (
        <div className="grid place-items-center py-16 text-center">
          <div className="grid h-14 w-14 place-items-center rounded-2xl bg-primary/10 text-primary">
            <Boxes className="h-6 w-6" />
          </div>
          <p className="mt-4 font-medium">Sin artículos para mostrar</p>
        </div>
      ) : (
        <div className="grid gap-4 p-4 sm:p-5 md:grid-cols-[240px_1fr]">
          <aside className="space-y-5">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar artículo u OEM..."
                className="pl-10"
              />
            </div>
            <div className="space-y-1.5">
              <p className="text-sm font-semibold">Existencia</p>
              <div className="flex gap-2">
                {OPCIONES_EXISTENCIA.map(({ v, label }) => (
                  <Button
                    key={v}
                    type="button"
                    variant={existenciaSel === v ? "default" : "outline"}
                    size="sm"
                    onClick={() => setExistenciaSel(v)}
                    aria-pressed={existenciaSel === v}
                    className="flex-1"
                  >
                    {label}
                  </Button>
                ))}
              </div>
            </div>
            {veCosto && (
              <div className="space-y-1.5">
                <label htmlFor="deprec-pct" className="text-sm font-semibold">
                  Depreciación %
                </label>
                <div className="flex gap-2">
                  <Input
                    id="deprec-pct"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={100}
                    step="0.01"
                    value={deprecTxt}
                    onChange={(e) => setDeprecTxt(e.target.value)}
                    placeholder="0"
                  />
                  {deprecTxt !== "" && (
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="shrink-0"
                      onClick={() => setDeprecTxt("")}
                      aria-label="Quitar depreciación"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  Se aplica solo a los bienes de uso, sobre su Total Costo.
                </p>
              </div>
            )}
            {hayEstado && (
              <Faceta
                titulo="Estado"
                valores={facetEstado}
                seleccion={estadoSel}
                onToggle={(v) => toggle(estadoSel, setEstadoSel, v)}
                etiqueta={etiquetaEstado}
              />
            )}
            {hayRubros && (
              <div className="space-y-1.5">
                <div className="flex gap-2" role="group" aria-label="Modo del filtro de rubro">
                  {[
                    { excluir: false, label: "Incluir" },
                    { excluir: true, label: "Excluir" },
                  ].map(({ excluir, label }) => (
                    <Button
                      key={label}
                      type="button"
                      variant={excluirRubro === excluir ? "default" : "outline"}
                      size="sm"
                      onClick={() => setExcluirRubro(excluir)}
                      aria-pressed={excluirRubro === excluir}
                      className="min-h-11 flex-1 sm:min-h-0"
                    >
                      {label}
                    </Button>
                  ))}
                </div>
                <Faceta
                  titulo={excluirRubro ? "Rubro (excluir)" : "Rubro"}
                  valores={facetRubro}
                  seleccion={rubroSel}
                  onToggle={(v) => toggle(rubroSel, setRubroSel, v)}
                />
              </div>
            )}
            <Faceta
              titulo="Código OEM"
              valores={facetOem}
              seleccion={oemSel}
              onToggle={(v) => toggle(oemSel, setOemSel, v)}
            />
            <Faceta
              titulo="¿Bien de uso?"
              valores={facetActivo}
              seleccion={activoSel}
              onToggle={(v) => toggle(activoSel, setActivoSel, v)}
              etiqueta={etiquetaSiNo}
            />
          </aside>

          <div className="min-w-0">
            <DataTable
              columns={COLUMNAS}
              rows={filasFiltradas}
              getRowId={(r) => r.id_articulo}
              globalSearch={false}
              exportName="existencia-articulos"
              exportPdf={{
                titulo: "Existencia de Artículos",
                subtitulo: subtituloPdf,
                // Mismos totales que el pie de la grilla, solo en las columnas visibles.
                pie: (rows, cols) =>
                  cols.map((c) => {
                    if (c.key === "desc_articulo") return "Total";
                    const suma = (f: (r: ExistenciaArticulo) => number | null | undefined) =>
                      fmtNum(rows.reduce((a, r) => a + (f(r) ?? 0), 0));
                    if (c.key === "cantidad") return suma((r) => r.cantidad);
                    if (c.key === "total_costo") return suma((r) => r.total_costo);
                    if (c.key === "depreciacion") return suma((r) => depreciacion(r, deprecPct));
                    if (c.key === "valor_neto") return suma((r) => valorNeto(r, deprecPct));
                    return "";
                  }),
              }}
              // Por rubro (sin rubro al final). Si la columna Rubro no está (un solo rubro
              // incluido o BD sin el campo), el orden se ignora: queda el del servidor.
              initialSort={{ key: "desc_rubro", dir: "asc" }}
            />
          </div>
        </div>
      )}

      <ArticuloImgModal
        open={!!imgArticulo}
        id={imgArticulo ? String(imgArticulo.id_articulo) : null}
        titulo={imgArticulo?.desc_articulo}
        onClose={() => setImgArticulo(null)}
      />
    </div>
  );
}
