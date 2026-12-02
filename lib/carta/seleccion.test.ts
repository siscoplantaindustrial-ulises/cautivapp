import { describe, expect, it } from "vitest";
import { alternarOpcion, opcionesElegidas, reglaGrupo, type TextosRegla } from "./seleccion";

const unico = { _id: "punto", minimo: 1, maximo: 1, obligatorio: true, opciones: [{ _id: "jugoso" }, { _id: "cocido" }] };
const extras = { _id: "extras", minimo: 0, maximo: 2, obligatorio: false, opciones: [{ _id: "queso" }, { _id: "huevo" }, { _id: "papas" }] };

const textos: TextosRegla = {
  exacto: "Elegí {cantidad}",
  hasta: "Hasta {maximo}",
  entre: "Elegí entre {minimo} y {maximo}",
  obligatorio: "Obligatorio",
};

describe("S3: choosing variants on the Plato screen", () => {
  it("a group of maximo 1 replaces the previous choice", () => {
    let s = alternarOpcion({}, unico, "jugoso");
    s = alternarOpcion(s, unico, "cocido");
    expect(s).toEqual({ punto: ["cocido"] });
  });

  it("a group of maximo 2 toggles options and ignores a third one", () => {
    let s = alternarOpcion({}, extras, "queso");
    s = alternarOpcion(s, extras, "huevo");
    s = alternarOpcion(s, extras, "papas");
    expect(s).toEqual({ extras: ["queso", "huevo"] });
    expect(alternarOpcion(s, extras, "queso")).toEqual({ extras: ["huevo"] });
  });

  it("tapping the chosen option of an optional single group clears it, not of an obligatorio one", () => {
    const opcional = { ...unico, obligatorio: false, minimo: 0 };
    expect(alternarOpcion({ punto: ["jugoso"] }, opcional, "jugoso")).toEqual({ punto: [] });
    expect(alternarOpcion({ punto: ["jugoso"] }, unico, "jugoso")).toEqual({ punto: ["jugoso"] });
  });

  it("only options still on the plato are sent to the price query", () => {
    expect(opcionesElegidas({ punto: ["cocido"], extras: ["queso", "vieja"], borrado: ["x"] }, [unico, extras])).toEqual([
      "cocido",
      "queso",
    ]);
  });

  it("describes each group's rule for the diner", () => {
    expect(reglaGrupo(unico, textos)).toBe("Obligatorio · Elegí 1");
    expect(reglaGrupo(extras, textos)).toBe("Hasta 2");
    expect(reglaGrupo({ ...extras, minimo: 1, maximo: 3, obligatorio: true }, textos)).toBe("Obligatorio · Elegí entre 1 y 3");
    expect(reglaGrupo({ ...extras, minimo: 2, maximo: 2 }, textos)).toBe("Elegí 2");
    expect(reglaGrupo({ ...extras, minimo: 0, maximo: 1, obligatorio: true }, textos)).toBe("Obligatorio · Elegí 1");
  });
});
