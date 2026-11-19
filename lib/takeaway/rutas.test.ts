import { describe, expect, it } from "vitest";
import { formatearPesos } from "@/lib/carta/dinero";
import { agregar, totalCarrito } from "./carrito";
import { RUTA_CARRITO, RUTA_TAKEAWAY, rutaPlato, rutaSeguimiento } from "./rutas";

describe("rutas del take away (S15)", () => {
  it("todo cuelga de /take-away, nunca de /carta", () => {
    expect(RUTA_TAKEAWAY).toBe("/take-away");
    expect(RUTA_CARRITO).toBe("/take-away/carrito");
    expect(rutaPlato("abc")).toBe("/take-away/abc");
    expect(rutaSeguimiento("tok")).toBe("/take-away/pedido/tok");
  });

  it("codifica el token en la URL", () => {
    expect(rutaSeguimiento("a/b")).toBe("/take-away/pedido/a%2Fb");
  });
});

describe("importes del carrito: centavos → pesos como la carta", () => {
  it("180000 centavos se muestra $ 1.800, no $ 180.000", () => {
    const c = agregar([], { productId: "p", nombre: "Locro", opciones: [], variantes: [], precioUnitario: 180000, notas: "", cantidad: 1 });
    expect(formatearPesos(totalCarrito(c))).toBe("$ 1.800");
  });

  it("multiplica por cantidad antes de formatear y conserva centavos", () => {
    const c = agregar([], { productId: "p", nombre: "Flan", opciones: [], variantes: [], precioUnitario: 150050, notas: "", cantidad: 2 });
    expect(formatearPesos(totalCarrito(c))).toBe("$ 3.001");
    expect(formatearPesos(150050)).toBe("$ 1.500,50");
  });
});
