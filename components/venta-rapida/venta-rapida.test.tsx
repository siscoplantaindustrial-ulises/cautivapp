import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { textosVentaRapida as t } from "@/bars/la-cautiva/textos-venta-rapida";
import { EstadoSinTurno } from "./estado-sin-turno";
import { GestionAtajos } from "./gestion-atajos";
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
  it("todas las tarjetas llevan el mismo borde izquierdo, sea cual sea la categoría", () => {
    const h = renderToStaticMarkup(grilla());
    expect(h.match(/border-l-info/g)).toHaveLength(3);
    for (const otro of ["border-l-ornament", "border-l-accent", "border-l-primary"]) expect(h).not.toContain(otro);
  });

  describe("tarjeta vertical con la foto de la carta", () => {
    const conFoto = { ...prod("m", "Cerveza Miller 1LT", 1100000), fotoUrl: "https://ejemplo.test/miller.jpg" };
    const sinFoto = prod("h", "Cerveza Amstel", 700000);
    const cartaCervezas = [...carta, { categoryId: "c3", nombre: "Cervezas", productos: [conFoto, sinFoto] }];
    const cervezas = (extra: Partial<Parameters<typeof GrillaCarta>[0]> = {}) => grilla({ carta: cartaCervezas, categoriaId: "c3", ...extra });

    it("muestra la foto, el nombre y el precio, sin la etiqueta de categoría", () => {
      const h = renderToStaticMarkup(cervezas());
      expect(h).toContain('src="https://ejemplo.test/miller.jpg"');
      expect(h).toContain("Cerveza Miller 1LT");
      expect(h).toContain("$ 11.000");
      expect(h).not.toContain("rotulo");
    });
    it("un producto sin foto sigue mostrando nombre y precio, sin imagen", () => {
      const h = renderToStaticMarkup(cervezas({ carta: [{ categoryId: "c3", nombre: "Cervezas", productos: [sinFoto] }] }));
      expect(h).toContain("Cerveza Amstel");
      expect(h).toContain("$ 7.000");
      expect(h).not.toContain("<img");
    });
    it("tocar la tarjeta sigue sumando el producto", () => {
      const onAgregar = vi.fn();
      (boton(expandir(cervezas({ onAgregar })), "Cerveza Miller").props.onClick as () => void)();
      expect(onAgregar).toHaveBeenCalledWith(expect.objectContaining({ _id: "m" }));
    });
    it("las demás categorías también muestran su foto", () => {
      const cafe = { ...prod("a", "Café chico", 220000), fotoUrl: "https://ejemplo.test/cafe.jpg" };
      const h = renderToStaticMarkup(grilla({ carta: [{ categoryId: "c1", nombre: "Cafetería", productos: [cafe] }] }));
      expect(h).toContain('src="https://ejemplo.test/cafe.jpg"');
      expect(h).not.toContain("rotulo");
    });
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

describe("S12: atajos en la grilla y el ticket", () => {
  const atajos = [{ _id: "x1", nombre: "Fernet 2x1", precio: 1500000 }];
  const grilla = (extra: Partial<Parameters<typeof GrillaCarta>[0]> = {}) =>
    GrillaCarta({ carta, atajos, cantidades: {}, categoriaId: null, onCategoria: sinOp, onAgregar: sinOp, t, ...extra });

  it("muestra el grupo Atajos primero, con nombre y precio, antes que los productos", () => {
    const h = renderToStaticMarkup(grilla());
    expect(h).toContain("Fernet 2x1");
    expect(h).toContain("$ 15.000");
    expect(h.indexOf("Fernet 2x1")).toBeLessThan(h.indexOf("Café chico"));
    expect(h).toContain(">Atajos<");
  });
  it("tocar un atajo llama a agregar marcándolo como atajo; un producto no lleva la marca", () => {
    const onAgregar = vi.fn();
    const arbol = expandir(grilla({ onAgregar }));
    (boton(arbol, "Fernet 2x1").props.onClick as () => void)();
    expect(onAgregar).toHaveBeenLastCalledWith({ _id: "x1", nombre: "Fernet 2x1", precio: 1500000, atajo: true });
    (boton(arbol, "Medialuna").props.onClick as () => void)();
    expect(onAgregar).toHaveBeenLastCalledWith({ _id: "b", nombre: "Medialuna", precio: 90000 });
  });
  it("el chip Atajos filtra solo el grupo; sin atajos no hay chip ni grupo", () => {
    const onCategoria = vi.fn();
    (boton(expandir(grilla({ onCategoria })), /^\s*Atajos/).props.onClick as () => void)();
    expect(onCategoria).toHaveBeenCalledWith("atajos");
    const h = renderToStaticMarkup(grilla({ categoriaId: "atajos" }));
    expect(h).toContain("Fernet 2x1");
    expect(h).not.toContain("Café chico");
    expect(renderToStaticMarkup(grilla({ atajos: [] }))).not.toContain("Atajos");
  });
  it("muestra el contador del atajo en el ticket", () => {
    expect(renderToStaticMarkup(grilla({ cantidades: { x1: 2 } }))).toContain("2 en el ticket");
  });
  it("el ticket suma y resta un atajo con su id, sin confundirlo con un producto", () => {
    const onAgregar = vi.fn();
    const onQuitar = vi.fn();
    const turno = { lineas: [{ atajoId: "x1", nombre: "Fernet 2x1", precioUnitario: 1500000, cantidad: 2, subtotal: 3000000 }], total: 3000000, cantidadItems: 2, puedeDeshacer: true };
    const arbol = expandir(TicketVivo({ turno, t, onAgregar, onQuitar, onDeshacer: sinOp, onCerrar: sinOp }));
    expect(renderToStaticMarkup(TicketVivo({ turno, t, onAgregar, onQuitar, onDeshacer: sinOp, onCerrar: sinOp }))).toContain("2 × $ 15.000");
    (boton(arbol, "Sumar una unidad de Fernet 2x1").props.onClick as () => void)();
    (boton(arbol, "Restar una unidad de Fernet 2x1").props.onClick as () => void)();
    expect(onAgregar).toHaveBeenCalledWith({ _id: "x1", nombre: "Fernet 2x1", precio: 1500000, atajo: true });
    expect(onQuitar).toHaveBeenCalledWith("x1");
  });
});

describe("S12: gestión de atajos", () => {
  const lista = [
    { _id: "x1", nombre: "Fernet 2x1", precio: 1500000, activo: true, orden: 1 },
    { _id: "x2", nombre: "Gin 2x1", precio: 1800000, activo: false, orden: 2 },
  ];
  const acciones = () => ({ onCrear: vi.fn(), onEditar: vi.fn(), pendiente: false, error: null });
  it("vacío: invita a crear el primero con ejemplo Fernet 2x1 / $ 15.000", () => {
    const h = renderToStaticMarkup(createElement(GestionAtajos, { atajos: [], t, ...acciones() }));
    for (const s of [t.gestionAtajos.vacioTitulo, 'placeholder="Fernet 2x1"', 'placeholder="$ 15.000"', t.gestionAtajos.crear]) expect(h).toContain(s);
  });
  it("lista nombre, precio y estado; el desactivado se marca", () => {
    const h = renderToStaticMarkup(createElement(GestionAtajos, { atajos: lista, t, ...acciones() }));
    for (const s of ["Fernet 2x1", "$ 15.000", "Gin 2x1", "$ 18.000", "Desactivado", "Desactivar Fernet 2x1", "Activar Gin 2x1", "Editar Fernet 2x1"]) expect(h).toContain(s);
    expect(h).not.toContain(t.gestionAtajos.vacioTitulo);
  });
  it("activar/desactivar llama a editar con el estado contrario", () => {
    const a = acciones();
    const arbol = expandir(createElement(GestionAtajos, { atajos: lista, t, ...a }));
    (boton(arbol, "Desactivar Fernet 2x1").props.onClick as () => void)();
    expect(a.onEditar).toHaveBeenLastCalledWith("x1", { activo: false });
    (boton(arbol, "Activar Gin 2x1").props.onClick as () => void)();
    expect(a.onEditar).toHaveBeenLastCalledWith("x2", { activo: true });
  });
  it("Eliminar convive con Desactivar y pide confirmación: pregunta, Sí, eliminar y Volver", () => {
    const a = { ...acciones(), onEliminar: vi.fn(), onConfirmarEliminar: vi.fn() };
    const h = renderToStaticMarkup(createElement(GestionAtajos, { atajos: lista, t, ...a }));
    for (const s of ["Eliminar Fernet 2x1", "Desactivar Fernet 2x1"]) expect(h).toContain(s);
    expect(h).not.toContain("Sí, eliminar");
    (boton(expandir(createElement(GestionAtajos, { atajos: lista, t, ...a })), "Eliminar Fernet 2x1").props.onClick as () => void)();
    expect(a.onConfirmarEliminar).toHaveBeenLastCalledWith("x1");
    expect(a.onEliminar).not.toHaveBeenCalled();
    const conf = { ...a, confirmandoEliminarId: "x1" };
    const arbol = expandir(createElement(GestionAtajos, { atajos: lista, t, ...conf }));
    const hc = renderToStaticMarkup(createElement(GestionAtajos, { atajos: lista, t, ...conf }));
    expect(hc).toContain("¿Eliminar Fernet 2x1?");
    (boton(arbol, "Sí, eliminar").props.onClick as () => void)();
    expect(a.onEliminar).toHaveBeenCalledWith("x1");
    (boton(arbol, "Volver").props.onClick as () => void)();
    expect(a.onConfirmarEliminar).toHaveBeenLastCalledWith(null);
  });
});
