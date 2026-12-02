import { describe, expect, it } from "vitest";
import { alternarItem, personasTexto, presentesValidos } from "./reservas";

describe("presentesValidos", () => {
  it("acepta de 5 a 50", () => {
    expect(presentesValidos("5")).toBe(5);
    expect(presentesValidos(" 12 ")).toBe(12);
    expect(presentesValidos("50")).toBe(50);
  });
  it("rechaza menos de 5, más de 50, vacío, decimales y texto", () => {
    for (const t of ["4", "0", "51", "", "5,5", "5.5", "-6", "seis", "1e1"]) expect(presentesValidos(t), t).toBeNull();
  });
});

describe("alternarItem", () => {
  it("agrega y quita sin cambiar el orden de los demás", () => {
    expect(alternarItem(["a"], "b")).toEqual(["a", "b"]);
    expect(alternarItem(["a", "b", "c"], "b")).toEqual(["a", "c"]);
  });
});

describe("personasTexto", () => {
  it("singular y plural", () => {
    expect(personasTexto(1)).toBe("1 persona");
    expect(personasTexto(6)).toBe("6 personas");
  });
});
