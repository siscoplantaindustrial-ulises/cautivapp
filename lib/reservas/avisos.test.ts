import { describe, expect, it } from "vitest";
import { estadoAviso } from "./avisos";

const RECORDATORIO = 1_795_100_400_000;

describe("estadoAviso (reservas S9)", () => {
  it("se ofrece solo con push disponible y recordatorio posible", () => {
    expect(estadoAviso({ soporte: "disponible", activo: false, recordatorioEn: RECORDATORIO })).toBe("ofrecer");
  });

  it("activo según el servidor, aunque el dispositivo no tenga suscripción propia", () => {
    expect(estadoAviso({ soporte: "disponible", activo: true, recordatorioEn: RECORDATORIO })).toBe("activo");
  });

  it.each(["sin-soporte", "sin-configurar"] as const)("sin push (%s) no se ofrece", (soporte) => {
    expect(estadoAviso({ soporte, activo: false, recordatorioEn: RECORDATORIO })).toBe("oculto");
  });

  it("con notificaciones bloqueadas explica cómo habilitarlas", () => {
    expect(estadoAviso({ soporte: "bloqueado", activo: false, recordatorioEn: RECORDATORIO })).toBe("bloqueado");
  });

  it("si el recordatorio ya no puede salir (pasaron las 12:00, empezó o no está activa) se oculta", () => {
    expect(estadoAviso({ soporte: "disponible", activo: false, recordatorioEn: null })).toBe("oculto");
    expect(estadoAviso({ soporte: "disponible", activo: true, recordatorioEn: null })).toBe("oculto");
  });

  it("mientras se lee el navegador o el servidor no se muestra nada", () => {
    expect(estadoAviso({ soporte: null, activo: false, recordatorioEn: RECORDATORIO })).toBe("oculto");
    expect(estadoAviso({ soporte: "disponible", activo: null, recordatorioEn: RECORDATORIO })).toBe("oculto");
  });
});
