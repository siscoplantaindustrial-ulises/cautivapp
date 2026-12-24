import Link from "next/link";
import type { ReactNode } from "react";
import { Dialogo } from "./dialogo";

/*
 * Piezas comunes de las pantallas del panel (docs/diseno.md, "Pantallas del panel"): lista plana sobre
 * el negro, una sola acción principal arriba y el resto aparece al pedirlo.
 */

/** Contenedor de una pantalla del panel. El margen exterior ya lo pone `MarcoStaff`. */
export const pantallaPanel = "flex w-full max-w-6xl flex-col gap-6";
/** Acción de poco peso (ordenar, opciones, ver más): solo texto. */
export const botonTexto =
  "inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-text-muted transition-colors hover:text-primary disabled:opacity-50";
/** Acción destructiva de poco peso; la confirmación usa `botonPeligro`. */
export const botonTextoPeligro =
  "inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-semibold text-danger underline-offset-4 hover:underline disabled:opacity-50";
/** Fila de una lista plana. Con `botonFila` adentro, toda la fila abre el detalle. */
export const filaPanel = "relative border-b border-rule px-2 py-3 hover:bg-text/5";
/** Botón que se estira a toda la fila; los demás controles de la fila van con `relative z-10`. */
export const botonFila = "min-w-0 text-left after:absolute after:inset-0";

/** Título de la pantalla con el buscador o las acciones a la derecha (debajo en el celular). */
export function EncabezadoPanel({ titulo, nota, children }: { titulo: string; nota?: ReactNode; children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-center gap-3 print:hidden">
      <div className="mr-auto w-full sm:w-auto">
        <h1 className="cartel text-3xl lg:text-4xl">{titulo}</h1>
        {nota && <p className="mt-1 text-sm text-text-muted">{nota}</p>}
      </div>
      {children}
    </header>
  );
}

/** Título de sección con filete debajo, un detalle corto y acciones a la derecha. */
export function EncabezadoSeccion({ id, titulo, detalle, children }: { id?: string; titulo: ReactNode; detalle?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex min-h-12 flex-wrap items-center gap-x-3 border-b border-rule pb-1">
      <h2 id={id} className="cartel text-2xl">
        {titulo}
      </h2>
      {detalle && <p className="text-sm text-text-muted">{detalle}</p>}
      {children && <div className="ml-auto flex flex-wrap items-center justify-end gap-x-3">{children}</div>}
    </div>
  );
}

const barraPestanas = "flex gap-x-6 overflow-x-auto border-b border-rule [scrollbar-width:none] print:hidden";
const clasePestana = (activa: boolean) =>
  `-mb-px inline-flex min-h-11 flex-none items-center gap-2 border-b-2 text-sm font-semibold whitespace-nowrap transition-colors ${
    activa ? "border-primary text-primary" : "border-transparent text-text-muted hover:text-text"
  }`;

/** Pestañas subrayadas entre rutas de una misma sección. */
export function PestanasRuta({ etiqueta, items }: { etiqueta: string; items: { href: string; texto: string; activa: boolean }[] }) {
  return (
    <nav aria-label={etiqueta} className={barraPestanas}>
      {items.map((i) => (
        <Link key={i.href} href={i.href} aria-current={i.activa ? "page" : undefined} className={clasePestana(i.activa)}>
          {i.texto}
        </Link>
      ))}
    </nav>
  );
}

/** Filtros o vistas dentro de la misma pantalla: mismo aspecto, con botones. */
export function PestanasVista<T extends string>({
  etiqueta,
  opciones,
  valor,
  onCambio,
  enRenglones = false,
}: {
  etiqueta: string;
  opciones: { valor: T; texto: ReactNode }[];
  valor: T;
  onCambio: (valor: T) => void;
  /** Baja de renglón en vez de deslizarse: para opciones que se tocan todo el tiempo. */
  enRenglones?: boolean;
}) {
  return (
    <div role="group" aria-label={etiqueta} className={`${barraPestanas} ${enRenglones ? "flex-wrap" : ""}`}>
      {opciones.map((o) => (
        <button key={o.valor} type="button" aria-pressed={o.valor === valor} className={clasePestana(o.valor === valor)} onClick={() => onCambio(o.valor)}>
          {o.texto}
        </button>
      ))}
    </div>
  );
}

