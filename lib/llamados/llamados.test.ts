import { describe, expect, it } from "vitest";
import { clavesLlamados, llamadosNuevos, motivoTexto } from "./llamados";

type L = { motivo: "pedir_cuenta" | "otro" | "necesito_algo"; texto: string | null };
const mesa = (id: string, ls: L[] | null) => ({ _id: id, sesion: ls === null ? null : { llamadosMotivos: ls } });

describe("llamadosNuevos", () => {
  const cuenta: L = { motivo: "pedir_cuenta", texto: null };
  it("la primera lectura es la línea de base: nada suena", () => {
    expect(llamadosNuevos(null, clavesLlamados([mesa("m1", [cuenta])]))).toBe(0);
  });
  it("un llamado de una mesa que no estaba suena", () => {
    const antes = clavesLlamados([mesa("m1", [cuenta]), mesa("m2", [])]);
    const ahora = clavesLlamados([mesa("m1", [cuenta]), mesa("m2", [{ motivo: "necesito_algo", texto: null }])]);
    expect(llamadosNuevos(antes, ahora)).toBe(1);
  });
  it("el mismo motivo en otra mesa es otro llamado; el texto de 'otro' distingue", () => {
    const antes = clavesLlamados([mesa("m1", [cuenta]), mesa("m2", [{ motivo: "otro", texto: "agua" }])]);
    const ahora = clavesLlamados([
      mesa("m1", [cuenta]),
      mesa("m2", [{ motivo: "otro", texto: "agua" }, { motivo: "otro", texto: "hielo" }, cuenta]),
    ]);
    expect(llamadosNuevos(antes, ahora)).toBe(2);
  });
  it("un Voy que cierra llamados no suena", () => {
    const antes = clavesLlamados([mesa("m1", [cuenta])]);
    expect(llamadosNuevos(antes, clavesLlamados([mesa("m1", [])]))).toBe(0);
  });
  it("volver a llamar el mismo motivo después de un Voy suena de nuevo", () => {
    const conLlamado = clavesLlamados([mesa("m1", [cuenta])]);
    const sinLlamado = clavesLlamados([mesa("m1", [])]);
    expect(llamadosNuevos(conLlamado, sinLlamado)).toBe(0);
    expect(llamadosNuevos(sinLlamado, conLlamado)).toBe(1);
  });
  it("mesas libres no aportan claves", () => {
    expect(clavesLlamados([mesa("m1", null)]).size).toBe(0);
  });
});

describe("motivoTexto", () => {
  it("usa el rótulo del motivo", () => {
    expect(motivoTexto("pedir_cuenta", null)).toBe("Pedir la cuenta");
  });
  it("otro agrega el texto", () => {
    expect(motivoTexto("otro", "una servilleta")).toBe("Otro: una servilleta");
  });
  it("otro sin texto queda solo con el rótulo", () => {
    expect(motivoTexto("otro", null)).toBe("Otro");
  });
});
