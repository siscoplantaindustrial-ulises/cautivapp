import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { textosVentaRapida as t } from "@/bars/la-cautiva/textos-venta-rapida";
import { EstadoSinTurno } from "./estado-sin-turno";
import { GrillaCarta } from "./grilla-carta";
import { TicketVivo } from "./ticket-vivo";

type Props = Record<string, unknown> & { children?: ReactNode };

/** Expande los componentes (sin hooks) hasta quedar solo con elementos del DOM. */
function expandir(nodo: ReactNode): ReactNode {
  if (Array.isArray(nodo)) return nodo.map(expandir);
  if (!isValidElement(nodo)) return nodo;
  const el = nodo as ReactElement<Props>;
  if (typeof el.type === "function") return expandir((el.type as (p: Props) => ReactNode)(el.props));
  return { ...el, props: { ...el.props, children: expandir(el.props.children) } };
}
function botones(nodo: ReactNode, acc: ReactElement<Props>[] = []): ReactElement<Props>[] {
  if (Array.isArray(nodo)) nodo.forEach((n) => botones(n, acc));
  else if (isValidElement(nodo)) {
    const el = nodo as ReactElement<Props>;
    if (el.type === "button") acc.push(el);
    botones(el.props.children, acc);
  }
  return acc;
}
const texto = (n: ReactNode): string =>
  Array.isArray(n) ? n.map(texto).join("") : isValidElement(n) ? texto((n as ReactElement<Props>).props.children) : typeof n === "string" || typeof n === "number" ? String(n) : "";
const boton = (arbol: ReactNode, etiqueta: string | RegExp) => {
  const b = botones(arbol).find((x) => {
    const e = `${texto(x.props.children)} ${String(x.props["aria-label"] ?? "")}`;
    return typeof etiqueta === "string" ? e.includes(etiqueta) : etiqueta.test(e);
  });
  if (!b) throw new Error(`sin botón ${String(etiqueta)}`);
  return b;
};

const prod = (id: string, nombre: string, precio: number, disponible = true) => ({ _id: id, nombre, precio, fotoUrl: null, disponible });
const carta = [
  { categoryId: "c1", nombre: "Cafetería", productos: [prod("a", "Café chico", 220000), prod("b", "Medialuna", 90000)] },
  { categoryId: "c2", nombre: "Bebidas", productos: [prod("c", "Agua mineral", 150000, false)] },
];
const sinOp = () => {};

describe("S9: sin turno abierto", () => {
  it("muestra el estado vacío con el botón Abrir, que llama a abrir", () => {
    const onAbrir = vi.fn();
    const el = EstadoSinTurno({ t: t.sinTurno, abriendo: false, onAbrir });
    expect(renderToStaticMarkup(el)).toContain("No hay una venta abierta");
    const b = boton(expandir(el), "Abrir");
    (b.props.onClick as () => void)();
    expect(onAbrir).toHaveBeenCalledTimes(1);
  });
  it("mientras abre, el botón queda deshabilitado", () => {
    const b = boton(expandir(EstadoSinTurno({ t: t.sinTurno, abriendo: true, onAbrir: sinOp })), /Abriendo/);
    expect(b.props.disabled).toBe(true);
  });
});

describe("S1 S2: grilla de la carta", () => {
  const grilla = (extra: Partial<Parameters<typeof GrillaCarta>[0]> = {}) =>
    GrillaCarta({ carta, cantidades: {}, categoriaId: null, onCategoria: sinOp, onAgregar: sinOp, t, ...extra });

  it("muestra nombre y precio en pesos de cada producto y un filtro por categoría", () => {
    const h = renderToStaticMarkup(grilla());
    for (const s of ["Café chico", "$ 2.200", "Medialuna", "$ 900", "Agua mineral", "$ 1.500", "Todo", "Cafetería", "Bebidas"]) {
      expect(h).toContain(s);
    }
  });
  it("tocar una tarjeta llama a agregar con el id del producto", () => {
    const onAgregar = vi.fn();
    (boton(expandir(grilla({ onAgregar })), "Medialuna").props.onClick as () => void)();
    expect(onAgregar).toHaveBeenCalledWith(expect.objectContaining({ _id: "b", nombre: "Medialuna" }));
  });
  it("el producto agotado se marca pero sigue siendo vendible", () => {
    const onAgregar = vi.fn();
    const arbol = expandir(grilla({ onAgregar }));
    expect(renderToStaticMarkup(grilla())).toContain("Agotado");
    const b = boton(arbol, "Agua mineral");
    expect(b.props.disabled).toBeFalsy();
    (b.props.onClick as () => void)();
    expect(onAgregar).toHaveBeenCalledTimes(1);
  });
  it("muestra la cantidad en el ticket solo donde hay", () => {
    const h = renderToStaticMarkup(grilla({ cantidades: { a: 3 } }));
    expect(h).toContain("3 en el ticket");
    expect(h).not.toContain("0 en el ticket");
  });
  it("elegir una categoría la filtra y marca el chip", () => {
    const onCategoria = vi.fn();
    (boton(expandir(grilla({ onCategoria })), "Bebidas").props.onClick as () => void)();
    expect(onCategoria).toHaveBeenCalledWith("c2");
    (boton(expandir(grilla({ onCategoria })), "Todo").props.onClick as () => void)();
    expect(onCategoria).toHaveBeenLastCalledWith(null);
    const h = renderToStaticMarkup(grilla({ categoriaId: "c2" }));
    expect(h).not.toContain("Café chico");
    expect(h).toContain("Agua mineral");
    expect(h).toContain('aria-pressed="true"');
  });
  it("sin productos avisa", () => {
    expect(renderToStaticMarkup(grilla({ carta: [] }))).toContain(t.grilla.sinProductos);
  });
});

