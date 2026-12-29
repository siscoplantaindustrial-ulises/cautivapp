import { describe, expect, it } from "vitest";
import {
  CLAVE_ACCESO,
  CLAVE_DISPOSITIVO,
  borrarAcceso,
  dispositivoDe,
  guardarAcceso,
  leerAcceso,
  resolverSolicitud,
  vistaLanding,
  vistaMesa,
  type Almacen,
} from "./acceso";

function memoria(): Almacen & { datos: Map<string, string> } {
  const datos = new Map<string, string>();
  return {
    datos,
    getItem: (k) => datos.get(k) ?? null,
    setItem: (k, v) => void datos.set(k, v),
    removeItem: (k) => void datos.delete(k),
  };
}

describe("dispositivo", () => {
  it("se genera una vez y se reutiliza", () => {
    const a = memoria();
    const id = dispositivoDe(a, () => "abcdefgh-1234-5678-9012");
    expect(id).toBe("abcdefgh-1234-5678-9012");
    expect(dispositivoDe(a, () => "otro-otro-otro-otro-1")).toBe(id);
  });
  it("regenera si lo guardado no cumple el formato", () => {
    const a = memoria();
    a.setItem(CLAVE_DISPOSITIVO, "corto");
    expect(dispositivoDe(a, () => "abcdefgh-1234-5678-9012")).toBe("abcdefgh-1234-5678-9012");
  });
  it("sin almacenamiento igual devuelve un id valido", () => {
    expect(dispositivoDe(null, () => "abcdefgh-1234-5678-9012")).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
  });
});

describe("acceso guardado", () => {
  it("guarda uno solo por dispositivo (el ultimo gana)", () => {
    const a = memoria();
    guardarAcceso(a, { qrId: "q1", token: "t1" });
    guardarAcceso(a, { qrId: "q2", token: "t2" });
    expect(leerAcceso(a)).toEqual({ qrId: "q2", token: "t2" });
  });
  it("borrar y datos corruptos dan null", () => {
    const a = memoria();
    guardarAcceso(a, { qrId: "q1", token: "t1" });
    borrarAcceso(a);
    expect(leerAcceso(a)).toBeNull();
    a.setItem(CLAVE_ACCESO, "{no");
    expect(leerAcceso(a)).toBeNull();
    a.setItem(CLAVE_ACCESO, JSON.stringify({ qrId: 1 }));
    expect(leerAcceso(a)).toBeNull();
    expect(leerAcceso(null)).toBeNull();
  });
});

describe("vistaLanding", () => {
  const acc = { qrId: "q", token: "t" };
  const abierta = { numero: 3 };
  it("cargando mientras hay consultas pendientes", () => {
    expect(vistaLanding(undefined, acc, undefined)).toBe("cargando");
    expect(vistaLanding(abierta, acc, undefined)).toBe("cargando");
  });
  it("mesa inexistente", () => expect(vistaLanding(null, null, undefined)).toBe("no_encontrada"));
  it("sin acceso guardado entra directamente, tambien en una mesa libre", () => expect(vistaLanding(abierta, null, undefined)).toBe("entrar"));
  it("con acceso activo va a la mesa", () => {
    expect(vistaLanding(abierta, acc, { estado: "activo" })).toBe("mesa");
  });
  it("acceso muerto o desconocido vuelve a entrar", () => {
    for (const e of ["pendiente", "rechazado", "vencido", "revocado"] as const) expect(vistaLanding(abierta, acc, { estado: e })).toBe("entrar");
    expect(vistaLanding(abierta, acc, null)).toBe("entrar");
  });
});

describe("vistaMesa", () => {
  const acc = { qrId: "q", token: "t" };
  const ses = { numero: 3 };
  it("sin acceso guardado queda vacio", () => expect(vistaMesa(null, undefined, undefined)).toBe("vacio"));
  it("con sesion muestra datos", () => expect(vistaMesa(acc, ses, { estado: "activo" })).toBe("datos"));
  it("cargando mientras falta una consulta", () => {
    expect(vistaMesa(acc, undefined, undefined)).toBe("cargando");
    expect(vistaMesa(acc, null, undefined)).toBe("cargando");
  });
  it("sin sesion y acceso muerto o desconocido termino", () => {
    expect(vistaMesa(acc, null, { estado: "revocado" })).toBe("termino");
    expect(vistaMesa(acc, null, null)).toBe("termino");
  });
});

describe("resolverSolicitud", () => {
  it("ok guarda token", () => {
    expect(resolverSolicitud({ ok: true, token: "tok" })).toEqual({ tipo: "ok", token: "tok" });
  });
  it("error muestra el mensaje tal cual", () => {
    expect(resolverSolicitud({ ok: false, motivo: "muchos", mensaje: "Hay demasiados celulares en esta mesa; llamá al mozo." })).toEqual({
      tipo: "error",
      mensaje: "Hay demasiados celulares en esta mesa; llamá al mozo.",
    });
  });
});

describe("resolverSolicitud: clave", () => {
  it("los motivos de clave muestran el campo para escribirla", () => {
    for (const motivo of ["clave", "clave_incorrecta", "clave_bloqueada"]) {
      expect(resolverSolicitud({ ok: false, motivo, mensaje: "m" })).toEqual({ tipo: "clave", mensaje: "m" });
    }
  });
});

describe("nuevoDispositivo", () => {
  it("builds a valid device id with getRandomValues, even where randomUUID is missing (plain http on the LAN)", async () => {
    const { nuevoDispositivo } = await import("./acceso");
    const original = crypto.randomUUID;
    Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true });
    try {
      const a = nuevoDispositivo();
      const b = nuevoDispositivo();
      expect(a).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
      expect(b).not.toBe(a);
    } finally {
      Object.defineProperty(crypto, "randomUUID", { value: original, configurable: true });
    }
  });
});
