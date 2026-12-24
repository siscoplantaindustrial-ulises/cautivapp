import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { textosVentaRapida as t } from "@/bars/la-cautiva/textos-venta-rapida";
import type { DatosListado } from "@/lib/venta-rapida/listado";
import { AccionesListado } from "./acciones-listado";
import { ContenidoCierre } from "./dialogo-cierre";
import { ListaHistorial } from "./lista-historial";
import { ListadoVenta } from "./listado-venta";
import { PestanasVentaRapida } from "./pestanas";

type Props = Record<string, unknown> & { children?: ReactNode };
function botones(nodo: ReactNode, acc: ReactElement<Props>[] = []): ReactElement<Props>[] {
  if (Array.isArray(nodo)) nodo.forEach((n) => botones(n, acc));
  else if (isValidElement(nodo)) {
    const el = nodo as ReactElement<Props>;
    if (typeof el.type === "function") botones((el.type as (p: Props) => ReactNode)(el.props), acc);
    else {
      if (el.type === "button") acc.push(el);
      botones(el.props.children, acc);
    }
  }
  return acc;
}
const texto = (n: ReactNode): string =>
  Array.isArray(n) ? n.map(texto).join("") : isValidElement(n) ? texto((n as ReactElement<Props>).props.children) : typeof n === "string" || typeof n === "number" ? String(n) : "";
const boton = (arbol: ReactNode, etiqueta: string) => {
  const b = botones(arbol).find((x) => texto(x.props.children).includes(etiqueta));
  if (!b) throw new Error(`sin botón ${etiqueta}`);
  return b;
};

const ZONA = "America/Argentina/Buenos_Aires";
const datos: DatosListado = {
  abiertoEn: Date.UTC(2026, 2, 7, 15, 5),
  cerradoEn: Date.UTC(2026, 2, 7, 18, 30),
  abiertoPor: { nombre: "Ana" },
  cerradoPor: { nombre: "Beto" },
  lineas: [
    { nombre: "Café chico", cantidad: 3, precioUnitario: 220000, subtotal: 660000 },
    { nombre: "Medialuna", cantidad: 2, precioUnitario: 90000, subtotal: 180000 },
  ],
  total: 840000,
  cantidadItems: 5,
};

describe("S4 S8: listado de lo vendido", () => {
  const html = renderToStaticMarkup(<ListadoVenta datos={datos} zonaHoraria={ZONA} t={t} titulo={t.listado.titulo} />);
  it("muestra título, fecha, rango, quién abrió y cerró, líneas, ítems y total", () => {
    for (const s of ["Venta rápida", "Listado de lo vendido", "07/03/2026", "12:05 a 15:30 h", "Ana", "Beto", "Café chico", "$ 2.200", "$ 6.600", "Medialuna", "5 ítems", "$ 8.400"]) {
      expect(html).toContain(s);
    }
  });
  it("es lo único que imprime (data-imprimible) y la tabla tiene encabezados", () => {
    expect(html).toContain("data-imprimible");
    expect(html).toContain('scope="col"');
  });
  it("en la vista previa (sin cierre) no inventa un horario de cierre", () => {
    const previa = renderToStaticMarkup(<ListadoVenta datos={{ ...datos, cerradoEn: null, cerradoPor: null }} zonaHoraria={ZONA} t={t} titulo="x" />);
    expect(previa).toContain("12:05");
    expect(previa).not.toContain("15:30");
    expect(previa).not.toContain("Cierre");
  });
});

describe("S11: turno vacío", () => {
  const vacio: DatosListado = { ...datos, lineas: [], total: 0, cantidadItems: 0 };
  it("el listado muestra el aviso en vez de una tabla vacía, con $ 0 y 0 ítems", () => {
    const h = renderToStaticMarkup(<ListadoVenta datos={vacio} zonaHoraria={ZONA} t={t} titulo="x" />);
    expect(h).toContain("No se registraron ventas en este turno.");
    expect(h).not.toContain("<table");
    expect(h).toContain("0 ítems");
    expect(h).toContain("$ 0");
  });
  it("con ventas no aparece el aviso", () => {
    expect(renderToStaticMarkup(<ListadoVenta datos={datos} zonaHoraria={ZONA} t={t} titulo="x" />)).not.toContain("No se registraron");
  });
  it("el diálogo de cierre previsualiza el turno vacío y se puede confirmar", () => {
    const onConfirmar = vi.fn();
    const el = <ContenidoCierre datos={{ ...vacio, cerradoEn: null, cerradoPor: null }} zonaHoraria={ZONA} t={t} cerrando={false} onConfirmar={onConfirmar} onCancelar={() => {}} />;
    expect(renderToStaticMarkup(el)).toContain("No se registraron ventas en este turno.");
    (boton(el, "Confirmar cierre").props.onClick as () => void)();
    expect(onConfirmar).toHaveBeenCalledTimes(1);
  });
});

