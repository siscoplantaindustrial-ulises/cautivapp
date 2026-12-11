import { describe, expect, it } from "vitest";
import { accionesDeEstado, agruparPorEstado, alternar, camposDeTipo, convertirPromo, formDePromo, formVacio, sePuedeEditar, type FormPromo } from "./formulario";

const base = (c: Partial<FormPromo> = {}): FormPromo => ({
  ...formVacio(),
  nombre: "Martes de hamburguesas",
  tipo: "porcentaje",
  valor: "20",
  alcance: "producto",
  productIds: ["p1"],
  vigenciaDesde: "2026-12-01",
  vigenciaHasta: "2026-12-31",
  dias: [2],
  horaDesde: "20:00",
  horaHasta: "23:00",
  ...c,
});

const mensaje = (f: FormPromo) => {
  const r = convertirPromo(f);
  return r.ok ? null : r.mensaje;
};

describe("convertirPromo (S11: validación en español)", () => {
  it("un formulario completo se convierte, con el monto en centavos y los días ordenados", () => {
    const r = convertirPromo(base({ tipo: "monto", valor: "1.500,50", dias: [5, 2, 2], limiteUsos: " 40 " }));
    expect(r).toEqual({
      ok: true,
      valor: {
        nombre: "Martes de hamburguesas",
        tipo: "monto",
        valor: 150050,
        alcance: "producto",
        productIds: ["p1"],
        vigenciaDesde: "2026-12-01",
        vigenciaHasta: "2026-12-31",
        dias: [2, 5],
        horaDesde: "20:00",
        horaHasta: "23:00",
        limiteUsos: 40,
      },
    });
  });

  it("2x1 no manda valor ni toma el del formulario; categoría manda solo categorías", () => {
    const r = convertirPromo(base({ tipo: "dosPorUno", valor: "99", alcance: "categoria", productIds: ["p1"], categoryIds: ["c1"] }));
    expect(r).toMatchObject({ ok: true, valor: { tipo: "dosPorUno", alcance: "categoria", categoryIds: ["c1"] } });
    if (r.ok) {
      expect(r.valor).not.toHaveProperty("valor");
      expect(r.valor).not.toHaveProperty("productIds");
    }
  });

  it("cuenta no manda productos ni categorías", () => {
    const r = convertirPromo(base({ alcance: "cuenta", productIds: ["p1"] }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.valor).not.toHaveProperty("productIds");
  });

  it("los mensajes de error", () => {
    expect(mensaje(base({ nombre: "  " }))).toBe("Poné un nombre para la promo.");
    expect(mensaje(base({ valor: "0" }))).toBe("El porcentaje tiene que estar entre 1 y 100.");
    expect(mensaje(base({ valor: "101" }))).toBe("El porcentaje tiene que estar entre 1 y 100.");
    expect(mensaje(base({ valor: "abc" }))).toBe("El porcentaje tiene que estar entre 1 y 100.");
    expect(mensaje(base({ tipo: "monto", valor: "0" }))).toBe("El monto tiene que ser un importe entero mayor a 0.");
    expect(mensaje(base({ productIds: [] }))).toBe("Elegí al menos un producto.");
    expect(mensaje(base({ alcance: "categoria", categoryIds: [] }))).toBe("Elegí al menos una categoría.");
    expect(mensaje(base({ vigenciaDesde: "" }))).toBe("La vigencia tiene que tener fechas válidas (AAAA-MM-DD).");
    expect(mensaje(base({ vigenciaDesde: "2027-01-01" }))).toBe("La vigencia termina antes de empezar.");
    expect(mensaje(base({ dias: [] }))).toBe("Elegí al menos un día de la semana (0 a 6).");
    expect(mensaje(base({ horaDesde: "" }))).toBe("El horario tiene que ser HH:MM.");
    expect(mensaje(base({ horaDesde: "23:00", horaHasta: "20:00" }))).toBe("El horario tiene que empezar antes de terminar (no cruza la medianoche).");
    expect(mensaje(base({ limiteUsos: "0" }))).toBe("El límite de usos tiene que ser un número entero mayor a 0.");
    expect(mensaje(base({ limiteUsos: "2,5" }))).toBe("El límite de usos tiene que ser un número entero mayor a 0.");
  });

  it("el tope vacío es sin tope; el porcentaje acepta coma", () => {
    const r = convertirPromo(base({ valor: "12,5", limiteUsos: "" }));
    expect(r).toMatchObject({ ok: true, valor: { valor: 12.5 } });
    if (r.ok) expect(r.valor).not.toHaveProperty("limiteUsos");
  });
});

describe("promo libre (promo-libre S1 S3 S5)", () => {
  it("el monto es por persona, en centavos, y no manda límite aunque el campo tenga texto", () => {
    const r = convertirPromo(base({ tipo: "libre", valor: "12.000", limiteUsos: "40" }));
    expect(r).toEqual({
      ok: true,
      valor: {
        nombre: "Martes de hamburguesas",
        tipo: "libre",
        valor: 1200000,
        alcance: "producto",
        productIds: ["p1"],
        vigenciaDesde: "2026-12-01",
        vigenciaHasta: "2026-12-31",
        dias: [2],
        horaDesde: "20:00",
        horaHasta: "23:00",
      },
    });
  });

  it("acepta categorías y manda solo categorías", () => {
    const r = convertirPromo(base({ tipo: "libre", valor: "5000", alcance: "categoria", categoryIds: ["c1"] }));
    expect(r).toMatchObject({ ok: true, valor: { tipo: "libre", alcance: "categoria", categoryIds: ["c1"] } });
    if (r.ok) expect(r.valor).not.toHaveProperty("productIds");
  });

  it("los mismos mensajes que el servidor", () => {
    expect(mensaje(base({ tipo: "libre", valor: "0" }))).toBe("El monto tiene que ser un importe entero mayor a 0.");
    expect(mensaje(base({ tipo: "libre", valor: "" }))).toBe("El monto tiene que ser un importe entero mayor a 0.");
    expect(mensaje(base({ tipo: "libre", valor: "5000", alcance: "cuenta" }))).toBe("La libre se arma con productos o categorías, no con toda la cuenta.");
    expect(mensaje(base({ tipo: "libre", valor: "5000", productIds: [] }))).toBe("Elegí al menos un producto.");
    expect(mensaje(base({ tipo: "libre", valor: "5000", dias: [] }))).toBe("Elegí al menos un día de la semana (0 a 6).");
  });

  it("abrir una libre guardada y volver a guardarla no la cambia", () => {
    const guardada = {
      nombre: "Pizza libre", tipo: "libre" as const, valor: 1200050, alcance: "categoria" as const, productIds: [], categoryIds: ["c1"],
      vigenciaDesde: "2026-12-01", vigenciaHasta: "2026-12-31", dias: [2, 5], horaDesde: "20:00", horaHasta: "23:00", limiteUsos: null,
    };
    const f = formDePromo(guardada);
    expect(f.valor).toBe("12000,50");
    expect(f.limiteUsos).toBe("");
    const r = convertirPromo(f);
    expect(r).toMatchObject({ ok: true, valor: { tipo: "libre", valor: 1200050, alcance: "categoria", categoryIds: ["c1"], dias: [2, 5] } });
    if (r.ok) expect(r.valor).not.toHaveProperty("limiteUsos");
  });

  it("el formulario de la libre no muestra el límite ni 'toda la cuenta'; los otros tipos siguen igual", () => {
    expect(camposDeTipo("libre")).toEqual({ valor: true, limite: false, alcances: ["producto", "categoria"] });
    for (const tipo of ["porcentaje", "monto"] as const) expect(camposDeTipo(tipo)).toEqual({ valor: true, limite: true, alcances: ["producto", "categoria", "cuenta"] });
    expect(camposDeTipo("dosPorUno")).toEqual({ valor: false, limite: true, alcances: ["producto", "categoria", "cuenta"] });
  });
});

describe("formDePromo", () => {
  it("vuelve el monto a pesos y el tope vacío a ''", () => {
    const f = formDePromo({
      nombre: "x", tipo: "monto", valor: 150050, alcance: "cuenta", productIds: [], categoryIds: [],
      vigenciaDesde: "2026-12-01", vigenciaHasta: "2026-12-31", dias: [2], horaDesde: "20:00", horaHasta: "23:00", limiteUsos: null,
    });
    expect(f.valor).toBe("1500,50");
    expect(f.limiteUsos).toBe("");
  });
});

describe("estados (S11)", () => {
  it("solo ofrece las transiciones permitidas por estado", () => {
    // L10: no "activar" step; a legacy borrador is activated by saving it.
    expect(accionesDeEstado("borrador")).toEqual([]);
    expect(accionesDeEstado("activa").map((a) => a.accion)).toEqual(["pausar", "vencer"]);
    expect(accionesDeEstado("pausada").map((a) => a.accion)).toEqual(["reanudar"]);
    expect(accionesDeEstado("vencida")).toEqual([]);
  });
  it("cada acción lleva al estado correcto", () => {
    expect(accionesDeEstado("activa").map((a) => a.destino)).toEqual(["pausada", "vencida"]);
    expect(accionesDeEstado("pausada")[0].destino).toBe("activa");
  });
  it("una vencida no se edita", () => {
    expect(sePuedeEditar("vencida")).toBe(false);
    expect(sePuedeEditar("borrador") && sePuedeEditar("activa") && sePuedeEditar("pausada")).toBe(true);
  });
  it("agrupa por estado en orden fijo, conservando el orden dentro del grupo", () => {
    const g = agruparPorEstado([
      { id: 1, estado: "vencida" as const },
      { id: 2, estado: "borrador" as const },
      { id: 3, estado: "activa" as const },
      { id: 4, estado: "borrador" as const },
    ]);
    expect(g.map((x) => x.estado)).toEqual(["activa", "pausada", "borrador", "vencida"]);
    expect(g[2].promos.map((p) => p.id)).toEqual([2, 4]);
    expect(g[1].promos).toEqual([]);
  });
  it("alternar agrega y quita", () => {
    expect(alternar([1, 2], 3)).toEqual([1, 2, 3]);
    expect(alternar([1, 2], 2)).toEqual([1]);
  });
});
