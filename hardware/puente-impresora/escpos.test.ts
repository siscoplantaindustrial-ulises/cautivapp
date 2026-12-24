import net from "node:net";
import { describe, expect, it } from "vitest";
import { imprimir, texto, ticket } from "./escpos.mjs";

/** A pretend printer: answers status queries with `papel` and keeps what it was asked to print. */
async function impresora(papel: number | null) {
  const recibido: Buffer[] = [];
  const server = net.createServer((s) => {
    s.on("data", (d) => {
      if (d[0] === 0x10) {
        if (papel !== null) s.write(Buffer.from([d[2] === 4 ? papel : 0x12]));
      } else recibido.push(d);
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as net.AddressInfo;
  return { destino: { ip: "127.0.0.1", puerto: port }, recibido, cerrar: () => server.close() };
}

const datos = ticket([{ t: "MESA 7", e: "titulo" }]);

describe("puente de impresión", () => {
  it("usa la página PC850 y no deja pasar comandos escritos en una nota", () => {
    expect([...texto("ñá")]).toEqual([0xa4, 0xa0]);
    expect([...texto("a\x1b\x1dVb")]).toEqual([0x61, 0x20, 0x20, 0x56, 0x62]);
  });

  it.each([
    ["contesta el estado", 0x12],
    ["no contesta el estado", null],
  ])("imprime en una impresora que %s", async (_, papel) => {
    const p = await impresora(papel);
    await imprimir(p.destino, datos, { espera: 50 });
    await new Promise((r) => setTimeout(r, 50));
    expect(Buffer.concat(p.recibido).equals(datos)).toBe(true);
    p.cerrar();
  });

  it("no manda el ticket si no hay papel", async () => {
    const p = await impresora(0x72);
    await expect(imprimir(p.destino, datos, { espera: 50 })).rejects.toThrow("no tiene papel");
    expect(p.recibido).toEqual([]);
    p.cerrar();
  });
});
