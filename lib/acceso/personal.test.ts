import { describe, expect, it } from "vitest";
import { alternarPermiso, ordenarPersonal, rellenar } from "./personal";

describe("ordenarPersonal", () => {
  it("orders active, invited, deactivated; then by name or email", () => {
    const filas = [
      { estado: "desactivada" as const, nombre: "Ana", email: "a@x.com" },
      { estado: "invitada" as const, nombre: null, email: "z@x.com" },
      { estado: "activa" as const, nombre: "Zoe", email: "zoe@x.com" },
      { estado: "activa" as const, nombre: "Beto", email: "b@x.com" },
    ];
    expect(ordenarPersonal(filas).map((f) => f.nombre ?? f.email)).toEqual(["Beto", "Zoe", "z@x.com", "Ana"]);
  });
  it("does not mutate the input", () => {
    const filas = [
      { estado: "invitada" as const, nombre: null, email: "b" },
      { estado: "activa" as const, nombre: "A", email: "a" },
    ];
    ordenarPersonal(filas);
    expect(filas[0].estado).toBe("invitada");
  });
});

describe("rellenar", () => {
  it("replaces known placeholders and leaves unknown ones", () => {
    expect(rellenar("¿Desactivar a {nombre}? {x}", { nombre: "Ana" })).toBe("¿Desactivar a Ana? {x}");
    expect(rellenar("{cantidad} permisos", { cantidad: 3 })).toBe("3 permisos");
  });
});

describe("alternarPermiso", () => {
  const catalogo = ["a", "b", "c"];
  it("adds in catalog order and removes", () => {
    expect(alternarPermiso(["c"], "a", catalogo)).toEqual(["a", "c"]);
    expect(alternarPermiso(["a", "c"], "a", catalogo)).toEqual(["c"]);
  });
});
