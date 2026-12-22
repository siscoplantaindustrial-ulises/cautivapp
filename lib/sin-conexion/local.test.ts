import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ItemComanda } from "@/lib/comandas/comanda";
import { accesoVigente, leerAcceso, VIGENCIA_MS } from "./acceso";
import { guardarClave, leerClave, olvidarDatos, PREFIJO_DATOS } from "./almacen";
import { borradorDe, guardarBorrador, moverBorrador } from "./borrador";
import { nuevaApertura, nuevaComanda, quitar, rechazar, sesionLocal } from "./cola";
import { conAperturas, vistaConApertura } from "./mesas";
import { vistaDe } from "./rutas";
import { actualizarCola, colaGuardada, devolverAComanda, encolarYEsperar } from "./store";

/** A small localStorage with a size limit, to fill it up. */
function navegador(limite = Infinity) {
  const datos: Record<string, string> = {};
  const total = () => Object.values(datos).reduce((n, v) => n + v.length, 0);
  const localStorage = new Proxy(datos, {
    get(_, p) {
      if (p === "getItem") return (k: string) => datos[k] ?? null;
      if (p === "removeItem") return (k: string) => void delete datos[k];
      if (p === "setItem")
        return (k: string, v: string) => {
          if (total() - (datos[k]?.length ?? 0) + v.length > limite) throw new Error("QuotaExceededError");
          datos[k] = v;
        };
      return datos[p as string];
    },
  });
  vi.stubGlobal("window", { localStorage, addEventListener: () => undefined, removeEventListener: () => undefined, setTimeout, clearTimeout });
  return datos;
}

const item = (id: string, persona?: ItemComanda["persona"]): ItemComanda => ({ id, productId: `p-${id}`, nombre: id, opciones: [], variantes: [], cantidad: 1, notas: "", ...(persona ? { persona } : {}) });
const comanda = (clave: string, sessionId = "s1", items = [item("Flan")]) => nuevaComanda({ clave, mesaId: "m1", numero: 1, creadoEn: 1, sessionId, items, libres: [] });
const apertura = nuevaApertura({ clave: "ap", mesaId: "m1", numero: 7, creadoEn: 5, comensales: 3, referencia: " Cordero ", reservaId: null });

beforeEach(() => void navegador());

describe("almacén del celular", () => {
  it("with the storage full, the copies of data make room for the comandas", () => {
    const datos = navegador(60);
    guardarClave(`${PREFIJO_DATOS}carta`, "x".repeat(50));
    guardarClave("sinred:cola", "y".repeat(40));
    expect(datos["sinred:cola"]).toHaveLength(40);
    expect(leerClave(`${PREFIJO_DATOS}carta`)).toBeNull();
  });
  it("without storage at all it still works on this page", () => {
    navegador(0);
    guardarClave("sinred:cola", "algo");
    expect(leerClave("sinred:cola")).toBe("algo");
    guardarClave("sinred:cola", null);
    expect(leerClave("sinred:cola")).toBeNull();
  });
  it("signing out forgets the bar's data and never the unsent comandas", () => {
    actualizarCola(() => [comanda("a")]);
    guardarClave(`${PREFIJO_DATOS}salon`, "[]");
    olvidarDatos();
    expect(leerClave(`${PREFIJO_DATOS}salon`)).toBeNull();
    expect(colaGuardada()).toHaveLength(1);
  });
});

describe("encolarYEsperar", () => {
  it("is stored before anything else and, without connection, does not make the waiter wait", async () => {
    const r = encolarYEsperar(comanda("a"), 0);
    expect(colaGuardada().map((p) => p.clave)).toEqual(["a"]);
    expect(await r).toEqual({ tipo: "en_cola" });
  });
  it("answers confirmed, rejected or still waiting", async () => {
    const a = encolarYEsperar(comanda("a"), 1000);
    actualizarCola((c) => quitar(c, "a"));
    expect(await a).toEqual({ tipo: "confirmada" });
    const b = encolarYEsperar(comanda("b"), 1000);
    actualizarCola((c) => rechazar(c, "b", "Agotado"));
    expect(await b).toEqual({ tipo: "rechazada", error: "Agotado" });
    expect(await encolarYEsperar(comanda("c"), 10)).toEqual({ tipo: "en_cola" });
    expect(colaGuardada().map((p) => p.clave)).toEqual(["b", "c"]);
  });
});

