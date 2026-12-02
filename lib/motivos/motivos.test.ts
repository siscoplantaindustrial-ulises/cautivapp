import { describe, expect, it } from "vitest";
import { MOTIVOS_ANULAR, MOTIVOS_DEVOLUCION, MOTIVOS_RECHAZO, OTRO, resolverMotivo } from "./motivos";

describe("listas de motivos rápidos", () => {
  it("anular (S1)", () => {
    expect(MOTIVOS_ANULAR).toEqual(["Error al cargar", "El cliente cambió de idea", "Sin stock", "Otro"]);
  });
  it("rechazo take away (S2)", () => {
    expect(MOTIVOS_RECHAZO).toEqual(["Sin stock", "Cocina saturada", "Estamos por cerrar", "Otro"]);
  });
  it("devolución (S3)", () => {
    expect(MOTIVOS_DEVOLUCION).toEqual(["Plato frío o mal hecho", "Sin stock", "Cobro equivocado", "Pedido cancelado", "Otro"]);
  });
  it("todas terminan en Otro", () => {
    for (const l of [MOTIVOS_ANULAR, MOTIVOS_RECHAZO, MOTIVOS_DEVOLUCION]) expect(l[l.length - 1]).toBe(OTRO);
  });
});

describe("resolverMotivo", () => {
  it("sin selección no hay motivo", () => {
    expect(resolverMotivo(null, "algo")).toBeNull();
  });
  it("un motivo rápido se manda tal cual e ignora el texto", () => {
    expect(resolverMotivo("Sin stock", "ignorado")).toBe("Sin stock");
  });
  it("Otro exige texto: vacío o solo espacios no vale", () => {
    expect(resolverMotivo(OTRO, "")).toBeNull();
    expect(resolverMotivo(OTRO, "   ")).toBeNull();
  });
  it("Otro manda el texto recortado", () => {
    expect(resolverMotivo(OTRO, "  se cortó la luz ")).toBe("se cortó la luz");
  });
});

describe("preset reasons reach the server unchanged (usabilidad S2, S3)", () => {
  it("a preset reason is sent as is; an empty Otro or no choice is incomplete", () => {
    for (const m of [...MOTIVOS_RECHAZO, ...MOTIVOS_DEVOLUCION, ...MOTIVOS_ANULAR].filter((x) => x !== OTRO)) {
      expect(resolverMotivo(m, "  ignored  ")).toBe(m);
    }
    expect(resolverMotivo(OTRO, "   ")).toBeNull();
    expect(resolverMotivo(null, "x")).toBeNull();
  });
});
