import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Cuenta } from "@/convex/_lib/cuenta";
import { TicketCuenta } from "./ticket-cuenta";

const cuenta = (promos?: NonNullable<Cuenta["promos"]>): Cuenta => ({
  items: [{ anulado: false, nombre: "Fernet Jarra", opciones: [], cantidad: 2, precioUnitario: 1400000, subtotal: 2800000, descuento: 1400000, pagado: false }],
  consumo: 2800000,
  descuentos: 1400000,
  pagado: 0,
  enProceso: 0,
  saldo: 1400000,
  ...(promos ? { promos } : {}),
});
const texto = (c: Cuenta, textoPromo?: string) => renderToStaticMarkup(<TicketCuenta cuenta={c} textoPromo={textoPromo} />).replace(/<[^>]+>/g, "|");

describe("promos-2x1-claro S5 L5: una línea por cada promo aplicada", () => {
  it("2x1: «Promo 2x1 −$ 14.000», en la cuenta del comensal y en la del personal", () => {
    const c = cuenta([{ nombre: "Jueves de fernet", tipo: "dosPorUno", descuento: 1400000 }]);
    expect(texto(c)).toContain("Promo 2x1 −$ 14.000");
    expect(texto(c, "Promo {nombre} −{monto}")).toContain("Promo 2x1 −$ 14.000");
  });

  it("porcentaje y monto: «Promo <nombre> −<monto>», una línea por promo", () => {
    const h = texto(
      cuenta([
        { nombre: "Martes de burgers", tipo: "porcentaje", descuento: 20000 },
        { nombre: "Mil menos", tipo: "monto", descuento: 100000 },
      ]),
    );
    expect(h).toContain("Promo Martes de burgers −$ 200");
    expect(h).toContain("Promo Mil menos −$ 1.000");
  });

  it("la lista de promos tiene su propia etiqueta, distinta de la línea «Descuentos»", () => {
    const h = renderToStaticMarkup(<TicketCuenta cuenta={cuenta([{ nombre: "X", tipo: "dosPorUno", descuento: 1400000 }])} />);
    expect(h).toContain('<ul aria-label="Promos aplicadas"');
  });

  it("sin promos no hay línea de promo", () => {
    expect(texto(cuenta())).not.toContain("Promo");
  });

  it("las líneas explican el descuento: Consumo, Descuentos y Saldo no cambian", () => {
    const tot = (h: string) => h.match(/Consumo.*Saldo\|+\$ [\d.]+/)?.[0];
    const sin = texto(cuenta());
    const con = texto(cuenta([{ nombre: "Jueves de fernet", tipo: "dosPorUno", descuento: 1400000 }]));
    expect(tot(con)).toBe(tot(sin));
    expect(tot(con)).toContain("-$ 14.000");
  });
});

describe("promo-libre T5 (L9a): la libre convive con las líneas por promo", () => {
  const conLibre: Cuenta = {
    items: [
      { anulado: false, nombre: "Pizza libre", opciones: [], cantidad: 2, precioUnitario: 2500000, subtotal: 5000000, descuento: 0, pagado: false, promoLibre: { nombre: "Pizza libre", rol: "cobro" } },
      { anulado: false, nombre: "Muzzarella", opciones: [], cantidad: 1, precioUnitario: 0, subtotal: 0, descuento: 0, pagado: false, promoLibre: { nombre: "Pizza libre", rol: "porLaLibre" } },
    ],
    consumo: 5000000,
    descuentos: 0,
    pagado: 0,
    enProceso: 0,
    saldo: 5000000,
  };

  it("sin promos automáticas la libre no agrega ninguna línea «Promo …» y los ítems por la libre llevan su etiqueta", () => {
    const h = texto(conLibre);
    expect(h).not.toContain("Promo");
    expect(h).not.toContain('aria-label="Promos aplicadas"');
    expect(h).toContain("por la libre");
  });

  it("con un 2x1 en la misma cuenta hay una sola línea de promo: la del 2x1", () => {
    const html = renderToStaticMarkup(<TicketCuenta cuenta={{ ...conLibre, descuentos: 1400000, saldo: 3600000, promos: [{ nombre: "2x1 flan", tipo: "dosPorUno", descuento: 1400000 }] }} />);
    expect(html.match(/data-testid="linea-promo"/g)).toHaveLength(1);
    expect(html.replace(/<[^>]+>/g, "|")).toContain("Promo 2x1 −$ 14.000");
    expect(html).toContain("por la libre");
  });
});

describe("ítems idénticos en una sola línea", () => {
  it("tres cervezas salteadas se ven como «3 × Cerveza» con la suma, y los totales no cambian", () => {
    const item = (nombre: string, precio: number) => ({ anulado: false as const, nombre, opciones: [], cantidad: 1, precioUnitario: precio, subtotal: precio, descuento: 0, pagado: false });
    const h = texto({ items: [item("Cerveza", 500000), item("Flan", 300000), item("Cerveza", 500000), item("Cerveza", 500000)], consumo: 1800000, descuentos: 0, pagado: 0, enProceso: 0, saldo: 1800000 });
    expect(h.match(/Cerveza/g)).toHaveLength(1);
    expect(h).toContain("3 × Cerveza");
    expect(h).toContain("$ 15.000");
    expect(h).toContain("$ 18.000");
  });
});

describe("«Mi mesa»: la versión corta del comensal", () => {
  const item = (itemId: string, nombre: string, precio: number) => ({ anulado: false as const, itemId, nombre, opciones: [], cantidad: 1, precioUnitario: precio, subtotal: precio, descuento: 0, pagado: false });
  const deItem = (itemId: string, nombre: string, monto: number) => ({ itemId, nombre, opciones: [], cantidad: 1, monto, falta: monto, compartido: false, bonificado: false, pagado: false, enProceso: false });
  const base = { items: [item("i1", "Pizza", 1000000), item("i2", "Flan", 400000)], consumo: 1400000, descuentos: 0, pagado: 0, enProceso: 0, saldo: 1400000 } as unknown as Cuenta;
  const conNombres = {
    ...base,
    porPersona: {
      personas: [
        { id: "p1", nombre: "Ana", subtotal: 1000000, falta: 1000000, items: [deItem("i1", "Pizza", 1000000)] },
        { id: "p2", nombre: "Beto", subtotal: 400000, falta: 400000, items: [deItem("i2", "Flan", 400000)] },
      ],
      sinAsignar: [],
    },
  } as unknown as Cuenta;
  const html = (c: Cuenta, soy: string | null = null) => renderToStaticMarkup(<TicketCuenta cuenta={c} comensal={{ soy }} />);

  it("sin pagos ni descuentos hay una sola línea: «Total»", () => {
    const h = html(base);
    expect(h).toContain("Total");
    for (const otra of ["Consumo", "Pagado", "Saldo", "Falta pagar"]) expect(h).not.toContain(otra);
  });
  it("con algo pagado: Consumo, Pagado y «Falta pagar»", () => {
    const h = html({ ...base, pagado: 400000, saldo: 1000000 });
    for (const linea of ["Consumo", "Pagado", "Falta pagar", "$ 10.000"]) expect(h).toContain(linea);
  });
  it("con nombres arranca abierto solo el grupo de «Soy …» y no repite «Pendiente»", () => {
    expect(html(conNombres).match(/<details open/g)).toBeNull();
    expect(html(conNombres, "p2").match(/<details open/g)).toHaveLength(1);
    expect(html(conNombres)).not.toContain("Pendiente");
  });
});
