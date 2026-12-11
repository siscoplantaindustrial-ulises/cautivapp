import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { copy } from "@/bars/la-cautiva/copy";
import { TicketCuenta } from "@/components/cuenta/ticket-cuenta";
import type { Cuenta } from "@/convex/_lib/cuenta";

const base = { opciones: [], anulado: false as const, descuento: 0, pagado: false };
const cuenta = (conPersonas: boolean): Cuenta => ({
  items: [
    { ...base, nombre: "Pizza libre", cantidad: 3, precioUnitario: 2500000, subtotal: 7500000, itemId: "i1" as never, promoLibre: { nombre: "Pizza libre", rol: "cobro" } },
    { ...base, nombre: "Muzzarella", cantidad: 2, precioUnitario: 0, subtotal: 0, itemId: "i2" as never, promoLibre: { nombre: "Pizza libre", rol: "porLaLibre" } },
    { ...base, nombre: "Flan", cantidad: 1, precioUnitario: 300000, subtotal: 300000, itemId: "i3" as never },
  ],
  consumo: 7800000,
  descuentos: 0,
  pagado: 0,
  enProceso: 0,
  saldo: 7800000,
  ...(conPersonas
    ? {
        porPersona: {
          personas: [
            {
              id: "p1" as never,
              nombre: "Ana",
              subtotal: 7800000,
              falta: 7800000,
              items: [
                { itemId: "i1" as never, nombre: "Pizza libre", opciones: [], cantidad: 3, monto: 7500000, pagado: false, enProceso: false, bonificado: false, compartido: false, falta: 0 },
                { itemId: "i2" as never, nombre: "Muzzarella", opciones: [], cantidad: 2, monto: 0, pagado: false, enProceso: false, bonificado: false, compartido: false, falta: 0 },
              ],
            },
          ],
          sinAsignar: [{ itemId: "i3" as never, nombre: "Flan", opciones: [], cantidad: 1, neto: 300000, pagado: false, enProceso: false, bonificado: false }],
        },
      }
    : {}),
});

describe("T3 S2 S4: la libre en la cuenta (mozo y comensal)", () => {
  it("copy en español", () => {
    expect(copy.libre.porLaLibre).toBe("por la libre");
    expect(copy.libre.porPersona).toBe("{monto} por persona");
  });

  it.each([false, true])("el ítem por la libre lleva la etiqueta y el de la libre su monto por persona (con personas: %s)", (conPersonas) => {
    const html = renderToStaticMarkup(<TicketCuenta cuenta={cuenta(conPersonas)} />);
    expect(html.match(/data-testid="etiqueta-libre"/g)).toHaveLength(1);
    expect(html).toContain("por la libre");
    expect(html).toContain("$ 25.000 por persona");
    expect(html).toContain("Muzzarella");
  });

  it("PRESERVE: una cuenta sin libre no muestra etiquetas de libre", () => {
    const c = cuenta(false);
    const html = renderToStaticMarkup(<TicketCuenta cuenta={{ ...c, items: [c.items[2]] }} />);
    expect(html).not.toContain("etiqueta-libre");
    expect(html).not.toContain("por persona");
  });
});