const PUNTOS = { bien: "bg-success", mal: "bg-danger", atento: "bg-accent", apagado: "bg-text-muted" } as const;

/** Estado de una fila: un punto de color y el texto, sin píldora. */
export function Estado({ tono, children }: { tono: keyof typeof PUNTOS; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-2 text-sm font-semibold [overflow-wrap:normal] ${tono === "mal" ? "text-danger" : "text-text-muted"}`}>
      <span aria-hidden="true" className={`size-2 flex-none rounded-full ${PUNTOS[tono]}`} />
      {children}
    </span>
  );
}

/** Panel lateral con título y ✕ fijos arriba. El formulario va adentro y cierra con `PiePanel`. */
export function PanelLateral({
  titulo,
  cerrar,
  alCerrar,
  children,
}: {
  titulo: string;
  /** Nombre accesible del botón ✕. */
  cerrar: string;
  alCerrar: () => void;
  children: ReactNode;
}) {
  return (
    <Dialogo etiqueta={titulo} alCerrar={alCerrar} lateral>
      <div className="flex min-h-full flex-col">
        <div className="sticky top-0 z-20 flex items-start gap-3 border-b border-rule bg-bg px-5 py-4">
          <h2 className="cartel mr-auto min-w-0 py-2 text-2xl [overflow-wrap:anywhere]">{titulo}</h2>
          <button
            type="button"
            className="flex size-11 flex-none items-center justify-center rounded-xl border border-rule"
            aria-label={cerrar}
            onClick={alCerrar}
          >
            ✕
          </button>
        </div>
        {children}
      </div>
    </Dialogo>
  );
}

/** Pie fijo de un `PanelLateral`: avisos y botones (Cancelar a la izquierda, Guardar a la derecha). */
export function PiePanel({ avisos, children }: { avisos?: ReactNode; children: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-20 mt-auto flex flex-col gap-2 border-t border-rule bg-bg px-5 py-3">
      {avisos}
      <div className="flex flex-wrap justify-between gap-2 max-sm:[&>button]:px-4">{children}</div>
    </div>
  );
}

/** Pie de un formulario que ocupa la página: Guardar siempre a la vista, por encima de la barra del celular. */
export function BarraGuardar({ avisos, children }: { avisos?: ReactNode; children: ReactNode }) {
  return (
    <div className="sticky bottom-[calc(4.125rem+env(safe-area-inset-bottom))] z-30 flex flex-wrap items-center justify-end gap-x-4 gap-y-2 border-t border-rule bg-bg py-3 md:bottom-0">
      <div className="mr-auto min-w-0">{avisos}</div>
      {children}
    </div>
  );
}

/** Ventana chica centrada para confirmar algo (borrar, cancelar) o pedir un solo dato. */
export function Ventana({ titulo, alCerrar, children }: { titulo: string; alCerrar: () => void; children: ReactNode }) {
  return (
    <Dialogo etiqueta={titulo} alCerrar={alCerrar}>
      <div className="flex flex-col gap-4 p-5">
        <h2 className="cartel text-2xl">{titulo}</h2>
        {children}
      </div>
    </Dialogo>
  );
}

/** Opciones múltiples como fichas que se prenden y apagan. */
export function Fichas<T extends string>({
  leyenda,
  opciones,
  elegidas,
  onAlternar,
}: {
  leyenda: string;
  opciones: { valor: T; texto: string }[];
  elegidas: readonly T[];
  onAlternar: (valor: T) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-semibold text-text-muted">{leyenda}</legend>
      <div className="flex flex-wrap gap-2">
        {opciones.map((o) => (
          <label
            key={o.valor}
            className="flex min-h-11 cursor-pointer items-center rounded-full border border-rule px-4 text-sm font-semibold text-text-muted has-checked:border-primary has-checked:bg-seleccion has-checked:text-on-seleccion has-focus-visible:ring-2 has-focus-visible:ring-primary"
          >
            <input type="checkbox" className="sr-only" checked={elegidas.includes(o.valor)} onChange={() => onAlternar(o.valor)} />
            {o.texto}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
