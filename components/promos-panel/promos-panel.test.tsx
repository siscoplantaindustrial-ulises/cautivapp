import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { laCautiva } from "@/bars/la-cautiva";
import type { Cuenta } from "@/convex/_lib/cuenta";
import { TicketCuenta } from "@/components/cuenta/ticket-cuenta";
import { EtiquetaPromo } from "./etiqueta-promo";
import { AvisosPromo, VistaPrevia } from "./formulario-promo";

const t = laCautiva.copy.promosPanel;

const cuenta = (conPromo: boolean): Cuenta => ({
  items: [
    {
      anulado: false,
      nombre: "Hamburguesa",
      opciones: [],
      cantidad: 2,
      precioUnitario: 100000,
      subtotal: 200000,
      descuento: conPromo ? 20000 : 0,
      ...(conPromo ? { promo: { nombre: "Martes de burgers", tipo: "porcentaje" as const, valor: 10, descuento: 20000 } } : {}),
      pagado: false,
    },
  ],
  consumo: 200000,
  descuentos: conPromo ? 20000 : 0,
  pagado: 0,
  enProceso: 0,
  saldo: conPromo ? 180000 : 200000,
});

describe("vista previa y avisos (S11)", () => {
  it("muestra los precios de ejemplo y marca lo que sale gratis", () => {
    const html = renderToStaticMarkup(
      <VistaPrevia
        t={t}
        vista={{
          ejemplos: [
            { productId: "p1", nombre: "Hamburguesa", precioLista: 100000, precioUnaUnidad: 80000, totalDosUnidades: 160000, totalDosUnidadesLista: 200000, gratis: false },
            { productId: "p2", nombre: "Papas", precioLista: 50000, precioUnaUnidad: 0, totalDosUnidades: 0, totalDosUnidadesLista: 100000, gratis: true },
          ],
        }}
      />,
    );
    expect(html).toContain("Hamburguesa");
    expect(html).toContain("1 unidad: $ 1.000 → $ 800");
    expect(html).toContain("2 unidades: $ 2.000 → $ 1.600");
    expect(html.match(/Sale gratis/g)).toHaveLength(1);
  });

  it("sin productos alcanzados lo dice", () => {
    expect(renderToStaticMarkup(<VistaPrevia t={t} vista={{ ejemplos: [] }} />)).toContain(t.vistaPrevia.vacio);
  });

  it("los avisos (superpuesta, regala) se ven con el texto del servidor; sin avisos no hay nada", () => {
    const html = renderToStaticMarkup(
      <AvisosPromo
        t={t}
        avisos={[
          { codigo: "regala", mensaje: "Esta promo deja Papas gratis." },
          { codigo: "superpuesta", mensaje: "Se superpone con la promo Otra." },
        ]}
      />,
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain(t.avisos.titulo);
    expect(html).toContain("Esta promo deja Papas gratis.");
    expect(html).toContain("Se superpone con la promo Otra.");
    expect(renderToStaticMarkup(<AvisosPromo t={t} avisos={[]} />)).toBe("");
  });
});

describe("la promo en la cuenta (RF2, S12)", () => {
  it("el personal ve el nombre y lo descontado bajo el ítem", () => {
    const html = renderToStaticMarkup(<TicketCuenta cuenta={cuenta(true)} textoPromo={t.etiqueta} />);
    expect(html).toContain("Promo Martes de burgers −$ 200");
  });

  it("sin promo en el ítem no hay etiqueta", () => {
    expect(renderToStaticMarkup(<TicketCuenta cuenta={cuenta(false)} textoPromo={t.etiqueta} />)).not.toContain("etiqueta-promo");
  });

  it("el comensal (sin textos de promo) nunca la ve, aunque el dato llegara", () => {
    const html = renderToStaticMarkup(<TicketCuenta cuenta={cuenta(true)} />);
    expect(html).not.toContain("Martes de burgers");
    expect(html).not.toContain("etiqueta-promo");
  });

  it("la etiqueta suelta", () => {
    expect(renderToStaticMarkup(<EtiquetaPromo promo={{ nombre: "X", descuento: 5000 }} texto={t.etiqueta} />)).toContain("Promo X −$ 50");
    expect(renderToStaticMarkup(<EtiquetaPromo texto={t.etiqueta} />)).toBe("");
  });
});
