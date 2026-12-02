import { describe, expect, it } from "vitest";
import { CODIGOS_REVISION } from "@/convex/_lib/pagos";
import { explicarRevision } from "./revision";

const GENERICA = "Hay algo raro con este pago en Mercado Pago. Revisalo y marcalo como solucionado.";

describe("explicarRevision", () => {
  it("every code has a title and one plain sentence", () => {
    for (const codigo of CODIGOS_REVISION) {
      const r = explicarRevision({ motivo: "x (pago de Mercado Pago 1)", codigo });
      expect(r.titulo, codigo).not.toBe("");
      expect(r.explicacion, codigo).toMatch(/solucionado\.$/);
      expect(r.explicacion, codigo).not.toBe(GENERICA);
      expect(r.explicacion, codigo).not.toMatch(/Mercado Pago \d|\d{4}/);
    }
  });

  it("explains a duplicate payment", () => {
    expect(explicarRevision({ motivo: "pago duplicado (pago de Mercado Pago 1002)", codigo: "pago_duplicado" }).explicacion).toBe(
      "Mercado Pago cobró dos veces este pedido. Devolvé el pago repetido y marcalo como solucionado.",
    );
  });

  it("the code wins over the motivo", () => {
    expect(explicarRevision({ motivo: "pago duplicado (pago de Mercado Pago 1)", codigo: "moneda" }).titulo).toBe(
      explicarRevision({ motivo: "otra cosa", codigo: "moneda" }).titulo,
    );
  });

  it.each([
    ["monto inválido informado por Mercado Pago (pago de Mercado Pago 1)", "monto_invalido"],
    ["la moneda del pago no es ARS (pago de Mercado Pago 1)", "moneda"],
    ["el monto no coincide con el del intento (pago de Mercado Pago 1)", "monto_distinto"],
    ['estado "refunded" de Mercado Pago sin una devolución de la app (pago de Mercado Pago 1)', "devolucion_externa"],
    ['estado "charged_back" de Mercado Pago sin correspondencia (pago de Mercado Pago 1)', "estado_desconocido"],
    ['el estado "processing" de Mercado Pago no es válido para un pago approved (pago de Mercado Pago 1)', "estado_invalido"],
    ["pago duplicado (pago de Mercado Pago 1)", "pago_duplicado"],
    ["aprobado sobre un intento cerrado (pago de Mercado Pago 1)", "intento_cerrado"],
    ["aprobado sobre un intento con otro pago (pago de Mercado Pago 1)", "intento_con_otro_pago"],
    ["aprobado sobre un pedido cancelado (pago de Mercado Pago 1)", "pedido_cancelado"],
    ["aprobado sobre un pedido que se cobra al retirar (pago de Mercado Pago 1)", "pedido_al_retirar"],
  ] as const)("a row without code falls back on its motivo: %s", (motivo, codigo) => {
    expect(explicarRevision({ motivo })).toEqual(explicarRevision({ motivo, codigo }));
  });

  it("a motivo that matches nothing gets the generic sentence", () => {
    expect(explicarRevision({ motivo: "Monto distinto" })).toEqual({ titulo: "Pago en revisión", explicacion: GENERICA });
  });
});
