import { describe, expect, it } from "vitest";
import type { ItemComanda } from "@/lib/comandas/comanda";
import {
  aperturaDe,
  comandasDeSesion,
  confirmarApertura,
  conProblemas,
  encolar,
  enviables,
  INTENTOS_MAX,
  leerCola,
  marcarIntentado,
  nuevaApertura,
  nuevaComanda,
  quitar,
  rechazar,
  reintentar,
  sePuedeCorregir,
  sesionLocal,
  sumarFallo,
  type Cola,
} from "./cola";

const item = (id: string, cantidad = 1): ItemComanda => ({ id, productId: `p-${id}`, nombre: id, opciones: [], variantes: [], cantidad, notas: "" });
const comanda = (clave: string, sessionId = "s1", mesaId = "m1") => nuevaComanda({ clave, mesaId, numero: 1, creadoEn: 1, sessionId, items: [item("Flan", 2)], libres: [] });
const apertura = (clave: string, mesaId = "m1") => nuevaApertura({ clave, mesaId, numero: 1, creadoEn: 1, comensales: 2, referencia: "", reservaId: null });

describe("cola: guardar y leer", () => {
  it("survives a reload as it was", () => {
    const c: Cola = [apertura("a"), comanda("b", sesionLocal("a"))];
    expect(leerCola(JSON.stringify(c))).toEqual(c);
  });
  it("keeps an opening without the number of people", () => {
    const c: Cola = [{ ...apertura("a"), tipo: "apertura", comensales: null }];
    expect(leerCola(JSON.stringify(c))).toEqual(c);
  });
  it("a damaged entry never takes the others with it", () => {
    expect(leerCola(JSON.stringify([{ tipo: "comanda" }, comanda("b"), null, { ...comanda("c"), items: [{}] }]))).toEqual([comanda("b")]);
    expect(leerCola("no es json")).toEqual([]);
    expect(leerCola(null)).toEqual([]);
  });
  it("the same key is queued once", () => {
    expect(encolar([comanda("a")], comanda("a"))).toHaveLength(1);
  });
});

describe("cola: qué puede salir", () => {
  it("goes out oldest first, and not a comanda whose table is still to be opened", () => {
    const c: Cola = [apertura("a"), comanda("b", sesionLocal("a")), comanda("c", "s2", "m2")];
    expect(enviables(c).map((p) => p.clave)).toEqual(["a", "c"]);
  });
  it("once the table opens, its comandas get the real session and can go out", () => {
    const c = confirmarApertura([apertura("a"), comanda("b", sesionLocal("a"))], "a", "s9");
    expect(c).toEqual([comanda("b", "s9")]);
    expect(enviables(c)).toHaveLength(1);
  });
  it("a rejected opening stops its comandas too, and only them", () => {
    const c = rechazar([apertura("a"), comanda("b", sesionLocal("a")), comanda("c", "s2", "m2")], "a", "La mesa ya está abierta.");
    expect(c.map((p) => p.estado)).toEqual(["rechazada", "rechazada", "pendiente"]);
    expect(conProblemas(c, "m1").map((p) => p.error)).toEqual(["La mesa ya está abierta.", "La mesa ya está abierta."]);
    expect(aperturaDe(c, "m1")).toBeNull();
  });
});

describe("cola: nunca se duplica ni se pierde sola", () => {
  it("only what surely never reached the server can be edited again", () => {
    expect(sePuedeCorregir(comanda("a"))).toBe(true);
    const [intentada] = marcarIntentado([comanda("a")], "a");
    expect(sePuedeCorregir(intentada)).toBe(false);
    expect(sePuedeCorregir(rechazar([intentada], "a", "no")[0])).toBe(true);
  });
  it(`after ${INTENTOS_MAX} unanswered tries it stays, asks the waiter, and retries with the same key`, () => {
    let c: Cola = marcarIntentado([comanda("a")], "a");
    for (let i = 1; i < INTENTOS_MAX; i++) c = sumarFallo(c, "a", "Algo falló");
    expect(c[0].estado).toBe("pendiente");
    c = sumarFallo(c, "a", "Algo falló");
    expect(c[0]).toMatchObject({ clave: "a", estado: "fallida" });
    expect(sePuedeCorregir(c[0])).toBe(false);
    expect(reintentar(c, "a")[0]).toMatchObject({ clave: "a", estado: "pendiente", intentos: 0, intentado: true });
  });
  it("quitar takes out one and only one", () => {
    const c: Cola = [comanda("a"), comanda("b"), comanda("c", "s2")];
    expect(comandasDeSesion(quitar(c, "a"), "s1").map((p) => p.clave)).toEqual(["b"]);
  });
});
