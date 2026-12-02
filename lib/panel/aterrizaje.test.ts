import { describe, expect, it } from "vitest";
import { bars } from "@/bars";
import { primeraPestana } from "./aterrizaje";

const { copy } = Object.values(bars)[0];
const nav = copy.panel.nav;

describe("primeraPestana", () => {
  it("lands on the first visible available tab by permission", () => {
    expect(primeraPestana(nav, ["tables.open", "orders.read"])?.href).toBe("/panel/salon");
    expect(primeraPestana(nav, ["orders.read"])?.href).toBe("/panel/pedidos");
    expect(primeraPestana(nav, ["payments.refund"])?.href).toBe("/panel/pagos");
  });
  it("skips tabs that are not built yet", () => {
    expect(primeraPestana(nav, ["cash.open", "products.read"])?.href).toBe("/panel/carta");
  });
  it("lands on Reservas for who only manages reservations", () => {
    expect(primeraPestana(nav, ["reservations.manage"])?.href).toBe("/panel/reservas");
  });
  it("does not filter when the permissions are unknown", () => {
    expect(primeraPestana(nav, null)?.href).toBe(nav.find((i) => i.disponible)!.href);
  });
  it("is null when nothing is left", () => {
    expect(primeraPestana(nav, [])).toBeNull();
    expect(primeraPestana(nav, ["cash.open"])).toBeNull();
  });
  it("the panel nav no longer has Hoy and calls the tab Take away", () => {
    expect(nav.map((i) => i.label)).not.toContain("Hoy");
    expect(nav.find((i) => i.href === "/panel/pedidos")?.label).toBe("Take away");
  });
});
