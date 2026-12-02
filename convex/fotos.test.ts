// @vitest-environment edge-runtime
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Id } from "./_generated/dataModel";
import { MSG, expectRejectedUnchanged, setup } from "./_test/access.fixture";
import type { Fixture } from "./_test/access.fixture";
import { carta, categoria, getDoc, producto } from "./_test/carta.helper";

afterEach(() => vi.useRealTimers());

const MB1 = 1024 * 1024;
const upload = (f: Fixture, type: string, size = 10) =>
  f.t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array(size)], { type })));
const exists = (f: Fixture, id: Id<"_storage">) => f.t.run(async (ctx) => (await ctx.db.system.get(id)) !== null);
const asignar = (f: Fixture, who: "dueno" | "cocina", productId: Id<"products">, storageId: Id<"_storage">) =>
  f.as(who).action(carta.fotos.asignarFoto, { productId, storageId });

describe("S7: photo upload", () => {
  it("generarUrlSubida returns an upload URL for products.write", async () => {
    const f = await setup();
    expect(typeof (await f.as("dueno").mutation(carta.fotos.generarUrlSubida, {}))).toBe("string");
  });

  it.each([["image/jpeg"], ["image/png"], ["image/webp"]])("accepts %s and links it to the product", async (type) => {
    const f = await setup();
    const id = await producto(f, await categoria(f));
    const file = await upload(f, type);
    await asignar(f, "dueno", id, file);
    expect((await getDoc(f, "products", id))?.fotoId).toBe(file);
    const [row] = await f.as("mozo").query(carta.products.listar, {});
    expect(typeof row.fotoUrl).toBe("string");
  });

  it("accepts exactly 1 MB", async () => {
    const f = await setup();
    const id = await producto(f, await categoria(f));
    const file = await upload(f, "image/png", MB1);
    await asignar(f, "dueno", id, file);
    expect((await getDoc(f, "products", id))?.fotoId).toBe(file);
  });

  it("replacing the photo deletes the previous file", async () => {
    const f = await setup();
    const id = await producto(f, await categoria(f));
    const first = await upload(f, "image/png");
    const second = await upload(f, "image/webp");
    await asignar(f, "dueno", id, first);
    await asignar(f, "dueno", id, second);
    expect((await getDoc(f, "products", id))?.fotoId).toBe(second);
    expect(await exists(f, first)).toBe(false);
    expect(await exists(f, second)).toBe(true);
  });

  it.each([
    ["a non-image type", "application/pdf", 10],
    ["gif", "image/gif", 10],
    ["more than 1 MB", "image/png", MB1 + 1],
    ["an un-resized 5 MB photo", "image/webp", 5 * MB1],
  ])("rejects %s with INVALID_INPUT, deletes the bad upload and keeps the current photo", async (_n, type, size) => {
    const f = await setup();
    const id = await producto(f, await categoria(f));
    const good = await upload(f, "image/png");
    await asignar(f, "dueno", id, good);
    const bad = await upload(f, type, size);
    await expectRejectedUnchanged(f, () => asignar(f, "dueno", id, bad), "INVALID_INPUT");
    expect(await exists(f, bad)).toBe(false);
    expect(await exists(f, good)).toBe(true);
  });

  it("a file already used as another product's photo is rejected and never deleted", async () => {
    const f = await setup();
    const cat = await categoria(f);
    const a = await producto(f, cat);
    const b = await producto(f, cat, { nombre: "B" });
    const file = await upload(f, "image/png");
    await asignar(f, "dueno", a, file);
    await expectRejectedUnchanged(f, () => asignar(f, "dueno", b, file), "INVALID_INPUT");
    expect(await exists(f, file)).toBe(true);
  });

  it("an old non-image file (not a fresh upload) is rejected but not deleted", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.parse("2025-06-10T12:00:00Z"));
    const f = await setup();
    const id = await producto(f, await categoria(f));
    const old = await upload(f, "application/pdf");
    vi.setSystemTime(Date.parse("2025-06-10T14:00:00Z"));
    await expectRejectedUnchanged(f, () => asignar(f, "dueno", id, old), "INVALID_INPUT");
    expect(await exists(f, old)).toBe(true);
  });

  it("unknown product is NOT_FOUND", async () => {
    const f = await setup();
    const id = await producto(f, await categoria(f));
    await f.as("dueno").mutation(carta.products.eliminar, { productId: id });
    const file = await upload(f, "image/png");
    await expectRejectedUnchanged(f, () => asignar(f, "dueno", id, file), "NOT_FOUND");
  });

  it("deleting the product deletes its photo", async () => {
    const f = await setup();
    const id = await producto(f, await categoria(f));
    const file = await upload(f, "image/png");
    await asignar(f, "dueno", id, file);
    await f.as("dueno").mutation(carta.products.eliminar, { productId: id });
    expect(await exists(f, file)).toBe(false);
  });
});

describe("S13: permissions", () => {
  it("cocina cannot get an upload URL or assign a photo (FORBIDDEN); the file is untouched", async () => {
    const f = await setup();
    const id = await producto(f, await categoria(f));
    const file = await upload(f, "image/png");
    await expectRejectedUnchanged(f, () => f.as("cocina").mutation(carta.fotos.generarUrlSubida, {}), "FORBIDDEN", MSG.noPermission);
    await expectRejectedUnchanged(f, () => asignar(f, "cocina", id, file), "FORBIDDEN", MSG.noPermission);
    expect(await exists(f, file)).toBe(true);
  });
});
