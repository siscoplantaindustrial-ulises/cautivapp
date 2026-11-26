import { describe, expect, it } from "vitest";
import {
  PAYMENT_ESTADOS,
  type PaymentEstado,
  assertDevolucion,
  assertMonto,
  camino,
  estadoDesdeMp,
  estadoTrasDevolucion,
  puedeTransicionar,
} from "./pagos";

const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as { data?: { code?: string; message?: string } }).data;
  }
  return undefined;
};

describe("payment state machine (S12)", () => {
  // S12: the spec's arrows, plus approved → refunded for a total refund (RF4, Log D1).
  const VALIDAS: [PaymentEstado, PaymentEstado][] = [
    ["created", "pending"],
    ["pending", "processing"],
    ["processing", "approved"],
    ["processing", "rejected"],
    ["pending", "expired"],
    ["pending", "cancelled"],
    ["approved", "partially_refunded"],
    ["partially_refunded", "refunded"],
    ["approved", "refunded"],
    ["approved", "annulled"], // pago-en-mesa S11: a manual table payment annulled by mistake
  ];

  it("allows exactly the listed transitions and no other", () => {
    for (const from of PAYMENT_ESTADOS) {
      for (const to of PAYMENT_ESTADOS) {
        const esperada = VALIDAS.some(([a, b]) => a === from && b === to);
        expect(puedeTransicionar(from, to), `${from} → ${to}`).toBe(esperada);
      }
    }
  });

  it("R6: an approved payment never goes back to pending or processing", () => {
    expect(puedeTransicionar("approved", "pending")).toBe(false);
    expect(puedeTransicionar("approved", "processing")).toBe(false);
    expect(camino("approved", "pending")).toBeNull();
    expect(camino("refunded", "approved")).toBeNull();
  });

  it("camino walks valid steps only, and is empty when already there", () => {
    expect(camino("pending", "approved")).toEqual(["processing", "approved"]);
    expect(camino("pending", "rejected")).toEqual(["processing", "rejected"]);
    expect(camino("created", "approved")).toEqual(["pending", "processing", "approved"]);
    expect(camino("pending", "cancelled")).toEqual(["cancelled"]);
    expect(camino("processing", "processing")).toEqual([]);
    expect(camino("processing", "cancelled")).toBeNull();
    expect(camino("rejected", "approved")).toBeNull();
    expect(camino("expired", "approved")).toBeNull();
  });
});

describe("Mercado Pago Orders status mapping (L23 b)", () => {
  it("processed accredited or partially_refunded → approved", () => {
    expect(estadoDesdeMp("processed", "accredited", "processing")).toBe("approved");
    expect(estadoDesdeMp("processed", "partially_refunded", "processing")).toBe("approved");
  });

  it("created → pending", () => {
    expect(estadoDesdeMp("created", null, "created")).toBe("pending");
  });

  it("processing and action_required (any detail) → processing", () => {
    for (const [s, d] of [
      ["processing", "in_process"],
      ["processing", "pending_review_manual"],
      ["action_required", "waiting_payment"],
      ["action_required", "waiting_transfer"],
      ["action_required", "waiting_capture"],
      ["action_required", "waiting_retry"],
    ] as const) {
      expect(estadoDesdeMp(s, d, "pending"), `${s}/${d}`).toBe("processing");
    }
  });

  it("failed → rejected", () => {
    expect(estadoDesdeMp("failed", "rejected_by_bank", "processing")).toBe("rejected");
  });

  it("canceled → cancelled from pending, rejected from processing (no money moved)", () => {
    expect(estadoDesdeMp("canceled", "canceled", "pending")).toBe("cancelled");
    expect(estadoDesdeMp("canceled", null, "pending")).toBe("cancelled");
    expect(estadoDesdeMp("canceled", "expired", "processing")).toBe("rejected");
  });

  it("canceled/expired (the checkout lapsed by itself) → expired from pending, so the order is released", () => {
    expect(estadoDesdeMp("canceled", "expired", "pending")).toBe("expired");
  });

  it("needs a human (null): refunded, charged_back, unknown status, processed with another detail", () => {
    expect(estadoDesdeMp("refunded", "refunded", "approved")).toBeNull();
    expect(estadoDesdeMp("charged_back", null, "approved")).toBeNull();
    expect(estadoDesdeMp("whatever", null, "pending")).toBeNull();
    expect(estadoDesdeMp("processed", "something_new", "processing")).toBeNull();
  });

  it("the old Payments API statuses no longer map", () => {
    expect(estadoDesdeMp("approved", null, "processing")).toBeNull();
    expect(estadoDesdeMp("in_process", null, "pending")).toBeNull();
  });
});

describe("S11: amount validation", () => {
  it("accepts positive integer cents", () => {
    expect(() => assertMonto(1)).not.toThrow();
    expect(() => assertMonto(150000)).not.toThrow();
  });

  it("rejects zero, negatives, fractions and non-finite amounts", () => {
    for (const m of [0, -1, 10.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(code(() => assertMonto(m)), String(m)).toEqual({
        code: "INVALID_INPUT",
        message: "El monto tiene que ser mayor a cero.",
      });
    }
  });
});

describe("S7 R7: refunds never exceed what was collected", () => {
  it("accepts a refund up to the remaining amount", () => {
    expect(() => assertDevolucion({ cobrado: 1000, devuelto: 0, monto: 1000 })).not.toThrow();
    expect(() => assertDevolucion({ cobrado: 1000, devuelto: 400, monto: 600 })).not.toThrow();
  });

  it("rejects a refund larger than what remains", () => {
    expect(code(() => assertDevolucion({ cobrado: 1000, devuelto: 400, monto: 601 }))).toEqual({
      code: "CONFLICT",
      message: "La devolución supera lo cobrado.",
    });
    expect(code(() => assertDevolucion({ cobrado: 1000, devuelto: 1000, monto: 1 }))).toEqual({
      code: "CONFLICT",
      message: "La devolución supera lo cobrado.",
    });
  });

  it("fails closed when the collected or refunded totals are not integer cents", () => {
    expect(code(() => assertDevolucion({ cobrado: Number.NaN, devuelto: 0, monto: 1 }))).toEqual({ code: "INTERNAL" });
    expect(code(() => assertDevolucion({ cobrado: 1000, devuelto: Number.NaN, monto: 1 }))).toEqual({ code: "INTERNAL" });
  });

  it("rejects a non-positive refund", () => {
    expect(code(() => assertDevolucion({ cobrado: 1000, devuelto: 0, monto: 0 }))).toEqual({
      code: "INVALID_INPUT",
      message: "El monto tiene que ser mayor a cero.",
    });
  });

  it("derives the state after a refund", () => {
    expect(estadoTrasDevolucion({ cobrado: 1000, devuelto: 1000 })).toBe("refunded");
    expect(estadoTrasDevolucion({ cobrado: 1000, devuelto: 1 })).toBe("partially_refunded");
  });
});