describe("borradores", () => {
  it("a comanda goes back to be edited after what was already being loaded", () => {
    guardarBorrador("s1", { items: [item("Agua")], clave: null });
    actualizarCola(() => [comanda("a")]);
    devolverAComanda(comanda("a"), "s1");
    expect(borradorDe("s1")).toEqual({ items: [item("Agua"), item("Flan")], clave: null });
    expect(colaGuardada()).toEqual([]);
  });
  it("on another session a person keeps the name, never the id of the previous people", () => {
    devolverAComanda(comanda("a", "vieja", [item("Flan", { id: "p1", nombre: "Ana" })]), "nueva");
    expect(borradorDe("nueva").items[0].persona).toEqual({ nombre: "Ana" });
  });
  it("what was being loaded moves with the table when it gets its real session", () => {
    guardarBorrador(sesionLocal("ap"), { items: [item("Flan")], clave: null });
    moverBorrador(sesionLocal("ap"), "real");
    expect(borradorDe("real").items).toEqual([item("Flan")]);
    expect(borradorDe(sesionLocal("ap")).items).toEqual([]);
  });
});

type Mesas = Parameters<typeof conAperturas>[0];
const libre = { _id: "m1", numero: 7, sectorId: null, sector: "Patio", qrId: "q", activa: true, estado: "libre", sesion: null };
const mesas = [libre] as unknown as Mesas;

describe("mesas abiertas sin conexión", () => {
  it("shows the table as busy with what the waiter typed", () => {
    const [m] = conAperturas(mesas, [apertura]);
    expect(m).toMatchObject({ estado: "ocupada", sesion: { _id: "local:ap", comensales: 3, referencia: "Cordero", abiertaEn: 5 } });
    expect(conAperturas(mesas, [])).toEqual(mesas);
  });
  it("what the server says wins: an open table keeps its session", () => {
    const abierta = [{ ...libre, sesion: { _id: "real" } }] as unknown as Mesas;
    expect(conAperturas(abierta, [apertura])).toEqual(abierta);
  });
  it("the table screen opens with only what Mis mesas knew about it", () => {
    expect(vistaConApertura(undefined, "m1", mesas, [apertura])).toMatchObject({ mesa: { numero: 7, sector: "Patio" }, sesion: { _id: "local:ap" }, items: [] });
    expect(vistaConApertura(undefined, "m1", mesas, [])?.sesion).toBeNull();
    expect(vistaConApertura(undefined, "otra", mesas, [])).toBeUndefined();
    expect(vistaConApertura(null, "m1", mesas, [apertura])).toBeNull();
  });
});

describe("acceso y rutas", () => {
  it("remembers who was using it, for a day", () => {
    const a = { userId: "u", nombre: "Ana", email: "a@x", rolNombre: "Mozo", permisos: ["tables.open"] };
    expect(leerAcceso(JSON.stringify(a))).toEqual(a);
    expect(leerAcceso(JSON.stringify({ ...a, permisos: "todos" }))).toBeNull();
    expect(leerAcceso("{")).toBeNull();
    expect(accesoVigente(1000, 1000 + VIGENCIA_MS - 1)).toBe(true);
    expect(accesoVigente(1000, 1000 + VIGENCIA_MS)).toBe(false);
    expect(accesoVigente(null, 0)).toBe(false);
  });
  it("the address picks the view", () => {
    expect(vistaDe("/mozo")).toEqual({ tipo: "mesas" });
    expect(vistaDe("/mozo/mesa/abc")).toEqual({ tipo: "mesa", mesaId: "abc" });
    expect(vistaDe("/panel")).toBeNull();
    expect(vistaDe("/mozo/otra")).toBeNull();
  });
});
