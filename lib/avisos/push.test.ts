import { describe, expect, it } from "vitest";
import { claveServidor, datosSuscripcion, estadoSoporte } from "./push";

describe("claveServidor", () => {
  it("decodes the base64url VAPID public key to bytes", () => {
    expect([...claveServidor("AQID_-8")]).toEqual([1, 2, 3, 255, 239]);
  });
});

describe("datosSuscripcion (S6, S12)", () => {
  it("takes endpoint and keys from PushSubscription.toJSON()", () => {
    expect(
      datosSuscripcion({ endpoint: "https://push.example/x", keys: { p256dh: "BPk", auth: "au" } }),
    ).toEqual({ endpoint: "https://push.example/x", p256dh: "BPk", auth: "au" });
  });

  it.each([
    [{ keys: { p256dh: "BPk", auth: "au" } }],
    [{ endpoint: "https://push.example/x", keys: { auth: "au" } }],
    [{ endpoint: "https://push.example/x" }],
  ])("returns null for an incomplete subscription %#", (json) => {
    expect(datosSuscripcion(json)).toBeNull();
  });
});

describe("estadoSoporte", () => {
  const ok = { serviceWorker: true, pushManager: true, notification: true, clave: "BPk", permiso: "default" as const };
  it("disponible when the browser supports push and a key is configured", () => {
    expect(estadoSoporte(ok)).toBe("disponible");
  });
  it("sin-soporte without service worker, PushManager or Notification (iPhone outside the home screen)", () => {
    expect(estadoSoporte({ ...ok, pushManager: false })).toBe("sin-soporte");
    expect(estadoSoporte({ ...ok, serviceWorker: false })).toBe("sin-soporte");
    expect(estadoSoporte({ ...ok, notification: false })).toBe("sin-soporte");
  });
  it("sin-configurar without the VAPID public key", () => {
    expect(estadoSoporte({ ...ok, clave: "" })).toBe("sin-configurar");
    expect(estadoSoporte({ ...ok, clave: undefined })).toBe("sin-configurar");
  });
  it("bloqueado when the user denied notifications", () => {
    expect(estadoSoporte({ ...ok, permiso: "denied" })).toBe("bloqueado");
  });
});
