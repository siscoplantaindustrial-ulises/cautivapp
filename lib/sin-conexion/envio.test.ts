import { ConvexError } from "convex/values";
import { describe, expect, it, vi } from "vitest";
import { encolar, INTENTOS_MAX, nuevaApertura, nuevaComanda, sesionLocal, type Cola, type ComandaPendiente } from "./cola";
import { vaciarCola, type Puertos } from "./envio";

const comanda = (clave: string, sessionId = "s1") => nuevaComanda({ clave, mesaId: "m1", numero: 1, creadoEn: 1, sessionId, items: [], libres: [] });
const apertura = (clave: string) => nuevaApertura({ clave, mesaId: "m1", numero: 1, creadoEn: 1, comensales: 2, referencia: "", reservaId: null });
const rechazo = (code: string, message = code) => new ConvexError({ code, message });

function mundo(inicial: Cola) {
  let cola = inicial;
  const puertos = {
    leer: () => cola,
    guardar: (c: Cola) => void (cola = c),
    abrir: vi.fn(async () => ({ sessionId: "real" })),
    enviar: vi.fn<(p: ComandaPendiente) => Promise<unknown>>(async () => ({ id: "o" })),
    mensaje: (e: unknown) => (e instanceof ConvexError ? (e.data as { message: string }).message : "Algo falló"),
    alAbrir: vi.fn(),
    alRechazarApertura: vi.fn(),
  } satisfies Puertos;
  return { puertos, cola: () => cola };
}

describe("vaciarCola", () => {
  it("sends everything in order, and only what is confirmed leaves the queue", async () => {
    const { puertos, cola } = mundo([comanda("a"), comanda("b")]);
    expect(await vaciarCola(puertos)).toBe("listo");
    expect(puertos.enviar.mock.calls.map(([p]) => p.clave)).toEqual(["a", "b"]);
    expect(cola()).toEqual([]);
  });

  it("opens the table first and sends its comandas to the real session", async () => {
    const { puertos, cola } = mundo([apertura("a"), comanda("b", sesionLocal("a"))]);
    await vaciarCola(puertos);
    expect(puertos.alAbrir).toHaveBeenCalledWith(expect.objectContaining({ clave: "a" }), "real");
    expect(puertos.enviar).toHaveBeenCalledWith(expect.objectContaining({ clave: "b", sessionId: "real" }));
    expect(cola()).toEqual([]);
  });

  it("is marked as tried before the call: a page that dies in between knows it may be stored", async () => {
    const vistos: boolean[] = [];
    const m = mundo([comanda("a")]);
    m.puertos.enviar.mockImplementation(async () => vistos.push(m.cola()[0].intentado));
    await vaciarCola(m.puertos);
    expect(vistos).toEqual([true]);
  });

  it("a rejection stays with its reason and does not stop the others", async () => {
    const m = mundo([comanda("a"), comanda("b")]);
    m.puertos.enviar.mockRejectedValueOnce(rechazo("CONFLICT", '"Flan" está agotado.'));
    expect(await vaciarCola(m.puertos)).toBe("listo");
    expect(m.cola()).toEqual([expect.objectContaining({ clave: "a", estado: "rechazada", error: '"Flan" está agotado.' })]);
  });

  it("a rejected opening keeps its comandas and says so", async () => {
    const m = mundo([apertura("a"), comanda("b", sesionLocal("a"))]);
    m.puertos.abrir.mockRejectedValueOnce(rechazo("CONFLICT", "La mesa ya está abierta."));
    await vaciarCola(m.puertos);
    expect(m.puertos.enviar).not.toHaveBeenCalled();
    expect(m.puertos.alRechazarApertura).toHaveBeenCalledTimes(1);
    expect(m.cola().map((p) => [p.clave, p.estado])).toEqual([
      ["a", "rechazada"],
      ["b", "rechazada"],
    ]);
  });

  it("a session still being restored is not a rejection: nothing moves and it is retried", async () => {
    const m = mundo([comanda("a"), comanda("b")]);
    m.puertos.enviar.mockRejectedValueOnce(rechazo("UNAUTHENTICATED"));
    expect(await vaciarCola(m.puertos)).toBe("queda");
    expect(m.puertos.enviar).toHaveBeenCalledTimes(1);
    expect(m.cola().map((p) => [p.estado, p.intentos])).toEqual([
      ["pendiente", 0],
      ["pendiente", 0],
    ]);
  });

  it("an unexpected failure is retried on the next passes, up to the limit, without blocking the rest", async () => {
    const m = mundo([comanda("a"), comanda("b")]);
    m.puertos.enviar.mockImplementation(async (p) => {
      if (p.clave === "a") throw new Error("Server Error");
    });
    expect(await vaciarCola(m.puertos)).toBe("queda");
    expect(m.cola().map((p) => p.clave)).toEqual(["a"]);
    for (let i = 1; i < INTENTOS_MAX; i++) await vaciarCola(m.puertos);
    expect(m.cola()[0].estado).toBe("fallida");
    expect(await vaciarCola(m.puertos)).toBe("listo");
  });

  it("what is queued during a pass goes out in the same pass", async () => {
    const m = mundo([comanda("a")]);
    m.puertos.enviar.mockImplementationOnce(async () => m.puertos.guardar(encolar(m.cola(), comanda("b"))));
    expect(await vaciarCola(m.puertos)).toBe("listo");
    expect(m.puertos.enviar).toHaveBeenCalledTimes(2);
    expect(m.cola()).toEqual([]);
  });
});
