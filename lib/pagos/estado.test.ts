import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { puedePagarEnElLocal, puedeReintentar, vistaPagoOnline, type PagoOnline } from "./estado";

const con = (estado: string, checkoutUrl: string | null = null, falloPreferencia = false): PagoOnline => ({
  aprobado: false,
  intento: { estado, checkoutUrl, falloPreferencia },
});

describe("S5 S8: online payment view", () => {
  it("prepares the payment without an attempt or while created", () => {
    expect(vistaPagoOnline({ aprobado: false, intento: null })).toEqual({ tipo: "preparando" });
    expect(vistaPagoOnline(con("created"))).toEqual({ tipo: "preparando" });
    expect(vistaPagoOnline(con("pending"))).toEqual({ tipo: "preparando" });
  });
  it("offers the Mercado Pago link when pending with a checkout url", () => {
    expect(vistaPagoOnline(con("pending", "https://mp/x"))).toEqual({ tipo: "pagar", checkoutUrl: "https://mp/x" });
  });
  it("shows processing", () => {
    expect(vistaPagoOnline(con("processing"))).toEqual({ tipo: "procesando" });
  });
  it("offers retry after rejected, expired or cancelled", () => {
    for (const e of ["rejected", "expired", "cancelled"]) {
      const v = vistaPagoOnline(con(e));
      expect(v).toEqual({ tipo: "no_aprobado" });
      expect(puedeReintentar(v)).toBe(true);
    }
  });
  it("offers retry and pay at the venue when the preference failed", () => {
    const v = vistaPagoOnline(con("created", null, true));
    expect(v).toEqual({ tipo: "mp_no_responde" });
    expect(puedeReintentar(v)).toBe(true);
    expect(puedePagarEnElLocal(v)).toBe(true);
  });
  it("approved wins; pay at the venue is not offered while processing or paid", () => {
    expect(vistaPagoOnline({ aprobado: true, intento: null })).toEqual({ tipo: "aprobado" });
    expect(puedePagarEnElLocal({ tipo: "procesando" })).toBe(false);
    expect(puedePagarEnElLocal({ tipo: "aprobado" })).toBe(false);
    expect(puedePagarEnElLocal({ tipo: "preparando" })).toBe(true);
  });
  it("R2: the URL never drives the state", () => {
    for (const f of ["../../components/pagos/estado-pago-online.tsx", "../../components/takeaway/seguimiento.tsx", "./estado.ts"]) {
      const src = readFileSync(new URL(f, import.meta.url), "utf8");
      expect(src).not.toMatch(/useSearchParams|collection_status|payment_id|searchParams/);
    }
  });
});