describe("S4: diálogo de cierre", () => {
  it("previsualiza lo vendido, el total, los ítems y la apertura", () => {
    const html = renderToStaticMarkup(<ContenidoCierre datos={{ ...datos, cerradoEn: null, cerradoPor: null }} zonaHoraria={ZONA} t={t} cerrando={false} onConfirmar={() => {}} onCancelar={() => {}} />);
    for (const s of ["Cerrar la venta", "Café chico", "$ 2.200", "$ 6.600", "$ 8.400", "5 ítems", "12:05", "Confirmar cierre"]) expect(html).toContain(s);
  });
  it("Confirmar llama a onConfirmar y Cancelar a onCancelar, sin tocar el turno", () => {
    const onConfirmar = vi.fn();
    const onCancelar = vi.fn();
    const el = <ContenidoCierre datos={datos} zonaHoraria={ZONA} t={t} cerrando={false} onConfirmar={onConfirmar} onCancelar={onCancelar} />;
    (boton(el, "Cancelar").props.onClick as () => void)();
    expect(onCancelar).toHaveBeenCalledTimes(1);
    expect(onConfirmar).not.toHaveBeenCalled();
    (boton(el, "Confirmar cierre").props.onClick as () => void)();
    expect(onConfirmar).toHaveBeenCalledTimes(1);
  });
  it("mientras cierra, se deshabilita y no admite otro cierre", () => {
    const el = <ContenidoCierre datos={datos} zonaHoraria={ZONA} t={t} cerrando onConfirmar={() => {}} onCancelar={() => {}} />;
    expect(boton(el, "Cerrando").props.disabled).toBe(true);
    expect(boton(el, "Cancelar").props.disabled).toBe(true);
  });
});

describe("S8: acciones del listado final", () => {
  it("Imprimir, CSV, PDF y Volver llaman a su acción", () => {
    const f = { onImprimir: vi.fn(), onCsv: vi.fn(), onPdf: vi.fn(), onVolver: vi.fn() };
    const el = <AccionesListado t={t} generando={false} error={false} etiquetaVolver={t.exportar.volver} {...f} />;
    for (const [etiqueta, fn] of [["Imprimir", f.onImprimir], ["Descargar CSV", f.onCsv], ["Descargar PDF", f.onPdf], ["Volver", f.onVolver]] as const) {
      (boton(el, etiqueta).props.onClick as () => void)();
      expect(fn).toHaveBeenCalledTimes(1);
    }
  });
  it("mientras genera el PDF, ese botón queda deshabilitado; un error se anuncia", () => {
    const base = { t, etiquetaVolver: "Volver", onImprimir: () => {}, onCsv: () => {}, onPdf: () => {}, onVolver: () => {} };
    expect(boton(<AccionesListado {...base} generando error={false} />, "Generando").props.disabled).toBe(true);
    const html = renderToStaticMarkup(<AccionesListado {...base} generando={false} error />);
    expect(html).toContain('role="alert"');
    expect(html).toContain("No pudimos generar el archivo");
  });
});

describe("S5: historial", () => {
  const fila = { turnoId: "t1", abiertoEn: datos.abiertoEn, cerradoEn: datos.cerradoEn!, total: 840000, cantidadItems: 5, abiertoPor: { nombre: "Ana" }, cerradoPor: { nombre: "Beto" } };
  const base = { t, zonaHoraria: ZONA, onElegir: () => {}, onMas: () => {} };
  it("lista fecha, rango, quién cerró, ítems y total de cada venta", () => {
    const html = renderToStaticMarkup(<ListaHistorial {...base} filas={[fila]} estado="Exhausted" />);
    for (const s of ["07/03/2026", "12:05 a 15:30 h", "Beto", "5 ítems", "$ 8.400", "No hay más ventas."]) expect(html).toContain(s);
  });
  it("tocar una venta pide su detalle", () => {
    const onElegir = vi.fn();
    const el = <ListaHistorial {...base} onElegir={onElegir} filas={[fila]} estado="Exhausted" />;
    (botones(el)[0].props.onClick as () => void)();
    expect(onElegir).toHaveBeenCalledWith("t1");
  });
  it("Cargar más solo si hay más; llama a onMas", () => {
    const onMas = vi.fn();
    const el = <ListaHistorial {...base} onMas={onMas} filas={[fila]} estado="CanLoadMore" />;
    (boton(el, "Cargar más").props.onClick as () => void)();
    expect(onMas).toHaveBeenCalledTimes(1);
    expect(renderToStaticMarkup(<ListaHistorial {...base} filas={[fila]} estado="Exhausted" />)).not.toContain("Cargar más");
    expect(renderToStaticMarkup(<ListaHistorial {...base} filas={[fila]} estado="LoadingMore" />)).toContain("Cargando más…");
  });
  it("sin ventas cerradas muestra el estado vacío", () => {
    const html = renderToStaticMarkup(<ListaHistorial {...base} filas={[]} estado="Exhausted" />);
    expect(html).toContain("Todavía no hay ventas cerradas");
    expect(html).not.toContain("No hay más ventas.");
  });
  it("las pestañas llevan a Vender e Historial y marcan la activa", () => {
    const html = renderToStaticMarkup(<PestanasVentaRapida activa="historial" t={t} />);
    expect(html).toContain('href="/panel/venta-rapida"');
    expect(html).toContain('href="/panel/venta-rapida/historial"');
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toMatch(/aria-current="page"[^>]*>Historial/);
  });
});