describe("S3 S7: ticket en vivo", () => {
  const turno = {
    lineas: [
      { productId: "a", nombre: "Café chico", categoria: "Cafetería", precioUnitario: 220000, cantidad: 2, subtotal: 440000 },
      { productId: "b", nombre: "Medialuna", categoria: "Cafetería", precioUnitario: 90000, cantidad: 1, subtotal: 90000 },
    ],
    total: 530000,
    cantidadItems: 3,
    puedeDeshacer: true,
  };
  const ticket = (over: Partial<Parameters<typeof TicketVivo>[0]> = {}) =>
    TicketVivo({ turno, t, onAgregar: sinOp, onQuitar: sinOp, onDeshacer: sinOp, onCerrar: sinOp, ...over });

  it("muestra líneas con cantidad, precio unitario y subtotal, más total y cantidad de ítems", () => {
    const h = renderToStaticMarkup(ticket());
    for (const s of ["Café chico", "2 × $ 2.200", "$ 4.400", "Medialuna", "1 × $ 900", "$ 5.300", "3 ítems"]) {
      expect(h).toContain(s);
    }
  });
  it("con 1 ítem dice 'ítem' en singular", () => {
    const h = renderToStaticMarkup(ticket({ turno: { ...turno, lineas: [turno.lineas[1]], total: 90000, cantidadItems: 1 } }));
    expect(h).toContain("1 ítem<");
  });
  it("− y + llaman a quitar y agregar con el producto de la línea", () => {
    const onQuitar = vi.fn();
    const onAgregar = vi.fn();
    const arbol = expandir(ticket({ onQuitar, onAgregar }));
    (boton(arbol, "Restar una unidad de Café chico").props.onClick as () => void)();
    (boton(arbol, "Sumar una unidad de Medialuna").props.onClick as () => void)();
    expect(onQuitar).toHaveBeenCalledWith("a");
    expect(onAgregar).toHaveBeenCalledWith(expect.objectContaining({ _id: "b" }));
  });
  it("Deshacer llama a deshacer si se puede", () => {
    const onDeshacer = vi.fn();
    const b = boton(expandir(ticket({ onDeshacer })), "Deshacer último");
    expect(b.props["aria-disabled"]).toBe(false);
    (b.props.onClick as () => void)();
    expect(onDeshacer).toHaveBeenCalledTimes(1);
  });
  it("Deshacer queda deshabilitado y no llama si !puedeDeshacer", () => {
    const onDeshacer = vi.fn();
    const b = boton(expandir(ticket({ onDeshacer, turno: { ...turno, puedeDeshacer: false } })), "Deshacer último");
    expect(b.props["aria-disabled"]).toBe(true);
    (b.props.onClick as () => void)();
    expect(onDeshacer).not.toHaveBeenCalled();
  });
  it("S11 vacío: $ 0, 0 ítems, mensaje de ticket vacío y Cerrar habilitado y sin motivo de bloqueo", () => {
    const onCerrar = vi.fn();
    const vacio = { lineas: [], total: 0, cantidadItems: 0, puedeDeshacer: false };
    const el = ticket({ turno: vacio, onCerrar });
    const h = renderToStaticMarkup(el);
    expect(h).toContain("$ 0");
    expect(h).toContain("0 ítems");
    expect(h).toContain(t.ticket.vacioTitulo);
    expect(h).not.toContain("cerrar-porque");
    expect(h).not.toContain("Sumá al menos un producto");
    const b = boton(expandir(el), "Cerrar");
    expect(b.props["aria-disabled"]).toBe(false);
    expect(b.props["aria-describedby"]).toBeUndefined();
    (b.props.onClick as () => void)();
    expect(onCerrar).toHaveBeenCalledTimes(1);
    expect(boton(expandir(el), "Deshacer último").props["aria-disabled"]).toBe(true);
  });
  it("Cerrar con ventas llama al callback (T4 engancha el diálogo)", () => {
    const onCerrar = vi.fn();
    const b = boton(expandir(ticket({ onCerrar })), "Cerrar");
    expect(b.props["aria-disabled"]).toBe(false);
    (b.props.onClick as () => void)();
    expect(onCerrar).toHaveBeenCalledTimes(1);
  });
});
