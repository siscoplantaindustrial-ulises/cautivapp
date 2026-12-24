import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { laCautiva } from "@/bars/la-cautiva";
import type { Cuenta } from "@/convex/_lib/cuenta";
import { TicketCuenta } from "@/components/cuenta/ticket-cuenta";
import type { EstadoPromo } from "@/convex/_lib/promos";
import { textoGuardar } from "@/lib/promos-panel/etiquetas";
import { EtiquetaPromo } from "./etiqueta-promo";
import { AccionesPromo, AvisosPromo, ConfirmacionPromo, VistaPrevia, type Confirmacion } from "./formulario-promo";
import { BotonEstado } from "./pantalla-promos";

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
        tipo="porcentaje"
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

  it("2x1: dice en frases qué paga con 1 y con 2 unidades, con el precio real de la carta", () => {
    const html = renderToStaticMarkup(
      <VistaPrevia
        t={t}
        tipo="dosPorUno"
        vista={{
          ejemplos: [{ productId: "p1", nombre: "Fernet Jarra", precioLista: 1400000, precioUnaUnidad: 1400000, totalDosUnidades: 1400000, totalDosUnidadesLista: 2800000, gratis: false }],
        }}
      />,
    );
    expect(html).toContain("Fernet Jarra");
    expect(html).toContain("Pide 1 → paga $ 14.000 (sin promo todavía)");
    expect(html).toContain("Pide 2 → paga $ 14.000 en vez de $ 28.000: la 2.ª sale gratis");
    expect(html).not.toContain("1 unidad:");
    expect(html).not.toContain("2 unidades:");
  });

  it("porcentaje y monto conservan la vista previa de siempre", () => {
    const vista = {
      ejemplos: [{ productId: "p1", nombre: "Hamburguesa", precioLista: 100000, precioUnaUnidad: 80000, totalDosUnidades: 160000, totalDosUnidadesLista: 200000, gratis: false }],
    };
    for (const tipo of ["porcentaje", "monto"] as const) {
      const html = renderToStaticMarkup(<VistaPrevia t={t} tipo={tipo} vista={vista} />);
      expect(html).toContain("1 unidad: $ 1.000 → $ 800");
      expect(html).toContain("2 unidades: $ 2.000 → $ 1.600");
      expect(html).not.toContain("Pide ");
    }
  });

  it("el selector nombra el 2x1 por lo que hace; la lista de promos conserva el nombre corto", () => {
    expect(t.tiposSelector.dosPorUno).toBe("2x1 (la 2.ª sale gratis)");
    expect(t.tiposSelector.porcentaje).toBe(t.tipos.porcentaje);
    expect(t.tiposSelector.monto).toBe(t.tipos.monto);
    expect(t.tipos.dosPorUno).toBe("2x1");
  });

  it("sin productos alcanzados lo dice", () => {
    expect(renderToStaticMarkup(<VistaPrevia t={t} tipo="porcentaje" vista={{ ejemplos: [] }} />)).toContain(t.vistaPrevia.vacio);
  });

  it("la libre explica cuánto paga cada persona y que solo lo marcado sale $0", () => {
    const html = renderToStaticMarkup(
      <VistaPrevia
        t={t}
        tipo="libre"
        libre={{ monto: 1200000 }}
        vista={{ ejemplos: [{ productId: "p1", nombre: "Muzzarella", precioLista: 900000, precioUnaUnidad: 900000, totalDosUnidades: 1800000, totalDosUnidadesLista: 1800000, gratis: false }] }}
      />,
    );
    expect(html).toContain("Cada persona paga $ 12.000.");
    expect(html).toContain("Los productos que el mozo marca «por la libre» salen $ 0; los que no marca se cobran a precio de carta.");
    expect(html).toContain("Muzzarella");
    expect(html).toContain("Precio de carta: $ 9.000 · Por la libre: $ 0");
    expect(html).not.toContain("1 unidad:");
    expect(html).not.toContain("Sale gratis");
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

describe("promo libre en el panel (promo-libre T2)", () => {
  it("el tipo Libre tiene su texto y el de la lista", () => {
    expect(t.tipos.libre).toBe("Libre");
    expect(t.libre.porPersona).toBe("{monto} por persona");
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

describe("acciones de la promo (S11 L10, S14)", () => {
  const estados = ["borrador", "activa", "pausada", "vencida"] as const;
  const fila = (estado: EstadoPromo) => renderToStaticMarkup(<BotonEstado estado={estado} nombre="X" t={t} pendiente={false} onCambiar={() => {}} />);
  const editor = (estado: EstadoPromo) => renderToStaticMarkup(<AccionesPromo estado={estado} t={t} onPedir={() => {}} />);
  const ventana = (confirmando: Confirmacion) =>
    renderToStaticMarkup(<ConfirmacionPromo confirmando={confirmando} t={t} pendiente={false} onConfirmar={() => {}} onVolver={() => {}} />);

  it.each(estados)("la acción Borrar aparece en el estado %s", (estado) => {
    expect(editor(estado)).toContain(`>${t.acciones.borrar}<`);
  });

  it("no hay ninguna acción Activar, en ningún estado", () => {
    for (const estado of estados) expect(fila(estado) + editor(estado)).not.toMatch(/Activar/);
    expect(Object.keys(t.acciones)).not.toContain("activar");
  });

  it("la fila pausa y reanuda según el estado; vencer solo desde activa", () => {
    expect(fila("activa")).toContain(`>${t.acciones.pausar}<`);
    expect(fila("pausada")).toContain(`>${t.acciones.reanudar}<`);
    expect(fila("pausada")).not.toContain(`>${t.acciones.pausar}<`);
    expect(fila("borrador")).toBe("");
    expect(fila("vencida")).toBe("");
    expect(editor("activa")).toContain(`>${t.acciones.vencer}<`);
    for (const estado of ["borrador", "pausada", "vencida"] as const) expect(editor(estado)).not.toContain(`>${t.acciones.vencer}<`);
  });

  it("borrar pide confirmación en español antes de borrar; vencer sigue con la suya", () => {
    const borrar = ventana("borrar");
    expect(borrar).toContain(t.acciones.confirmarBorrar);
    expect(borrar).toContain(`>${t.acciones.siBorrar}<`);
    expect(borrar).toContain(`>${t.acciones.volver}<`);
    const vencer = ventana("vencer");
    expect(vencer).toContain(t.acciones.confirmarVencer);
    expect(vencer).toContain(`>${t.acciones.si}<`);
    expect(vencer).not.toContain(t.acciones.confirmarBorrar);
  });
});

describe("el botón de guardar dice que la promo sale activa (L10)", () => {
  it("alta o borrador heredado: Guardar y activar; editar activa o pausada: solo guarda los cambios", () => {
    expect(t.formulario.guardar).toBe("Guardar y activar");
    expect(textoGuardar(t.formulario, null)).toBe("Guardar y activar");
    expect(textoGuardar(t.formulario, "borrador")).toBe("Guardar y activar");
    expect(textoGuardar(t.formulario, "activa")).toBe(t.formulario.guardarCambios);
    expect(textoGuardar(t.formulario, "pausada")).toBe(t.formulario.guardarCambios);
    expect(t.formulario.guardada).toContain("activa");
  });
});
